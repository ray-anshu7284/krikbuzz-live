// Demo match format: 5 overs per innings, max 10 wickets.
const MAX_OVERS = 5;
const MAX_LEGAL_BALLS = MAX_OVERS * 6;
const MAX_WICKETS = 10;

// Fixed 22-player demo squads (11 India + 11 Sri Lanka).
const TEAM_SQUADS = {
  India: [
    { id: "ind_1", name: "Rohit Sharma", team: "India", battingOrder: 1, role: "Opening Batsman", canBowl: false },
    { id: "ind_2", name: "Shubman Gill", team: "India", battingOrder: 2, role: "Opening Batsman", canBowl: false },
    { id: "ind_3", name: "Virat Kohli", team: "India", battingOrder: 3, role: "Batsman", canBowl: false },
    { id: "ind_4", name: "Suryakumar Yadav", team: "India", battingOrder: 4, role: "Batsman", canBowl: false },
    { id: "ind_5", name: "KL Rahul", team: "India", battingOrder: 5, role: "Wicketkeeper-Batsman", canBowl: false },
    { id: "ind_6", name: "Hardik Pandya", team: "India", battingOrder: 6, role: "All-rounder", canBowl: true },
    { id: "ind_7", name: "Ravindra Jadeja", team: "India", battingOrder: 7, role: "All-rounder", canBowl: true },
    { id: "ind_8", name: "Axar Patel", team: "India", battingOrder: 8, role: "All-rounder", canBowl: true },
    { id: "ind_9", name: "Kuldeep Yadav", team: "India", battingOrder: 9, role: "Spin Bowler", canBowl: true },
    { id: "ind_10", name: "Jasprit Bumrah", team: "India", battingOrder: 10, role: "Fast Bowler", canBowl: true },
    { id: "ind_11", name: "Mohammed Siraj", team: "India", battingOrder: 11, role: "Fast Bowler", canBowl: true },
  ],
  "Sri Lanka": [
    { id: "sl_1", name: "Pathum Nissanka", team: "Sri Lanka", battingOrder: 1, role: "Opening Batsman", canBowl: false },
    { id: "sl_2", name: "Kusal Mendis", team: "Sri Lanka", battingOrder: 2, role: "Wicketkeeper-Batsman", canBowl: false },
    { id: "sl_3", name: "Avishka Fernando", team: "Sri Lanka", battingOrder: 3, role: "Batsman", canBowl: false },
    { id: "sl_4", name: "Charith Asalanka", team: "Sri Lanka", battingOrder: 4, role: "Batsman", canBowl: false },
    { id: "sl_5", name: "Kamindu Mendis", team: "Sri Lanka", battingOrder: 5, role: "All-rounder", canBowl: true },
    { id: "sl_6", name: "Kusal Perera", team: "Sri Lanka", battingOrder: 6, role: "Wicketkeeper-Batsman", canBowl: false },
    { id: "sl_7", name: "Dasun Shanaka", team: "Sri Lanka", battingOrder: 7, role: "All-rounder", canBowl: true },
    { id: "sl_8", name: "Wanindu Hasaranga", team: "Sri Lanka", battingOrder: 8, role: "All-rounder", canBowl: true },
    { id: "sl_9", name: "Maheesh Theekshana", team: "Sri Lanka", battingOrder: 9, role: "Spin Bowler", canBowl: true },
    { id: "sl_10", name: "Matheesha Pathirana", team: "Sri Lanka", battingOrder: 10, role: "Fast Bowler", canBowl: true },
    { id: "sl_11", name: "Dilshan Madushanka", team: "Sri Lanka", battingOrder: 11, role: "Fast Bowler", canBowl: true },
  ],
};

// Build bowling rotation from a team's squad: fast bowlers, spin bowlers, then all-rounders.
function getBowlingLineup(teamName) {
  const squad = TEAM_SQUADS[teamName] || [];
  const fastBowlers = [];
  const spinBowlers = [];
  const allRounders = [];

  for (let i = 0; i < squad.length; i++) {
    const player = squad[i];
    if (!player.canBowl) {
      continue;
    }
    if (player.role === "Fast Bowler") {
      fastBowlers.push(player);
    } else if (player.role === "Spin Bowler") {
      spinBowlers.push(player);
    } else {
      allRounders.push(player);
    }
  }

  return [...fastBowlers, ...spinBowlers, ...allRounders];
}

function createInningsState(inningsNumber, battingTeam, bowlingTeam) {
  return {
    inningsNumber,
    battingTeam,
    bowlingTeam,
    strikerIndex: 0,
    nonStrikerIndex: 1,
    nextBatterIndex: 2,
    bowlerIndex: 0,
    totalRuns: 0,
    totalWickets: 0,
    legalBalls: 0,
    battingStats: {},
    bowlingStats: {},
  };
}

function getCurrentBatterInfo(state) {
  const squad = TEAM_SQUADS[state.battingTeam] || [];
  return squad[state.strikerIndex] || squad[0] || null;
}

function getCurrentBowlerInfo(state) {
  const bowlers = getBowlingLineup(state.bowlingTeam);
  if (bowlers.length === 0) {
    return null;
  }
  return bowlers[state.bowlerIndex % bowlers.length];
}

function getCurrentBatter(state) {
  const batter = getCurrentBatterInfo(state);
  return batter ? batter.name : "Batter";
}

function getCurrentBowler(state) {
  const bowler = getCurrentBowlerInfo(state);
  return bowler ? bowler.name : "Bowler";
}

function switchStrike(state) {
  const temp = state.strikerIndex;
  state.strikerIndex = state.nonStrikerIndex;
  state.nonStrikerIndex = temp;
}

// Update in-memory innings state and per-player stats after one delivery.
function applyDeliveryToState(state, delivery) {
  const batter = getCurrentBatterInfo(state);
  const bowler = getCurrentBowlerInfo(state);

  if (batter) {
    if (!state.battingStats[batter.id]) {
      state.battingStats[batter.id] = {
        id: batter.id,
        name: batter.name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
      };
    }
    state.battingStats[batter.id].runs += delivery.batRuns || 0;
    if (delivery.legal === true) {
      state.battingStats[batter.id].balls += 1;
    }
    if (delivery.batRuns === 4) {
      state.battingStats[batter.id].fours += 1;
    }
    if (delivery.batRuns === 6) {
      state.battingStats[batter.id].sixes += 1;
    }
    if (delivery.wicket === true) {
      state.battingStats[batter.id].isOut = true;
    }
  }

  if (bowler) {
    if (!state.bowlingStats[bowler.id]) {
      state.bowlingStats[bowler.id] = {
        id: bowler.id,
        name: bowler.name,
        runsConceded: 0,
        legalBalls: 0,
        wickets: 0,
      };
    }
    state.bowlingStats[bowler.id].runsConceded += delivery.totalRuns || 0;
    if (delivery.legal === true) {
      state.bowlingStats[bowler.id].legalBalls += 1;
    }
    if (delivery.wicket === true) {
      state.bowlingStats[bowler.id].wickets += 1;
    }
  }

  state.totalRuns = state.totalRuns + delivery.totalRuns;

  if (delivery.legal === true) {
    state.legalBalls = state.legalBalls + 1;
  }

  if (delivery.wicket === true) {
    state.totalWickets = state.totalWickets + 1;

    const squad = TEAM_SQUADS[state.battingTeam] || [];
    if (state.nextBatterIndex < squad.length) {
      state.strikerIndex = state.nextBatterIndex;
      state.nextBatterIndex = state.nextBatterIndex + 1;
    }
  } else if (delivery.batRuns % 2 === 1) {
    // Switch strike on odd batting runs (1, 3).
    switchStrike(state);
  }

  // When a legal ball finishes an over (6, 12, ...), change strike and rotate bowler.
  if (
    delivery.legal === true &&
    state.legalBalls > 0 &&
    state.legalBalls % 6 === 0
  ) {
    switchStrike(state);
    state.bowlerIndex = state.bowlerIndex + 1;
  }
}

function isInningsComplete(state, target = null) {
  if (state.legalBalls >= MAX_LEGAL_BALLS || state.totalWickets >= MAX_WICKETS) {
    return true;
  }
  // In innings 2, finish immediately once the batting team reaches the target.
  if (target !== null && state.totalRuns >= target) {
    return true;
  }
  return false;
}

// Compute winner and readable result text once both innings finish.
function calculateMatchResult(inningsOne, inningsTwo) {
  const runsA = inningsOne.totalRuns;
  const runsB = inningsTwo.totalRuns;

  if (runsB > runsA) {
    const wicketsLeft = Math.max(0, MAX_WICKETS - inningsTwo.totalWickets);
    return {
      winner: inningsTwo.battingTeam,
      result: `${inningsTwo.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? "" : "s"}`,
    };
  }

  if (runsA > runsB) {
    const runDiff = runsA - runsB;
    return {
      winner: inningsOne.battingTeam,
      result: `${inningsOne.battingTeam} won by ${runDiff} run${runDiff === 1 ? "" : "s"}`,
    };
  }

  return {
    winner: "tie",
    result: "Match tied",
  };
}

// Rebuild innings state from already-saved MongoDB balls after a server restart.
function rebuildInningsState(inningsInfo, savedBalls) {
  const state = createInningsState(
    inningsInfo.inningsNumber,
    inningsInfo.battingTeam,
    inningsInfo.bowlingTeam
  );

  for (let i = 0; i < savedBalls.length; i++) {
    applyDeliveryToState(state, savedBalls[i]);
  }

  return state;
}

export {
  MAX_OVERS,
  MAX_LEGAL_BALLS,
  MAX_WICKETS,
  TEAM_SQUADS,
  getBowlingLineup,
  createInningsState,
  getCurrentBatterInfo,
  getCurrentBowlerInfo,
  getCurrentBatter,
  getCurrentBowler,
  applyDeliveryToState,
  isInningsComplete,
  calculateMatchResult,
  rebuildInningsState,
};
