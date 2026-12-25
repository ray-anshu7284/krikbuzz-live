import { getMatchById } from "../match/match.service.js";
import { getCommentaryByMatch } from "./commentary.service.js";
import {
  answerMatchQuestion,
  getAskHistory,
  clearAskHistory,
} from "./askMatch.service.js";

const MAX_QUESTION_LENGTH = 500;

// POST /api/ai/ask
async function askMatch(req, res) {
  try {
    const matchId =
      req.body && typeof req.body.matchId === "string"
        ? req.body.matchId.trim()
        : "";
    const question =
      req.body && typeof req.body.question === "string"
        ? req.body.question.trim()
        : "";
    const clientHistory =
      req.body && Array.isArray(req.body.history) ? req.body.history : [];

    if (!matchId) {
      return res.status(400).json({
        success: false,
        message: "matchId is required.",
      });
    }

    if (!question) {
      return res.status(400).json({
        success: false,
        message: "question cannot be empty.",
      });
    }

    if (question.length > MAX_QUESTION_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `question cannot exceed ${MAX_QUESTION_LENGTH} characters.`,
      });
    }

    const result = await answerMatchQuestion(matchId, question, {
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
    const message =
      statusCode === 500
        ? "Something went wrong while answering your question."
        : error.message;

    return res.status(statusCode).json({
      success: false,
      message,
    });
  }
}

// GET /api/ai/ask/history/:matchId (authenticated)
async function getAskMatchHistory(req, res) {
  try {
    const matchId = req.params.matchId;
    const messages = await getAskHistory(req.user.id, matchId);
    return res.status(200).json({
      success: true,
      matchId,
      messages,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Something went wrong while loading conversation history."
          : error.message,
    });
  }
}

// DELETE /api/ai/ask/history/:matchId (authenticated)
async function deleteAskMatchHistory(req, res) {
  try {
    const matchId = req.params.matchId;
    await clearAskHistory(req.user.id, matchId);
    return res.status(200).json({
      success: true,
      message: "Conversation history cleared.",
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      message:
        statusCode === 500
          ? "Something went wrong while clearing conversation history."
          : error.message,
    });
  }
}

// GET /api/ai/commentary/:matchId
async function getMatchCommentary(req, res) {
  try {
    const matchId = req.params.matchId;
    await getMatchById(matchId);

    const commentary = await getCommentaryByMatch(matchId);

    return res.status(200).json({
      success: true,
      matchId,
      count: commentary.length,
      commentary,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while fetching commentary."
        : error.message;

    return res.status(statusCode).json({
      success: false,
      message,
    });
  }
}

export {
  askMatch,
  getAskMatchHistory,
  deleteAskMatchHistory,
  getMatchCommentary,
};
