import api from "./api.js";

async function fetchChatMessages(matchId, page = 1, limit = 20) {
  const response = await api.get(`/chat/${matchId}/messages`, {
    params: { page, limit },
  });
  return response.data;
}

async function postChatMessage(matchId, message) {
  const response = await api.post(`/chat/${matchId}/messages`, { message });
  return response.data;
}

export { fetchChatMessages, postChatMessage };
