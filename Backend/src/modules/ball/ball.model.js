import mongoose from "mongoose";

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    sessionId: {
      type: String,
      default: null,
      trim: true,
    },
    seq: {
      type: Number,
      required: true,
    },
    innings: {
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
    batterId: {
      type: String,
      default: null,
      trim: true,
    },
    batter: {
      type: String,
      required: true,
      trim: true,
    },
    bowlerId: {
      type: String,
      default: null,
      trim: true,
    },
    bowler: {
      type: String,
      required: true,
      trim: true,
    },
    batRuns: {
      type: Number,
      default: 0,
    },
    extras: {
      type: Number,
      default: 0,
    },
    extraType: {
      type: String,
      enum: ["wide", "no-ball", null],
      default: null,
    },
    totalRuns: {
      type: Number,
      default: 0,
    },
    legal: {
      type: Boolean,
      required: true,
    },
    wicket: {
      type: Boolean,
      default: false,
    },
    wicketType: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent saving the same sequence number twice for the same match.
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

const Ball = mongoose.model("Ball", ballSchema);

export default Ball;
