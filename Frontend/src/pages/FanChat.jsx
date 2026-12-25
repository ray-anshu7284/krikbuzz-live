import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { fetchMatchById } from "../services/match.service.js";
import {
  fetchChatMessages,
  postChatMessage,
} from "../services/chat.service.js";
import { getApiErrorMessage } from "../services/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useSocket } from "../context/SocketContext.jsx";
import ChatBox from "../components/ChatBox.jsx";
import Loader from "../components/Loader.jsx";

function mergeUniqueMessages(existing, incoming) {
  const map = new Map();
  for (let i = 0; i < existing.length; i++) {
    map.set(existing[i].id, existing[i]);
  }
  for (let i = 0; i < incoming.length; i++) {
    map.set(incoming[i].id, incoming[i]);
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
  );
}

function FanChat() {
  const { matchId } = useParams();
  const { user } = useAuth();
  const { socket, isConnected } = useSocket();

  const [match, setMatch] = useState(null);
  const [messages, setMessages] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [messageText, setMessageText] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadInitialChat() {
      setLoading(true);
      setError("");
      try {
        const [matchData, chatData] = await Promise.all([
          fetchMatchById(matchId),
          fetchChatMessages(matchId, 1, 20),
        ]);

        if (!active) return;

        setMatch(matchData);
        setMessages(mergeUniqueMessages([], chatData.messages || []));
        setPage(1);
        setTotalPages(chatData.pagination ? chatData.pagination.totalPages : 1);
      } catch (err) {
        if (active) {
          setError(getApiErrorMessage(err, "Failed to load chat."));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadInitialChat();

    return () => {
      active = false;
    };
  }, [matchId]);

  useEffect(() => {
    if (!socket || !match) {
      return;
    }

    function joinRoom() {
      socket.emit("join_match", { matchId });
    }

    function handleNewMessage(msg) {
      if (msg.matchId !== matchId) return;
      setMessages((prev) => mergeUniqueMessages(prev, [msg]));
    }

    function handleChatError(errPayload) {
      if (errPayload && errPayload.message) {
        const extra = errPayload.reason ? ` (${errPayload.reason})` : "";
        setError(`${errPayload.message}${extra}`);
      }
    }

    joinRoom();
    socket.on("connect", joinRoom);
    socket.on("chat:new", handleNewMessage);
    socket.on("chat:error", handleChatError);

    return () => {
      socket.emit("leave_match", { matchId });
      socket.off("connect", joinRoom);
      socket.off("chat:new", handleNewMessage);
      socket.off("chat:error", handleChatError);
    };
  }, [socket, match, matchId]);

  async function handleLoadMore() {
    if (page >= totalPages) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const chatData = await fetchChatMessages(matchId, nextPage, 20);
      setMessages((prev) => mergeUniqueMessages(prev, chatData.messages || []));
      setPage(nextPage);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not load older messages."));
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleSend() {
    const trimmed = messageText.trim();
    if (!trimmed) return;

    setSending(true);
    setError("");

    // Send through ONE path (Socket.IO when connected, HTTP fallback if offline)
    // so messages are never submitted or broadcast twice.
    if (socket && isConnected) {
      socket.emit("chat:send", { matchId, message: trimmed }, (ack) => {
        setSending(false);
        if (ack && ack.success) {
          setMessageText("");
        } else if (ack) {
          const extra = ack.reason ? ` (${ack.reason})` : "";
          setError(`${ack.message || "Message could not be sent."}${extra}`);
        }
      });
      return;
    }

    try {
      const res = await postChatMessage(matchId, trimmed);
      if (res.data) {
        setMessages((prev) => mergeUniqueMessages(prev, [res.data]));
      }
      setMessageText("");
    } catch (err) {
      const status = err.response ? err.response.status : null;
      if (status === 422 && err.response.data && err.response.data.reason) {
        setError(`${err.response.data.message} (${err.response.data.reason})`);
      } else {
        setError(getApiErrorMessage(err, "Message could not be sent."));
      }
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return <Loader message="Loading fan chat..." />;
  }

  if (!match) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center text-red-400">
        {error || "Match not found."}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-5">
        <p className="text-xs uppercase tracking-wider text-slate-400">
          {match.teamA} vs {match.teamB}
        </p>
        <h1 className="text-2xl font-bold text-white">Fan Chat</h1>
      </div>

      <ChatBox
        messages={messages}
        currentUserId={user ? user.id : null}
        messageText={messageText}
        onChangeText={setMessageText}
        onSend={handleSend}
        sending={sending}
        error={error}
        hasMore={page < totalPages}
        onLoadMore={handleLoadMore}
        loadingMore={loadingMore}
        isConnected={isConnected}
      />
    </div>
  );
}

export default FanChat;
