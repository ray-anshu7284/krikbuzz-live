import Ball from "../modules/ball/ball.model.js";

// Convert a Mongoose ball document into a clean plain object for Socket.IO events.
function formatDelivery(ball) {
  return {
    matchId: ball.matchId,
    sessionId: ball.sessionId || null,
    seq: ball.seq,
    innings: ball.innings,
    over: ball.over,
    delivery: ball.delivery,
    batterId: ball.batterId || null,
    batter: ball.batter,
    bowlerId: ball.bowlerId || null,
    bowler: ball.bowler,
    batRuns: ball.batRuns,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    legal: ball.legal,
    wicket: ball.wicket,
    wicketType: ball.wicketType,
  };
}

// Retrieve deliveries saved after the client's last received sequence number.
async function getMissedDeliveries(matchId, since) {
  const sinceSeq = Number(since);

  if (!Number.isInteger(sinceSeq) || sinceSeq < 0) {
    const error = new Error('"since" must be a non-negative integer.');
    error.statusCode = 400;
    throw error;
  }

  // $gt means "greater than" in MongoDB.
  // sort({ seq: 1 }) returns deliveries in ascending order: 16, 17, 18...
  const balls = await Ball.find({
    matchId,
    seq: { $gt: sinceSeq },
  }).sort({ seq: 1 });

  const deliveries = [];
  for (let i = 0; i < balls.length; i++) {
    deliveries.push(formatDelivery(balls[i]));
  }

  return deliveries;
}

export { formatDelivery, getMissedDeliveries };
