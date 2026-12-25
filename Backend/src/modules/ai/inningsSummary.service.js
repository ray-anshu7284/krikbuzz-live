import Ball from "../ball/ball.model.js";
import Match from "../match/match.model.js";
import InningsSummary from "./inningsSummary.model.js";
import { generateText, isGeminiAvailable } from "./ai.service.js";
import {
  calculateTotalRuns,
  calculateTotalWickets,
  calculateLegalBalls,
  calculateOvers,
} from "../scoreboard/score.utils.js";
import { publishEvent } from "../../config/redis.js";

const INNINGS_SUMMARY_CHANNEL = "match:innings_summary";

// Deterministic BullMQ job ID so duplicate jobs for the same cycle + innings are blocked.
function buildSummaryJobId(matchId, cycleId, inningsNumber) {
  return `summary-${matchId}-${cycleId}-${inningsNumber}`;
}

// Gather verified innings stats directly from MongoDB ball records.
function buildInningsStats(balls, battingTeam, bowlingTeam, inningsNumber) {
  const batterRuns = {};
  const bowlerWickets = {};
  let fours = 0;
  let sixes = 0;
  let extras = 0;

  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!batterRuns[b.batter]) {
      batterRuns[b.batter] = 0;
    }
    batterRuns[b.batter] += b.batRuns || 0;

    if (b.wicket === true) {
      bowlerWickets[b.bowler] = (bowlerWickets[b.bowler] || 0) + 1;
    }
    if (b.batRuns === 4) fours += 1;
    if (b.batRuns === 6) sixes += 1;
    extras += b.extras || 0;
  }

  let topBatter = null;
  let topRuns = -1;
  for (const name of Object.keys(batterRuns)) {
    if (batterRuns[name] > topRuns) {
      topRuns = batterRuns[name];
      topBatter = name;
    }
  }

  let topBowler = null;
  let topWickets = 0;
  for (const name of Object.keys(bowlerWickets)) {
    if (bowlerWickets[name] > topWickets) {
      topWickets = bowlerWickets[name];
      topBowler = name;
    }
  }

  const totalRuns = calculateTotalRuns(balls);
  const totalWickets = calculateTotalWickets(balls);
  const legalBalls = calculateLegalBalls(balls);

  return {
    inningsNumber,
    battingTeam,
    bowlingTeam,
    totalRuns,
    totalWickets,
    overs: calculateOvers(legalBalls),
    fours,
    sixes,
    extras,
    topBatter: topBatter ? { name: topBatter, runs: topRuns } : null,
    topBowler: topBowler ? { name: topBowler, wickets: topWickets } : null,
  };
}

// Always returns exactly 3 verified highlights without calling Gemini.
function buildFallbackHighlights(stats) {
  const h1 = `${stats.battingTeam} finished on ${stats.totalRuns}/${stats.totalWickets} in ${stats.overs} overs.`;
  const h2 = stats.topBatter
    ? `${stats.topBatter.name} led the batting with ${stats.topBatter.runs} run(s) (${stats.fours} fours, ${stats.sixes} sixes overall).`
    : `Boundary count for the innings: ${stats.fours} fours and ${stats.sixes} sixes.`;
  const h3 = stats.topBowler
    ? `${stats.topBowler.name} stood out with the ball, taking ${stats.topBowler.wickets} wicket(s).`
    : `${stats.bowlingTeam} conceded ${stats.extras} extra run(s) during the innings.`;
  return [h1, h2, h3];
}

// Fetch summaries belonging to the currently active cycle from the dedicated collection.
async function getInningsSummariesByCycle(matchId, cycleId) {
  if (!cycleId) {
    return [];
  }
  const docs = await InningsSummary.find({ matchId, cycleId })
    .sort({ inningsNumber: 1 })
    .lean();
  return docs;
}

// Verify cycleId against the active Match document and persist ONLY via updateOne + upsert.
// The filter { matchId, inningsNumber, cycleId: { $ne: cycleId } } combined with the unique
// index on { matchId, inningsNumber } guarantees:
// - At most ONE document per (matchId, inningsNumber) forever.
// - No duplicate overwrite within the same cycle (E11000 caught cleanly).
// - Older delayed AI responses cannot overwrite a newer cycle's summary.
async function saveSummaryIfCurrentCycle(summaryPayload, deps = {}) {
  const MatchModel = deps.MatchModel || Match;
  const SummaryModel = deps.SummaryModel || InningsSummary;

  const { matchId, inningsNumber, cycleId } = summaryPayload;
  if (!matchId || !inningsNumber || !cycleId) {
    return { saved: false, reason: "invalid_payload" };
  }

  const activeMatch = await MatchModel.findOne({ matchId });
  if (!activeMatch || activeMatch.cycleId !== cycleId) {
    return { saved: false, reason: "stale_cycle" };
  }

  try {
    await SummaryModel.updateOne(
      {
        matchId,
        inningsNumber,
        cycleId: { $ne: cycleId },
      },
      {
        $set: {
          matchId,
          inningsNumber,
          cycleId,
          battingTeam: summaryPayload.battingTeam,
          bowlingTeam: summaryPayload.bowlingTeam,
          highlights: summaryPayload.highlights,
          source: summaryPayload.source,
          stats: summaryPayload.stats,
          generatedAt: summaryPayload.generatedAt,
        },
      },
      { upsert: true }
    );

    return { saved: true, sessionId: activeMatch.sessionId || null };
  } catch (error) {
    if (error.code === 11000) {
      return { saved: false, reason: "already_generated" };
    }
    throw error;
  }
}

// Generate, persist in the dedicated InningsSummary collection, and broadcast a 3-highlight summary.
// Always runs asynchronously so it never blocks the next innings or match restart.
async function generateInningsSummary(input) {
  const {
    matchId,
    sessionId,
    cycleId,
    inningsNumber,
    battingTeam,
    bowlingTeam,
  } = input;

  if (!cycleId) {
    console.warn(
      `Skipping innings ${inningsNumber} summary for "${matchId}": missing cycleId.`
    );
    return null;
  }

  // Verify cycle is still active and summary was not already generated BEFORE calling Gemini.
  const activeMatch = await Match.findOne({ matchId });
  if (!activeMatch || activeMatch.cycleId !== cycleId) {
    console.log(
      `Skipping stale innings ${inningsNumber} summary job for "${matchId}" (cycle ${cycleId}).`
    );
    return null;
  }

  const existing = await InningsSummary.findOne({
    matchId,
    inningsNumber,
    cycleId,
  });
  if (existing) {
    console.log(
      `Innings ${inningsNumber} summary already exists for "${matchId}" cycle ${cycleId}.`
    );
    return existing.toObject();
  }

  const ballFilter = { matchId, innings: inningsNumber };
  if (sessionId) {
    ballFilter.sessionId = sessionId;
  }

  const balls = await Ball.find(ballFilter).sort({ seq: 1 });
  const stats = buildInningsStats(
    balls,
    battingTeam,
    bowlingTeam,
    inningsNumber
  );

  let highlights = buildFallbackHighlights(stats);
  let source = "fallback";

  if (isGeminiAvailable()) {
    try {
      const prompt = [
        "You are a cricket analyst for Krikbuzz Live.",
        "Return ONLY a JSON array of EXACTLY 3 short highlight strings summarizing this innings.",
        "Use ONLY the verified JSON data below. Never invent player names or numbers.",
        `Innings data: ${JSON.stringify(stats)}`,
      ].join("\n");

      const raw = await generateText(prompt);
      const cleaned = raw.replace(/```json|```/gi, "").trim();
      const parsed = JSON.parse(cleaned);

      if (
        Array.isArray(parsed) &&
        parsed.length === 3 &&
        parsed.every((line) => typeof line === "string" && line.trim().length > 0)
      ) {
        highlights = parsed.map((line) => line.trim());
        source = "gemini";
      }
    } catch (_error) {
      // Keep verified fallback highlights.
    }
  }

  const summaryPayload = {
    matchId,
    inningsNumber,
    cycleId,
    battingTeam,
    bowlingTeam,
    highlights,
    source,
    stats: {
      totalRuns: stats.totalRuns,
      totalWickets: stats.totalWickets,
      overs: stats.overs,
      fours: stats.fours,
      sixes: stats.sixes,
      extras: stats.extras,
      topBatter: stats.topBatter || { name: null, runs: 0 },
      topBowler: stats.topBowler || { name: null, wickets: 0 },
    },
    generatedAt: new Date(),
  };

  // Re-verify cycleId right after the AI call so a delayed old response never overwrites a newer cycle.
  const saveResult = await saveSummaryIfCurrentCycle(summaryPayload);

  if (!saveResult.saved) {
    console.log(
      `Did not save innings ${inningsNumber} summary for "${matchId}" cycle ${cycleId} (${saveResult.reason}).`
    );
    return null;
  }

  await publishEvent(INNINGS_SUMMARY_CHANNEL, {
    ...summaryPayload,
    sessionId: saveResult.sessionId,
  });

  console.log(
    `Innings ${inningsNumber} summary (${source}) upserted for "${matchId}" (cycle ${cycleId}).`
  );
  return summaryPayload;
}

export {
  INNINGS_SUMMARY_CHANNEL,
  buildSummaryJobId,
  buildInningsStats,
  buildFallbackHighlights,
  getInningsSummariesByCycle,
  saveSummaryIfCurrentCycle,
  generateInningsSummary,
};
