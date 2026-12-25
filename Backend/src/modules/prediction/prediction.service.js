import Prediction, { PREDICTION_BUCKETS } from "./prediction.model.js";
import Ball from "../ball/ball.model.js";
import { getMatchById } from "../match/match.service.js";
import {
  calculateTotalRuns,
  calculateLegalBalls,
} from "../scoreboard/score.utils.js";

function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Convert actual over runs into one of the three buckets.
function getBucketFromRuns(runs) {
  if (runs <= 5) {
    return "0-5";
  }
  if (runs <= 10) {
    return "6-10";
  }
  return "11+";
}

// Exact bucket = 10, adjacent bucket = 3, otherwise = 0.
function calculatePredictionPoints(predictedBucket, actualRuns) {
  const actualBucket = getBucketFromRuns(actualRuns);
  const predictedIndex = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIndex = PREDICTION_BUCKETS.indexOf(actualBucket);
  const distance = Math.abs(predictedIndex - actualIndex);

  if (distance === 0) {
    return 10;
  }
  if (distance === 1) {
    return 3;
  }
  return 0;
}

// Check whether the requested innings exists inside the match.
function hasInnings(match, inningsNumber) {
  for (let i = 0; i < match.innings.length; i++) {
    if (match.innings[i].inningsNumber === inningsNumber) {
      return true;
    }
  }
  return false;
}

// Submit one prediction for an upcoming over.
async function submitPrediction({
  userId,
  matchId,
  inningsNumber,
  overNumber,
  predictedBucket,
}) {
  const match = await getMatchById(matchId);

  if (match.status === "completed") {
    throw createHttpError(
      "Cannot submit predictions for a completed match.",
      400
    );
  }

  if (!hasInnings(match, inningsNumber)) {
    throw createHttpError(
      `Innings ${inningsNumber} does not exist for match "${matchId}".`,
      400
    );
  }

  if (inningsNumber < match.currentInnings) {
    throw createHttpError(
      `Innings ${inningsNumber} has already ended.`,
      409
    );
  }

  // Ball documents store 0-based over numbers (over 0 = 1st over).
  const dbOverIndex = overNumber - 1;

  // Rule: lock predictions as soon as the first ball of that over is saved.
  const overStarted = await Ball.exists({
    matchId,
    innings: inningsNumber,
    over: dbOverIndex,
  });

  if (overStarted) {
    throw createHttpError(
      `Predictions are locked because over ${overNumber} has already started.`,
      409
    );
  }

  let prediction = null;

  try {
    prediction = await Prediction.create({
      userId,
      matchId,
      inningsNumber,
      overNumber,
      predictedBucket,
    });
  } catch (error) {
    // Unique compound index rejects duplicate prediction by same user for same over.
    if (error.code === 11000) {
      throw createHttpError(
        `You have already submitted a prediction for innings ${inningsNumber}, over ${overNumber}.`,
        409
      );
    }
    throw error;
  }

  // Race-condition safety check: if the simulator saved the first ball of this over
  // while our Prediction.create() was running, remove this late prediction.
  const startedDuringSubmit = await Ball.exists({
    matchId,
    innings: inningsNumber,
    over: dbOverIndex,
  });

  if (startedDuringSubmit) {
    await Prediction.deleteOne({ _id: prediction._id });
    throw createHttpError(
      `Predictions are locked because over ${overNumber} has already started.`,
      409
    );
  }

  return prediction;
}

// Get predictions for one specific over (exposing only user name, not private data).
async function getPredictionsForOver(matchId, inningsNumber, overNumber) {
  await getMatchById(matchId);

  const predictions = await Prediction.find({
    matchId,
    inningsNumber,
    overNumber,
  })
    .populate("userId", "name")
    .sort({ createdAt: 1 });

  const safeList = [];
  for (let i = 0; i < predictions.length; i++) {
    const item = predictions[i];
    safeList.push({
      id: item._id.toString(),
      userName: item.userId ? item.userId.name : "Unknown User",
      matchId: item.matchId,
      inningsNumber: item.inningsNumber,
      overNumber: item.overNumber,
      predictedBucket: item.predictedBucket,
      points: item.points,
      isEvaluated: item.isEvaluated,
      actualRuns: item.actualRuns,
      createdAt: item.createdAt,
    });
  }

  return safeList;
}

// Get prediction history for the logged-in user.
async function getPredictionsByUser(userId) {
  const predictions = await Prediction.find({ userId }).sort({
    createdAt: -1,
  });

  return predictions;
}

// Evaluate all unevaluated predictions for a completed over.
// Safe to call more than once: each prediction uses an atomic isEvaluated: false filter.
async function evaluateOverPredictions(matchId, inningsNumber, overNumber) {
  const dbOverIndex = overNumber - 1;

  const overBalls = await Ball.find({
    matchId,
    innings: inningsNumber,
    over: dbOverIndex,
  }).sort({ seq: 1 });

  // Do not evaluate before 6 legal balls are recorded (wides/no-balls don't count).
  const legalBallsInOver = calculateLegalBalls(overBalls);
  if (legalBallsInOver < 6) {
    return {
      completed: false,
      evaluatedCount: 0,
      actualRuns: null,
      actualBucket: null,
    };
  }

  const actualRuns = calculateTotalRuns(overBalls);
  const actualBucket = getBucketFromRuns(actualRuns);

  const pendingPredictions = await Prediction.find({
    matchId,
    inningsNumber,
    overNumber,
    isEvaluated: false,
  });

  let evaluatedCount = 0;

  for (let i = 0; i < pendingPredictions.length; i++) {
    const prediction = pendingPredictions[i];
    const points = calculatePredictionPoints(
      prediction.predictedBucket,
      actualRuns
    );

    const updated = await Prediction.findOneAndUpdate(
      { _id: prediction._id, isEvaluated: false },
      {
        $set: {
          points,
          actualRuns,
          isEvaluated: true,
        },
      },
      { new: true }
    );

    if (updated) {
      evaluatedCount = evaluatedCount + 1;
    }
  }

  return {
    completed: true,
    matchId,
    inningsNumber,
    overNumber,
    actualRuns,
    actualBucket,
    evaluatedCount,
  };
}

export {
  getBucketFromRuns,
  calculatePredictionPoints,
  submitPrediction,
  getPredictionsForOver,
  getPredictionsByUser,
  evaluateOverPredictions,
};
