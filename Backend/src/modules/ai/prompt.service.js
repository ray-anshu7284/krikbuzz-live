// Build a grounded prompt for generating one short cricket commentary line.
function buildCommentaryPrompt(ball) {
  const verifiedBallInfo = {
    innings: ball.innings,
    over: ball.overText || `${ball.over}.${ball.delivery}`,
    battingTeam: ball.battingTeam || null,
    currentScore: ball.currentScore || null,
    batsman: ball.batter,
    bowler: ball.bowler,
    runs: ball.batRuns,
    extras: ball.extras,
    extraType: ball.extraType || null,
    totalRuns: ball.totalRuns,
    legal: ball.legal,
    wicket: ball.wicket,
    wicketType: ball.wicketType || null,
  };

  return [
    "You are a live cricket commentator for Krikbuzz Live.",
    "Write ONE short, natural, engaging commentary sentence for the delivery below.",
    "Rules:",
    "- Use ONLY the verified facts provided in the JSON.",
    "- Do NOT invent runs, wickets, player names, bowling styles, fielding positions, or extra statistics.",
    "- Always use the exact batsman and bowler names supplied in the JSON.",
    "- Vary your wording naturally so it does not sound repetitive.",
    "- Return plain text only (no quotes, no markdown, no bullet points).",
    `Verified delivery data: ${JSON.stringify(verifiedBallInfo)}`,
  ].join("\n");
}

// Build a grounded prompt for turning verified database stats into one clear sentence.
function buildAskMatchPrompt(question, verifiedData) {
  return [
    "You are the Ask the Match assistant for Krikbuzz Live.",
    "Answer the user's question using ONLY the verified match data JSON below.",
    "Rules:",
    "- Keep the answer to one clear, concise sentence.",
    "- Do NOT invent, guess, or calculate any extra statistics.",
    "- Reproduce every number and name exactly as given.",
    "- Return plain text only (no quotes, no markdown).",
    `User question: ${JSON.stringify(question)}`,
    `Verified match data: ${JSON.stringify(verifiedData)}`,
  ].join("\n");
}

// Step 1 of conversational Ask the Match: ask Gemini to understand ANY free-text cricket
// question, resolve follow-up references, and pick ONLY allowlisted data slices.
function buildPlannerPrompt({
  question,
  matchSnapshot,
  knownPlayers,
  conversationHistory,
  lastContext,
}) {
  const allowedTools = [
    "match_overview",
    "current_innings_summary",
    "innings_summary",
    "batting_scorecard",
    "bowling_scorecard",
    "player_batting",
    "player_bowling",
    "partnerships",
    "over_breakdown",
    "last_over",
    "current_and_previous_batters",
    "boundaries",
    "extras",
    "team_comparison",
    "player_comparison",
    "fall_of_wickets",
    "recent_balls",
  ];

  const recentTurns = (conversationHistory || []).slice(-8).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  return [
    "You are a query planner for Krikbuzz Live's Ask the Match cricket assistant.",
    "Understand the user's free-text question using the match snapshot and recent conversation.",
    "Return ONLY valid JSON (no markdown, no explanation, no backticks) matching this exact schema:",
    "{",
    '  "inScope": boolean,',
    '  "intent": string,',
    '  "resolvedQuestion": string,',
    '  "dataNeeds": string[],',
    '  "inningsScope": "current" | 1 | 2 | "both",',
    '  "players": string[],',
    '  "overNumbers": number[],',
    '  "needsExplanation": boolean',
    "}",
    "Rules:",
    `- "dataNeeds" MUST only contain values from: ${JSON.stringify(allowedTools)}.`,
    '- Set "inScope": false ONLY if the question is clearly unrelated to cricket or this match (e.g., weather, movies, coding, politics, general trivia).',
    '- Resolve pronouns ("he", "him", "his", "she", "that batter", "that bowler", "same player") using recent conversation and "lastContext". Put the resolved full player name(s) in "players" and rewrite "resolvedQuestion".',
    '- If the user mentions "first innings" / "innings 1" / Team A while Team B is batting, set "inningsScope": 1.',
    '- If the user mentions "second innings" / "innings 2" / chase, set "inningsScope": 2.',
    '- If the user compares both teams or asks about the whole match, set "inningsScope": "both".',
    '- Otherwise set "inningsScope": "current".',
    '- If the user asks about a specific over (e.g., "over 3", "third over"), put the 1-based number in "overNumbers" and include "over_breakdown".',
    '- If the user asks about "previous over" or "last over", include "last_over".',
    '- If the user asks why/how/analysis/comparison, set "needsExplanation": true and include all relevant dataNeeds.',
    `- Match snapshot: ${JSON.stringify({
      match: `${matchSnapshot.teamA} vs ${matchSnapshot.teamB}`,
      status: matchSnapshot.status,
      currentInnings: matchSnapshot.currentInnings,
      maxOvers: matchSnapshot.maxOvers,
      target: matchSnapshot.target,
      result: matchSnapshot.result,
    })}`,
    `- Known players in this match: ${JSON.stringify(knownPlayers)}`,
    `- Last context hints: ${JSON.stringify(lastContext || {})}`,
    `- Recent conversation: ${JSON.stringify(recentTurns)}`,
    `- User question: ${JSON.stringify(question)}`,
  ].join("\n");
}

// Step 2 of conversational Ask the Match: turn verified MongoDB stats into a natural,
// insightful cricket analyst response while clearly distinguishing facts from interpretation.
function buildConversationalAnswerPrompt({
  question,
  resolvedQuestion,
  conversationHistory,
  verifiedData,
  unavailableNotes,
  needsExplanation,
}) {
  const recentTurns = (conversationHistory || []).slice(-6).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  return [
    "You are Krikbuzz Live's intelligent cricket analyst answering a fan's live-match question.",
    "Speak naturally like a knowledgeable commentator — clear, engaging, and concise (usually 1–4 sentences, never robotic or repetitive).",
    "Strict grounding rules:",
    "- Use ONLY the verified match data JSON below for all scores, wickets, overs, balls, strike rates, economies, partnerships, player names, and team stats.",
    "- NEVER invent, estimate, or guess missing statistics, player names, dismissals, pitch conditions, weather, or commentary facts.",
    "- Do NOT mix innings 1 and innings 2 statistics; clearly mention which innings or team a stat belongs to when relevant.",
    "- If any requested information is missing or covered by 'unavailableNotes', clearly tell the user what is unavailable.",
    needsExplanation
      ? "- For why/how/comparison/situation questions, state the verified facts first, then give a short, clearly phrased cricket interpretation based only on those facts (e.g., 'Based on these numbers...')."
      : "- Keep the response direct and conversational; add brief analytical context only if it helps.",
    "- Do NOT dump raw JSON or mention database field names.",
    "- Return plain text only (no markdown headings or tables).",
    `- Recent conversation: ${JSON.stringify(recentTurns)}`,
    `- Original question: ${JSON.stringify(question)}`,
    resolvedQuestion && resolvedQuestion !== question
      ? `- Resolved question: ${JSON.stringify(resolvedQuestion)}`
      : "",
    unavailableNotes && unavailableNotes.length > 0
      ? `- Unavailable notes: ${JSON.stringify(unavailableNotes)}`
      : "",
    `- Verified match data: ${JSON.stringify(verifiedData)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export {
  buildCommentaryPrompt,
  buildAskMatchPrompt,
  buildPlannerPrompt,
  buildConversationalAnswerPrompt,
};
