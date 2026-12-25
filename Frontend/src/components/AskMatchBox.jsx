import { useEffect, useRef } from "react";

const SUGGESTIONS = [
  "Who is the top scorer and what is his strike rate?",
  "How many runs were scored in the previous over?",
  "What is the highest partnership so far?",
  "Compare both teams' performances so far",
  "How is the bowling attack performing?",
  "What does the batting team need from here?",
];

function AskMatchBox({
  question,
  onChangeQuestion,
  onAsk,
  onClearHistory,
  messages,
  loading,
  error,
  isAuthenticated,
}) {
  const bottomRef = useRef(null);

  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading]);

  function handleSubmit(event) {
    event.preventDefault();
    onAsk(question);
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Ask the Match AI</h2>
          <p className="mt-1 text-sm text-slate-400">
            Ask anything about the live match — players, overs, partnerships,
            comparisons, or follow-ups like &ldquo;How many balls did he face?&rdquo;.
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            disabled={loading}
            onClick={onClearHistory}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 transition hover:border-red-400/60 hover:text-red-300 disabled:opacity-50"
          >
            Clear chat
          </button>
        )}
      </div>

      {/* Optional example questions — users can type any custom question */}
      <div className="mt-4 flex flex-wrap gap-2">
        {SUGGESTIONS.map((text) => (
          <button
            key={text}
            type="button"
            disabled={loading}
            onClick={() => onAsk(text)}
            className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 transition hover:border-emerald-400 hover:text-emerald-300 disabled:opacity-50"
          >
            {text}
          </button>
        ))}
      </div>

      {/* Conversation thread */}
      <div className="mt-5 max-h-[26rem] space-y-3 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-4">
        {messages.length === 0 && !loading ? (
          <div className="py-8 text-center">
            <p className="text-sm font-medium text-slate-300">
              Start a conversation about this match
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {isAuthenticated
                ? "Your conversation is saved to your account for follow-up questions."
                : "Sign in to save chat history across refreshes. Follow-ups still work in this session."}
            </p>
          </div>
        ) : (
          messages.map((entry, idx) => {
            const isUser = entry.role === "user";
            return (
              <div
                key={idx}
                className={`flex ${isUser ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? "bg-emerald-500/20 text-emerald-100 border border-emerald-500/30"
                      : entry.inScope === false
                        ? "bg-amber-500/10 text-amber-200 border border-amber-500/30"
                        : "bg-slate-900 text-slate-100 border border-slate-800"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{entry.content}</p>

                  {!isUser && (
                    <>
                      {Array.isArray(entry.unavailableNotes) &&
                        entry.unavailableNotes.length > 0 && (
                          <p className="mt-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300">
                            {entry.unavailableNotes.join(" ")}
                          </p>
                        )}

                      {Array.isArray(entry.verifiedFacts) &&
                        entry.verifiedFacts.length > 0 && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-[11px] font-medium text-emerald-400 hover:text-emerald-300">
                              Verified match facts
                            </summary>
                            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-400">
                              {entry.verifiedFacts.map((fact, fIdx) => (
                                <li key={fIdx}>{fact}</li>
                              ))}
                            </ul>
                          </details>
                        )}

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span
                          className={`rounded-full px-2 py-0.5 ${
                            entry.inScope === false
                              ? "bg-amber-500/15 text-amber-300"
                              : entry.aiFormatted
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {entry.inScope === false
                            ? "Cricket Only"
                            : entry.aiFormatted
                              ? "AI Analyst"
                              : "Direct DB Fallback"}
                        </span>
                        {entry.questionType && (
                          <span>{entry.questionType}</span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}

        {loading && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-slate-300">
              <span className="h-2 w-2 animate-bounce rounded-full bg-emerald-400" />
              <span
                className="h-2 w-2 animate-bounce rounded-full bg-emerald-400"
                style={{ animationDelay: "120ms" }}
              />
              <span
                className="h-2 w-2 animate-bounce rounded-full bg-emerald-400"
                style={{ animationDelay: "240ms" }}
              />
              <span className="ml-1 text-xs text-slate-400">
                Checking live match data...
              </span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          aria-label="Ask any question about this match"
          value={question}
          onChange={(e) => onChangeQuestion(e.target.value)}
          placeholder="Ask anything about the live match or follow up..."
          maxLength={500}
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Thinking..." : "Ask"}
        </button>
      </form>
    </div>
  );
}

export default AskMatchBox;
