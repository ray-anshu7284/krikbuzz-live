import express from "express";
import {
  askMatch,
  getAskMatchHistory,
  deleteAskMatchHistory,
  getMatchCommentary,
} from "./ai.controller.js";
import { authenticate, optionalAuthenticate } from "../auth/auth.middleware.js";

const router = express.Router();

router.post("/ask", optionalAuthenticate, askMatch);
router.get("/ask/history/:matchId", authenticate, getAskMatchHistory);
router.delete("/ask/history/:matchId", authenticate, deleteAskMatchHistory);
router.get("/commentary/:matchId", getMatchCommentary);

export default router;
