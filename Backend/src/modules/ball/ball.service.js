import Ball from "./ball.model.js";
import { getMatchById } from "../match/match.service.js";

// Find the next sequence number for a match by reading the latest saved ball.
async function getNextSeq(matchId) {
  const lastBall = await Ball.findOne({ matchId }).sort({ seq: -1 });
  if (!lastBall) {
    return 1;
  }
  return lastBall.seq + 1;
}

// Save one delivery in MongoDB with a safe, increasing sequence number.
async function saveDelivery(deliveryData) {
  const batRuns = deliveryData.batRuns || 0;
  const extras = deliveryData.extras || 0;
  const totalRuns = batRuns + extras;

  // Retry briefly if two saves ever pick the same seq number at the same time.
  // The unique index on (matchId, seq) guarantees no duplicate can be saved.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const seq = await getNextSeq(deliveryData.matchId);

    try {
      const ball = await Ball.create({
        matchId: deliveryData.matchId,
        sessionId: deliveryData.sessionId || null,
        seq,
        innings: deliveryData.innings,
        over: deliveryData.over,
        delivery: deliveryData.delivery,
        batterId: deliveryData.batterId || null,
        batter: deliveryData.batter,
        bowlerId: deliveryData.bowlerId || null,
        bowler: deliveryData.bowler,
        batRuns,
        extras,
        extraType: deliveryData.extraType || null,
        totalRuns,
        legal: deliveryData.legal,
        wicket: Boolean(deliveryData.wicket),
        wicketType: deliveryData.wicket ? deliveryData.wicketType || "out" : null,
      });

      return ball;
    } catch (error) {
      if (error.code === 11000 && attempt < 3) {
        continue;
      }
      throw error;
    }
  }

  throw new Error("Could not save delivery after retrying sequence generation.");
}

// Get all deliveries for a match in sequence order.
// Supports optional inningsNumber and sinceSeq (returns balls with seq > sinceSeq).
async function getBallsByMatch(matchId, inningsNumber, sinceSeq) {
  await getMatchById(matchId);

  const filter = { matchId };
  if (inningsNumber !== undefined) {
    filter.innings = inningsNumber;
  }
  if (sinceSeq !== undefined) {
    filter.seq = { $gt: sinceSeq };
  }

  const balls = await Ball.find(filter).sort({ seq: 1 });
  return balls;
}

// Get one specific delivery using matchId and seq.
async function getBallBySequence(matchId, seq) {
  await getMatchById(matchId);

  const seqNumber = Number(seq);
  if (!Number.isInteger(seqNumber) || seqNumber < 1) {
    const error = new Error("Sequence number must be a positive integer.");
    error.statusCode = 400;
    throw error;
  }

  const ball = await Ball.findOne({ matchId, seq: seqNumber });
  if (!ball) {
    const error = new Error(
      `Ball with sequence ${seqNumber} not found for match "${matchId}".`
    );
    error.statusCode = 404;
    throw error;
  }

  return ball;
}

export { saveDelivery, getBallsByMatch, getBallBySequence };
