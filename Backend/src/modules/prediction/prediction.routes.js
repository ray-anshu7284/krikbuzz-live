import express from "express";
import { authenticate } from "../auth/auth.middleware.js";
import {
  createPrediction,
  getOverPredictions,
  getMyPredictions,
} from "./prediction.controller.js";

const router = express.Router();

// All prediction routes require a valid JWT.
router.use(authenticate);

router.post("/", createPrediction);
router.get("/my", getMyPredictions);
router.get("/:matchId/:inningsNumber/:overNumber", getOverPredictions);

export default router;
