import mongoose from "mongoose";

const PREDICTION_BUCKETS = ["0-5", "6-10", "11+"];

const predictionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    inningsNumber: {
      type: Number,
      required: true,
    },
    // Human-friendly 1-based over number (over 1 = balls stored with over: 0).
    overNumber: {
      type: Number,
      required: true,
    },
    predictedBucket: {
      type: String,
      enum: PREDICTION_BUCKETS,
      required: true,
    },
    points: {
      type: Number,
      default: 0,
    },
    isEvaluated: {
      type: Boolean,
      default: false,
    },
    actualRuns: {
      type: Number,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Enforce one prediction per user per over in an innings of a match.
predictionSchema.index(
  { userId: 1, matchId: 1, inningsNumber: 1, overNumber: 1 },
  { unique: true }
);

const Prediction = mongoose.model("Prediction", predictionSchema);

export { PREDICTION_BUCKETS };
export default Prediction;
