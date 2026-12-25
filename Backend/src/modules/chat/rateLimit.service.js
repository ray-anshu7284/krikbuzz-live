import { redis } from "../../config/redis.js";

const MAX_MESSAGES = 5;
const WINDOW_SECONDS = 10;

// Atomic Lua script so two simultaneous messages cannot bypass the limit.
// Returns: { allowed (1 or 0), currentCount, ttlSeconds }
const RATE_LIMIT_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 or redis.call("TTL", KEYS[1]) == -1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("TTL", KEYS[1])
if current > tonumber(ARGV[2]) then
  return {0, current, ttl}
end
return {1, current, ttl}
`;

// Check whether a user is allowed to send another chat message right now.
// Rule: maximum 5 messages per user in a 10-second window.
async function checkChatRateLimit(userId) {
  if (!redis || redis.status !== "ready") {
    const error = new Error(
      "Chat rate limiting service is temporarily unavailable."
    );
    error.statusCode = 503;
    throw error;
  }

  const key = `chat:ratelimit:${userId}`;

  try {
    const result = await redis.eval(
      RATE_LIMIT_SCRIPT,
      1,
      key,
      String(WINDOW_SECONDS),
      String(MAX_MESSAGES)
    );

    const allowed = result[0] === 1;
    const count = Number(result[1]);
    const retryAfter = Math.max(1, Number(result[2]));

    return {
      allowed,
      count,
      retryAfter,
    };
  } catch (error) {
    console.error("Redis rate limit error:", error.message);
    const serviceError = new Error(
      "Chat rate limiting service is temporarily unavailable."
    );
    serviceError.statusCode = 503;
    throw serviceError;
  }
}

export { MAX_MESSAGES, WINDOW_SECONDS, checkChatRateLimit };
