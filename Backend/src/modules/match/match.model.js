import mongoose from "mongoose";

// One innings entry inside a match document.
const inningsSchema = new mongoose.Schema(
  {
    inningsNumber: {
      type: Number,
      required: true,
    },
    battingTeam: {
      type: String,
      required: true,
      trim: true,
    },
    bowlingTeam: {
      type: String,
      required: true,
      trim: true,
    },
    totalRuns: {
      type: Number,
      default: 0,
    },
    totalWickets: {
      type: Number,
      default: 0,
    },
    legalBalls: {
      type: Number,
      default: 0,
    },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    // Our own readable ID (like "demo"). Separate from MongoDB's _id.
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    teamA: {
      type: String,
      required: true,
      trim: true,
    },
    teamB: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ["scheduled", "live", "completed"],
      default: "scheduled",
    },
    currentInnings: {
      type: Number,
      default: 1,
    },
    maxOvers: {
      type: Number,
      default: 5,
    },
    sessionNumber: {
      type: Number,
      default: 1,
    },
    sessionId: {
      type: String,
      default: null,
    },
    cycleId: {
      type: String,
      default: null,
    },
    target: {
      type: Number,
      default: null,
    },
    winner: {
      type: String,
      default: null,
    },
    result: {
      type: String,
      default: null,
    },
    inningsSummaries: {
      type: Array,
      default: [],
    },
    innings: {
      type: [inningsSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

const Match = mongoose.model("Match", matchSchema);

export default Match;
