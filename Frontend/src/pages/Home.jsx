import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchAllMatches } from "../services/match.service.js";
import { getApiErrorMessage } from "../services/api.js";
import MatchCard from "../components/MatchCard.jsx";
import Loader from "../components/Loader.jsx";

function Home() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadMatches() {
      try {
        const list = await fetchAllMatches();
        setMatches(list);
      } catch (err) {
        setError(getApiErrorMessage(err, "Failed to load matches."));
      } finally {
        setLoading(false);
      }
    }

    loadMatches();
  }, []);

  const liveMatches = matches.filter((m) => m.status === "live");
  const upcomingMatches = matches.filter((m) => m.status === "scheduled");
  const completedMatches = matches.filter((m) => m.status === "completed");

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      {/* Hero section */}
      <section className="rounded-3xl border border-slate-800 bg-slate-900 px-6 py-12 text-center sm:px-12">
        <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          Real-Time Cricket Match Centre
        </span>
        <h1 className="mt-5 text-3xl font-black tracking-tight text-white sm:text-5xl">
          Every Ball. Every Moment. Every Fan.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm text-slate-300 sm:text-base">
          Follow ball-by-ball live scores, read AI-generated commentary, predict
          upcoming overs to climb the leaderboard, chat with fans, and ask
          verified questions about any match.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            to="/matches/demo"
            className="rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Explore Live Match
          </Link>
          <Link
            to="/predictions/demo"
            className="rounded-xl border border-slate-700 px-6 py-3 text-sm font-semibold text-slate-200 transition hover:bg-slate-800"
          >
            Over Predictions
          </Link>
        </div>
      </section>

      {loading && <Loader message="Loading matches..." />}

      {!loading && error && (
        <div className="mt-8 rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-center text-sm text-red-400">
          {error}
        </div>
      )}

      {!loading && !error && matches.length === 0 && (
        <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
          No matches are available right now. Start the backend server to create
          the demo match.
        </div>
      )}

      {!loading && !error && matches.length > 0 && (
        <>
          <section className="mt-10">
            <h2 className="text-xl font-bold text-white">Live Matches</h2>
            {liveMatches.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">
                No matches are currently live.
              </p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {liveMatches.map((match) => (
                  <MatchCard key={match.matchId} match={match} />
                ))}
              </div>
            )}
          </section>

          {upcomingMatches.length > 0 && (
            <section className="mt-10">
              <h2 className="text-xl font-bold text-white">Upcoming Matches</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {upcomingMatches.map((match) => (
                  <MatchCard key={match.matchId} match={match} />
                ))}
              </div>
            </section>
          )}

          {completedMatches.length > 0 && (
            <section className="mt-10">
              <h2 className="text-xl font-bold text-white">Completed Matches</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {completedMatches.map((match) => (
                  <MatchCard key={match.matchId} match={match} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default Home;
