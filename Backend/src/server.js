import http from "node:http";
import mongoose from "mongoose";
import env from "./config/env.js";
import connectDB from "./config/db.js";
import { connectRedis, closeRedisConnections } from "./config/redis.js";
import { createDemoMatch } from "./modules/match/match.service.js";
import {
  initializeSocket,
  startRedisSubscriber,
  closeSocket,
} from "./socket/socket.server.js";
import {
  initializeRawWebSocket,
  closeRawWebSocket,
} from "./socket/ws.server.js";
import {
  startSimulator,
  stopSimulator,
} from "./workers/simulator.worker.js";
import {
  startCommentaryWorker,
  stopCommentaryWorker,
} from "./workers/commentary.worker.js";
import app from "./app.js";

const server = http.createServer(app);

// Handle HTTP server errors (for example, when port 5000 is already in use).
server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${env.port} is already in use.`);
  } else {
    console.error("Server failed to start:", error.message);
  }
  process.exit(1);
});

// Stop simulator, Socket.IO, HTTP server, MongoDB, and Redis cleanly on shutdown.
async function shutdown(signal) {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  stopSimulator();
  closeRawWebSocket();
  closeSocket();

  server.close(async () => {
    try {
      await stopCommentaryWorker();
      await mongoose.connection.close();
      await closeRedisConnections();
      console.log("Shutdown complete.");
      process.exit(0);
    } catch (error) {
      console.error("Error during shutdown:", error.message);
      process.exit(1);
    }
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
  const message = reason instanceof Error ? reason.message : String(reason);
  console.error("Unhandled promise rejection:", message);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error.message);
});

// Startup sequence:
// 1. Load environment variables (done via ./config/env.js)
// 2. Connect to MongoDB Atlas
// 3. Connect to Redis and verify with PING
// 4. Initialize Socket.IO on the existing HTTP server
// 5. Start the Redis Pub/Sub subscriber
// 6. Start the HTTP server
// 7. Find or create the demo match and start the cricket simulator
async function startServer() {
  try {
    await connectDB();
    await connectRedis();

    initializeSocket(server);
    initializeRawWebSocket(server);
    await startRedisSubscriber();
    startCommentaryWorker();

    server.listen(env.port, async () => {
      console.log(
        `Krikbuzz Live server is running on http://localhost:${env.port}`
      );

      try {
        await createDemoMatch();
        await startSimulator();
      } catch (error) {
        console.error("Failed to start simulator:", error.message);
      }
    });
  } catch (error) {
    console.error("Startup failed. Server was not started:", error.message);
    process.exit(1);
  }
}

startServer();
