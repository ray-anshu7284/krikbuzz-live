import jwt from "jsonwebtoken";
import { getUserById } from "../modules/auth/auth.service.js";

// Socket.IO authentication middleware.
// - If no token is provided, allow read-only guest access (socket.user = null).
// - If a token IS provided, verify it using the existing JWT setup and load the user.
async function authenticateSocket(socket, next) {
  try {
    const authData = socket.handshake.auth;
    const token = authData ? authData.token : null;

    // Guest connection (public read-only match viewing).
    if (!token) {
      socket.user = null;
      return next();
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      return next(new Error("Server authentication is not configured."));
    }

    const decoded = jwt.verify(token, jwtSecret);
    const user = await getUserById(decoded.userId);

    if (!user) {
      return next(new Error("User account no longer exists."));
    }

    // Attach safe user info to the socket for handlers to use.
    socket.user = user;
    next();
  } catch (_error) {
    next(new Error("Invalid or expired authentication token."));
  }
}

export { authenticateSocket };
