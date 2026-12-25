import ChatMessage from "./ChatMessage.jsx";

function ChatBox({
  messages,
  currentUserId,
  messageText,
  onChangeText,
  onSend,
  sending,
  error,
  hasMore,
  onLoadMore,
  loadingMore,
  isConnected,
}) {
  function handleSubmit(event) {
    event.preventDefault();
    onSend();
  }

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-lg font-bold text-white">Live Fan Chat</h2>
          <p className="text-xs text-slate-400">
            AI-moderated • Max 5 messages per 10 seconds
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            isConnected
              ? "bg-emerald-500/15 text-emerald-400"
              : "bg-slate-800 text-slate-400"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isConnected ? "bg-emerald-400" : "bg-slate-500"
            }`}
          />
          {isConnected ? "Connected" : "Offline"}
        </span>
      </div>

      {hasMore && (
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
          >
            {loadingMore ? "Loading..." : "Load older messages"}
          </button>
        </div>
      )}

      <div
        role="log"
        aria-live="polite"
        aria-label="Match chat messages"
        className="mt-4 h-96 space-y-3 overflow-y-auto pr-1"
      >
        {messages.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-400">
            No messages yet. Start the conversation!
          </p>
        ) : (
          messages.map((item) => (
            <ChatMessage
              key={item.id}
              item={item}
              isOwn={Boolean(
                currentUserId && item.user && item.user.id === currentUserId
              )}
            />
          ))
        )}
      </div>

      {error && (
        <div className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <input
          type="text"
          aria-label="Chat message"
          value={messageText}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder="Say something about the match..."
          maxLength={500}
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !messageText.trim()}
          className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {sending ? "Sending..." : "Send"}
        </button>
      </form>
    </div>
  );
}

export default ChatBox;
