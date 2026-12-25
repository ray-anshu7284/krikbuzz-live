import { Link } from "react-router-dom";

function getInitials(teamName) {
  const words = teamName.trim().split(" ");
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return teamName.slice(0, 2).toUpperCase();
}

function formatOvers(legalBalls) {
  const completed = Math.floor(legalBalls / 6);
  const remaining = legalBalls % 6;
  return `${completed}.${remaining}`;
}

function MatchCard({ match }) {
  const isLive = match.status === "live";
  const currentInningsInfo =
    match.innings && match.innings.length > 0
      ? match.innings.find((inn) => inn.inningsNumber === match.currentInnings) ||
        match.innings[0]
      : null;

  return (
    <Link
      to={`/matches/${match.matchId}`}
      className="block rounded-2xl border border-slate-800 bg-slate-900 p-5 transition hover:border-emerald-500/60 hover:bg-slate-900/80"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
          Match ID: {match.matchId}
        </span>

        {isLive ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-400">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            LIVE
          </span>
        ) : (
          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-medium uppercase text-slate-300">
            {match.status}
          </span>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-emerald-400">
            {getInitials(match.teamA)}
          </div>
          <div>
            <p className="font-semibold text-white">{match.teamA}</p>
            <p className="text-xs text-slate-400">vs {match.teamB}</p>
          </div>
        </div>

        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-sky-400">
          {getInitials(match.teamB)}
        </div>
      </div>

      {currentInningsInfo && (
        <div className="mt-4 rounded-xl bg-slate-950 px-3.5 py-2.5">
          <p className="text-xs text-slate-400">
            Innings {currentInningsInfo.inningsNumber} •{" "}
            {currentInningsInfo.battingTeam} batting
          </p>
          <div className="mt-1 flex items-baseline justify-between">
            <p className="text-xl font-bold text-white">
              {currentInningsInfo.totalRuns}/{currentInningsInfo.totalWickets}
            </p>
            <p className="text-sm text-slate-300">
              {formatOvers(currentInningsInfo.legalBalls)} ov
            </p>
          </div>
        </div>
      )}

      <p className="mt-3 text-xs font-medium text-emerald-400">
        Open match centre →
      </p>
    </Link>
  );
}

export default MatchCard;
