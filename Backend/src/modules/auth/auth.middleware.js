import jwt from "jsonwebtoken";
import { getUserById } from "./auth.service.js";

// Authentication middleware: verifies the Bearer JWT token and loads the user.
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    // Check that the Authorization header exists and uses the Bearer format.
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Authentication token is missing.",
      });
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
      return res.status(401).json({
        message: "Authentication token is missing.",
      });
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      return res.status(500).json({
        message: "Server authentication is not configured.",
      });
    }

    // Verify the token signature and expiration.
    const decoded = jwt.verify(token, jwtSecret);

    // Check MongoDB to make sure the user still exists (and get their current role).
    const user = await getUserById(decoded.userId);
    if (!user) {
      return res.status(401).json({
        message: "User account no longer exists.",
      });
    }

    // Attach safe user information to the request so the next handler can use it.
    req.user = user;
    next();
  } catch (_error) {
    return res.status(401).json({
      message: "Invalid or expired authentication token.",
    });
  }
}

// Authorization middleware: allows access only to users with role "admin".
function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      message: "Authentication required.",
    });
  }

  if (req.user.role !== "admin") {
    return res.status(403).json({
      message: "Access denied. Admin role required.",
    });
  }

  next();
}

// Optional authentication middleware: attaches req.user if a valid Bearer JWT is provided,
// otherwise continues cleanly as a guest (req.user = null).
async function optionalAuthenticate(req, _res, next) {
  req.user = null;
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return next();
    }

    const token = authHeader.split(" ")[1];
    const jwtSecret = process.env.JWT_SECRET;
    if (!token || !jwtSecret) {
      return next();
    }

    const decoded = jwt.verify(token, jwtSecret);
    const user = await getUserById(decoded.userId);
    if (user) {
      req.user = user;
    }
  } catch (_error) {
    // Treat invalid/expired optional token as guest without failing public contract routes.
    req.user = null;
  }
  return next();
}

export { authenticate, optionalAuthenticate, requireAdmin };
