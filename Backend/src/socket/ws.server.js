import { WebSocketServer } from "ws";
import { getMatchById } from "../modules/match/match.service.js";
import { getMissedDeliveries } from "./replay.service.js";

// Map of matchId -> Set of connected client state objects.
const rooms = new Map();
let wss = null;

function sendJson(ws, payload) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function addClientToRoom(matchId, client) {
  if (!rooms.has(matchId)) {
    rooms.set(matchId, new Set());
  }
  rooms.get(matchId).add(client);
}

function removeClientFromRoom(matchId, client) {
  const set = rooms.get(matchId);
  if (!set) {
    return;
  }
  set.delete(client);
  if (set.size === 0) {
    rooms.delete(matchId);
  }
}

// Broadcast a live ball from Redis Pub/Sub to every native /ws client in that match room.
// Buffers during replay so reconnecting clients never miss or duplicate a delivery.
function broadcastBallToWs(delivery) {
  const clients = rooms.get(delivery.matchId);
  if (!clients || clients.size === 0) {
    return;
  }

  const message = {
    type: "ball",
    ...delivery,
  };

  for (const client of clients) {
    if (client.isReplaying) {
      client.replayBuffer.push(message);
      continue;
    }

    if (delivery.seq > client.lastSentSeq) {
      sendJson(client.ws, message);
      client.lastSentSeq = delivery.seq;
    }
  }
}

// Attach a standard WebSocket endpoint at /ws?matchId=<id>&since=<seq>
// reusing the existing HTTP server without interfering with Socket.IO (/socket.io).
function initializeRawWebSocket(httpServer) {
  wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (request, socket, head) => {
    let url = null;
    try {
      url = new URL(request.url, "http://localhost");
    } catch (_err) {
      return;
    }

    if (url.pathname !== "/ws") {
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, url);
    });
  });

  wss.on("connection", async (ws, url) => {
    const matchId = (url.searchParams.get("matchId") || "").trim();
    const sinceParam = url.searchParams.get("since");
    const sinceSeq = sinceParam === null || sinceParam === "" ? 0 : Number(sinceParam);

    if (!matchId) {
      sendJson(ws, { type: "error", message: "matchId query parameter is required." });
      ws.close(1008, "matchId required");
      return;
    }

    if (!Number.isInteger(sinceSeq) || sinceSeq < 0) {
      sendJson(ws, { type: "error", message: '"since" must be a non-negative integer.' });
      ws.close(1008, "invalid since");
      return;
    }

    try {
      await getMatchById(matchId);
    } catch (error) {
      sendJson(ws, { type: "error", message: error.message || "Match not found." });
      ws.close(1008, "match not found");
      return;
    }

    const client = {
      ws,
      isReplaying: true,
      replayBuffer: [],
      lastSentSeq: sinceSeq,
    };

    // Join room BEFORE reading MongoDB so live balls arriving during replay are buffered.
    addClientToRoom(matchId, client);

    ws.on("close", () => {
      removeClientFromRoom(matchId, client);
      client.replayBuffer = [];
    });

    ws.on("error", () => {
      removeClientFromRoom(matchId, client);
    });

    try {
      const missed = await getMissedDeliveries(matchId, sinceSeq);
      for (let i = 0; i < missed.length; i++) {
        const msg = { type: "ball", ...missed[i] };
        sendJson(ws, msg);
        if (missed[i].seq > client.lastSentSeq) {
          client.lastSentSeq = missed[i].seq;
        }
      }

      // Flush any live balls buffered during replay without duplicates.
      client.replayBuffer.sort((a, b) => a.seq - b.seq);
      for (let i = 0; i < client.replayBuffer.length; i++) {
        const buffered = client.replayBuffer[i];
        if (buffered.seq > client.lastSentSeq) {
          sendJson(ws, buffered);
          client.lastSentSeq = buffered.seq;
        }
      }
    } catch (_error) {
      sendJson(ws, { type: "error", message: "Failed to replay missed deliveries." });
    } finally {
      client.isReplaying = false;
      client.replayBuffer = [];
    }
  });

  console.log("Raw WebSocket endpoint initialized at /ws.");
  return wss;
}

function closeRawWebSocket() {
  if (wss) {
    for (const clients of rooms.values()) {
      for (const client of clients) {
        try {
          client.ws.close();
        } catch (_err) {
          // Ignore close errors.
        }
      }
    }
    rooms.clear();
    wss.close();
    wss = null;
    console.log("Raw WebSocket (/ws) closed.");
  }
}

export { initializeRawWebSocket, broadcastBallToWs, closeRawWebSocket };
