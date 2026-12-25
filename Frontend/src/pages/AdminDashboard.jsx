import { useEffect, useState } from "react";
import { checkAdminAccess } from "../services/auth.service.js";
import { fetchAllMatches } from "../services/match.service.js";
import { getApiErrorMessage } from "../services/api.js";
import Loader from "../components/Loader.jsx";

function AdminDashboard() {
  const [adminStatus, setAdminStatus] = useState(null);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      try {
        const [adminRes, matchList] = await Promise.all([
          checkAdminAccess(),
          fetchAllMatches(),
        ]);
        setAdminStatus(adminRes);
        setMatches(matchList);
      } catch (err) {
        setError(getApiErrorMessage(err, "Failed to verify admin dashboard."));
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, []);

  if (loading) {
    return <Loader message="Loading admin dashboard..." />;
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-red-400">
        {error}
      </div>
    );
  }

  const liveCount = matches.filter((m) => m.status === "live").length;
  const completedCount = matches.filter((m) => m.status === "completed").length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-bold text-white sm:text-3xl">
        Admin Dashboard
      </h1>
      <p className="mt-1 text-sm text-emerald-400">
        {adminStatus ? adminStatus.message : "Admin verified"}
      </p>

      {/* Real backend stats */}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs text-slate-400">Total Matches</p>
          <p className="mt-1 text-3xl font-bold text-white">{matches.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs text-slate-400">Live Matches</p>
          <p className="mt-1 text-3xl font-bold text-emerald-400">{liveCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs text-slate-400">Completed Matches</p>
          <p className="mt-1 text-3xl font-bold text-slate-200">
            {completedCount}
          </p>
        </div>
      </div>

      {/* Matches table */}
      <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-lg font-bold text-white">Matches</h2>
        {matches.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">No matches found.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <th className="py-2 pr-4">Match ID</th>
                  <th className="py-2 pr-4">Teams</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Current Innings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {matches.map((m) => (
                  <tr key={m.matchId} className="text-slate-200">
                    <td className="py-2.5 pr-4 font-mono text-xs">
                      {m.matchId}
                    </td>
                    <td className="py-2.5 pr-4">
                      {m.teamA} vs {m.teamB}
                    </td>
                    <td className="py-2.5 pr-4 uppercase text-emerald-400">
                      {m.status}
                    </td>
                    <td className="py-2.5">{m.currentInnings}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Honest report of backend-missing admin APIs */}
      <div className="mt-6 rounded-2xl border border-amber-500/30 bg-slate-900 p-6">
        <h2 className="text-base font-semibold text-amber-300">
          Pending Backend Admin Endpoints
        </h2>
        <p className="mt-2 text-sm text-slate-300">
          The current backend only exposes <code>GET /api/auth/admin-test</code>{" "}
          for admin verification. Controls for listing all users, updating match
          status, and starting or stopping the simulator are intentionally not
          shown until those backend APIs are implemented.
        </p>
      </div>
    </div>
  );
}

export default AdminDashboard;
