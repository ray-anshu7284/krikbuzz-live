function Scoreboard({ match, score }) {
  const inningsNumber = score ? score.innings : match.currentInnings;
  const inningsInfo =
    match.innings && match.innings.length > 0
      ? match.innings.find((inn) => inn.inningsNumber === inningsNumber)
      : null;

  const runs = score ? score.runs : inningsInfo ? inningsInfo.totalRuns : 0;
  const wickets = score
    ? score.wickets
    : inningsInfo
      ? inningsInfo.totalWickets
      : 0;
  const overs = score ? score.overs : "0.0";
  const runRate = score ? score.runRate : 0;
  const target =
    score && score.target !== undefined && score.target !== null
      ? score.target
      : match.target;
  const maxOvers = match.maxOvers || 5;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Innings {inningsNumber} • {maxOvers}-over match
            {inningsInfo
              ? ` • ${inningsInfo.battingTeam} vs ${inningsInfo.bowlingTeam}`
              : ""}
          </p>
          <h2 className="mt-1 text-2xl font-bold text-white sm:text-3xl">
            {inningsInfo ? inningsInfo.battingTeam : match.teamA}
          </h2>
          {target !== null && target !== undefined && inningsNumber === 2 && (
            <p className="mt-1 text-xs font-semibold text-amber-300">
              Target: {target} runs
              {runs < target ? ` • Need ${target - runs} more` : ""}
            </p>
          )}
        </div>

        <div className="text-left sm:text-right">
          <p className="text-4xl font-black tracking-tight text-emerald-400 sm:text-5xl">
            {runs}/{wickets}
          </p>
          <p className="mt-1 text-sm text-slate-300">Overs: {overs}</p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-800 pt-4 sm:grid-cols-4">
        <div className="rounded-xl bg-slate-950 p-3">
          <p className="text-xs text-slate-400">Total Runs</p>
          <p className="mt-1 text-lg font-bold text-white">{runs}</p>
        </div>
        <div className="rounded-xl bg-slate-950 p-3">
          <p className="text-xs text-slate-400">Wickets</p>
          <p className="mt-1 text-lg font-bold text-white">{wickets}</p>
        </div>
        <div className="rounded-xl bg-slate-950 p-3">
          <p className="text-xs text-slate-400">Overs</p>
          <p className="mt-1 text-lg font-bold text-white">{overs}</p>
        </div>
        <div className="rounded-xl bg-slate-950 p-3">
          <p className="text-xs text-slate-400">Run Rate</p>
          <p className="mt-1 text-lg font-bold text-emerald-400">{runRate}</p>
        </div>
      </div>
    </div>
  );
}

export default Scoreboard;
