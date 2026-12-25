import Commentary from "./commentary.model.js";
import { buildCommentaryPrompt } from "./prompt.service.js";
import { generateText, isGeminiAvailable } from "./ai.service.js";
import { redis, publishEvent } from "../../config/redis.js";

const COMMENTARY_CHANNEL = "match:commentary";
const CACHE_TTL_SECONDS = 3600; // 1 hour (per-delivery session cache)
const REUSE_CACHE_TTL_SECONDS = 86400; // 24 hours (reusable across rematches)
const LOCK_TTL_SECONDS = 30;
const LOCK_WAIT_ATTEMPTS = 8;
const LOCK_WAIT_MS = 250;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Unique key per delivery (includes sessionId so restarted demo matches never collide).
function getCommentaryCacheKey(matchId, inningsNumber, ballSeq, sessionId = null) {
  if (sessionId) {
    return `commentary:${matchId}:${sessionId}:${inningsNumber}:${ballSeq}`;
  }
  return `commentary:${matchId}:${inningsNumber}:${ballSeq}`;
}

function getCommentaryLockKey(matchId, inningsNumber, ballSeq, sessionId = null) {
  if (sessionId) {
    return `commentary:lock:${matchId}:${sessionId}:${inningsNumber}:${ballSeq}`;
  }
  return `commentary:lock:${matchId}:${inningsNumber}:${ballSeq}`;
}

function getDeliveryOutcomeKey(ball) {
  if (ball.wicket === true) {
    return `wicket_${ball.wicketType || "out"}`;
  }
  if (ball.extraType) {
    return `extra_${ball.extraType}`;
  }
  return `runs_${ball.batRuns || 0}`;
}

// Reusable template key keyed by outcome only.
// Stored commentary uses {{batter}} and {{bowler}} placeholders so rematches and
// different players reuse templates with the CURRENT delivery's real names.
function getReusableCommentaryKey(ball) {
  const outcome = getDeliveryOutcomeKey(ball);
  return `commentary:template:${outcome}`;
}

// Convert a Gemini commentary sentence into a reusable template by replacing
// exact player names with placeholders.
function toDynamicTemplate(text, batter, bowler) {
  let template = text;
  if (batter) {
    template = template.replaceAll(batter, "{{batter}}");
  }
  if (bowler) {
    template = template.replaceAll(bowler, "{{bowler}}");
  }
  return template;
}

// Fill {{batter}} and {{bowler}} placeholders with the current delivery's names.
// Uses safe generic descriptions only if a player name is missing.
function applyPlayerNames(template, batter, bowler) {
  const safeBatter = batter && batter.trim() ? batter.trim() : "the batter";
  const safeBowler = bowler && bowler.trim() ? bowler.trim() : "the bowler";
  return template
    .replaceAll("{{batter}}", safeBatter)
    .replaceAll("{{bowler}}", safeBowler);
}

function formatCommentaryPayload(doc) {
  return {
    matchId: doc.matchId,
    inningsNumber: doc.inningsNumber,
    ballSeq: doc.ballSeq,
    over: doc.over,
    delivery: doc.delivery,
    commentary: doc.commentary,
    source: doc.source || "gemini",
  };
}

// Pick one template deterministically using ball sequence so wording varies naturally.
function pickTemplate(templates, seq) {
  const index = Math.abs(Number(seq) || 0) % templates.length;
  return templates[index];
}

// Decide whether a delivery is important enough to call Gemini.
// Ordinary balls (dot, 1, 2, 3, normal extras) use fast local commentary to save quota.
function shouldUseGemini(ball) {
  if (ball.wicket === true) {
    return true;
  }
  if (ball.batRuns === 4 || ball.batRuns === 6) {
    return true;
  }
  if (ball.isMaidenOver === true || ball.isBigOver === true) {
    return true;
  }
  if (ball.isInningsComplete === true) {
    return true;
  }
  return false;
}

// Local template-based fallback commentary using actual batter and bowler names.
function generateFallbackCommentary(ball) {
  const batter = ball.batter || "The batter";
  const bowler = ball.bowler || "The bowler";
  const seq = ball.seq || 0;

  if (ball.wicket === true) {
    return pickTemplate(
      [
        `OUT! ${bowler} gets the breakthrough as ${batter} loses his wicket.`,
        `Big breakthrough! ${bowler} gets the wicket of ${batter}.`,
        `Wicket! ${bowler} strikes and sends ${batter} back.`,
      ],
      seq
    );
  }

  if (ball.extraType === "wide") {
    return pickTemplate(
      [
        `Wide ball from ${bowler}. An extra run added to the total.`,
        `${bowler} strays down the line and concedes a wide.`,
      ],
      seq
    );
  }

  if (ball.extraType === "no-ball") {
    return pickTemplate(
      [
        `No-ball by ${bowler}! Free extra run awarded while ${batter} waits for the next delivery.`,
        `${bowler} oversteps and concedes a no-ball against ${batter}.`,
      ],
      seq
    );
  }

  if (ball.extras > 0 && ball.batRuns === 0) {
    return `${bowler} bowls it past the bat and ${ball.extras} extra run(s) are added to the total.`;
  }

  if (ball.batRuns === 6) {
    return pickTemplate(
      [
        `Massive hit! ${batter} launches ${bowler} for a huge six!`,
        `All the way! ${batter} sends ${bowler}'s delivery soaring over the ropes for six.`,
      ],
      seq
    );
  }

  if (ball.batRuns === 4) {
    return pickTemplate(
      [
        `What a shot! ${batter} finds the boundary with a beautiful four off ${bowler}.`,
        `Excellent shot by ${batter}! He finds the boundary against ${bowler}.`,
      ],
      seq
    );
  }

  if (ball.batRuns === 3) {
    return pickTemplate(
      [
        `Great running between the wickets! ${batter} takes three runs off ${bowler}.`,
        `${batter} pushes it deep and comes back for three quick runs against ${bowler}.`,
      ],
      seq
    );
  }

  if (ball.batRuns === 2) {
    return pickTemplate(
      [
        `Good placement by ${batter}. Easily comes back for two runs against ${bowler}.`,
        `${batter} works the delivery from ${bowler} into the gap for two.`,
      ],
      seq
    );
  }

  if (ball.batRuns === 1) {
    return pickTemplate(
      [
        `${batter} pushes the ball into the gap and takes a single off ${bowler}.`,
        `${batter} plays it safely off ${bowler} and rotates the strike for a single.`,
      ],
      seq
    );
  }

  if (ball.totalRuns === 0) {
    return pickTemplate(
      [
        `${batter} plays it safely and takes no run. Excellent delivery from ${bowler}.`,
        `Good delivery from ${bowler}. ${batter} keeps it out.`,
        `Dot ball! Tight bowling from ${bowler} keeps ${batter} quiet.`,
      ],
      seq
    );
  }

  return `${batter} scores ${ball.totalRuns} run(s) off ${bowler}.`;
}

// Check Redis safely; returns null if missing or Redis is unavailable.
async function getCachedCommentary(cacheKey) {
  if (!redis || redis.status !== "ready") {
    return null;
  }

  try {
    const raw = await redis.get(cacheKey);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw);
  } catch (error) {
    console.warn("Redis commentary cache read failed:", error.message);
    return null;
  }
}

// Save commentary payload into Redis with expiration.
async function setCachedCommentary(cacheKey, payload) {
  if (!redis || redis.status !== "ready") {
    return;
  }

  try {
    await redis.set(cacheKey, JSON.stringify(payload), "EX", CACHE_TTL_SECONDS);
  } catch (error) {
    console.warn("Redis commentary cache write failed:", error.message);
  }
}

// Try to acquire a short Redis lock so simultaneous requests don't call Gemini twice.
async function acquireLock(lockKey) {
  if (!redis || redis.status !== "ready") {
    return "no-redis";
  }

  try {
    const result = await redis.set(lockKey, "1", "EX", LOCK_TTL_SECONDS, "NX");
    return result === "OK" ? "acquired" : "busy";
  } catch (_error) {
    return "no-redis";
  }
}

async function releaseLock(lockKey) {
  if (!redis || redis.status !== "ready") {
    return;
  }

  try {
    await redis.del(lockKey);
  } catch (_error) {
    // Lock expires automatically via TTL.
  }
}

// Wait briefly if another request is already generating commentary for the same delivery.
async function waitForCachedCommentary(cacheKey) {
  for (let i = 0; i < LOCK_WAIT_ATTEMPTS; i++) {
    await sleep(LOCK_WAIT_MS);
    const cached = await getCachedCommentary(cacheKey);
    if (cached) {
      return cached;
    }
  }
  return null;
}

// Main flow for generating, caching, saving, and broadcasting commentary:
// 1. Check Redis cache
// 2. Check MongoDB (and populate Redis cache if found)
// 3. Acquire Redis lock (prevents duplicate concurrent Gemini calls)
// 4. Call Gemini if available (otherwise use local template fallback)
// 5. Save in MongoDB, store in Redis cache, and broadcast match:commentary
async function generateAndSaveCommentary(ballData) {
  const matchId = ballData.matchId;
  const inningsNumber = ballData.innings;
  const ballSeq = ballData.seq;
  const sessionId = ballData.sessionId || null;
  const cacheKey = getCommentaryCacheKey(matchId, inningsNumber, ballSeq, sessionId);
  const lockKey = getCommentaryLockKey(matchId, inningsNumber, ballSeq, sessionId);

  // Step 1: Check Redis cache first.
  const cached = await getCachedCommentary(cacheKey);
  if (cached) {
    console.log(`Cached commentary returned for Ball #${ballSeq} (${matchId}).`);
    return cached;
  }

  // Step 2: Check MongoDB in case commentary was saved before or cache expired.
  const existing = await Commentary.findOne({
    matchId,
    inningsNumber,
    ballSeq,
  });
  if (existing) {
    const existingPayload = formatCommentaryPayload(existing);
    await setCachedCommentary(cacheKey, existingPayload);
    console.log(
      `Cached commentary returned from MongoDB for Ball #${ballSeq} (${matchId}).`
    );
    return existingPayload;
  }

  // Step 3: Prevent simultaneous Gemini calls for the same delivery.
  const lockStatus = await acquireLock(lockKey);
  if (lockStatus === "busy") {
    const waited = await waitForCachedCommentary(cacheKey);
    if (waited) {
      console.log(
        `Cached commentary returned after lock wait for Ball #${ballSeq} (${matchId}).`
      );
      return waited;
    }
    const afterWaitDoc = await Commentary.findOne({
      matchId,
      inningsNumber,
      ballSeq,
    });
    if (afterWaitDoc) {
      return formatCommentaryPayload(afterWaitDoc);
    }
  }

  try {
    // Re-check cache once inside the lock to avoid duplicate generation.
    const cachedAgain = await getCachedCommentary(cacheKey);
    if (cachedAgain) {
      console.log(
        `Cached commentary returned for Ball #${ballSeq} (${matchId}).`
      );
      return cachedAgain;
    }

    // Step 4: Choose commentary source:
    //   a) Ordinary delivery -> fast local fallback (saves Gemini quota)
    //   b) Important delivery -> reuse rematch Redis cache if same outcome + batter + bowler
    //   c) Otherwise call Gemini if available (fallback if unavailable/cooldown)
    let commentaryText = "";
    let source = "gemini";
    const reuseKey = getReusableCommentaryKey(ballData);

    if (!shouldUseGemini(ballData)) {
      commentaryText = generateFallbackCommentary(ballData);
      source = "fallback";
      console.log(
        `Fallback commentary used for Ball #${ballSeq} (${matchId}) (ordinary delivery — Gemini skipped).`
      );
    } else {
      const reusable = await getCachedCommentary(reuseKey);

      if (reusable && typeof reusable.template === "string" && reusable.template.length > 0) {
        commentaryText = applyPlayerNames(
          reusable.template,
          ballData.batter,
          ballData.bowler
        );
        source = "gemini";
        console.log(
          `Reused cached commentary template for Ball #${ballSeq} (${matchId}).`
        );
      } else if (isGeminiAvailable()) {
        try {
          const prompt = buildCommentaryPrompt(ballData);
          commentaryText = await generateText(prompt);
          console.log(
            `Gemini commentary generated successfully for Ball #${ballSeq} (${matchId}).`
          );

          // Save dynamic template (with {{batter}}/{{bowler}} placeholders)
          // only if both exact names appear so placeholders never mismatch.
          if (
            redis &&
            redis.status === "ready" &&
            ballData.batter &&
            ballData.bowler &&
            commentaryText.includes(ballData.batter) &&
            commentaryText.includes(ballData.bowler)
          ) {
            try {
              const template = toDynamicTemplate(
                commentaryText,
                ballData.batter,
                ballData.bowler
              );
              await redis.set(
                reuseKey,
                JSON.stringify({ template }),
                "EX",
                REUSE_CACHE_TTL_SECONDS
              );
            } catch (_cacheErr) {
              // Ignore cache write errors safely.
            }
          }
        } catch (_error) {
          commentaryText = generateFallbackCommentary(ballData);
          source = "fallback";
          console.log(
            `Fallback commentary used for Ball #${ballSeq} (${matchId}).`
          );
        }
      } else {
        commentaryText = generateFallbackCommentary(ballData);
        source = "fallback";
        console.log(
          `Fallback commentary used for Ball #${ballSeq} (${matchId}) (Gemini unavailable/cooldown).`
        );
      }
    }

    // Step 5: Save in MongoDB, cache in Redis, and broadcast.
    try {
      const saved = await Commentary.create({
        matchId,
        inningsNumber,
        ballSeq,
        over: ballData.over,
        delivery: ballData.delivery,
        commentary: commentaryText,
        source,
      });

      const payload = formatCommentaryPayload(saved);
      await setCachedCommentary(cacheKey, payload);
      await publishEvent(COMMENTARY_CHANNEL, payload);

      return payload;
    } catch (error) {
      if (error.code === 11000) {
        const duplicateDoc = await Commentary.findOne({
          matchId,
          inningsNumber,
          ballSeq,
        });
        if (duplicateDoc) {
          const dupPayload = formatCommentaryPayload(duplicateDoc);
          await setCachedCommentary(cacheKey, dupPayload);
          return dupPayload;
        }
      }
      throw error;
    }
  } finally {
    if (lockStatus === "acquired") {
      await releaseLock(lockKey);
    }
  }
}

// Retrieve stored commentary lines for a match in sequence order.
async function getCommentaryByMatch(matchId) {
  const docs = await Commentary.find({ matchId }).sort({ ballSeq: 1 });
  const list = [];

  for (let i = 0; i < docs.length; i++) {
    list.push(formatCommentaryPayload(docs[i]));
  }

  return list;
}

export {
  COMMENTARY_CHANNEL,
  getCommentaryCacheKey,
  getReusableCommentaryKey,
  toDynamicTemplate,
  applyPlayerNames,
  shouldUseGemini,
  generateFallbackCommentary,
  generateAndSaveCommentary,
  getCommentaryByMatch,
};
