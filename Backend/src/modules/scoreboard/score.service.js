import Ball from "../ball/ball.model.js";
import { getMatchById } from "../match/match.service.js";
import {
  calculateTotalRuns,
  calculateTotalWickets,
  calculateLegalBalls,
  calculateOvers,
  calculateRunRate,
} from "./score.utils.js";

// Build the scoreboard for a match and innings directly from saved balls.
async function getScoreboard(matchId, inningsNumber) {
  const match = await getMatchById(matchId);

  let targetInnings = match.currentInnings;
  if (inningsNumber !== undefined && inningsNumber !== "") {
    targetInnings = Number(inningsNumber);
  }

  if (!Number.isInteger(targetInnings) || targetInnings < 1) {
    const error = new Error("Innings number must be a positive integer.");
    error.statusCode = 400;
    throw error;
  }

  const balls = await Ball.find({ matchId, innings: targetInnings }).sort({
    seq: 1,
  });

  const runs = calculateTotalRuns(balls);
  const wickets = calculateTotalWickets(balls);
  const legalBalls = calculateLegalBalls(balls);
  const overs = calculateOvers(legalBalls);
  const runRate = calculateRunRate(runs, legalBalls);

  return {
    matchId,
    innings: targetInnings,
    runs,
    wickets,
    overs,
    legalBalls,
    runRate,
  };
}

export { getScoreboard };
