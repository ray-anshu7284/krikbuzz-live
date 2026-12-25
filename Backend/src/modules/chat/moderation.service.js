const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
const MODERATION_TIMEOUT_MS = 15000;

function createServiceUnavailableError() {
  const error = new Error(
    "Message moderation service is temporarily unavailable."
  );
  error.statusCode = 503;
  return error;
}

// Check a chat message using the Gemini AI API.
// Returns { approved: boolean, reason: string | null }.
// Fails safely (throws 503) if the AI provider is unavailable or returns bad data.
async function moderateMessage(messageText) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

  if (!apiKey) {
    console.error("GEMINI_API_KEY is missing in environment variables.");
    throw createServiceUnavailableError();
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = [
    "You are a chat moderator for a live cricket match centre.",
    "Check the user message below for:",
    "- Hate speech or slurs",
    "- Harassment or personal attacks",
    "- Threats or violence",
    "- Abusive or vulgar language",
    "- Spam or harmful content",
    "Normal cricket banter, excitement, and polite criticism of gameplay are ALLOWED.",
    'Respond ONLY with JSON in this exact format: {"approved": true, "reason": null} or {"approved": false, "reason": "short generic reason"}.',
    `User message: ${JSON.stringify(messageText)}`,
  ].join("\n");

  let response = null;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(MODERATION_TIMEOUT_MS),
    });
  } catch (error) {
    console.error("Moderation request failed:", error.message);
    throw createServiceUnavailableError();
  }

  if (!response.ok) {
    console.error(`Moderation provider returned HTTP ${response.status}.`);
    throw createServiceUnavailableError();
  }

  let data = null;
  try {
    data = await response.json();
  } catch (_error) {
    console.error("Moderation provider returned invalid JSON.");
    throw createServiceUnavailableError();
  }

  // If Gemini's built-in safety filter blocked the prompt itself, reject the message.
  if (data.promptFeedback && data.promptFeedback.blockReason) {
    return {
      approved: false,
      reason: "The message violates chat community guidelines.",
    };
  }

  const candidate =
    data.candidates && data.candidates.length > 0 ? data.candidates[0] : null;

  if (candidate && candidate.finishReason === "SAFETY") {
    return {
      approved: false,
      reason: "The message violates chat community guidelines.",
    };
  }

  const rawText =
    candidate &&
    candidate.content &&
    candidate.content.parts &&
    candidate.content.parts.length > 0
      ? candidate.content.parts[0].text
      : null;

  if (!rawText) {
    console.error("Moderation provider returned an empty response.");
    throw createServiceUnavailableError();
  }

  try {
    const parsed = JSON.parse(rawText);

    if (typeof parsed.approved !== "boolean") {
      throw new Error("Missing boolean approved field.");
    }

    if (parsed.approved === true) {
      return {
        approved: true,
        reason: null,
      };
    }

    const reasonText =
      typeof parsed.reason === "string" && parsed.reason.trim().length > 0
        ? parsed.reason.trim()
        : "The message violates chat community guidelines.";

    return {
      approved: false,
      reason: reasonText,
    };
  } catch (_error) {
    console.error("Could not parse moderation decision JSON.");
    throw createServiceUnavailableError();
  }
}

export { moderateMessage };
