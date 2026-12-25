import mongoose from "mongoose";

const MAX_MESSAGE_LENGTH = 500;

const chatSchema = new mongoose.Schema(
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
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: MAX_MESSAGE_LENGTH,
    },
    status: {
      type: String,
      enum: ["approved", "rejected"],
      required: true,
    },
    moderationReason: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Speeds up fetching approved messages for a match sorted by newest first.
chatSchema.index({ matchId: 1, status: 1, createdAt: -1 });

const Chat = mongoose.model("Chat", chatSchema);

export { MAX_MESSAGE_LENGTH };
export default Chat;
