import express from "express";
import { authenticate } from "../auth/auth.middleware.js";
import { postMessage, getMessages } from "./chat.controller.js";

const router = express.Router();

// Public read-only access to approved chat history (paginated).
router.get("/:matchId/messages", getMessages);

// Sending a message requires a valid JWT.
router.post("/:matchId/messages", authenticate, postMessage);

export default router;
