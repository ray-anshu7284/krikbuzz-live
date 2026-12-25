import express from "express";
import {
  getMatches,
  getMatchDetails,
  getMatchScore,
} from "./match.controller.js";

const router = express.Router();

router.get("/", getMatches);
router.get("/:matchId", getMatchDetails);
router.get("/:matchId/score", getMatchScore);

export default router;
