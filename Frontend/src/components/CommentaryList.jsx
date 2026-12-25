function CommentaryList({ commentary }) {
  const ordered = [...commentary].sort((a, b) => b.ballSeq - a.ballSeq);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-white">AI Commentary</h3>
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-400">
          Live AI
        </span>
      </div>

      {ordered.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">
          AI commentary lines will appear here as deliveries are processed.
        </p>
      ) : (
        <div className="mt-4 max-h-96 space-y-3 overflow-y-auto pr-1">
          {ordered.map((item) => (
            <div
              key={`${item.matchId}-${item.inningsNumber}-${item.ballSeq}`}
              className="rounded-xl border border-slate-800/80 bg-slate-950 p-3.5"
            >
              <p className="text-xs font-semibold text-emerald-400">
                Inn {item.inningsNumber} • {item.over}.{item.delivery} (Ball #
                {item.ballSeq})
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-200">
                {item.commentary}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default CommentaryList;
