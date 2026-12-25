import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "./auth.model.js";

// Build a safe user object so password hashes are never sent in API responses.
function formatSafeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

// Helper to create an error object with an HTTP status code.
function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Sign a JWT containing only safe user details (never the password).
function createAuthToken(user) {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT_SECRET is missing in your .env file.");
  }

  return jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role,
    },
    jwtSecret,
    { expiresIn: "1d" }
  );
}

// Register a new normal user account and return a JWT token with safe user info.
async function registerUser({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  // Check if an account with this email already exists.
  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    throw createHttpError("An account with this email already exists.", 409);
  }

  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing in your .env file.");
  }

  // Hash the plain-text password with a salt factor of 10.
  const hashedPassword = await bcrypt.hash(password, 10);

  try {
    // Always assign role "user" on public signup (never trust role from client input).
    const newUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "user",
    });

    const token = createAuthToken(newUser);
    return {
      token,
      user: formatSafeUser(newUser),
    };
  } catch (error) {
    // Handle duplicate email race condition at the database index level.
    if (error.code === 11000) {
      throw createHttpError("An account with this email already exists.", 409);
    }
    throw error;
  }
}

// Log in an existing user and return a signed JWT token with safe user info.
async function loginUser({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  // Password has select: false in the schema, so we explicitly request it here.
  const user = await User.findOne({ email: normalizedEmail }).select(
    "+password"
  );

  // Use the same generic message whether email or password is wrong.
  if (!user) {
    throw createHttpError("Invalid email or password.", 401);
  }

  // Compare the entered password against the stored bcrypt hash.
  const isPasswordMatch = await bcrypt.compare(password, user.password);
  if (!isPasswordMatch) {
    throw createHttpError("Invalid email or password.", 401);
  }

  const token = createAuthToken(user);

  return {
    token,
    user: formatSafeUser(user),
  };
}

// Find a user by their MongoDB ID and return safe user info (or null if not found).
async function getUserById(userId) {
  if (!mongoose.isValidObjectId(userId)) {
    return null;
  }

  const user = await User.findById(userId);
  if (!user) {
    return null;
  }

  return formatSafeUser(user);
}

export { registerUser, loginUser, getUserById };
