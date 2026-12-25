import express from "express";
import { getMatchBalls, getSingleBall } from "./ball.controller.js";

const router = express.Router();

router.get("/:matchId/balls", getMatchBalls);
router.get("/:matchId/balls/:seq", getSingleBall);

export default router;
