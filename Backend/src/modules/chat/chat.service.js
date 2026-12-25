import Chat, { MAX_MESSAGE_LENGTH } from "./chat.model.js";
import { getMatchById } from "../match/match.service.js";
import { checkChatRateLimit } from "./rateLimit.service.js";
import { moderateMessage } from "./moderation.service.js";
import { publishEvent } from "../../config/redis.js";

const CHAT_NEW_CHANNEL = "chat:new";

function createHttpError(message, statusCode, extra = {}) {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (extra.reason) {
    error.reason = extra.reason;
  }
  if (extra.retryAfter) {
    error.retryAfter = extra.retryAfter;
  }
  return error;
}

// Validate message text before calling Redis or AI moderation.
function validateMessageText(rawMessage) {
  if (typeof rawMessage !== "string") {
    throw createHttpError("Message must be a text string.", 400);
  }

  const trimmed = rawMessage.trim();

  if (trimmed.length === 0) {
    throw createHttpError("Message cannot be empty.", 400);
  }

  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    throw createHttpError(
      `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`,
      400
    );
  }

  return trimmed;
}

// Convert a saved approved chat document into the public message format.
function formatPublicMessage(chatDoc, userName) {
  return {
    id: chatDoc._id.toString(),
    matchId: chatDoc.matchId,
    message: chatDoc.message,
    user: {
      id: chatDoc.userId.toString(),
      name: userName,
    },
    createdAt: chatDoc.createdAt,
  };
}

// Shared flow used by BOTH HTTP POST and Socket.IO chat:send:
// 1. Validate message & match
// 2. Check Redis rate limit (5 messages / 10 seconds)
// 3. Run AI moderation
// 4. Reject abusive messages (422) without broadcasting
// 5. Save approved message in MongoDB and publish chat:new to Redis
async function sendChatMessage({ userId, userName, matchId, message }) {
  const trimmedMatchId = typeof matchId === "string" ? matchId.trim() : "";
  if (!trimmedMatchId) {
    throw createHttpError("matchId is required.", 400);
  }

  const cleanMessage = validateMessageText(message);

  // Confirm the match exists in MongoDB.
  await getMatchById(trimmedMatchId);

  // Check rate limit BEFORE calling AI moderation so spam never wastes AI calls.
  const limitStatus = await checkChatRateLimit(userId);
  if (!limitStatus.allowed) {
    throw createHttpError(
      `Rate limit exceeded. Please wait ${limitStatus.retryAfter} second(s) before sending another message.`,
      429,
      { retryAfter: limitStatus.retryAfter }
    );
  }

  // Run AI moderation (fails safely with 503 if provider is unavailable).
  const moderation = await moderateMessage(cleanMessage);

  if (!moderation.approved) {
    // Store as rejected for audit only; never shown in history or broadcast.
    await Chat.create({
      userId,
      matchId: trimmedMatchId,
      message: cleanMessage,
      status: "rejected",
      moderationReason: moderation.reason,
    });

    throw createHttpError(
      "Your message was rejected by moderation.",
      422,
      { reason: "The message violates chat community guidelines." }
    );
  }

  const savedChat = await Chat.create({
    userId,
    matchId: trimmedMatchId,
    message: cleanMessage,
    status: "approved",
    moderationReason: null,
  });

  const publicMessage = formatPublicMessage(savedChat, userName);

  // Broadcast once via Redis Pub/Sub -> Socket.IO subscriber -> match room.
  await publishEvent(CHAT_NEW_CHANNEL, publicMessage);

  return publicMessage;
}

// Retrieve paginated approved messages for a match (latest messages first).
async function getMatchMessages(matchId, page = 1, limit = 20) {
  const trimmedMatchId = typeof matchId === "string" ? matchId.trim() : "";
  await getMatchById(trimmedMatchId);

  const pageNumber = Number(page);
  const limitNumber = Number(limit);

  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    throw createHttpError("page must be a positive integer.", 400);
  }

  if (!Number.isInteger(limitNumber) || limitNumber < 1 || limitNumber > 50) {
    throw createHttpError("limit must be an integer between 1 and 50.", 400);
  }

  const skip = (pageNumber - 1) * limitNumber;
  const filter = { matchId: trimmedMatchId, status: "approved" };

  const docs = await Chat.find(filter)
    .populate("userId", "name")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limitNumber);

  const total = await Chat.countDocuments(filter);

  const messages = [];
  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i];
    messages.push({
      id: doc._id.toString(),
      matchId: doc.matchId,
      message: doc.message,
      user: {
        id: doc.userId ? doc.userId._id.toString() : null,
        name: doc.userId ? doc.userId.name : "Unknown User",
      },
      createdAt: doc.createdAt,
    });
  }

  return {
    messages,
    pagination: {
      page: pageNumber,
      limit: limitNumber,
      total,
      totalPages: Math.ceil(total / limitNumber),
    },
  };
}

export { CHAT_NEW_CHANNEL, sendChatMessage, getMatchMessages };
