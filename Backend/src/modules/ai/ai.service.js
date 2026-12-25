const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
const AI_TIMEOUT_MS = 12000;
const MAX_TEMP_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 1000;

// Cooldown durations so we stop calling Gemini when quota or key errors happen.
const QUOTA_COOLDOWN_MS = 60 * 1000; // 1 minute
const INVALID_KEY_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

let cooldownUntil = 0;
let cooldownReason = null;

function createAiError(message, code = "AI_UNAVAILABLE", statusCode = 503) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setCooldown(durationMs, reason) {
  cooldownUntil = Date.now() + durationMs;
  cooldownReason = reason;
  const seconds = Math.ceil(durationMs / 1000);
  console.warn(
    `Gemini temporarily unavailable (${reason}). Cooldown active for ${seconds}s.`
  );
}

// Check whether Gemini can be called right now.
function isGeminiAvailable() {
  if (!process.env.GEMINI_API_KEY) {
    return false;
  }

  if (Date.now() < cooldownUntil) {
    return false;
  }

  if (cooldownUntil !== 0) {
    cooldownUntil = 0;
    cooldownReason = null;
  }

  return true;
}

// Helper for tests to clear cooldown state.
function resetAiCooldown() {
  cooldownUntil = 0;
  cooldownReason = null;
}

// Detect whether an HTTP response error is quota / rate-limit related.
function isQuotaError(status, bodyText) {
  if (status === 429) {
    return true;
  }
  const lower = (bodyText || "").toLowerCase();
  return lower.includes("quota") || lower.includes("resource_exhausted");
}

// Detect whether an HTTP error means the API key is invalid or unauthorized.
function isInvalidKeyError(status, bodyText) {
  if (status === 401 || status === 403) {
    return true;
  }
  const lower = (bodyText || "").toLowerCase();
  return lower.includes("api_key_invalid") || lower.includes("api key not valid");
}

// Send a prompt to Gemini with cooldown protection and controlled retries
// ONLY for temporary errors (timeouts, network errors, 5xx responses).
async function generateText(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

  if (!apiKey) {
    console.error("GEMINI_API_KEY is missing in environment variables.");
    throw createAiError("AI service is temporarily unavailable.", "AI_MISSING_KEY");
  }

  // Skip the API call completely while cooldown is active.
  if (Date.now() < cooldownUntil) {
    const remainingSec = Math.ceil((cooldownUntil - Date.now()) / 1000);
    console.warn(
      `Gemini temporarily unavailable (${cooldownReason}). Skipping call (${remainingSec}s remaining).`
    );
    throw createAiError("AI service is temporarily unavailable.", "AI_COOLDOWN");
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  for (let attempt = 0; attempt <= MAX_TEMP_RETRIES; attempt++) {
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
            temperature: 0.4,
          },
        }),
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
    } catch (error) {
      // Temporary timeout or network error: retry with exponential backoff.
      console.error(
        `AI request failed (attempt ${attempt + 1}/${MAX_TEMP_RETRIES + 1}):`,
        error.message
      );

      if (attempt < MAX_TEMP_RETRIES) {
        const delayMs = BASE_RETRY_DELAY_MS * Math.pow(2, attempt);
        await sleep(delayMs);
        continue;
      }

      throw createAiError(
        "AI service is temporarily unavailable.",
        "AI_NETWORK_ERROR"
      );
    }

    if (!response.ok) {
      let errorText = "";
      try {
        errorText = await response.text();
      } catch (_err) {
        errorText = "";
      }

      if (isQuotaError(response.status, errorText)) {
        console.error(
          `Gemini quota exceeded (HTTP ${response.status}). Entering cooldown.`
        );
        setCooldown(QUOTA_COOLDOWN_MS, "quota exceeded");
        throw createAiError(
          "Gemini API quota exceeded.",
          "AI_QUOTA_EXCEEDED",
          429
        );
      }

      if (isInvalidKeyError(response.status, errorText)) {
        console.error(
          `Gemini API key rejected (HTTP ${response.status}). Entering cooldown.`
        );
        setCooldown(INVALID_KEY_COOLDOWN_MS, "invalid API key");
        throw createAiError(
          "AI service is temporarily unavailable.",
          "AI_INVALID_KEY"
        );
      }

      // Temporary 5xx error: retry with exponential backoff.
      if (response.status >= 500 && attempt < MAX_TEMP_RETRIES) {
        console.warn(
          `Gemini temporary error HTTP ${response.status} (attempt ${attempt + 1}/${MAX_TEMP_RETRIES + 1}). Retrying...`
        );
        const delayMs = BASE_RETRY_DELAY_MS * Math.pow(2, attempt);
        await sleep(delayMs);
        continue;
      }

      console.error(`AI provider returned HTTP ${response.status}.`);
      throw createAiError(
        "AI service is temporarily unavailable.",
        "AI_HTTP_ERROR"
      );
    }

    let data = null;
    try {
      data = await response.json();
    } catch (_error) {
      console.error("AI provider returned invalid JSON.");
      throw createAiError("AI service is temporarily unavailable.", "AI_BAD_JSON");
    }

    const candidate =
      data.candidates && data.candidates.length > 0 ? data.candidates[0] : null;
    const text =
      candidate &&
      candidate.content &&
      candidate.content.parts &&
      candidate.content.parts.length > 0
        ? candidate.content.parts[0].text
        : "";

    const cleanedText = typeof text === "string" ? text.trim() : "";
    if (!cleanedText) {
      console.error("AI provider returned an empty response.");
      throw createAiError("AI service is temporarily unavailable.", "AI_EMPTY");
    }

    return cleanedText;
  }

  throw createAiError("AI service is temporarily unavailable.");
}

export { generateText, isGeminiAvailable, resetAiCooldown };
