// Add up totalRuns from every saved delivery.
function calculateTotalRuns(balls) {
  let totalRuns = 0;

  for (let i = 0; i < balls.length; i++) {
    totalRuns = totalRuns + balls[i].totalRuns;
  }

  return totalRuns;
}

// Count how many wickets fell in the given deliveries.
function calculateTotalWickets(balls) {
  let totalWickets = 0;

  for (let i = 0; i < balls.length; i++) {
    if (balls[i].wicket === true) {
      totalWickets = totalWickets + 1;
    }
  }

  return totalWickets;
}

// Count only legal deliveries (wides and no-balls are skipped).
function calculateLegalBalls(balls) {
  let legalBalls = 0;

  for (let i = 0; i < balls.length; i++) {
    if (balls[i].legal === true) {
      legalBalls = legalBalls + 1;
    }
  }

  return legalBalls;
}

// Convert legal balls into cricket overs format (1 over = 6 legal balls).
// Example: 8 legal balls = 1 completed over + 2 balls = "1.2".
function calculateOvers(legalBalls) {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;

  return `${completedOvers}.${ballsInCurrentOver}`;
}

// Calculate run rate = total runs / (legal balls / 6).
function calculateRunRate(totalRuns, legalBalls) {
  if (legalBalls === 0) {
    return 0;
  }

  const oversAsDecimal = legalBalls / 6;
  const runRate = totalRuns / oversAsDecimal;

  return Number(runRate.toFixed(2));
}

export {
  calculateTotalRuns,
  calculateTotalWickets,
  calculateLegalBalls,
  calculateOvers,
  calculateRunRate,
};
