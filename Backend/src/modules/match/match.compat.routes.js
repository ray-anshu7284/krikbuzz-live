import express from "express";
import { z } from "zod";
import {
  authenticate,
  optionalAuthenticate,
  requireAdmin,
} from "../auth/auth.middleware.js";
import { getMatchById } from "./match.service.js";
import { startSimulator } from "../../workers/simulator.worker.js";
import { PREDICTION_BUCKETS } from "../prediction/prediction.model.js";
import { submitPrediction } from "../prediction/prediction.service.js";
import { getMatchLeaderboard } from "../leaderboard/leaderboard.service.js";
import { sendChatMessage } from "../chat/chat.service.js";
import { answerMatchQuestion } from "../ai/askMatch.service.js";

const router = express.Router();

const predictionCompatSchema = z.object({
  innings: z.number().int().min(1, "innings must be at least 1."),
  over: z.number().int().min(1, "over must be at least 1."),
  bucket: z.enum(PREDICTION_BUCKETS, {
    message: 'bucket must be one of: "0-5", "6-10", "11+".',
  }),
});

// POST /api/matches/:id/predictions  ({ innings, over, bucket })
router.post("/:id/predictions", authenticate, async (req, res) => {
  try {
    const parsed = predictionCompatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: parsed.error.issues.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })),
      });
    }

    const prediction = await submitPrediction({
      userId: req.user.id,
      matchId: req.params.id,
      inningsNumber: parsed.data.innings,
      overNumber: parsed.data.over,
      predictedBucket: parsed.data.bucket,
    });

    return res.status(201).json({
      success: true,
      message: "Prediction submitted successfully.",
      prediction,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Something went wrong while submitting the prediction."
          : error.message,
    });
  }
});

// GET /api/matches/:id/leaderboard
router.get("/:id/leaderboard", async (req, res) => {
  try {
    const rows = await getMatchLeaderboard(req.params.id);
    const leaderboard = rows.map((row) => ({
      rank: row.rank,
      userName: row.userName,
      totalPoints: row.totalPoints,
      correctPredictions: row.correctPredictions,
    }));

    return res.status(200).json({
      success: true,
      leaderboard,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Something went wrong while fetching the leaderboard."
          : error.message,
    });
  }
});

// POST /api/matches/:id/chat  ({ text })
router.post("/:id/chat", authenticate, async (req, res) => {
  try {
    const text = req.body ? req.body.text : undefined;
    const saved = await sendChatMessage({
      userId: req.user.id,
      userName: req.user.name,
      matchId: req.params.id,
      message: text,
    });

    return res.status(201).json({
      success: true,
      message: "Message sent successfully.",
      data: saved,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    if (statusCode === 422) {
      return res.status(422).json({
        success: false,
        message: error.message,
        reason: error.reason || "The message violates chat community guidelines.",
      });
    }
    if (statusCode === 429 && error.retryAfter) {
      res.set("Retry-After", String(error.retryAfter));
    }
    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Something went wrong while sending the message."
          : error.message,
    });
  }
});

// POST /api/matches/:id/ask  ({ question })
router.post("/:id/ask", optionalAuthenticate, async (req, res) => {
  try {
    const question =
      req.body && typeof req.body.question === "string"
        ? req.body.question.trim()
        : "";
    const clientHistory =
      req.body && Array.isArray(req.body.history) ? req.body.history : [];

    if (!question) {
      return res.status(400).json({
        success: false,
        message: "question cannot be empty.",
      });
    }

    if (question.length > 500) {
      return res.status(400).json({
        success: false,
        message: "question cannot exceed 500 characters.",
      });
    }

    const result = await answerMatchQuestion(req.params.id, question, {
      userId: req.user ? req.user.id : null,
      clientHistory,
    });
    return res.status(200).json({
      success: true,
      question,
      resolvedQuestion: result.resolvedQuestion,
      questionType: result.questionType,
      inScope: result.inScope,
      answer: result.answer,
      data: result.data,
      verifiedFacts: result.verifiedFacts,
      unavailableNotes: result.unavailableNotes,
      aiFormatted: result.aiFormatted,
      historySaved: result.historySaved,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Something went wrong while answering your question."
          : error.message,
    });
  }
});

// POST /api/matches/:id/simulate (admin only)
// Safely starts the existing demo match simulator if it is not already running.
router.post("/:id/simulate", authenticate, requireAdmin, async (req, res) => {
  try {
    const matchId = req.params.id;
    await getMatchById(matchId);

    if (matchId !== "demo") {
      return res.status(400).json({
        success: false,
        message: 'Only the "demo" match simulator is supported.',
      });
    }

    const result = await startSimulator();

    if (result.status === "already_running") {
      return res.status(200).json({
        success: true,
        matchId,
        status: "already_running",
        message: "Simulator is already running.",
      });
    }

    if (result.status === "locked") {
      return res.status(200).json({
        success: true,
        matchId,
        status: "already_running_on_another_instance",
        message: "Simulator is already running on another backend instance.",
      });
    }

    return res.status(200).json({
      success: true,
      matchId,
      status: "started",
      message: "Simulator started.",
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Something went wrong while starting the simulator."
          : error.message,
    });
  }
});

export default router;
