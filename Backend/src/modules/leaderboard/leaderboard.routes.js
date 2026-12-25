import express from "express";
import { authenticate } from "../auth/auth.middleware.js";
import {
  getMatchLeaderboard,
  getUserLeaderboardEntry,
} from "./leaderboard.service.js";

const router = express.Router();

// Format leaderboard rows without exposing internal userId fields publicly.
function toPublicLeaderboard(rows) {
  const output = [];
  for (let i = 0; i < rows.length; i++) {
    output.push({
      rank: rows[i].rank,
      userName: rows[i].userName,
      totalPoints: rows[i].totalPoints,
      correctPredictions: rows[i].correctPredictions,
    });
  }
  return output;
}

// GET /api/leaderboard/:matchId
router.get("/:matchId", async (req, res) => {
  try {
    const rows = await getMatchLeaderboard(req.params.matchId);
    return res.status(200).json({
      success: true,
      leaderboard: toPublicLeaderboard(rows),
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while fetching the leaderboard."
        : error.message;

    return res.status(statusCode).json({ message });
  }
});

// GET /api/leaderboard/:matchId/me (protected)
router.get("/:matchId/me", authenticate, async (req, res) => {
  try {
    const entry = await getUserLeaderboardEntry(
      req.params.matchId,
      req.user.id,
      req.user.name
    );

    return res.status(200).json({
      success: true,
      entry,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while fetching your leaderboard position."
        : error.message;

    return res.status(statusCode).json({ message });
  }
});

export default router;
