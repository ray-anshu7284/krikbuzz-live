import { getMatchById } from "../modules/match/match.service.js";
import { getMissedDeliveries } from "./replay.service.js";

// Convert matchId to a consistent Socket.IO room name (for example, "match_demo").
function getRoomName(matchId) {
  return `match_${matchId}`;
}

// Send acknowledgement safely in case the client did not pass a callback function.
function sendAck(callback, payload) {
  if (typeof callback === "function") {
    callback(payload);
  }
}

// Deliver a live ball to every socket in the match room.
// If a socket is currently preparing a replay, buffer the live ball instead
// so it can be sent right after replay with no gap and no duplicate.
async function deliverToRoom(io, delivery) {
  const roomName = getRoomName(delivery.matchId);
  const sockets = await io.in(roomName).fetchSockets();

  for (let i = 0; i < sockets.length; i++) {
    const clientSocket = sockets[i];

    if (
      clientSocket.data.isReplaying === true &&
      clientSocket.data.replayingMatchId === delivery.matchId
    ) {
      clientSocket.data.replayBuffer.push(delivery);
      continue;
    }

    const lastSeq = clientSocket.data.lastSentSeq[delivery.matchId] || 0;
    if (delivery.seq > lastSeq) {
      clientSocket.emit("match:delivery", delivery);
      clientSocket.data.lastSentSeq[delivery.matchId] = delivery.seq;
    }
  }
}

// Register match room, replay, and disconnect events for one connected socket.
function registerMatchHandlers(socket) {
  socket.data.isReplaying = false;
  socket.data.replayingMatchId = null;
  socket.data.replayBuffer = [];
  socket.data.lastSentSeq = {};

  // Event 1: join_match
  socket.on("join_match", async (data, callback) => {
    try {
      const matchId = data && typeof data.matchId === "string" ? data.matchId.trim() : "";

      if (!matchId) {
        return sendAck(callback, {
          success: false,
          message: "matchId is required.",
        });
      }

      // Make sure the match exists in MongoDB before joining the room.
      await getMatchById(matchId);

      const roomName = getRoomName(matchId);
      await socket.join(roomName);

      return sendAck(callback, {
        success: true,
        message: "Joined match successfully",
        matchId,
      });
    } catch (error) {
      return sendAck(callback, {
        success: false,
        message: error.message || "Could not join match.",
      });
    }
  });

  // Event 2: leave_match
  socket.on("leave_match", async (data, callback) => {
    try {
      const matchId = data && typeof data.matchId === "string" ? data.matchId.trim() : "";

      if (!matchId) {
        return sendAck(callback, {
          success: false,
          message: "matchId is required.",
        });
      }

      const roomName = getRoomName(matchId);
      await socket.leave(roomName);
      delete socket.data.lastSentSeq[matchId];

      return sendAck(callback, {
        success: true,
        message: "Left match successfully",
        matchId,
      });
    } catch (_error) {
      return sendAck(callback, {
        success: false,
        message: "Could not leave match.",
      });
    }
  });

  // Event 3: resume_match (reconnection + missed delivery replay)
  socket.on("resume_match", async (data, callback) => {
    const matchId = data && typeof data.matchId === "string" ? data.matchId.trim() : "";
    const since = data ? data.since : undefined;

    if (!matchId) {
      return sendAck(callback, {
        success: false,
        message: "matchId is required.",
      });
    }

    const sinceSeq = Number(since);
    if (!Number.isInteger(sinceSeq) || sinceSeq < 0) {
      return sendAck(callback, {
        success: false,
        message: '"since" must be a non-negative integer.',
      });
    }

    try {
      // Confirm match exists in MongoDB.
      await getMatchById(matchId);

      // Step 1: Turn on buffering and join the room BEFORE reading MongoDB.
      socket.data.isReplaying = true;
      socket.data.replayingMatchId = matchId;
      socket.data.replayBuffer = [];

      const roomName = getRoomName(matchId);
      await socket.join(roomName);

      // Step 2: Fetch missed deliveries from MongoDB.
      const missedDeliveries = await getMissedDeliveries(matchId, sinceSeq);

      let lastSent = sinceSeq;
      if (missedDeliveries.length > 0) {
        lastSent = missedDeliveries[missedDeliveries.length - 1].seq;
      }

      // Step 3: Send missed deliveries in ascending sequence order.
      socket.emit("match:replay", {
        matchId,
        deliveries: missedDeliveries,
      });

      // Step 4: Flush any live deliveries that arrived during replay,
      // skipping any sequence already included in the replay.
      const buffered = socket.data.replayBuffer;
      buffered.sort((a, b) => a.seq - b.seq);

      for (let i = 0; i < buffered.length; i++) {
        const liveBall = buffered[i];
        if (liveBall.seq > lastSent) {
          socket.emit("match:delivery", liveBall);
          lastSent = liveBall.seq;
        }
      }

      socket.data.lastSentSeq[matchId] = lastSent;

      return sendAck(callback, {
        success: true,
        message: "Resumed match successfully",
        matchId,
        replayedCount: missedDeliveries.length,
      });
    } catch (error) {
      return sendAck(callback, {
        success: false,
        message: error.message || "Could not resume match.",
      });
    } finally {
      // Always stop buffering even if an error occurred.
      socket.data.isReplaying = false;
      socket.data.replayingMatchId = null;
      socket.data.replayBuffer = [];
    }
  });

  // Event 4: disconnect
  socket.on("disconnect", (reason) => {
    socket.data.replayBuffer = [];
    console.log(`Socket disconnected: ${socket.id} (reason: ${reason})`);
  });
}

export { getRoomName, deliverToRoom, registerMatchHandlers };
