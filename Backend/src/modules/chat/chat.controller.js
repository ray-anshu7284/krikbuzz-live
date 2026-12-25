import { sendChatMessage, getMatchMessages } from "./chat.service.js";

// POST /api/chat/:matchId/messages (protected by authenticate middleware)
async function postMessage(req, res) {
  try {
    const matchId = req.params.matchId;
    const message = req.body ? req.body.message : undefined;

    // Sender identity ALWAYS comes from the verified JWT (req.user).
    const savedMessage = await sendChatMessage({
      userId: req.user.id,
      userName: req.user.name,
      matchId,
      message,
    });

    return res.status(201).json({
      success: true,
      message: "Message sent successfully.",
      data: savedMessage,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;

    if (statusCode === 422) {
      return res.status(422).json({
        success: false,
        message: error.message,
        reason: error.reason || "The message violates chat community guidelines.",
      });
    }

    if (statusCode === 429 && error.retryAfter) {
      res.set("Retry-After", String(error.retryAfter));
    }

    const message =
      statusCode === 500
        ? "Something went wrong while sending the message."
        : error.message;

    return res.status(statusCode).json({
      success: false,
      message,
    });
  }
}

// GET /api/chat/:matchId/messages?page=1&limit=20 (latest messages first)
async function getMessages(req, res) {
  try {
    const matchId = req.params.matchId;
    const page = req.query.page !== undefined ? req.query.page : 1;
    const limit = req.query.limit !== undefined ? req.query.limit : 20;

    const result = await getMatchMessages(matchId, page, limit);

    return res.status(200).json({
      success: true,
      matchId,
      messages: result.messages,
      pagination: result.pagination,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500
        ? "Something went wrong while fetching chat messages."
        : error.message;

    return res.status(statusCode).json({
      success: false,
      message,
    });
  }
}

export { postMessage, getMessages };
