import { getBallsByMatch, getBallBySequence } from "./ball.service.js";

// GET /api/matches/:matchId/balls?since=<seq>
async function getMatchBalls(req, res) {
  try {
    const matchId = req.params.matchId;
    let sinceSeq = undefined;

    if (req.query.since !== undefined && req.query.since !== "") {
      sinceSeq = Number(req.query.since);
      if (!Number.isInteger(sinceSeq) || sinceSeq < 0) {
        return res.status(400).json({
          message: '"since" must be a non-negative integer.',
        });
      }
    }

    const balls = await getBallsByMatch(matchId, undefined, sinceSeq);

    return res.status(200).json({
      matchId,
      count: balls.length,
      balls,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while fetching deliveries."
        : error.message;

    return res.status(statusCode).json({ message });
  }
}

// GET /api/matches/:matchId/balls/:seq
async function getSingleBall(req, res) {
  try {
    const ball = await getBallBySequence(req.params.matchId, req.params.seq);
    return res.status(200).json({ ball });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while fetching the delivery."
        : error.message;

    return res.status(statusCode).json({ message });
  }
}

export { getMatchBalls, getSingleBall };
