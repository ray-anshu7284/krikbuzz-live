import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  fetchMatchById,
  fetchMatchScore,
  fetchMatchBalls,
} from "../services/match.service.js";
import { fetchMatchCommentary } from "../services/ai.service.js";
import { getApiErrorMessage } from "../services/api.js";
import { useSocket } from "../context/SocketContext.jsx";
import Scoreboard from "../components/Scoreboard.jsx";
import BallTimeline from "../components/BallTimeline.jsx";
import CommentaryList from "../components/CommentaryList.jsx";
import Loader from "../components/Loader.jsx";

function mergeUniqueBalls(existing, incomingList) {
  const map = new Map();
  for (let i = 0; i < existing.length; i++) {
    map.set(existing[i].seq, existing[i]);
  }
  for (let i = 0; i < incomingList.length; i++) {
    map.set(incomingList[i].seq, incomingList[i]);
  }
  return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
}

function mergeUniqueCommentary(existing, incoming) {
  const key = `${incoming.matchId}-${incoming.inningsNumber}-${incoming.ballSeq}`;
  const exists = existing.some(
    (item) => `${item.matchId}-${item.inningsNumber}-${item.ballSeq}` === key
  );
  if (exists) {
    return existing;
  }
  return [...existing, incoming];
}

function LiveMatch() {
  const { matchId } = useParams();
  const { socket, isConnected } = useSocket();

  const [match, setMatch] = useState(null);
  const [score, setScore] = useState(null);
  const [balls, setBalls] = useState([]);
  const [commentary, setCommentary] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Track the highest sequence number seen so reconnection can call resume_match.
  const lastSeqRef = useRef(0);

  // Load initial REST snapshot from the backend.
  useEffect(() => {
    let active = true;

    async function loadInitialData() {
      setLoading(true);
      setError("");
      try {
        const [matchData, scoreData, ballsData, commentaryData] =
          await Promise.all([
            fetchMatchById(matchId),
            fetchMatchScore(matchId),
            fetchMatchBalls(matchId),
            fetchMatchCommentary(matchId),
          ]);

        if (!active) return;

        setMatch(matchData);
        setScore(scoreData);
        setBalls(ballsData);
        setCommentary(commentaryData);
        setSummaries(matchData.inningsSummaries || []);

        if (ballsData.length > 0) {
          lastSeqRef.current = ballsData[ballsData.length - 1].seq;
        } else {
          lastSeqRef.current = 0;
        }
      } catch (err) {
        if (active) {
          setError(getApiErrorMessage(err, "Failed to load match."));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadInitialData();

    return () => {
      active = false;
    };
  }, [matchId]);

  // Subscribe to Socket.IO live updates and handle reconnection replay.
  useEffect(() => {
    if (!socket || !match) {
      return;
    }

    function joinOrResume() {
      if (lastSeqRef.current > 0) {
        socket.emit("resume_match", { matchId, since: lastSeqRef.current });
      } else {
        socket.emit("join_match", { matchId });
      }
    }

    function handleDelivery(delivery) {
      if (delivery.matchId !== matchId) return;
      if (delivery.seq > lastSeqRef.current) {
        lastSeqRef.current = delivery.seq;
      }
      setBalls((prev) => mergeUniqueBalls(prev, [delivery]));
    }

    function handleReplay(payload) {
      if (payload.matchId !== matchId) return;
      const list = payload.deliveries || [];
      if (list.length > 0) {
        const maxSeq = list[list.length - 1].seq;
        if (maxSeq > lastSeqRef.current) {
          lastSeqRef.current = maxSeq;
        }
      }
      setBalls((prev) => mergeUniqueBalls(prev, list));
    }

    function handleScore(scorePayload) {
      if (scorePayload.matchId !== matchId) return;
      setScore(scorePayload);
    }

    function handleCommentary(item) {
      if (item.matchId !== matchId) return;
      setCommentary((prev) => mergeUniqueCommentary(prev, item));
    }

    function handleInningsChanged(payload) {
      if (payload.matchId !== matchId) return;
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              currentInnings: payload.currentInnings,
              target: payload.target,
            }
          : prev
      );
    }

    function handleMatchCompleted(payload) {
      if (payload.matchId !== matchId) return;
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              status: "completed",
              target: payload.target,
              winner: payload.winner,
              result: payload.result,
              innings: payload.innings || prev.innings,
            }
          : prev
      );
    }

    function handleMatchStarted(payload) {
      if (payload.matchId !== matchId) return;
      lastSeqRef.current = 0;
      setBalls([]);
      setCommentary([]);
      setSummaries([]);
      setMatch(payload);
      setScore({
        matchId: payload.matchId,
        innings: 1,
        runs: 0,
        wickets: 0,
        overs: "0.0",
        legalBalls: 0,
        runRate: 0,
        target: null,
      });
    }

    function handleInningsSummary(payload) {
      if (payload.matchId !== matchId) return;
      setSummaries((prev) => {
        const filtered = prev.filter(
          (item) => item.inningsNumber !== payload.inningsNumber
        );
        return [...filtered, payload].sort(
          (a, b) => a.inningsNumber - b.inningsNumber
        );
      });
    }

    joinOrResume();

    socket.on("connect", joinOrResume);
    socket.on("match:delivery", handleDelivery);
    socket.on("match:replay", handleReplay);
    socket.on("match:score", handleScore);
    socket.on("match:commentary", handleCommentary);
    socket.on("match:innings_changed", handleInningsChanged);
    socket.on("match:innings_summary", handleInningsSummary);
    socket.on("match:completed", handleMatchCompleted);
    socket.on("match:started", handleMatchStarted);

    return () => {
      socket.emit("leave_match", { matchId });
      socket.off("connect", joinOrResume);
      socket.off("match:delivery", handleDelivery);
      socket.off("match:replay", handleReplay);
      socket.off("match:score", handleScore);
      socket.off("match:commentary", handleCommentary);
      socket.off("match:innings_changed", handleInningsChanged);
      socket.off("match:innings_summary", handleInningsSummary);
      socket.off("match:completed", handleMatchCompleted);
      socket.off("match:started", handleMatchStarted);
    };
  }, [socket, match, matchId]);

  if (loading) {
    return <Loader message="Loading live match centre..." />;
  }

  if (error || !match) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <div className="rounded-2xl border border-red-500/30 bg-slate-900 p-8">
          <p className="text-red-400">{error || "Match not found."}</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-lg bg-slate-800 px-4 py-2 text-sm text-white hover:bg-slate-700"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {/* Match Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-400">
            Match ID: {match.matchId}
          </p>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">
            {match.teamA} vs {match.teamB}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${match.status === "live"
              ? "bg-emerald-500/15 text-emerald-400"
              : "bg-slate-800 text-slate-300"
              }`}
          >
            {match.status === "live" && (
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            )}
            {match.status.toUpperCase()}
          </span>
          <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
            {isConnected ? "Socket Live" : "Reconnecting..."}
          </span>
        </div>
      </div>

      {/* Quick navigation tabs for this match */}
      <div className="mb-6 flex flex-wrap gap-2 text-sm">
        <Link
          to={`/predictions/${matchId}`}
          className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-slate-200 transition hover:border-emerald-400"
        >
          Predictions &amp; Leaderboard
        </Link>
        <Link
          to={`/chat/${matchId}`}
          className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-slate-200 transition hover:border-emerald-400"
        >
          Fan Chat
        </Link>
        <Link
          to={`/ask-match/${matchId}`}
          className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-slate-200 transition hover:border-emerald-400"
        >
          Ask the Match
        </Link>
      </div>

      <Scoreboard match={match} score={score} />

      {/* Final result banner when match finishes */}
      {match.status === "completed" && match.result && (
        <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-center">
          <p className="text-base font-bold text-emerald-300">{match.result}</p>
          {match.matchId === "demo" && (
            <p className="mt-1 text-xs text-slate-300">
              Next 5-over demo match starts automatically in 10 seconds...
            </p>
          )}
        </div>
      )}

      {/* Current Batter / Bowler from the latest verified ball */}
      {lastBall && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
            <p className="text-xs text-slate-400">Latest Batter</p>
            <p className="mt-0.5 font-semibold text-white">{lastBall.batter}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
            <p className="text-xs text-slate-400">Latest Bowler</p>
            <p className="mt-0.5 font-semibold text-white">{lastBall.bowler}</p>
          </div>
        </div>
      )}

      {/* Ball timeline and AI commentary side by side */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <BallTimeline balls={balls} />
        <CommentaryList commentary={commentary} />
      </div>

      {/* G2: AI Innings Summaries (3 highlights per completed innings) */}
      {summaries.length > 0 && (
        <div className="mt-6 space-y-4">
          {summaries.map((summary) => (
            <div
              key={summary.inningsNumber}
              className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-semibold text-white">
                  Innings {summary.inningsNumber} Summary — {summary.battingTeam}
                </h3>
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-medium text-sky-300">
                  {summary.source === "gemini" ? "AI Summary" : "Match Summary"}
                </span>
              </div>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-200">
                {(summary.highlights || []).map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default LiveMatch;
