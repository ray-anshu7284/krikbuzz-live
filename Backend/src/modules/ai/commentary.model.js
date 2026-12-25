import mongoose from "mongoose";

const commentarySchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    inningsNumber: {
      type: Number,
      required: true,
    },
    ballSeq: {
      type: Number,
      required: true,
    },
    over: {
      type: Number,
      required: true,
    },
    delivery: {
      type: Number,
      required: true,
    },
    commentary: {
      type: String,
      required: true,
      trim: true,
    },
    source: {
      type: String,
      enum: ["gemini", "fallback"],
      default: "gemini",
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate commentary records for the same delivery.
commentarySchema.index(
  { matchId: 1, inningsNumber: 1, ballSeq: 1 },
  { unique: true }
);

const Commentary = mongoose.model("Commentary", commentarySchema);

export default Commentary;
