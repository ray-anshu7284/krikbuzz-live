import { getAllMatches, getMatchById } from "./match.service.js";
import { getScoreboard } from "../scoreboard/score.service.js";
import { getInningsSummariesByCycle } from "../ai/inningsSummary.service.js";

// GET /api/matches
async function getMatches(_req, res) {
  try {
    const matches = await getAllMatches();
    return res.status(200).json({ matches });
  } catch (_error) {
    return res.status(500).json({
      message: "Something went wrong while fetching matches.",
    });
  }
}

// GET /api/matches/:matchId
async function getMatchDetails(req, res) {
  try {
    const matchDoc = await getMatchById(req.params.matchId);
    const match = matchDoc.toObject();
    match.inningsSummaries = await getInningsSummariesByCycle(
      match.matchId,
      match.cycleId
    );
    return res.status(200).json({ match });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while fetching match details."
        : error.message;

    return res.status(statusCode).json({ message });
  }
}

// GET /api/matches/:matchId/score?innings=1
async function getMatchScore(req, res) {
  try {
    const inningsQuery = req.query.innings;
    const scoreboard = await getScoreboard(req.params.matchId, inningsQuery);
    return res.status(200).json(scoreboard);
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while calculating the scoreboard."
        : error.message;

    return res.status(statusCode).json({ message });
  }
}

export { getMatches, getMatchDetails, getMatchScore };
