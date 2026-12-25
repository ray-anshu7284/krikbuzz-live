import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { generateAndSaveCommentary } from "../modules/ai/commentary.service.js";
import {
  buildSummaryJobId,
  generateInningsSummary,
} from "../modules/ai/inningsSummary.service.js";
import Match from "../modules/match/match.model.js";

const COMMENTARY_QUEUE_NAME = "match-commentary";

let queueConnection = null;
let workerConnection = null;
let commentaryQueue = null;
let commentaryWorker = null;

// BullMQ requires maxRetriesPerRequest: null on its Redis connections.
function createBullRedisConnection(label) {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    return null;
  }

  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    connectTimeout: 10000,
  });

  client.on("error", (error) => {
    console.error(`BullMQ Redis (${label}) error:`, error.message);
  });

  return client;
}

// Initialize the BullMQ queue and background worker for AI commentary.
function startCommentaryWorker() {
  if (commentaryWorker) {
    return;
  }

  queueConnection = createBullRedisConnection("commentary-queue");
  workerConnection = createBullRedisConnection("commentary-worker");

  if (!queueConnection || !workerConnection) {
    console.error(
      "REDIS_URL is missing. Commentary background worker was not started."
    );
    return;
  }

  commentaryQueue = new Queue(COMMENTARY_QUEUE_NAME, {
    connection: queueConnection,
  });

  commentaryWorker = new Worker(
    COMMENTARY_QUEUE_NAME,
    async (job) => {
      // Handle G2 AI innings summary jobs on the same worker (no extra Redis connections).
      if (job.name === "generate-innings-summary") {
        if (job.data && job.data.cycleId) {
          const activeMatch = await Match.findOne({ matchId: job.data.matchId });
          if (!activeMatch || activeMatch.cycleId !== job.data.cycleId) {
            console.log(
              `Skipping stale innings summary job for Inn ${job.data.inningsNumber} (old cycle ${job.data.cycleId}).`
            );
            return;
          }
        }
        await generateInningsSummary(job.data);
        return;
      }

      // Skip stale commentary jobs queued during a previous demo match session.
      if (job.data && job.data.sessionId) {
        const activeMatch = await Match.findOne({ matchId: job.data.matchId });
        if (!activeMatch || activeMatch.sessionId !== job.data.sessionId) {
          console.log(
            `Skipping stale commentary job for Ball #${job.data.seq} (old session ${job.data.sessionId}).`
          );
          return;
        }
      }
      await generateAndSaveCommentary(job.data);
    },
    {
      connection: workerConnection,
      concurrency: 1,
    }
  );

  commentaryWorker.on("failed", (job, error) => {
    const label =
      job && job.name === "generate-innings-summary"
        ? `Innings ${job.data ? job.data.inningsNumber : "?"} summary`
        : `Ball #${job && job.data ? job.data.seq : "?"}`;
    console.error(`Background AI job failed for ${label}:`, error.message);
  });

  console.log("Commentary background worker started (BullMQ).");
}

// Add a commentary job to the background queue without blocking the simulator.
async function enqueueCommentaryJob(ballPayload) {
  if (!commentaryQueue) {
    return false;
  }

  // Include sessionId so restarted demo matches never collide in BullMQ.
  const sessionPart = ballPayload.sessionId ? `${ballPayload.sessionId}-` : "";
  const jobId = `commentary-${ballPayload.matchId}-${sessionPart}${ballPayload.innings}-${ballPayload.seq}`;

  try {
    await commentaryQueue.add("generate-commentary", ballPayload, {
      jobId,
      // Retries for temporary Gemini errors are handled inside ai.service.js
      // (with cooldown + fallback), so we keep BullMQ attempts at 1 to save quota.
      attempts: 1,
      removeOnComplete: 50,
      removeOnFail: 50,
    });
    return true;
  } catch (error) {
    console.error(
      `Could not enqueue commentary job for Ball #${ballPayload.seq}:`,
      error.message
    );
    return false;
  }
}

// Add an innings summary job to BullMQ with a deterministic jobId per cycle + innings
// so duplicate jobs for the same cycle and innings are prevented automatically.
async function enqueueInningsSummaryJob(summaryPayload) {
  if (!commentaryQueue || !summaryPayload || !summaryPayload.cycleId) {
    return false;
  }

  const jobId = buildSummaryJobId(
    summaryPayload.matchId,
    summaryPayload.cycleId,
    summaryPayload.inningsNumber
  );

  try {
    await commentaryQueue.add("generate-innings-summary", summaryPayload, {
      jobId,
      // Retries and fallback are handled inside ai.service.js / inningsSummary.service.js.
      attempts: 1,
      removeOnComplete: { count: 100, age: 3600 },
      removeOnFail: { count: 100, age: 3600 },
    });
    return true;
  } catch (error) {
    console.error(
      `Could not enqueue innings ${summaryPayload.inningsNumber} summary job:`,
      error.message
    );
    return false;
  }
}

// Stop the BullMQ worker, queue, and connections cleanly during shutdown.
async function stopCommentaryWorker() {
  if (commentaryWorker) {
    await commentaryWorker.close();
    commentaryWorker = null;
  }
  if (commentaryQueue) {
    await commentaryQueue.close();
    commentaryQueue = null;
  }
  if (workerConnection && workerConnection.status !== "end") {
    await workerConnection.quit();
    workerConnection = null;
  }
  if (queueConnection && queueConnection.status !== "end") {
    await queueConnection.quit();
    queueConnection = null;
  }
  console.log("Commentary background worker stopped.");
}

export {
  startCommentaryWorker,
  enqueueCommentaryJob,
  enqueueInningsSummaryJob,
  stopCommentaryWorker,
};
