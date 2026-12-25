import mongoose from "mongoose";

const inningsSummarySchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    inningsNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    cycleId: {
      type: String,
      required: true,
      trim: true,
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
    highlights: {
      type: [String],
      required: true,
      validate: {
        validator(list) {
          return Array.isArray(list) && list.length === 3;
        },
        message: "Innings summary must contain exactly 3 highlights.",
      },
    },
    source: {
      type: String,
      enum: ["gemini", "fallback"],
      default: "fallback",
    },
    stats: {
      totalRuns: { type: Number, default: 0 },
      totalWickets: { type: Number, default: 0 },
      overs: { type: String, default: "0.0" },
      fours: { type: Number, default: 0 },
      sixes: { type: Number, default: 0 },
      extras: { type: Number, default: 0 },
      topBatter: {
        name: { type: String, default: null },
        runs: { type: Number, default: 0 },
      },
      topBowler: {
        name: { type: String, default: null },
        wickets: { type: Number, default: 0 },
      },
    },
    generatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    collection: "inningssummaries",
  }
);

// Maintain only ONE document per matchId + inningsNumber forever.
// Repeated demo restarts update the existing document in place via upsert.
inningsSummarySchema.index(
  { matchId: 1, inningsNumber: 1 },
  { unique: true }
);

// Fast lookup for summaries belonging to the currently active cycle.
inningsSummarySchema.index({ matchId: 1, cycleId: 1 });

const InningsSummary = mongoose.model("InningsSummary", inningsSummarySchema);

export default InningsSummary;
