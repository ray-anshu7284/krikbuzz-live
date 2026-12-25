import { sendChatMessage } from "../modules/chat/chat.service.js";
import { getRoomName } from "./match.handler.js";

function sendAck(callback, payload) {
  if (typeof callback === "function") {
    callback(payload);
  }
}

// Register real-time chat events separately from cricket match handlers.
function registerChatHandlers(socket) {
  socket.on("chat:send", async (data, callback) => {
    // Only authenticated users can send chat messages.
    if (!socket.user) {
      const errorPayload = {
        statusCode: 401,
        message: "Authentication is required to send chat messages.",
      };
      socket.emit("chat:error", errorPayload);
      return sendAck(callback, { success: false, ...errorPayload });
    }

    const matchId =
      data && typeof data.matchId === "string" ? data.matchId.trim() : "";
    const message = data ? data.message : undefined;

    if (!matchId) {
      const errorPayload = {
        statusCode: 400,
        message: "matchId is required.",
      };
      socket.emit("chat:error", errorPayload);
      return sendAck(callback, { success: false, ...errorPayload });
    }

    // Require the socket to have joined the match room first.
    const roomName = getRoomName(matchId);
    if (!socket.rooms.has(roomName)) {
      const errorPayload = {
        statusCode: 403,
        message: "Please join the match room before sending a message.",
      };
      socket.emit("chat:error", errorPayload);
      return sendAck(callback, { success: false, ...errorPayload });
    }

    try {
      // Uses the same shared service (validation, Redis rate limit, AI moderation,
      // MongoDB save, and single Redis Pub/Sub chat:new broadcast) as HTTP POST.
      const savedMessage = await sendChatMessage({
        userId: socket.user.id,
        userName: socket.user.name,
        matchId,
        message,
      });

      return sendAck(callback, {
        success: true,
        data: savedMessage,
      });
    } catch (error) {
      const statusCode = error.statusCode || 500;
      const errorPayload = {
        statusCode,
        message:
          statusCode === 500
            ? "Something went wrong while sending the message."
            : error.message,
      };

      if (statusCode === 422 && error.reason) {
        errorPayload.reason = error.reason;
      }

      socket.emit("chat:error", errorPayload);
      return sendAck(callback, { success: false, ...errorPayload });
    }
  });
}

export { registerChatHandlers };
