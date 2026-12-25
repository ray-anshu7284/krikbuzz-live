function getBallBadge(ball) {
  if (ball.wicket) {
    return { text: "W", className: "bg-red-500 text-white" };
  }
  if (ball.extraType === "wide") {
    return { text: "WD", className: "bg-amber-500/20 text-amber-300 border border-amber-500/40" };
  }
  if (ball.extraType === "no-ball") {
    return { text: "NB", className: "bg-amber-500/20 text-amber-300 border border-amber-500/40" };
  }
  if (ball.batRuns === 6) {
    return { text: "6", className: "bg-emerald-500 text-slate-950" };
  }
  if (ball.batRuns === 4) {
    return { text: "4", className: "bg-sky-500 text-slate-950" };
  }
  if (ball.totalRuns === 0) {
    return { text: "•", className: "bg-slate-800 text-slate-300" };
  }
  return { text: String(ball.totalRuns), className: "bg-slate-800 text-white" };
}

function describeBall(ball) {
  if (ball.wicket) {
    return `Wicket (${ball.wicketType || "out"})`;
  }
  if (ball.extraType === "wide") {
    return `Wide (+${ball.totalRuns})`;
  }
  if (ball.extraType === "no-ball") {
    return `No-ball (+${ball.totalRuns})`;
  }
  if (ball.totalRuns === 0) {
    return "Dot ball";
  }
  return `${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"}`;
}

function BallTimeline({ balls }) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-white">Ball-by-Ball Timeline</h3>
        <span className="text-xs text-slate-400">{balls.length} balls</span>
      </div>

      {ordered.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">
          Waiting for the first delivery...
        </p>
      ) : (
        <div className="mt-4 max-h-96 space-y-2.5 overflow-y-auto pr-1">
          {ordered.map((ball) => {
            const badge = getBallBadge(ball);
            return (
              <div
                key={ball.seq}
                className="flex items-center justify-between gap-3 rounded-xl bg-slate-950 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${badge.className}`}
                  >
                    {badge.text}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-white">
                      {ball.over}.{ball.delivery} • {describeBall(ball)}
                    </p>
                    <p className="text-xs text-slate-400">
                      {ball.batter} vs {ball.bowler}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-slate-500">Inn {ball.innings}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default BallTimeline;
