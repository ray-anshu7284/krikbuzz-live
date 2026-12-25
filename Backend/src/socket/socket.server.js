import { Server } from "socket.io";
import { getAllowedOrigins } from "../config/env.js";
import {
  redisSubscriber,
  connectRedisPubSub,
} from "../config/redis.js";
import { authenticateSocket } from "./socket.auth.js";
import {
  getRoomName,
  deliverToRoom,
  registerMatchHandlers,
} from "./match.handler.js";
import { registerChatHandlers } from "./chat.handler.js";
import { CHAT_NEW_CHANNEL } from "../modules/chat/chat.service.js";
import { COMMENTARY_CHANNEL } from "../modules/ai/commentary.service.js";
import { INNINGS_SUMMARY_CHANNEL } from "../modules/ai/inningsSummary.service.js";
import { broadcastBallToWs } from "./ws.server.js";

const DELIVERY_CHANNEL = "match:delivery";
const SCORE_CHANNEL = "match:score";
const MATCH_STARTED_CHANNEL = "match:started";
const INNINGS_CHANGED_CHANNEL = "match:innings_changed";
const MATCH_COMPLETED_CHANNEL = "match:completed";
const PREDICTION_LOCKED_CHANNEL = "prediction:locked";
const PREDICTION_EVALUATED_CHANNEL = "prediction:evaluated";
const LEADERBOARD_UPDATED_CHANNEL = "leaderboard:updated";

let io = null;
let subscriberListenerAttached = false;

// Attach Socket.IO onto the existing Node HTTP server.
function initializeSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: getAllowedOrigins(),
      methods: ["GET", "POST"],
    },
  });

  // Authenticate connections using JWT when a token is provided.
  io.use(authenticateSocket);

  io.on("connection", (socket) => {
    const userLabel = socket.user ? socket.user.email : "guest";
    console.log(`Socket connected: ${socket.id} (${userLabel})`);
    registerMatchHandlers(socket);
    registerChatHandlers(socket);
  });

  console.log("Socket.IO initialized.");
  return io;
}

// Subscribe to Redis Pub/Sub channels and forward messages to Socket.IO rooms.
async function startRedisSubscriber() {
  if (!io) {
    throw new Error("Socket.IO must be initialized before starting Redis subscriber.");
  }

  await connectRedisPubSub();

  if (!subscriberListenerAttached) {
    redisSubscriber.on("message", async (channel, rawMessage) => {
      let data = null;

      try {
        data = JSON.parse(rawMessage);
      } catch (_error) {
        console.error(`Invalid JSON received on Redis channel "${channel}".`);
        return;
      }

      if (!data || !data.matchId) {
        console.error(`Redis event on "${channel}" is missing matchId.`);
        return;
      }

      try {
        if (channel === DELIVERY_CHANNEL) {
          await deliverToRoom(io, data);
          broadcastBallToWs(data);
        } else if (
          channel === SCORE_CHANNEL ||
          channel === MATCH_STARTED_CHANNEL ||
          channel === INNINGS_CHANGED_CHANNEL ||
          channel === MATCH_COMPLETED_CHANNEL ||
          channel === INNINGS_SUMMARY_CHANNEL ||
          channel === PREDICTION_LOCKED_CHANNEL ||
          channel === PREDICTION_EVALUATED_CHANNEL ||
          channel === LEADERBOARD_UPDATED_CHANNEL ||
          channel === CHAT_NEW_CHANNEL ||
          channel === COMMENTARY_CHANNEL
        ) {
          const roomName = getRoomName(data.matchId);
          io.to(roomName).emit(channel, data);
        }
      } catch (error) {
        console.error(
          `Failed to broadcast Redis event on "${channel}":`,
          error.message
        );
      }
    });

    subscriberListenerAttached = true;
  }

  await redisSubscriber.subscribe(
    DELIVERY_CHANNEL,
    SCORE_CHANNEL,
    MATCH_STARTED_CHANNEL,
    INNINGS_CHANGED_CHANNEL,
    MATCH_COMPLETED_CHANNEL,
    INNINGS_SUMMARY_CHANNEL,
    PREDICTION_LOCKED_CHANNEL,
    PREDICTION_EVALUATED_CHANNEL,
    LEADERBOARD_UPDATED_CHANNEL,
    CHAT_NEW_CHANNEL,
    COMMENTARY_CHANNEL
  );
  console.log(
    `Redis subscriber listening on "${DELIVERY_CHANNEL}", "${SCORE_CHANNEL}", "${MATCH_STARTED_CHANNEL}", "${INNINGS_CHANGED_CHANNEL}", "${MATCH_COMPLETED_CHANNEL}", "${INNINGS_SUMMARY_CHANNEL}", "${PREDICTION_LOCKED_CHANNEL}", "${PREDICTION_EVALUATED_CHANNEL}", "${LEADERBOARD_UPDATED_CHANNEL}", "${CHAT_NEW_CHANNEL}", and "${COMMENTARY_CHANNEL}".`
  );
}

// Close Socket.IO cleanly during shutdown.
function closeSocket() {
  if (io) {
    io.close();
    io = null;
    console.log("Socket.IO closed.");
  }
}

export {
  DELIVERY_CHANNEL,
  SCORE_CHANNEL,
  MATCH_STARTED_CHANNEL,
  INNINGS_CHANGED_CHANNEL,
  MATCH_COMPLETED_CHANNEL,
  INNINGS_SUMMARY_CHANNEL,
  PREDICTION_LOCKED_CHANNEL,
  PREDICTION_EVALUATED_CHANNEL,
  LEADERBOARD_UPDATED_CHANNEL,
  CHAT_NEW_CHANNEL,
  COMMENTARY_CHANNEL,
  initializeSocket,
  startRedisSubscriber,
  closeSocket,
};
