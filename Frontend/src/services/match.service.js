import api from "./api.js";

async function fetchAllMatches() {
  const response = await api.get("/matches");
  return response.data.matches || [];
}

async function fetchMatchById(matchId) {
  const response = await api.get(`/matches/${matchId}`);
  return response.data.match;
}

async function fetchMatchScore(matchId, innings) {
  const params = innings ? { innings } : {};
  const response = await api.get(`/matches/${matchId}/score`, { params });
  return response.data;
}

async function fetchMatchBalls(matchId) {
  const response = await api.get(`/matches/${matchId}/balls`);
  return response.data.balls || [];
}

export {
  fetchAllMatches,
  fetchMatchById,
  fetchMatchScore,
  fetchMatchBalls,
};
