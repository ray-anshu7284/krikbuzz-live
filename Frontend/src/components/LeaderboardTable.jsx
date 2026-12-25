function LeaderboardTable({ leaderboard, myEntry }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-white">Leaderboard</h2>
        {myEntry && (
          <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-emerald-400">
            Your Rank: {myEntry.rank ? `#${myEntry.rank}` : "Unranked"} •{" "}
            {myEntry.totalPoints} pts
          </span>
        )}
      </div>

      {leaderboard.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">
          No evaluated predictions yet. Submit a prediction and wait for the over
          to finish!
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <th className="py-2.5 pr-4">Rank</th>
                <th className="py-2.5 pr-4">Player</th>
                <th className="py-2.5 pr-4 text-right">Exact Hits</th>
                <th className="py-2.5 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {leaderboard.map((row, idx) => (
                <tr key={`${row.userName}-${idx}`} className="text-slate-200">
                  <td className="py-3 pr-4 font-bold text-emerald-400">
                    #{row.rank}
                  </td>
                  <td className="py-3 pr-4 font-medium">{row.userName}</td>
                  <td className="py-3 pr-4 text-right text-slate-300">
                    {row.correctPredictions}
                  </td>
                  <td className="py-3 text-right font-bold text-white">
                    {row.totalPoints}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default LeaderboardTable;
