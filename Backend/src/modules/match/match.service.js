import { randomUUID } from "node:crypto";
import Match from "./match.model.js";
import MatchHistory from "./matchHistory.model.js";

function buildSessionId(sessionNumber) {
  return `demo_${sessionNumber}_${Date.now()}`;
}

function buildCycleId(matchId, sessionNumber) {
  return `${matchId}_cycle_${sessionNumber}_${randomUUID()}`;
}

function buildFreshDemoFields(sessionNumber) {
  return {
    matchId: "demo",
    sessionNumber,
    sessionId: buildSessionId(sessionNumber),
    cycleId: buildCycleId("demo", sessionNumber),
    teamA: "India",
    teamB: "Sri Lanka",
    status: "live",
    currentInnings: 1,
    maxOvers: 5,
    target: null,
    winner: null,
    result: null,
    inningsSummaries: [],
    innings: [
      {
        inningsNumber: 1,
        battingTeam: "India",
        bowlingTeam: "Sri Lanka",
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
      },
      {
        inningsNumber: 2,
        battingTeam: "Sri Lanka",
        bowlingTeam: "India",
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
      },
    ],
  };
}

function formatCompactScore(inningsInfo) {
  if (!inningsInfo) {
    return "0/0 (0.0)";
  }
  const overs = Math.floor(inningsInfo.legalBalls / 6);
  const balls = inningsInfo.legalBalls % 6;
  return `${inningsInfo.totalRuns}/${inningsInfo.totalWickets} (${overs}.${balls})`;
}

// Create the demo match once if it does not already exist.
async function createDemoMatch() {
  const existingMatch = await Match.findOne({ matchId: "demo" });
  if (existingMatch) {
    let changed = false;
    if (!existingMatch.sessionNumber) {
      existingMatch.sessionNumber = 1;
      changed = true;
    }
    if (!existingMatch.sessionId) {
      existingMatch.sessionId = buildSessionId(existingMatch.sessionNumber);
      changed = true;
    }
    if (!existingMatch.cycleId) {
      existingMatch.cycleId = buildCycleId(
        existingMatch.matchId,
        existingMatch.sessionNumber
      );
      changed = true;
    }
    if (!existingMatch.maxOvers) {
      existingMatch.maxOvers = 5;
      changed = true;
    }
    if (changed) {
      await existingMatch.save();
    }
    return existingMatch;
  }

  try {
    const demoMatch = await Match.create(buildFreshDemoFields(1));
    console.log(
      `Demo match created (matchId: "demo", session #${demoMatch.sessionNumber}, sessionId: "${demoMatch.sessionId}").`
    );
    return demoMatch;
  } catch (error) {
    if (error.code === 11000) {
      return await Match.findOne({ matchId: "demo" });
    }
    throw error;
  }
}

// Store one compact final summary document before resetting the demo match.
async function saveDemoMatchHistory(completedMatch) {
  const sessionNumber = completedMatch.sessionNumber || 1;
  const sessionId = completedMatch.sessionId || buildSessionId(sessionNumber);

  const inn1 = completedMatch.innings.find((inn) => inn.inningsNumber === 1);
  const inn2 = completedMatch.innings.find((inn) => inn.inningsNumber === 2);

  try {
    await MatchHistory.create({
      matchId: completedMatch.matchId,
      sessionId,
      sessionNumber,
      teamA: completedMatch.teamA,
      teamB: completedMatch.teamB,
      teamAScore: formatCompactScore(inn1),
      teamBScore: formatCompactScore(inn2),
      target: completedMatch.target,
      winner: completedMatch.winner || "tie",
      result: completedMatch.result || "Match completed",
      completedAt: new Date(),
    });
    console.log(`Compact match summary saved for session #${sessionNumber}.`);
  } catch (error) {
    // Ignore duplicate history entry if already saved for this sessionId.
    if (error.code !== 11000) {
      throw error;
    }
  }
}

// Reuse and reset the SAME "demo" document in place with an incremented session number.
async function resetDemoMatchInPlace(previousMatch) {
  const nextSessionNumber = (previousMatch.sessionNumber || 1) + 1;
  const fields = buildFreshDemoFields(nextSessionNumber);

  const updatedMatch = await Match.findOneAndUpdate(
    { matchId: "demo" },
    { $set: fields },
    { returnDocument: "after", upsert: true }
  );

  console.log(
    `Demo match reset in place (session #${updatedMatch.sessionNumber}, sessionId: "${updatedMatch.sessionId}", cycleId: "${updatedMatch.cycleId}").`
  );
  return updatedMatch;
}

// Get all matches sorted with newest first.
async function getAllMatches() {
  const matches = await Match.find().sort({ createdAt: -1 });
  return matches;
}

// Get one match using our custom matchId (for example, "demo").
async function getMatchById(matchId) {
  const match = await Match.findOne({ matchId });

  if (!match) {
    const error = new Error(`Match "${matchId}" not found.`);
    error.statusCode = 404;
    throw error;
  }

  return match;
}

export {
  buildCycleId,
  createDemoMatch,
  saveDemoMatchHistory,
  resetDemoMatchInPlace,
  getAllMatches,
  getMatchById,
};
