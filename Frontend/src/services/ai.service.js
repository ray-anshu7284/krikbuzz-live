import api from "./api.js";

async function fetchMatchCommentary(matchId) {
  const response = await api.get(`/ai/commentary/${matchId}`);
  return response.data.commentary || [];
}

async function askMatchQuestion(matchId, question, history = []) {
  const response = await api.post("/ai/ask", {
    matchId,
    question,
    history,
  });
  return response.data;
}

async function fetchAskHistory(matchId) {
  const response = await api.get(`/ai/ask/history/${matchId}`);
  return response.data.messages || [];
}

async function clearAskHistory(matchId) {
  const response = await api.delete(`/ai/ask/history/${matchId}`);
  return response.data;
}

export {
  fetchMatchCommentary,
  askMatchQuestion,
  fetchAskHistory,
  clearAskHistory,
};
