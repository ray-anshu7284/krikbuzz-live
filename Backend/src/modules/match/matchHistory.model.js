import mongoose from "mongoose";

// Compact final summary of each completed demo match (minimizes Atlas storage).
const matchHistorySchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    sessionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    sessionNumber: {
      type: Number,
      required: true,
    },
    teamA: {
      type: String,
      required: true,
    },
    teamB: {
      type: String,
      required: true,
    },
    teamAScore: {
      type: String,
      required: true,
    },
    teamBScore: {
      type: String,
      required: true,
    },
    target: {
      type: Number,
      default: null,
    },
    winner: {
      type: String,
      required: true,
    },
    result: {
      type: String,
      required: true,
    },
    completedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

const MatchHistory = mongoose.model("MatchHistory", matchHistorySchema);

export default MatchHistory;
