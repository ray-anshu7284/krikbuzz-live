import {
  createDemoMatch,
  saveDemoMatchHistory,
  resetDemoMatchInPlace,
} from "../modules/match/match.service.js";
import Ball from "../modules/ball/ball.model.js";
import { saveDelivery, getBallsByMatch } from "../modules/ball/ball.service.js";
import Commentary from "../modules/ai/commentary.model.js";
import Prediction from "../modules/prediction/prediction.model.js";
import { getScoreboard } from "../modules/scoreboard/score.service.js";
import { calculateTotalRuns } from "../modules/scoreboard/score.utils.js";
import { evaluateOverPredictions } from "../modules/prediction/prediction.service.js";
import { getMatchLeaderboard } from "../modules/leaderboard/leaderboard.service.js";
import { redis, publishEvent } from "../config/redis.js";
import { formatDelivery } from "../socket/replay.service.js";
import {
  DELIVERY_CHANNEL,
  SCORE_CHANNEL,
  MATCH_STARTED_CHANNEL,
  INNINGS_CHANGED_CHANNEL,
  MATCH_COMPLETED_CHANNEL,
  PREDICTION_LOCKED_CHANNEL,
  PREDICTION_EVALUATED_CHANNEL,
  LEADERBOARD_UPDATED_CHANNEL,
} from "../socket/socket.server.js";
import { getNextDelivery } from "./delivery.generator.js";
import {
  enqueueCommentaryJob,
  enqueueInningsSummaryJob,
} from "./commentary.worker.js";
import { generateAndSaveCommentary } from "../modules/ai/commentary.service.js";
import { generateInningsSummary } from "../modules/ai/inningsSummary.service.js";
import {
  MAX_OVERS,
  createInningsState,
  getCurrentBatterInfo,
  getCurrentBowlerInfo,
  applyDeliveryToState,
  isInningsComplete,
  calculateMatchResult,
  rebuildInningsState,
} from "./innings.manager.js";

const DEMO_MATCH_ID = "demo";
const DELIVERY_INTERVAL_MS = 3000;
const RESTART_DELAY_MS = 10000;
const SIMULATOR_LOCK_KEY = "simulator:lock:demo";
const SIMULATOR_LOCK_TTL_SECONDS = 30;
const INSTANCE_ID = `sim_${process.pid}_${Date.now()}`;

// Internal tracker so only one simulator loop ever runs in this process.
let isRunning = false;
let stopRequested = false;
let sleepTimerId = null;
let sleepResolve = null;
let holdsRedisLock = false;

function sleep(ms) {
  return new Promise((resolve) => {
    sleepResolve = resolve;
    sleepTimerId = setTimeout(() => {
      sleepTimerId = null;
      sleepResolve = null;
      resolve();
    }, ms);
  });
}

// Acquire a Redis lock so multiple backend instances don't run the same demo simulator.
async function acquireSimulatorLock() {
  if (!redis || redis.status !== "ready") {
    return "no-redis";
  }

  try {
    const result = await redis.set(
      SIMULATOR_LOCK_KEY,
      INSTANCE_ID,
      "EX",
      SIMULATOR_LOCK_TTL_SECONDS,
      "NX"
    );
    if (result === "OK") {
      holdsRedisLock = true;
      return "acquired";
    }
    return "busy";
  } catch (_error) {
    return "no-redis";
  }
}

async function refreshSimulatorLock() {
  if (!holdsRedisLock || !redis || redis.status !== "ready") {
    return;
  }

  try {
    const owner = await redis.get(SIMULATOR_LOCK_KEY);
    if (owner === INSTANCE_ID) {
      await redis.expire(SIMULATOR_LOCK_KEY, SIMULATOR_LOCK_TTL_SECONDS);
    }
  } catch (_error) {
    // Ignore transient lock-refresh errors.
  }
}

async function releaseSimulatorLock() {
  if (!holdsRedisLock) {
    return;
  }

  holdsRedisLock = false;
  if (!redis || redis.status !== "ready") {
    return;
  }

  try {
    const owner = await redis.get(SIMULATOR_LOCK_KEY);
    if (owner === INSTANCE_ID) {
      await redis.del(SIMULATOR_LOCK_KEY);
    }
  } catch (_error) {
    // Lock expires automatically via TTL.
  }
}

// Remove only cached commentary keys belonging to the previous demo session.
async function clearSessionCommentaryCache(oldSessionId) {
  if (!oldSessionId || !redis || redis.status !== "ready") {
    return;
  }

  const pattern = `commentary:${DEMO_MATCH_ID}:${oldSessionId}:*`;
  try {
    let cursor = "0";
    do {
      const [nextCursor, keys] = await redis.scan(
        cursor,
        "MATCH",
        pattern,
        "COUNT",
        100
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== "0");
  } catch (error) {
    console.warn("Could not clear old commentary cache keys:", error.message);
  }
}

function getOverAndDelivery(legalBallsBefore, isLegal) {
  const over = Math.floor(legalBallsBefore / 6);
  const delivery = isLegal ? (legalBallsBefore % 6) + 1 : legalBallsBefore % 6;
  return { over, delivery };
}

function findInningsEntry(match, inningsNumber) {
  for (let i = 0; i < match.innings.length; i++) {
    if (match.innings[i].inningsNumber === inningsNumber) {
      return match.innings[i];
    }
  }
  return null;
}

async function syncMatchInnings(match, state) {
  const entry = findInningsEntry(match, state.inningsNumber);
  if (entry) {
    entry.totalRuns = state.totalRuns;
    entry.totalWickets = state.totalWickets;
    entry.legalBalls = state.legalBalls;
  }
  match.currentInnings = state.inningsNumber;
  await match.save();
}

// Save compact final summary, delete ONLY previous "demo" balls/commentary/predictions,
// clear old session Redis cache keys, and reset the SAME "demo" document in MongoDB.
// NEVER deletes users, chat history, or any non-"demo" match records.
async function resetDemoSession(completedMatch) {
  if (completedMatch.matchId !== "demo") {
    throw new Error("Refusing to reset a non-demo match.");
  }

  const oldSessionId = completedMatch.sessionId;

  // 1. Save compact final result summary first.
  await saveDemoMatchHistory(completedMatch);

  // 2. Delete ONLY previous demo session records (never users or chat).
  await Ball.deleteMany({ matchId: "demo" });
  await Commentary.deleteMany({ matchId: "demo" });
  await Prediction.deleteMany({ matchId: "demo" });

  // 3. Clear old session commentary cache keys from Redis.
  await clearSessionCommentaryCache(oldSessionId);

  // 4. Reset the SAME demo match document with a new sessionId & sessionNumber.
  const freshMatch = await resetDemoMatchInPlace(completedMatch);

  await publishEvent(MATCH_STARTED_CHANNEL, {
    matchId: freshMatch.matchId,
    sessionId: freshMatch.sessionId,
    sessionNumber: freshMatch.sessionNumber,
    cycleId: freshMatch.cycleId,
    teamA: freshMatch.teamA,
    teamB: freshMatch.teamB,
    status: freshMatch.status,
    currentInnings: freshMatch.currentInnings,
    maxOvers: freshMatch.maxOvers,
    target: freshMatch.target,
    winner: null,
    result: null,
    innings: freshMatch.innings,
  });

  await publishEvent(SCORE_CHANNEL, {
    matchId: DEMO_MATCH_ID,
    innings: 1,
    runs: 0,
    wickets: 0,
    overs: "0.0",
    legalBalls: 0,
    runRate: 0,
    target: null,
  });

  return freshMatch;
}

async function finishCurrentMatch(match) {
  const inn1 = findInningsEntry(match, 1);
  const inn2 = findInningsEntry(match, 2);
  const outcome = calculateMatchResult(inn1, inn2);

  match.status = "completed";
  match.winner = outcome.winner;
  match.result = outcome.result;
  await match.save();

  await publishEvent(MATCH_COMPLETED_CHANNEL, {
    matchId: DEMO_MATCH_ID,
    sessionId: match.sessionId,
    sessionNumber: match.sessionNumber,
    cycleId: match.cycleId,
    status: "completed",
    target: match.target,
    winner: match.winner,
    result: match.result,
    innings: match.innings,
  });

  console.log(
    `Demo match session #${match.sessionNumber} completed! Result: ${match.result}. Waiting ${RESTART_DELAY_MS / 1000}s before reset...`
  );
}

// Start the continuous 5-over demo match simulator (3s/ball, 10s reset on SAME doc).
async function startSimulator() {
  if (isRunning) {
    console.log("Simulator is already running.");
    return { status: "already_running" };
  }

  isRunning = true;
  stopRequested = false;

  const lockStatus = await acquireSimulatorLock();
  if (lockStatus === "busy") {
    console.log(
      "Another backend instance already holds the demo simulator lock."
    );
    isRunning = false;
    return { status: "locked" };
  }

  let match = null;
  let state = null;
  let deliveryStep = 0;
  const summaryQueuedForInnings = new Set();

  async function loadOrPrepareState() {
    match = await createDemoMatch();

    if (match.status === "completed") {
      console.log(
        `Demo match session #${match.sessionNumber || 1} is completed (${match.result || "saved"}). Waiting ${RESTART_DELAY_MS / 1000}s before resetting...`
      );
      await sleep(RESTART_DELAY_MS);
      if (stopRequested) {
        return false;
      }
      match = await resetDemoSession(match);
    }

    const currentInningsInfo = findInningsEntry(match, match.currentInnings);
    const existingBalls = await getBallsByMatch(
      DEMO_MATCH_ID,
      match.currentInnings
    );

    state = rebuildInningsState(currentInningsInfo, existingBalls);
    deliveryStep = existingBalls.length;

    const activeTarget = state.inningsNumber === 2 ? match.target : null;
    if (isInningsComplete(state, activeTarget)) {
      if (state.inningsNumber === 1) {
        const target = state.totalRuns + 1;
        match.target = target;
        const nextInningsInfo = findInningsEntry(match, 2);
        state = createInningsState(
          2,
          nextInningsInfo.battingTeam,
          nextInningsInfo.bowlingTeam
        );
        deliveryStep = 0;
        await syncMatchInnings(match, state);
      } else {
        await finishCurrentMatch(match);
        await sleep(RESTART_DELAY_MS);
        if (stopRequested) {
          return false;
        }
        match = await resetDemoSession(match);
        const inn1 = findInningsEntry(match, 1);
        state = createInningsState(1, inn1.battingTeam, inn1.bowlingTeam);
        deliveryStep = 0;
        summaryQueuedForInnings.clear();
      }
    }

    console.log(
      `Simulator active for "${DEMO_MATCH_ID}" (session #${match.sessionNumber}, id: ${match.sessionId}, cycleId: ${match.cycleId}, max ${MAX_OVERS} overs, innings ${state.inningsNumber}, resuming from ${deliveryStep} balls).`
    );
    return true;
  }

  async function generateNextDelivery() {
    const batterInfo = getCurrentBatterInfo(state);
    const bowlerInfo = getCurrentBowlerInfo(state);
    const nextBall = getNextDelivery(deliveryStep);
    const position = getOverAndDelivery(state.legalBalls, nextBall.legal);

    const savedBall = await saveDelivery({
      matchId: DEMO_MATCH_ID,
      sessionId: match.sessionId,
      innings: state.inningsNumber,
      over: position.over,
      delivery: position.delivery,
      batterId: batterInfo ? batterInfo.id : null,
      batter: batterInfo ? batterInfo.name : "Batter",
      bowlerId: bowlerInfo ? bowlerInfo.id : null,
      bowler: bowlerInfo ? bowlerInfo.name : "Bowler",
      batRuns: nextBall.batRuns,
      extras: nextBall.extras,
      extraType: nextBall.extraType,
      totalRuns: nextBall.totalRuns,
      legal: nextBall.legal,
      wicket: nextBall.wicket,
      wicketType: nextBall.wicketType,
    });

    applyDeliveryToState(state, nextBall);
    deliveryStep = deliveryStep + 1;

    await syncMatchInnings(match, state);

    const deliveryPayload = formatDelivery(savedBall);
    const scoreboard = await getScoreboard(DEMO_MATCH_ID, savedBall.innings);
    scoreboard.target = match.target;
    await publishEvent(DELIVERY_CHANNEL, deliveryPayload);
    await publishEvent(SCORE_CHANNEL, scoreboard);

    const isOverComplete =
      savedBall.legal === true &&
      state.legalBalls > 0 &&
      state.legalBalls % 6 === 0;
    const currentTarget = state.inningsNumber === 2 ? match.target : null;
    const isInningsDone = isInningsComplete(state, currentTarget);

    let overRuns = null;
    if (isOverComplete) {
      const overBalls = await Ball.find({
        matchId: DEMO_MATCH_ID,
        innings: savedBall.innings,
        over: savedBall.over,
      });
      overRuns = calculateTotalRuns(overBalls);
    }

    const commentaryPayload = {
      ...deliveryPayload,
      sessionId: match.sessionId,
      battingTeam: state.battingTeam,
      currentScore: `${scoreboard.runs}/${scoreboard.wickets}`,
      overText: scoreboard.overs,
      isOverComplete,
      overRuns,
      isMaidenOver: isOverComplete && overRuns === 0,
      isBigOver: isOverComplete && overRuns >= 12,
      isInningsComplete: isInningsDone,
    };

    enqueueCommentaryJob(commentaryPayload)
      .then((queued) => {
        if (!queued) {
          generateAndSaveCommentary(commentaryPayload).catch((error) => {
            console.error(
              "Background commentary fallback failed:",
              error.message
            );
          });
        }
      })
      .catch((error) => {
        console.error("Failed to queue commentary job:", error.message);
      });

    console.log(
      `Ball #${savedBall.seq} | Inn ${savedBall.innings} | ${savedBall.over}.${savedBall.delivery} | ${savedBall.batter} vs ${savedBall.bowler} | runs: ${savedBall.totalRuns}${savedBall.extraType ? ` (${savedBall.extraType})` : ""}${savedBall.wicket ? " WICKET" : ""}`
    );

    const overNumber = savedBall.over + 1;

    const ballsInThisOver = await Ball.countDocuments({
      matchId: DEMO_MATCH_ID,
      innings: savedBall.innings,
      over: savedBall.over,
    });

    if (ballsInThisOver === 1) {
      await publishEvent(PREDICTION_LOCKED_CHANNEL, {
        matchId: DEMO_MATCH_ID,
        inningsNumber: savedBall.innings,
        overNumber,
      });
    }

    if (isOverComplete) {
      const result = await evaluateOverPredictions(
        DEMO_MATCH_ID,
        savedBall.innings,
        overNumber
      );

      if (result.completed === true && result.evaluatedCount > 0) {
        await publishEvent(PREDICTION_EVALUATED_CHANNEL, {
          matchId: DEMO_MATCH_ID,
          inningsNumber: savedBall.innings,
          overNumber,
          actualRuns: result.actualRuns,
          actualBucket: result.actualBucket,
          evaluatedCount: result.evaluatedCount,
        });

        const rows = await getMatchLeaderboard(DEMO_MATCH_ID);
        const publicLeaderboard = [];
        for (let i = 0; i < rows.length; i++) {
          publicLeaderboard.push({
            rank: rows[i].rank,
            userName: rows[i].userName,
            totalPoints: rows[i].totalPoints,
            correctPredictions: rows[i].correctPredictions,
          });
        }

        await publishEvent(LEADERBOARD_UPDATED_CHANNEL, {
          matchId: DEMO_MATCH_ID,
          leaderboard: publicLeaderboard,
        });

        console.log(
          `Evaluated ${result.evaluatedCount} prediction(s) for Inn ${savedBall.innings}, Over ${overNumber} (actual runs: ${result.actualRuns}).`
        );
      }
    }

    if (isInningsDone) {
      const finishedInnings = state.inningsNumber;
      const finishedBatting = state.battingTeam;
      const finishedBowling = state.bowlingTeam;
      const summaryKey = `${match.cycleId}:${finishedInnings}`;

      // Queue exactly ONE summary job per innings per cycle (never blocks match flow).
      if (!summaryQueuedForInnings.has(summaryKey)) {
        summaryQueuedForInnings.add(summaryKey);
        const summaryPayload = {
          matchId: DEMO_MATCH_ID,
          sessionId: match.sessionId,
          cycleId: match.cycleId,
          inningsNumber: finishedInnings,
          battingTeam: finishedBatting,
          bowlingTeam: finishedBowling,
        };

        enqueueInningsSummaryJob(summaryPayload)
          .then((queued) => {
            if (!queued) {
              generateInningsSummary(summaryPayload).catch((error) => {
                console.error(
                  "Innings summary generation failed:",
                  error.message
                );
              });
            }
          })
          .catch((error) => {
            console.error(
              "Failed to queue innings summary job:",
              error.message
            );
          });
      }

      if (state.inningsNumber === 1) {
        const target = state.totalRuns + 1;
        match.target = target;
        const nextInningsInfo = findInningsEntry(match, 2);
        state = createInningsState(
          2,
          nextInningsInfo.battingTeam,
          nextInningsInfo.bowlingTeam
        );
        deliveryStep = 0;
        await syncMatchInnings(match, state);

        console.log(
          `Innings 1 completed. Target for ${state.battingTeam}: ${target} runs.`
        );

        await publishEvent(INNINGS_CHANGED_CHANNEL, {
          matchId: DEMO_MATCH_ID,
          sessionId: match.sessionId,
          sessionNumber: match.sessionNumber,
          cycleId: match.cycleId,
          currentInnings: 2,
          battingTeam: state.battingTeam,
          bowlingTeam: state.bowlingTeam,
          target,
        });
      } else {
        await finishCurrentMatch(match);
        return true;
      }
    }

    return false;
  }

  // Ball 1 -> 3s -> Ball 2 -> ... -> Complete -> 10s -> Save Summary + Reset Same Doc -> Ball 1...
  async function runLoop() {
    try {
      const ready = await loadOrPrepareState();
      if (!ready || stopRequested) {
        return;
      }

      while (!stopRequested) {
        await refreshSimulatorLock();

        let matchCompleted = false;
        try {
          matchCompleted = await generateNextDelivery();
        } catch (error) {
          console.error("Simulator error:", error.message);
        }

        if (stopRequested) {
          break;
        }

        if (matchCompleted) {
          await sleep(RESTART_DELAY_MS);
          if (stopRequested) {
            break;
          }

          match = await resetDemoSession(match);
          const inn1 = findInningsEntry(match, 1);
          state = createInningsState(1, inn1.battingTeam, inn1.bowlingTeam);
          deliveryStep = 0;
          summaryQueuedForInnings.clear();
          continue;
        }

        await sleep(DELIVERY_INTERVAL_MS);
      }
    } catch (error) {
      console.error("Simulator loop stopped due to error:", error.message);
    } finally {
      await releaseSimulatorLock();
      isRunning = false;
      sleepTimerId = null;
      sleepResolve = null;
    }
  }

  runLoop();
  return { status: "started" };
}

function isSimulatorRunning() {
  return isRunning;
}

function stopSimulator() {
  stopRequested = true;

  if (sleepTimerId !== null) {
    clearTimeout(sleepTimerId);
    sleepTimerId = null;
  }

  if (sleepResolve !== null) {
    const resolve = sleepResolve;
    sleepResolve = null;
    resolve();
  }

  if (isRunning) {
    isRunning = false;
    console.log("Simulator stopped.");
  }
}

export {
  startSimulator,
  stopSimulator,
  isSimulatorRunning,
  resetDemoSession,
  DELIVERY_INTERVAL_MS,
  RESTART_DELAY_MS,
};
