import api from "./api.js";

async function fetchLeaderboard(matchId) {
  const response = await api.get(`/leaderboard/${matchId}`);
  return response.data.leaderboard || [];
}

async function fetchMyLeaderboardEntry(matchId) {
  const response = await api.get(`/leaderboard/${matchId}/me`);
  return response.data.entry;
}

export { fetchLeaderboard, fetchMyLeaderboardEntry };
