import api from "./api.js";

async function signupUser({ name, email, password }) {
  const response = await api.post("/auth/signup", { name, email, password });
  return response.data;
}

async function loginUser({ email, password }) {
  const response = await api.post("/auth/login", { email, password });
  return response.data;
}

async function fetchCurrentUser() {
  const response = await api.get("/auth/me");
  return response.data;
}

async function checkAdminAccess() {
  const response = await api.get("/auth/admin-test");
  return response.data;
}

export { signupUser, loginUser, fetchCurrentUser, checkAdminAccess };
