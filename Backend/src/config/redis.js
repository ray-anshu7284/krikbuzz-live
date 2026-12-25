import "./env.js";
import Redis from "ioredis";

const redisUrl = process.env.REDIS_URL;

// Helper to create a Redis client with the same simple settings.
function createRedisClient(name) {
  if (!redisUrl) {
    return null;
  }

  const client = new Redis(redisUrl, {
    lazyConnect: true,
    connectTimeout: 10000,
    maxRetriesPerRequest: 3,
    retryStrategy(times) {
      if (times > 3) {
        return null;
      }
      return times * 500;
    },
  });

  client.on("connect", () => {
    console.log(`Redis (${name}) connected successfully`);
  });

  client.on("error", (error) => {
    console.error(`Redis (${name}) error:`, error.message);
  });

  return client;
}

// Separate clients:
// - redis: general commands (PING, etc.)
// - redisPublisher: publishes real-time events
// - redisSubscriber: listens for events (cannot run normal commands in subscribe mode)
const redis = createRedisClient("main");
const redisPublisher = createRedisClient("publisher");
const redisSubscriber = createRedisClient("subscriber");

// Connect main Redis client and verify with PING.
async function connectRedis() {
  if (!redisUrl || !redis) {
    throw new Error("REDIS_URL is missing in your .env file.");
  }

  try {
    await redis.connect();
    const pong = await redis.ping();
    console.log(`Redis PING response: ${pong}`);
  } catch (error) {
    console.error("Redis connection failed:", error.message);
    throw error;
  }
}

// Connect publisher and subscriber clients for Redis Pub/Sub.
async function connectRedisPubSub() {
  if (!redisPublisher || !redisSubscriber) {
    throw new Error("REDIS_URL is missing in your .env file.");
  }

  if (redisPublisher.status === "wait") {
    await redisPublisher.connect();
  }
  if (redisSubscriber.status === "wait") {
    await redisSubscriber.connect();
  }
}

// Safely publish a JSON event to a Redis channel.
// Returns true if published, false if Redis is unavailable (never crashes caller).
async function publishEvent(channel, data) {
  if (!redisPublisher || redisPublisher.status !== "ready") {
    console.error(
      `Redis publisher is not ready. Could not publish to "${channel}".`
    );
    return false;
  }

  try {
    const message = JSON.stringify(data);
    await redisPublisher.publish(channel, message);
    return true;
  } catch (error) {
    console.error(`Failed to publish to "${channel}":`, error.message);
    return false;
  }
}

// Close all Redis clients cleanly during shutdown.
async function closeRedisConnections() {
  const clients = [redisSubscriber, redisPublisher, redis];

  for (let i = 0; i < clients.length; i++) {
    const client = clients[i];
    if (client && client.status !== "end") {
      try {
        await client.quit();
      } catch (_error) {
        client.disconnect();
      }
    }
  }
}

export {
  redis,
  redisPublisher,
  redisSubscriber,
  connectRedis,
  connectRedisPubSub,
  publishEvent,
  closeRedisConnections,
};
export default redis;
