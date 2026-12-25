import axios from "axios";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const TOKEN_STORAGE_KEY = "krikbuzz_token";

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach the saved JWT token to every outgoing API request automatically.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Extract a friendly error message from Axios error responses.
function getApiErrorMessage(error, fallback = "Something went wrong.") {
  if (error.response && error.response.data && error.response.data.message) {
    return error.response.data.message;
  }
  if (error.message === "Network Error") {
    return "Cannot connect to the server. Make sure the backend is running.";
  }
  return fallback;
}

export { api, TOKEN_STORAGE_KEY, getApiErrorMessage };
export default api;
