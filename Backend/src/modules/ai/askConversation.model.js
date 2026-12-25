import mongoose from "mongoose";

const askMessageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ["user", "assistant"],
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
    resolvedQuestion: {
      type: String,
      default: null,
    },
    questionType: {
      type: String,
      default: null,
    },
    inScope: {
      type: Boolean,
      default: true,
    },
    aiFormatted: {
      type: Boolean,
      default: false,
    },
    entities: {
      players: { type: [String], default: [] },
      innings: { type: Number, default: null },
      overNumber: { type: Number, default: null },
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const askConversationSchema = new mongoose.Schema(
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
    // Ties conversation context to a specific match run (important when demo resets).
    cycleId: {
      type: String,
      default: null,
    },
    messages: {
      type: [askMessageSchema],
      default: [],
    },
    // Lightweight context hints used for fast pronoun resolution in follow-ups.
    lastPlayers: {
      type: [String],
      default: [],
    },
    lastInnings: {
      type: Number,
      default: null,
    },
    lastOverNumber: {
      type: Number,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "askconversations",
  }
);

// One conversation document per user + match (history is capped with $slice).
askConversationSchema.index({ userId: 1, matchId: 1 }, { unique: true });

const AskConversation = mongoose.model("AskConversation", askConversationSchema);

export default AskConversation;
