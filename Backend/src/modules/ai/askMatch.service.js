import Ball from "../ball/ball.model.js";
import { getMatchById } from "../match/match.service.js";
import { getScoreboard } from "../scoreboard/score.service.js";
import {
  calculateTotalRuns,
  calculateLegalBalls,
} from "../scoreboard/score.utils.js";
import AskConversation from "./askConversation.model.js";
import {
  ALLOWED_DATA_NEEDS,
  getAllKnownPlayers,
  findMatchingPlayerNames,
  getMatchSnapshot,
  computeInningsAnalytics,
  fetchInningsBalls,
  fetchAllowedStats,
} from "./matchAnalytics.service.js";
import {
  buildPlannerPrompt,
  buildConversationalAnswerPrompt,
} from "./prompt.service.js";
import { generateText, isGeminiAvailable } from "./ai.service.js";

const MAX_STORED_MESSAGES = 20;

// Kept exported for backward compatibility with existing tests and simple fallback routing.
function identifyQuestionType(question) {
  const q = question.toLowerCase().trim();

  if (
    q.includes("most runs") ||
    q.includes("top scorer") ||
    q.includes("highest scorer") ||
    q.includes("leading scorer") ||
    q.includes("highest run")
  ) {
    return "TOP_SCORER";
  }

  if (
    q.includes("last over") ||
    q.includes("previous over") ||
    q.includes("recent over")
  ) {
    return "LAST_OVER_RUNS";
  }

  if (q.includes("run rate") || q.includes("runs per over") || q.includes("rpo")) {
    return "RUN_RATE";
  }

  if (q.includes("wicket") || q.includes("how many out")) {
    return "TOTAL_WICKETS";
  }

  if (
    q.includes("currently batting") ||
    q.includes("who is batting") ||
    q.includes("current batter") ||
    q.includes("current batsman") ||
    q.includes("on strike")
  ) {
    return "CURRENT_BATTER";
  }

  if (
    q.includes("boundar") ||
    q.includes("fours") ||
    q.includes("sixes") ||
    q.includes("four") ||
    q.includes("six")
  ) {
    return "BOUNDARY_COUNT";
  }

  if (q.includes("over")) {
    return "COMPLETED_OVERS";
  }

  if (
    q.includes("total runs") ||
    q.includes("how many runs") ||
    q.includes("runs scored") ||
    q.includes("current score") ||
    q.includes("score")
  ) {
    return "TOTAL_RUNS";
  }

  return "UNSUPPORTED";
}

// --- Existing read-only helpers (kept exported for compatibility) ---

async function getTopScorer(matchId, inningsNumber) {
  const balls = await Ball.find({ matchId, innings: inningsNumber }).sort({ seq: 1 });
  if (balls.length === 0) {
    return { batter: null, runs: 0, innings: inningsNumber };
  }
  const analytics = computeInningsAnalytics(balls, { inningsNumber });
  if (!analytics.topScorer) {
    return { batter: null, runs: 0, innings: inningsNumber };
  }
  return {
    batter: analytics.topScorer.name,
    runs: analytics.topScorer.runs,
    ballsFaced: analytics.topScorer.ballsFaced,
    strikeRate: analytics.topScorer.strikeRate,
    innings: inningsNumber,
  };
}

async function getTotalRuns(matchId, inningsNumber) {
  const board = await getScoreboard(matchId, inningsNumber);
  return { innings: board.innings, totalRuns: board.runs };
}

async function getTotalWickets(matchId, inningsNumber) {
  const board = await getScoreboard(matchId, inningsNumber);
  return { innings: board.innings, totalWickets: board.wickets };
}

async function getCurrentRunRate(matchId, inningsNumber) {
  const board = await getScoreboard(matchId, inningsNumber);
  return {
    innings: board.innings,
    totalRuns: board.runs,
    legalBalls: board.legalBalls,
    runRate: board.runRate,
  };
}

async function getLastOverRuns(matchId, inningsNumber) {
  const balls = await Ball.find({ matchId, innings: inningsNumber }).sort({ seq: 1 });
  if (balls.length === 0) {
    return { innings: inningsNumber, overNumber: null, runs: 0 };
  }
  const latestOverIndex = balls[balls.length - 1].over;
  const latestOverBalls = balls.filter((b) => b.over === latestOverIndex);
  let targetOverIndex = latestOverIndex;
  let targetBalls = latestOverBalls;
  if (calculateLegalBalls(latestOverBalls) < 6 && latestOverIndex > 0) {
    targetOverIndex = latestOverIndex - 1;
    targetBalls = balls.filter((b) => b.over === targetOverIndex);
  }
  return {
    innings: inningsNumber,
    overNumber: targetOverIndex + 1,
    runs: calculateTotalRuns(targetBalls),
  };
}

async function getCurrentBatter(matchId, inningsNumber) {
  const lastBall = await Ball.findOne({ matchId, innings: inningsNumber }).sort({ seq: -1 });
  if (!lastBall) {
    return { innings: inningsNumber, batter: null };
  }
  return { innings: inningsNumber, batter: lastBall.batter };
}

async function getCompletedOvers(matchId, inningsNumber) {
  const board = await getScoreboard(matchId, inningsNumber);
  return {
    innings: board.innings,
    completedOvers: Math.floor(board.legalBalls / 6),
    overs: board.overs,
    legalBalls: board.legalBalls,
  };
}

async function getBoundaryCount(matchId, inningsNumber) {
  const balls = await Ball.find({ matchId, innings: inningsNumber });
  let fours = 0;
  let sixes = 0;
  for (let i = 0; i < balls.length; i++) {
    if (balls[i].batRuns === 4) fours += 1;
    else if (balls[i].batRuns === 6) sixes += 1;
  }
  return { innings: inningsNumber, fours, sixes, totalBoundaries: fours + sixes };
}

// --- Conversational context helpers ---

function extractLastContextFromHistory(messages, knownPlayerNames) {
  const ctx = { lastPlayers: [], lastInnings: null, lastOverNumber: null };
  if (!Array.isArray(messages)) {
    return ctx;
  }

  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.entities) {
      if (ctx.lastPlayers.length === 0 && Array.isArray(msg.entities.players) && msg.entities.players.length > 0) {
        ctx.lastPlayers = msg.entities.players;
      }
      if (ctx.lastInnings === null && typeof msg.entities.innings === "number") {
        ctx.lastInnings = msg.entities.innings;
      }
      if (ctx.lastOverNumber === null && typeof msg.entities.overNumber === "number") {
        ctx.lastOverNumber = msg.entities.overNumber;
      }
    }

    if (ctx.lastPlayers.length === 0 && typeof msg.content === "string") {
      const lower = msg.content.toLowerCase();
      for (const pName of knownPlayerNames) {
        if (lower.includes(pName.toLowerCase())) {
          ctx.lastPlayers = [pName];
          break;
        }
      }
    }

    if (ctx.lastPlayers.length > 0) {
      break;
    }
  }
  return ctx;
}

function parseJsonResponse(rawText) {
  if (!rawText || typeof rawText !== "string") {
    return null;
  }
  const cleaned = rawText
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }

  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch (_err) {
    return null;
  }
}

function normalizeClientHistory(clientHistory) {
  if (!Array.isArray(clientHistory)) {
    return [];
  }
  return clientHistory
    .slice(-10)
    .filter(
      (item) =>
        item &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string" &&
        item.content.trim().length > 0
    )
    .map((item) => ({
      role: item.role,
      content: item.content.trim().slice(0, 500),
    }));
}

async function getAskHistory(userId, matchId) {
  if (!userId) {
    return [];
  }
  const match = await getMatchById(matchId);
  const doc = await AskConversation.findOne({ userId, matchId }).lean();
  if (!doc) {
    return [];
  }
  // Ignore history from an older demo match cycle so answers stay fresh.
  if (match.cycleId && doc.cycleId && doc.cycleId !== match.cycleId) {
    return [];
  }
  return doc.messages || [];
}

async function clearAskHistory(userId, matchId) {
  if (!userId) {
    return { cleared: false };
  }
  await AskConversation.deleteOne({ userId, matchId });
  return { cleared: true };
}

async function persistConversationTurn({
  userId,
  matchId,
  cycleId,
  userMessage,
  assistantMessage,
  lastPlayers,
  lastInnings,
  lastOverNumber,
}) {
  if (!userId) {
    return false;
  }

  const existing = await AskConversation.findOne({ userId, matchId }).lean();
  const isNewCycle =
    existing && cycleId && existing.cycleId && existing.cycleId !== cycleId;

  if (isNewCycle) {
    await AskConversation.updateOne(
      { userId, matchId },
      {
        $set: {
          cycleId,
          messages: [userMessage, assistantMessage],
          lastPlayers: lastPlayers || [],
          lastInnings: lastInnings || null,
          lastOverNumber: lastOverNumber || null,
        },
      },
      { upsert: true }
    );
  } else {
    await AskConversation.updateOne(
      { userId, matchId },
      {
        $set: {
          cycleId: cycleId || null,
          ...(lastPlayers && lastPlayers.length > 0 ? { lastPlayers } : {}),
          ...(lastInnings ? { lastInnings } : {}),
          ...(lastOverNumber ? { lastOverNumber } : {}),
        },
        $push: {
          messages: {
            $each: [userMessage, assistantMessage],
            $slice: -MAX_STORED_MESSAGES,
          },
        },
      },
      { upsert: true }
    );
  }
  return true;
}

// --- Deterministic fallback planner & direct DB answers (works even when Gemini is down) ---

function isClearlyOutOfScope(question) {
  const q = question.toLowerCase();
  const nonCricketHints = [
    "weather",
    "temperature",
    "movie",
    "recipe",
    "cook",
    "capital of",
    "president",
    "stock price",
    "bitcoin",
    "crypto",
    "homework",
    "write code",
    "python script",
    "javascript function",
    "tell me a joke",
  ];
  const cricketPattern =
    /\b(runs?|wickets?|overs?|balls?|bat|batter|batsman|batting|bowl|bowler|bowling|score|scoreboard|strike rate|economy|boundar\w*|fours?|sixes?|six|partnerships?|innings|target|match|team|india|sri lanka|extras?|wides?|no-?balls?|he|him|his)\b/i;

  const hasNonCricket = nonCricketHints.some((w) => q.includes(w));
  const hasCricket = cricketPattern.test(q);
  return hasNonCricket && !hasCricket;
}

function buildFallbackPlan(question, match, knownPlayers, lastContext) {
  const q = question.toLowerCase().trim();
  const knownNames = knownPlayers.map((p) => p.name);

  if (isClearlyOutOfScope(q)) {
    return {
      inScope: false,
      intent: "OUT_OF_SCOPE",
      resolvedQuestion: question,
      dataNeeds: [],
      inningsScope: "current",
      players: [],
      overNumbers: [],
      needsExplanation: false,
    };
  }

  // Detect explicit player names from squads
  const players = [];
  for (const name of knownNames) {
    const lower = name.toLowerCase();
    const parts = lower.split(/\s+/);
    if (
      q.includes(lower) ||
      (parts.length > 1 && q.includes(parts[parts.length - 1]) && parts[parts.length - 1].length >= 4)
    ) {
      if (!players.includes(name)) players.push(name);
    }
  }

  // Resolve follow-up pronouns ("he", "him", "his", "that batter", "same player")
  const hasPronoun =
    /\b(he|him|his|that batter|that batsman|that bowler|same player|this player)\b/i.test(q);
  if (players.length === 0 && hasPronoun && lastContext?.lastPlayers?.length > 0) {
    players.push(...lastContext.lastPlayers);
  }

  // Detect innings scope
  let inningsScope = "current";
  if (q.includes("compare team") || q.includes("both innings") || q.includes("both teams")) {
    inningsScope = "both";
  } else if (
    q.includes("first innings") ||
    q.includes("1st innings") ||
    q.includes("innings 1") ||
    (match.teamA && q.includes(match.teamA.toLowerCase()) && match.currentInnings === 2)
  ) {
    inningsScope = 1;
  } else if (
    q.includes("second innings") ||
    q.includes("2nd innings") ||
    q.includes("innings 2") ||
    (match.teamB && q.includes(match.teamB.toLowerCase()) && match.currentInnings === 1)
  ) {
    inningsScope = 2;
  }

  // Detect explicit over number (e.g., "over 3")
  const overNumbers = [];
  const overMatch = q.match(/\bover\s+(\d+)\b/i);
  if (overMatch) {
    overNumbers.push(Number(overMatch[1]));
  }

  const dataNeeds = ["match_overview", "current_innings_summary"];
  let intent = identifyQuestionType(question);

  if (q.includes("partnership")) {
    dataNeeds.push("partnerships");
    intent = "PARTNERSHIPS";
  }
  if (q.includes("economy") || q.includes("bowler") || q.includes("bowling") || q.includes("conceded")) {
    dataNeeds.push("bowling_scorecard");
    if (players.length > 0) dataNeeds.push("player_bowling");
    if (intent === "UNSUPPORTED") intent = "BOWLING_STATS";
  }
  if (q.includes("strike rate") || q.includes("balls faced") || q.includes("how many balls")) {
    dataNeeds.push("batting_scorecard");
    if (players.length > 0) dataNeeds.push("player_batting");
    intent = q.includes("strike rate") ? "STRIKE_RATE" : "BALLS_FACED";
  }
  if (q.includes("required run rate") || q.includes("runs needed") || q.includes("target") || q.includes("chase")) {
    intent = "MATCH_SITUATION";
  }
  if (q.includes("extra") || q.includes("wide") || q.includes("no-ball") || q.includes("no ball")) {
    dataNeeds.push("extras");
    intent = "EXTRAS";
  }
  if (q.includes("fall of wicket") || q.includes("dismissed") || q.includes("who got out")) {
    dataNeeds.push("fall_of_wickets");
    intent = "FALL_OF_WICKETS";
  }
  if (q.includes("previous batter") || q.includes("last batter") || q.includes("current batter") || q.includes("batting")) {
    dataNeeds.push("current_and_previous_batters");
  }
  if (q.includes("compare")) {
    if (players.length >= 2) {
      dataNeeds.push("player_comparison", "player_batting", "player_bowling");
      intent = "PLAYER_COMPARISON";
    } else {
      dataNeeds.push("team_comparison");
      inningsScope = "both";
      intent = "TEAM_COMPARISON";
    }
  }
  if (q.includes("winner") || q.includes("who won") || q.includes("result")) {
    intent = "MATCH_RESULT";
  }
  if (q.includes("last over") || q.includes("previous over") || q.includes("recent over")) {
    dataNeeds.push("last_over");
    intent = "LAST_OVER_RUNS";
  }
  if (overNumbers.length > 0) {
    dataNeeds.push("over_breakdown");
    intent = "SPECIFIC_OVER";
  }
  if (players.length > 0) {
    dataNeeds.push("player_batting", "player_bowling");
    if (intent === "UNSUPPORTED") intent = "PLAYER_STATS";
  }
  if (intent === "BOUNDARY_COUNT") dataNeeds.push("boundaries");
  if (intent === "TOP_SCORER") dataNeeds.push("batting_scorecard");

  const resolvedQuestion =
    players.length > 0 && hasPronoun
      ? `${question} (referring to ${players.join(", ")})`
      : question;

  return {
    inScope: true,
    intent,
    resolvedQuestion,
    dataNeeds: [...new Set(dataNeeds)],
    inningsScope,
    players,
    overNumbers,
    needsExplanation: /\b(why|how|compare|analy[sz]e|better|situation)\b/i.test(q),
  };
}

// Accurate, non-hallucinated fallback answer built strictly from verified MongoDB stats.
function buildFallbackAnswer(question, plan, statsResult, match) {
  const active = statsResult.activeInnings;
  const q = question.toLowerCase();

  if (!active || active.ballsCount === 0) {
    if (statsResult.unavailableNotes.length > 0) {
      return statsResult.unavailableNotes.join(" ");
    }
    return `No deliveries have been recorded yet in innings ${plan.inningsScope === 1 ? 1 : match.currentInnings} of ${match.teamA} vs ${match.teamB}.`;
  }

  // Player-specific follow-up answers (e.g., "How many balls did he face?", "What is his strike rate?")
  if (plan.players.length > 0) {
    const targetName = plan.players[0];
    const batList = statsResult.verifiedData.playerBatting || [];
    const bowlList = statsResult.verifiedData.playerBowling || [];
    const bat = batList.find((b) =>
      findMatchingPlayerNames(targetName, [b.name]).length > 0
    );
    const bowl = bowlList.find((bw) =>
      findMatchingPlayerNames(targetName, [bw.name]).length > 0
    );

    if (bat && (q.includes("balls faced") || q.includes("how many balls"))) {
      return `${bat.name} has faced ${bat.ballsFaced} ball(s) in innings ${bat.innings}, scoring ${bat.runs} run(s).`;
    }
    if (bat && q.includes("strike rate")) {
      return `${bat.name}'s strike rate in innings ${bat.innings} is ${bat.strikeRate.toFixed(2)} (${bat.runs} runs off ${bat.ballsFaced} balls).`;
    }
    if (bowl && (q.includes("economy") || q.includes("wickets") || q.includes("bowling"))) {
      return `${bowl.name} has bowled ${bowl.overs} over(s) in innings ${bowl.innings}, taking ${bowl.wickets} wicket(s) for ${bowl.runsConceded} run(s) (economy ${bowl.economy.toFixed(2)}).`;
    }
    if (bat && bowl) {
      return `${bat.name} has scored ${bat.runs} off ${bat.ballsFaced} balls (SR ${bat.strikeRate.toFixed(2)}) and bowled ${bowl.overs} overs for ${bowl.wickets}/${bowl.runsConceded} (econ ${bowl.economy.toFixed(2)}).`;
    }
    if (bat) {
      return `${bat.name} has scored ${bat.runs} run(s) off ${bat.ballsFaced} ball(s) in innings ${bat.innings} (${bat.fours} fours, ${bat.sixes} sixes, strike rate ${bat.strikeRate.toFixed(2)}${bat.isOut ? `, out` : `, not out`}).`;
    }
    if (bowl) {
      return `${bowl.name} has bowled ${bowl.overs} over(s) in innings ${bowl.innings}, conceding ${bowl.runsConceded} run(s) with ${bowl.wickets} wicket(s) (economy ${bowl.economy.toFixed(2)}).`;
    }
    if (statsResult.unavailableNotes.length > 0) {
      return statsResult.unavailableNotes.join(" ");
    }
  }

  switch (plan.intent) {
    case "TOP_SCORER":
      return active.topScorer
        ? `${active.topScorer.name} is the top scorer in innings ${active.inningsNumber} with ${active.topScorer.runs} run(s) off ${active.topScorer.ballsFaced} ball(s) (SR ${active.topScorer.strikeRate.toFixed(2)}).`
        : "No runs have been scored yet in this innings.";
    case "TOTAL_RUNS":
      return `${active.battingTeam} has scored ${active.totalRuns}/${active.totalWickets} in ${active.overs} overs (innings ${active.inningsNumber}).`;
    case "TOTAL_WICKETS":
      return `${active.totalWickets} wicket(s) have fallen in innings ${active.inningsNumber}.`;
    case "RUN_RATE":
      return `The current run rate in innings ${active.inningsNumber} is ${active.runRate} runs per over${active.requiredRunRate !== null ? `, and the required run rate is ${active.requiredRunRate}` : ""}.`;
    case "MATCH_SITUATION":
      if (match.status === "completed") {
        return `Match completed: ${match.result || "Final result recorded"}.`;
      }
      if (active.inningsNumber === 2 && active.target !== null) {
        return `${active.battingTeam} needs ${active.runsNeeded} run(s) from ${active.ballsRemaining} legal ball(s) to reach the target of ${active.target} (required run rate: ${active.requiredRunRate ?? "N/A"}).`;
      }
      return `${active.battingTeam} is ${active.totalRuns}/${active.totalWickets} after ${active.overs} overs in innings 1 (run rate: ${active.runRate}).`;
    case "MATCH_RESULT":
      return match.status === "completed"
        ? `Final result: ${match.result || "Match completed"}.`
        : `The match is still live (${active.battingTeam}: ${active.totalRuns}/${active.totalWickets} in ${active.overs} overs).`;
    case "LAST_OVER_RUNS":
      return active.lastOver
        ? `${active.lastOver.runs} run(s) and ${active.lastOver.wickets} wicket(s) came in over ${active.lastOver.overNumber} of innings ${active.inningsNumber} (${active.lastOver.ballByBall.join(", ")}).`
        : "No overs have been bowled yet in this innings.";
    case "SPECIFIC_OVER": {
      const ov = statsResult.verifiedData.selectedOvers?.overs?.[0];
      return ov
        ? `In over ${ov.overNumber} of innings ${active.inningsNumber}, ${ov.runs} run(s) were scored for ${ov.wickets} wicket(s) (${ov.ballByBall.join(", ")}).`
        : statsResult.unavailableNotes.join(" ") || "That over is not available yet.";
    }
    case "CURRENT_BATTER":
      return active.currentBatter
        ? `${active.currentBatter.name} is currently batting on ${active.currentBatter.runs} off ${active.currentBatter.ballsFaced} balls${active.previousBatter ? ` (previous batter on strike: ${active.previousBatter.name})` : ""}.`
        : "No batter has faced a ball yet in this innings.";
    case "COMPLETED_OVERS":
      return `${active.completedOvers} over(s) have been completed (${active.overs} overs bowled) in innings ${active.inningsNumber}.`;
    case "BOUNDARY_COUNT":
      return `${active.boundaries.totalBoundaries} boundaries have been scored in innings ${active.inningsNumber} (${active.boundaries.fours} fours and ${active.boundaries.sixes} sixes).`;
    case "EXTRAS":
      return `${active.extras.totalExtras} extra run(s) have been conceded in innings ${active.inningsNumber} (${active.extras.wides} wides, ${active.extras.noBalls} no-balls).`;
    case "PARTNERSHIPS": {
      const current = active.partnerships[active.partnerships.length - 1];
      const highest = active.highestPartnership;
      if (!current) return "No partnership data is available yet.";
      return `The latest partnership is ${current.runs} run(s) off ${current.balls} ball(s) (${current.batters.join(" & ")}). Highest partnership this innings: ${highest.runs} run(s) (${highest.batters.join(" & ")}).`;
    }
    case "FALL_OF_WICKETS":
      if (active.fallOfWickets.length === 0) {
        return `No wickets have fallen yet in innings ${active.inningsNumber}.`;
      }
      return active.fallOfWickets
        .map((w) => `W${w.wicketNumber}: ${w.batter} (${w.score}/${w.wicketNumber} at ${w.over})`)
        .join("; ");
    case "BOWLING_STATS":
      return active.bestBowler
        ? `${active.bestBowler.name} leads the bowling in innings ${active.inningsNumber} with ${active.bestBowler.wickets} wicket(s) for ${active.bestBowler.runsConceded} run(s) in ${active.bestBowler.overs} overs (economy ${active.bestBowler.economy.toFixed(2)}).`
        : "No bowling figures are available yet.";
    case "TEAM_COMPARISON": {
      const i1 = statsResult.verifiedData.teamComparison?.innings1;
      const i2 = statsResult.verifiedData.teamComparison?.innings2;
      if (!i1) return "Match data is not available yet for comparison.";
      if (!i2 || i2.overs === "0.0") {
        return `${i1.battingTeam} posted ${i1.totalRuns}/${i1.totalWickets} in ${i1.overs} overs (RR ${i1.runRate}). The second innings has not started yet.`;
      }
      return `${i1.battingTeam}: ${i1.totalRuns}/${i1.totalWickets} (${i1.overs} ov, RR ${i1.runRate}, ${i1.boundaries.totalBoundaries} boundaries) vs ${i2.battingTeam}: ${i2.totalRuns}/${i2.totalWickets} (${i2.overs} ov, RR ${i2.runRate}, ${i2.boundaries.totalBoundaries} boundaries).`;
    }
    default:
      if (statsResult.unavailableNotes.length > 0) {
        return statsResult.unavailableNotes.join(" ");
      }
      return "I can answer that best when Gemini AI is available, or you can ask about the score, top scorer, balls faced, strike rate, bowling figures, partnerships, overs, boundaries, extras, or match situation.";
  }
}

function buildCompactFactsList(statsResult) {
  const active = statsResult.activeInnings;
  if (!active) return [];
  const facts = [
    `Innings ${active.inningsNumber} (${active.battingTeam}): ${active.totalRuns}/${active.totalWickets} in ${active.overs} overs (RR ${active.runRate})`,
  ];
  if (active.topScorer) {
    facts.push(
      `Top scorer: ${active.topScorer.name} ${active.topScorer.runs} (${active.topScorer.ballsFaced}b, SR ${active.topScorer.strikeRate.toFixed(2)})`
    );
  }
  if (active.bestBowler) {
    facts.push(
      `Best bowler: ${active.bestBowler.name} ${active.bestBowler.wickets}/${active.bestBowler.runsConceded} (${active.bestBowler.overs} ov)`
    );
  }
  if (active.target !== null && active.inningsNumber === 2) {
    facts.push(
      `Target ${active.target}: need ${active.runsNeeded} off ${active.ballsRemaining} balls (RRR ${active.requiredRunRate ?? "N/A"})`
    );
  }
  return facts;
}

// Main conversational Ask the Match workflow:
// 1. Load fresh Match state + conversation context
// 2. Ask Gemini to dynamically plan intent + allowlisted dataNeeds (or use fallback planner)
// 3. Execute ONLY allowlisted read-only MongoDB functions (zero arbitrary queries)
// 4. Ask Gemini to produce a natural, grounded cricket analyst response (or direct DB fallback)
// 5. Persist conversation turn in MongoDB for authenticated users
async function answerMatchQuestion(matchId, question, options = {}) {
  const userId = options.userId || null;
  const match = await getMatchById(matchId);
  const snapshot = getMatchSnapshot(match);
  const knownPlayers = getAllKnownPlayers(match);
  const knownPlayerNames = knownPlayers.map((p) => p.name);

  // Load persisted history for authenticated users, or sanitized client history for guests.
  const conversationHistory = userId
    ? await getAskHistory(userId, matchId)
    : normalizeClientHistory(options.clientHistory);

  const lastContext = extractLastContextFromHistory(
    conversationHistory,
    knownPlayerNames
  );

  // Step 1: Dynamic intent & data-requirement planning
  let plan = null;
  let usedAiPlanner = false;

  if (isGeminiAvailable()) {
    try {
      const plannerPrompt = buildPlannerPrompt({
        question,
        matchSnapshot: snapshot,
        knownPlayers: knownPlayers.map((p) => `${p.name} (${p.team}, ${p.role})`),
        conversationHistory,
        lastContext,
      });
      const rawPlan = await generateText(plannerPrompt);
      const parsed = parseJsonResponse(rawPlan);

      if (parsed && typeof parsed.inScope === "boolean") {
        plan = {
          inScope: parsed.inScope,
          intent:
            typeof parsed.intent === "string" && parsed.intent.trim()
              ? parsed.intent.trim().toUpperCase()
              : "CUSTOM_QUERY",
          resolvedQuestion:
            typeof parsed.resolvedQuestion === "string" && parsed.resolvedQuestion.trim()
              ? parsed.resolvedQuestion.trim()
              : question,
          dataNeeds: Array.isArray(parsed.dataNeeds)
            ? parsed.dataNeeds.filter((d) => ALLOWED_DATA_NEEDS.has(d))
            : ["match_overview", "current_innings_summary"],
          inningsScope:
            parsed.inningsScope === 1 ||
            parsed.inningsScope === 2 ||
            parsed.inningsScope === "both"
              ? parsed.inningsScope
              : "current",
          players: Array.isArray(parsed.players)
            ? parsed.players.filter((p) => typeof p === "string" && p.trim())
            : [],
          overNumbers: Array.isArray(parsed.overNumbers)
            ? parsed.overNumbers.map(Number).filter((n) => Number.isInteger(n) && n >= 1)
            : [],
          needsExplanation: Boolean(parsed.needsExplanation),
        };
        usedAiPlanner = true;
      }
    } catch (_error) {
      // Fall back cleanly to local deterministic planner.
      plan = null;
    }
  }

  if (!plan) {
    plan = buildFallbackPlan(question, match, knownPlayers, lastContext);
  }

  // Handle unrelated non-cricket questions politely without fabricating stats.
  if (plan.inScope === false) {
    const outOfScopeAnswer =
      "I focus specifically on cricket and the current match. Try asking me about live scores, player batting or bowling stats, partnerships, overs, run rates, comparisons, or the match situation!";

    const historySaved = await persistConversationTurn({
      userId,
      matchId,
      cycleId: match.cycleId,
      userMessage: { role: "user", content: question },
      assistantMessage: {
        role: "assistant",
        content: outOfScopeAnswer,
        questionType: "OUT_OF_SCOPE",
        inScope: false,
        aiFormatted: usedAiPlanner,
      },
    });

    return {
      questionType: "OUT_OF_SCOPE",
      resolvedQuestion: question,
      supported: false,
      inScope: false,
      answer: outOfScopeAnswer,
      data: null,
      verifiedFacts: [],
      unavailableNotes: [],
      aiFormatted: usedAiPlanner,
      historySaved,
    };
  }

  // Step 2: Allowlisted MongoDB retrieval using fresh committed deliveries
  const statsResult = await fetchAllowedStats(match, plan);
  const verifiedFacts = buildCompactFactsList(statsResult);

  // Determine entities to save for smooth follow-up questions ("he", "him", "that over")
  const trackedPlayers = [...plan.players];
  if (trackedPlayers.length === 0 && plan.intent === "TOP_SCORER" && statsResult.activeInnings?.topScorer) {
    trackedPlayers.push(statsResult.activeInnings.topScorer.name);
  } else if (
    trackedPlayers.length === 0 &&
    plan.intent === "CURRENT_BATTER" &&
    statsResult.activeInnings?.currentBatter
  ) {
    trackedPlayers.push(statsResult.activeInnings.currentBatter.name);
  } else if (
    trackedPlayers.length === 0 &&
    plan.intent === "BOWLING_STATS" &&
    statsResult.activeInnings?.bestBowler
  ) {
    trackedPlayers.push(statsResult.activeInnings.bestBowler.name);
  }

  const trackedInnings = statsResult.activeInnings?.inningsNumber || match.currentInnings || 1;
  const trackedOver =
    plan.overNumbers[0] ||
    (plan.intent === "LAST_OVER_RUNS" ? statsResult.activeInnings?.lastOver?.overNumber : null) ||
    null;

  // Step 3: Generate conversational, grounded answer with Gemini (or direct DB fallback)
  let answer = null;
  let aiFormatted = false;

  if (isGeminiAvailable()) {
    try {
      const answerPrompt = buildConversationalAnswerPrompt({
        question,
        resolvedQuestion: plan.resolvedQuestion,
        conversationHistory,
        verifiedData: statsResult.verifiedData,
        unavailableNotes: statsResult.unavailableNotes,
        needsExplanation: plan.needsExplanation,
      });
      answer = await generateText(answerPrompt);
      aiFormatted = true;
    } catch (_error) {
      answer = null;
      aiFormatted = false;
    }
  }

  if (!answer) {
    answer = buildFallbackAnswer(question, plan, statsResult, match);
    aiFormatted = false;
  }

  const historySaved = await persistConversationTurn({
    userId,
    matchId,
    cycleId: match.cycleId,
    userMessage: {
      role: "user",
      content: question,
      entities: {
        players: trackedPlayers,
        innings: trackedInnings,
        overNumber: trackedOver,
      },
    },
    assistantMessage: {
      role: "assistant",
      content: answer,
      resolvedQuestion: plan.resolvedQuestion,
      questionType: plan.intent,
      inScope: true,
      aiFormatted,
      entities: {
        players: trackedPlayers,
        innings: trackedInnings,
        overNumber: trackedOver,
      },
    },
    lastPlayers: trackedPlayers,
    lastInnings: trackedInnings,
    lastOverNumber: trackedOver,
  });

  return {
    questionType: plan.intent,
    resolvedQuestion: plan.resolvedQuestion,
    supported: true,
    inScope: true,
    answer,
    data: statsResult.verifiedData,
    verifiedFacts,
    unavailableNotes: statsResult.unavailableNotes,
    allowedNeedsUsed: statsResult.allowedNeedsUsed,
    aiFormatted,
    historySaved,
  };
}

export {
  identifyQuestionType,
  getTopScorer,
  getTotalRuns,
  getTotalWickets,
  getCurrentRunRate,
  getLastOverRuns,
  getCurrentBatter,
  getCompletedOvers,
  getBoundaryCount,
  getAskHistory,
  clearAskHistory,
  buildFallbackPlan,
  buildFallbackAnswer,
  answerMatchQuestion,
};
