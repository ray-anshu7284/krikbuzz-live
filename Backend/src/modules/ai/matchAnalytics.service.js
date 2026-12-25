import Ball from "../ball/ball.model.js";
import {
  calculateTotalRuns,
  calculateTotalWickets,
  calculateLegalBalls,
  calculateOvers,
  calculateRunRate,
} from "../scoreboard/score.utils.js";
import { TEAM_SQUADS } from "../../workers/innings.manager.js";

// Strict allowlist of data retrieval tools Gemini is permitted to request.
// Gemini can NEVER execute arbitrary MongoDB queries or modify data.
const ALLOWED_DATA_NEEDS = new Set([
  "match_overview",
  "current_innings_summary",
  "innings_summary",
  "batting_scorecard",
  "bowling_scorecard",
  "player_batting",
  "player_bowling",
  "partnerships",
  "over_breakdown",
  "last_over",
  "current_and_previous_batters",
  "boundaries",
  "extras",
  "team_comparison",
  "player_comparison",
  "fall_of_wickets",
  "recent_balls",
]);

function round2(value) {
  return Number(Number(value).toFixed(2));
}

function getAllKnownPlayers(match) {
  const players = [];
  const teams = [match?.teamA, match?.teamB].filter(Boolean);
  for (let i = 0; i < teams.length; i++) {
    const squad = TEAM_SQUADS[teams[i]] || [];
    for (let j = 0; j < squad.length; j++) {
      players.push(squad[j]);
    }
  }
  return players;
}

// Match a partial or full player name (e.g., "Gill", "Kohli", "Bumrah") safely.
function findMatchingPlayerNames(queryName, availableNames) {
  if (!queryName || typeof queryName !== "string") {
    return [];
  }
  const needle = queryName.trim().toLowerCase();
  if (!needle) {
    return [];
  }

  const exact = availableNames.filter((n) => n.toLowerCase() === needle);
  if (exact.length > 0) {
    return exact;
  }

  return availableNames.filter((n) => {
    const lower = n.toLowerCase();
    return lower.includes(needle) || lower.split(/\s+/).some((part) => part === needle);
  });
}

function getMatchSnapshot(match) {
  const inningsList = (match.innings || []).map((inn) => ({
    inningsNumber: inn.inningsNumber,
    battingTeam: inn.battingTeam,
    bowlingTeam: inn.bowlingTeam,
    totalRuns: inn.totalRuns || 0,
    totalWickets: inn.totalWickets || 0,
    legalBalls: inn.legalBalls || 0,
    overs: calculateOvers(inn.legalBalls || 0),
    runRate: calculateRunRate(inn.totalRuns || 0, inn.legalBalls || 0),
  }));

  return {
    matchId: match.matchId,
    teamA: match.teamA,
    teamB: match.teamB,
    status: match.status,
    currentInnings: match.currentInnings,
    maxOvers: match.maxOvers || 5,
    target: match.target || null,
    winner: match.winner || null,
    result: match.result || null,
    cycleId: match.cycleId || null,
    innings: inningsList,
  };
}

// Build complete, verified statistics for ONE innings directly from MongoDB deliveries.
function computeInningsAnalytics(balls, inningsMeta = {}, match = {}) {
  const inningsNumber = inningsMeta.inningsNumber || match.currentInnings || 1;
  const battingTeam = inningsMeta.battingTeam || null;
  const bowlingTeam = inningsMeta.bowlingTeam || null;
  const maxOvers = match.maxOvers || 5;
  const maxLegalBalls = maxOvers * 6;

  const totalRuns = calculateTotalRuns(balls);
  const totalWickets = calculateTotalWickets(balls);
  const legalBalls = calculateLegalBalls(balls);
  const overs = calculateOvers(legalBalls);
  const runRate = calculateRunRate(totalRuns, legalBalls);

  let target = null;
  let runsNeeded = null;
  let ballsRemaining = null;
  let requiredRunRate = null;

  if (inningsNumber === 2 && typeof match.target === "number" && match.target > 0) {
    target = match.target;
    runsNeeded = Math.max(0, target - totalRuns);
    ballsRemaining = Math.max(0, maxLegalBalls - legalBalls);
    requiredRunRate =
      runsNeeded === 0
        ? 0
        : ballsRemaining > 0
          ? round2(runsNeeded / (ballsRemaining / 6))
          : null;
  }

  // Per-batter and per-bowler stats
  const battingMap = {};
  const bowlingMap = {};
  const battingOrder = [];
  const oversMap = {};
  const fallOfWickets = [];
  const dismissedBatters = [];
  const partnerships = [];

  let currentPartnership = {
    partnershipNumber: 1,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    batterSet: new Set(),
    isCurrent: true,
  };

  let fours = 0;
  let sixes = 0;
  let wides = 0;
  let noBalls = 0;
  let totalExtras = 0;
  let dotBalls = 0;

  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i];
    const batRuns = ball.batRuns || 0;
    const extras = ball.extras || 0;
    const ballTotal = ball.totalRuns !== undefined ? ball.totalRuns : batRuns + extras;
    const isLegal = ball.legal === true;
    const isWicket = ball.wicket === true;
    const overNumber = (ball.over || 0) + 1;

    // Extras & boundaries
    totalExtras += extras;
    if (ball.extraType === "wide") wides += extras || 1;
    if (ball.extraType === "no-ball") noBalls += extras || 1;
    if (batRuns === 4) fours += 1;
    if (batRuns === 6) sixes += 1;
    if (isLegal && ballTotal === 0) dotBalls += 1;

    // Batter stats (wide does not count as a ball faced by the batter)
    if (ball.batter) {
      if (!battingMap[ball.batter]) {
        battingMap[ball.batter] = {
          name: ball.batter,
          runs: 0,
          ballsFaced: 0,
          fours: 0,
          sixes: 0,
          dotBalls: 0,
          isOut: false,
          dismissal: null,
          dismissedBy: null,
        };
        battingOrder.push(ball.batter);
      }
      const bStat = battingMap[ball.batter];
      bStat.runs += batRuns;
      if (ball.extraType !== "wide") {
        bStat.ballsFaced += 1;
        if (batRuns === 0) bStat.dotBalls += 1;
      }
      if (batRuns === 4) bStat.fours += 1;
      if (batRuns === 6) bStat.sixes += 1;
      if (isWicket) {
        bStat.isOut = true;
        bStat.dismissal = ball.wicketType || "out";
        bStat.dismissedBy = ball.bowler || null;
      }
    }

    // Bowler stats
    if (ball.bowler) {
      if (!bowlingMap[ball.bowler]) {
        bowlingMap[ball.bowler] = {
          name: ball.bowler,
          legalBalls: 0,
          runsConceded: 0,
          wickets: 0,
          wides: 0,
          noBalls: 0,
          dotBalls: 0,
        };
      }
      const bwStat = bowlingMap[ball.bowler];
      bwStat.runsConceded += ballTotal;
      if (isLegal) bwStat.legalBalls += 1;
      if (isLegal && ballTotal === 0) bwStat.dotBalls += 1;
      if (ball.extraType === "wide") bwStat.wides += 1;
      if (ball.extraType === "no-ball") bwStat.noBalls += 1;
      if (isWicket) bwStat.wickets += 1;
    }

    // Over-by-over breakdown
    if (!oversMap[overNumber]) {
      oversMap[overNumber] = {
        overNumber,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: 0,
        fours: 0,
        sixes: 0,
        bowlerSet: new Set(),
        events: [],
      };
    }
    const ov = oversMap[overNumber];
    ov.runs += ballTotal;
    ov.extras += extras;
    if (isLegal) ov.legalBalls += 1;
    if (isWicket) ov.wickets += 1;
    if (batRuns === 4) ov.fours += 1;
    if (batRuns === 6) ov.sixes += 1;
    if (ball.bowler) ov.bowlerSet.add(ball.bowler);
    ov.events.push(
      isWicket
        ? "W"
        : ball.extraType === "wide"
          ? `${ballTotal}wd`
          : ball.extraType === "no-ball"
            ? `${ballTotal}nb`
            : String(ballTotal)
    );

    // Partnership tracking
    currentPartnership.runs += ballTotal;
    if (isLegal) currentPartnership.balls += 1;
    if (batRuns === 4) currentPartnership.fours += 1;
    if (batRuns === 6) currentPartnership.sixes += 1;
    if (ball.batter) currentPartnership.batterSet.add(ball.batter);

    if (isWicket) {
      const wicketNumber = fallOfWickets.length + 1;
      const runningScore = calculateTotalRuns(balls.slice(0, i + 1));
      const runningLegal = calculateLegalBalls(balls.slice(0, i + 1));
      fallOfWickets.push({
        wicketNumber,
        batter: ball.batter,
        bowler: ball.bowler,
        wicketType: ball.wicketType || "out",
        score: runningScore,
        over: calculateOvers(runningLegal),
      });
      dismissedBatters.push(ball.batter);

      currentPartnership.isCurrent = false;
      partnerships.push({
        partnershipNumber: currentPartnership.partnershipNumber,
        runs: currentPartnership.runs,
        balls: currentPartnership.balls,
        fours: currentPartnership.fours,
        sixes: currentPartnership.sixes,
        batters: Array.from(currentPartnership.batterSet),
        isCurrent: false,
      });

      currentPartnership = {
        partnershipNumber: partnerships.length + 1,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        batterSet: new Set(),
        isCurrent: true,
      };
    }
  }

  // Add ongoing partnership if any deliveries happened after the last wicket
  if (balls.length > 0 && (currentPartnership.balls > 0 || currentPartnership.runs > 0 || currentPartnership.batterSet.size > 0)) {
    partnerships.push({
      partnershipNumber: currentPartnership.partnershipNumber,
      runs: currentPartnership.runs,
      balls: currentPartnership.balls,
      fours: currentPartnership.fours,
      sixes: currentPartnership.sixes,
      batters: Array.from(currentPartnership.batterSet),
      isCurrent: true,
    });
  }

  const battingScorecard = battingOrder.map((name) => {
    const b = battingMap[name];
    return {
      ...b,
      strikeRate:
        b.ballsFaced > 0 ? round2((b.runs / b.ballsFaced) * 100) : 0,
    };
  });

  const bowlingScorecard = Object.values(bowlingMap).map((bw) => ({
    name: bw.name,
    overs: calculateOvers(bw.legalBalls),
    legalBalls: bw.legalBalls,
    runsConceded: bw.runsConceded,
    wickets: bw.wickets,
    wides: bw.wides,
    noBalls: bw.noBalls,
    dotBalls: bw.dotBalls,
    economy:
      bw.legalBalls > 0 ? round2(bw.runsConceded / (bw.legalBalls / 6)) : 0,
  }));

  const overBreakdown = Object.values(oversMap)
    .sort((a, b) => a.overNumber - b.overNumber)
    .map((ov) => ({
      overNumber: ov.overNumber,
      runs: ov.runs,
      wickets: ov.wickets,
      legalBalls: ov.legalBalls,
      isComplete: ov.legalBalls >= 6,
      extras: ov.extras,
      fours: ov.fours,
      sixes: ov.sixes,
      bowlers: Array.from(ov.bowlerSet),
      ballByBall: ov.events,
    }));

  // Last completed over (falls back to latest active over if over 1 is still in progress)
  let lastOver = null;
  if (overBreakdown.length > 0) {
    const latest = overBreakdown[overBreakdown.length - 1];
    if (latest.isComplete || overBreakdown.length === 1) {
      lastOver = latest;
    } else {
      lastOver = overBreakdown[overBreakdown.length - 2];
    }
  }

  const currentBatterName = balls.length > 0 ? balls[balls.length - 1].batter : null;
  const currentBowlerName = balls.length > 0 ? balls[balls.length - 1].bowler : null;

  let previousBatterName = null;
  for (let i = balls.length - 2; i >= 0; i--) {
    if (balls[i].batter && balls[i].batter !== currentBatterName) {
      previousBatterName = balls[i].batter;
      break;
    }
  }

  const topScorer =
    battingScorecard.length > 0
      ? [...battingScorecard].sort((a, b) => b.runs - a.runs || a.ballsFaced - b.ballsFaced)[0]
      : null;

  const bestBowler =
    bowlingScorecard.length > 0
      ? [...bowlingScorecard].sort(
          (a, b) => b.wickets - a.wickets || a.economy - b.economy
        )[0]
      : null;

  const highestPartnership =
    partnerships.length > 0
      ? [...partnerships].sort((a, b) => b.runs - a.runs)[0]
      : null;

  const recentBalls = balls.slice(-6).map((b) => ({
    seq: b.seq,
    over: `${b.over}.${b.delivery}`,
    batter: b.batter,
    bowler: b.bowler,
    batRuns: b.batRuns || 0,
    extras: b.extras || 0,
    extraType: b.extraType || null,
    totalRuns: b.totalRuns,
    wicket: Boolean(b.wicket),
    wicketType: b.wicketType || null,
  }));

  return {
    inningsNumber,
    battingTeam,
    bowlingTeam,
    ballsCount: balls.length,
    totalRuns,
    totalWickets,
    legalBalls,
    completedOvers: Math.floor(legalBalls / 6),
    overs,
    runRate,
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    boundaries: {
      fours,
      sixes,
      totalBoundaries: fours + sixes,
    },
    extras: {
      wides,
      noBalls,
      totalExtras,
    },
    dotBalls,
    currentBatter: currentBatterName ? battingMap[currentBatterName] && {
      ...battingMap[currentBatterName],
      strikeRate:
        battingMap[currentBatterName].ballsFaced > 0
          ? round2((battingMap[currentBatterName].runs / battingMap[currentBatterName].ballsFaced) * 100)
          : 0,
    } : null,
    currentBowler: currentBowlerName
      ? bowlingScorecard.find((bw) => bw.name === currentBowlerName) || null
      : null,
    previousBatter: previousBatterName
      ? battingScorecard.find((b) => b.name === previousBatterName) || null
      : null,
    dismissedBatters,
    topScorer,
    bestBowler,
    partnerships,
    highestPartnership,
    overBreakdown,
    lastOver,
    fallOfWickets,
    battingScorecard,
    bowlingScorecard,
    recentBalls,
  };
}

// Fetch fresh MongoDB balls for a single innings (respecting sessionId when set).
async function fetchInningsBalls(match, inningsNumber) {
  const filter = { matchId: match.matchId, innings: inningsNumber };
  if (match.sessionId) {
    filter.sessionId = match.sessionId;
  }
  return await Ball.find(filter).sort({ seq: 1 }).lean();
}

// Execute ONLY allowlisted data retrieval operations requested by the planner.
async function fetchAllowedStats(match, plan = {}) {
  const snapshot = getMatchSnapshot(match);
  const rawNeeds = Array.isArray(plan.dataNeeds) ? plan.dataNeeds : [];
  const dataNeeds = rawNeeds.filter((need) => ALLOWED_DATA_NEEDS.has(need));

  if (dataNeeds.length === 0) {
    dataNeeds.push("match_overview", "current_innings_summary");
  }

  // Decide which innings to fetch cleanly without ever mixing innings 1 and innings 2.
  const inningsScope = plan.inningsScope || "current";
  const inningsNumbersToLoad = new Set();

  if (inningsScope === "both" || dataNeeds.includes("team_comparison")) {
    inningsNumbersToLoad.add(1);
    inningsNumbersToLoad.add(2);
  } else if (inningsScope === 1 || inningsScope === "1") {
    inningsNumbersToLoad.add(1);
  } else if (inningsScope === 2 || inningsScope === "2") {
    inningsNumbersToLoad.add(2);
  } else {
    inningsNumbersToLoad.add(match.currentInnings || 1);
  }

  // Load requested players across innings if a player is explicitly named
  const requestedPlayers = Array.isArray(plan.players)
    ? plan.players.filter((p) => typeof p === "string" && p.trim().length > 0)
    : [];

  if (
    requestedPlayers.length > 0 &&
    (dataNeeds.includes("player_batting") ||
      dataNeeds.includes("player_bowling") ||
      dataNeeds.includes("player_comparison"))
  ) {
    // Also check innings 1 if we are in innings 2 and a user asks about a Team A batter/bowler
    inningsNumbersToLoad.add(1);
    if (match.currentInnings === 2 || match.status === "completed") {
      inningsNumbersToLoad.add(2);
    }
  }

  const inningsAnalytics = {};
  for (const innNum of inningsNumbersToLoad) {
    const meta = (match.innings || []).find((i) => i.inningsNumber === innNum) || {
      inningsNumber: innNum,
      battingTeam: innNum === 1 ? match.teamA : match.teamB,
      bowlingTeam: innNum === 1 ? match.teamB : match.teamA,
    };
    const balls = await fetchInningsBalls(match, innNum);
    inningsAnalytics[innNum] = computeInningsAnalytics(balls, meta, match);
  }

  const activeInnNum =
    inningsScope === 1 || inningsScope === "1"
      ? 1
      : inningsScope === 2 || inningsScope === "2"
        ? 2
        : match.currentInnings || 1;
  const active = inningsAnalytics[activeInnNum] || Object.values(inningsAnalytics)[0];

  const verifiedData = {
    matchStatus: snapshot.status,
    match: `${snapshot.teamA} vs ${snapshot.teamB}`,
    activeInnings: activeInnNum,
    target: snapshot.target,
    winner: snapshot.winner,
    result: snapshot.result,
  };
  const unavailableNotes = [];

  // Populate only the allowlisted slices
  if (dataNeeds.includes("match_overview")) {
    verifiedData.matchOverview = snapshot;
  }

  if (
    dataNeeds.includes("current_innings_summary") ||
    dataNeeds.includes("innings_summary")
  ) {
    const buildSummarySlice = (inn) => ({
      inningsNumber: inn.inningsNumber,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      score: `${inn.totalRuns}/${inn.totalWickets}`,
      totalRuns: inn.totalRuns,
      totalWickets: inn.totalWickets,
      overs: inn.overs,
      completedOvers: inn.completedOvers,
      legalBalls: inn.legalBalls,
      runRate: inn.runRate,
      target: inn.target,
      runsNeeded: inn.runsNeeded,
      ballsRemaining: inn.ballsRemaining,
      requiredRunRate: inn.requiredRunRate,
      topScorer: inn.topScorer,
      bestBowler: inn.bestBowler,
      boundaries: inn.boundaries,
      extras: inn.extras,
    });

    if (inningsScope === "both") {
      verifiedData.inningsSummaries = Object.values(inningsAnalytics).map(buildSummarySlice);
    } else if (active) {
      verifiedData.inningsSummary = buildSummarySlice(active);
    }
  }

  if (dataNeeds.includes("batting_scorecard") && active) {
    verifiedData.battingScorecard = {
      innings: active.inningsNumber,
      battingTeam: active.battingTeam,
      batters: active.battingScorecard,
    };
  }

  if (dataNeeds.includes("bowling_scorecard") && active) {
    verifiedData.bowlingScorecard = {
      innings: active.inningsNumber,
      bowlingTeam: active.bowlingTeam,
      bowlers: active.bowlingScorecard,
    };
  }

  if (
    dataNeeds.includes("player_batting") ||
    dataNeeds.includes("player_bowling") ||
    dataNeeds.includes("player_comparison")
  ) {
    const allBatterNames = [];
    const allBowlerNames = [];
    for (const inn of Object.values(inningsAnalytics)) {
      for (const b of inn.battingScorecard) allBatterNames.push(b.name);
      for (const bw of inn.bowlingScorecard) allBowlerNames.push(bw.name);
    }

    const foundBatting = [];
    const foundBowling = [];

    for (const reqName of requestedPlayers) {
      const matchedBat = findMatchingPlayerNames(reqName, allBatterNames);
      const matchedBowl = findMatchingPlayerNames(reqName, allBowlerNames);

      if (matchedBat.length === 0 && matchedBowl.length === 0) {
        unavailableNotes.push(
          `No batting or bowling records found yet for "${reqName}" in the current match.`
        );
        continue;
      }

      for (const inn of Object.values(inningsAnalytics)) {
        for (const bName of matchedBat) {
          const stat = inn.battingScorecard.find((b) => b.name === bName);
          if (stat && !foundBatting.some((x) => x.name === bName && x.innings === inn.inningsNumber)) {
            foundBatting.push({ innings: inn.inningsNumber, team: inn.battingTeam, ...stat });
          }
        }
        for (const bwName of matchedBowl) {
          const stat = inn.bowlingScorecard.find((bw) => bw.name === bwName);
          if (stat && !foundBowling.some((x) => x.name === bwName && x.innings === inn.inningsNumber)) {
            foundBowling.push({ innings: inn.inningsNumber, team: inn.bowlingTeam, ...stat });
          }
        }
      }
    }

    if (foundBatting.length > 0) verifiedData.playerBatting = foundBatting;
    if (foundBowling.length > 0) verifiedData.playerBowling = foundBowling;
  }

  if (dataNeeds.includes("partnerships") && active) {
    verifiedData.partnerships = {
      innings: active.inningsNumber,
      battingTeam: active.battingTeam,
      list: active.partnerships,
      highestPartnership: active.highestPartnership,
    };
  }

  if (dataNeeds.includes("last_over") && active) {
    verifiedData.lastOver = {
      innings: active.inningsNumber,
      ...(active.lastOver || { overNumber: null, runs: 0 }),
    };
  }

  if (dataNeeds.includes("over_breakdown") && active) {
    const requestedOvers = Array.isArray(plan.overNumbers)
      ? plan.overNumbers.map(Number).filter((n) => Number.isInteger(n) && n >= 1)
      : [];

    if (requestedOvers.length > 0) {
      const matched = active.overBreakdown.filter((ov) =>
        requestedOvers.includes(ov.overNumber)
      );
      verifiedData.selectedOvers = {
        innings: active.inningsNumber,
        overs: matched,
      };
      for (const reqOver of requestedOvers) {
        if (!active.overBreakdown.some((ov) => ov.overNumber === reqOver)) {
          unavailableNotes.push(
            `Over ${reqOver} has not been bowled yet in innings ${active.inningsNumber}.`
          );
        }
      }
    } else {
      verifiedData.overBreakdown = {
        innings: active.inningsNumber,
        overs: active.overBreakdown,
      };
    }
  }

  if (dataNeeds.includes("current_and_previous_batters") && active) {
    verifiedData.battersNow = {
      innings: active.inningsNumber,
      currentBatter: active.currentBatter,
      currentBowler: active.currentBowler,
      previousBatter: active.previousBatter,
      dismissedBatters: active.dismissedBatters,
    };
  }

  if (dataNeeds.includes("boundaries") && active) {
    verifiedData.boundaries = {
      innings: active.inningsNumber,
      ...active.boundaries,
    };
  }

  if (dataNeeds.includes("extras") && active) {
    verifiedData.extras = {
      innings: active.inningsNumber,
      ...active.extras,
    };
  }

  if (dataNeeds.includes("fall_of_wickets") && active) {
    verifiedData.fallOfWickets = {
      innings: active.inningsNumber,
      wickets: active.fallOfWickets,
    };
  }

  if (dataNeeds.includes("recent_balls") && active) {
    verifiedData.recentBalls = {
      innings: active.inningsNumber,
      balls: active.recentBalls,
    };
  }

  if (dataNeeds.includes("team_comparison")) {
    verifiedData.teamComparison = {
      innings1: inningsAnalytics[1]
        ? {
            battingTeam: inningsAnalytics[1].battingTeam,
            totalRuns: inningsAnalytics[1].totalRuns,
            totalWickets: inningsAnalytics[1].totalWickets,
            overs: inningsAnalytics[1].overs,
            runRate: inningsAnalytics[1].runRate,
            boundaries: inningsAnalytics[1].boundaries,
            extras: inningsAnalytics[1].extras,
            dotBalls: inningsAnalytics[1].dotBalls,
            topScorer: inningsAnalytics[1].topScorer,
            bestBowler: inningsAnalytics[1].bestBowler,
          }
        : null,
      innings2: inningsAnalytics[2]
        ? {
            battingTeam: inningsAnalytics[2].battingTeam,
            totalRuns: inningsAnalytics[2].totalRuns,
            totalWickets: inningsAnalytics[2].totalWickets,
            overs: inningsAnalytics[2].overs,
            runRate: inningsAnalytics[2].runRate,
            target: inningsAnalytics[2].target,
            runsNeeded: inningsAnalytics[2].runsNeeded,
            ballsRemaining: inningsAnalytics[2].ballsRemaining,
            requiredRunRate: inningsAnalytics[2].requiredRunRate,
            boundaries: inningsAnalytics[2].boundaries,
            extras: inningsAnalytics[2].extras,
            dotBalls: inningsAnalytics[2].dotBalls,
            topScorer: inningsAnalytics[2].topScorer,
            bestBowler: inningsAnalytics[2].bestBowler,
          }
        : null,
    };
    if (!inningsAnalytics[2] || inningsAnalytics[2].ballsCount === 0) {
      unavailableNotes.push(
        "The second innings has not started yet, so a full two-team comparison is not available yet."
      );
    }
  }

  return {
    allowedNeedsUsed: dataNeeds,
    inningsAnalytics,
    activeInnings: active,
    verifiedData,
    unavailableNotes,
  };
}

export {
  ALLOWED_DATA_NEEDS,
  getAllKnownPlayers,
  findMatchingPlayerNames,
  getMatchSnapshot,
  computeInningsAnalytics,
  fetchInningsBalls,
  fetchAllowedStats,
};
