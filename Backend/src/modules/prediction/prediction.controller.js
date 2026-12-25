import { z } from "zod";
import { PREDICTION_BUCKETS } from "./prediction.model.js";
import {
  submitPrediction,
  getPredictionsForOver,
  getPredictionsByUser,
} from "./prediction.service.js";

// Validate request body for submitting a prediction.
// Notice userId is NEVER accepted from req.body (it comes from req.user.id).
const submitPredictionSchema = z.object({
  matchId: z.string().trim().min(1, "matchId is required."),
  inningsNumber: z
    .number()
    .int("inningsNumber must be an integer.")
    .min(1, "inningsNumber must be at least 1."),
  overNumber: z
    .number()
    .int("overNumber must be an integer.")
    .min(1, "overNumber must be at least 1."),
  predictedBucket: z.enum(PREDICTION_BUCKETS, {
    message: 'predictedBucket must be one of: "0-5", "6-10", "11+".',
  }),
});

// POST /api/predictions
async function createPrediction(req, res) {
  try {
    const parsed = submitPredictionSchema.safeParse(req.body);
    if (!parsed.success) {
      const errors = parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));
      return res.status(400).json({
        message: "Validation failed.",
        errors,
      });
    }

    const prediction = await submitPrediction({
      userId: req.user.id,
      matchId: parsed.data.matchId,
      inningsNumber: parsed.data.inningsNumber,
      overNumber: parsed.data.overNumber,
      predictedBucket: parsed.data.predictedBucket,
    });

    return res.status(201).json({
      message: "Prediction submitted successfully.",
      prediction,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while submitting the prediction."
        : error.message;

    return res.status(statusCode).json({ message });
  }
}

// GET /api/predictions/:matchId/:inningsNumber/:overNumber
async function getOverPredictions(req, res) {
  try {
    const matchId = req.params.matchId;
    const inningsNumber = Number(req.params.inningsNumber);
    const overNumber = Number(req.params.overNumber);

    if (
      !Number.isInteger(inningsNumber) ||
      inningsNumber < 1 ||
      !Number.isInteger(overNumber) ||
      overNumber < 1
    ) {
      return res.status(400).json({
        message: "inningsNumber and overNumber must be positive integers.",
      });
    }

    const predictions = await getPredictionsForOver(
      matchId,
      inningsNumber,
      overNumber
    );

    return res.status(200).json({
      matchId,
      inningsNumber,
      overNumber,
      predictions,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while fetching predictions."
        : error.message;

    return res.status(statusCode).json({ message });
  }
}

// GET /api/predictions/my
async function getMyPredictions(req, res) {
  try {
    const predictions = await getPredictionsByUser(req.user.id);
    return res.status(200).json({
      count: predictions.length,
      predictions,
    });
  } catch (_error) {
    return res.status(500).json({
      message: "Something went wrong while fetching your predictions.",
    });
  }
}

export { createPrediction, getOverPredictions, getMyPredictions };
