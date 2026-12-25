import { z } from "zod";
import {
  registerUser,
  loginUser,
  getUserById,
} from "./auth.service.js";

// Validation rules for signup input.
// Notice we do NOT accept "role" here so users cannot make themselves admins.
const signupSchema = z.object({
  name: z.string().trim().min(1, "Name is required."),
  email: z.string().trim().email("Please enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long."),
});

// Validation rules for login input.
const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

// Format Zod validation issues into a simple list of field messages.
function formatValidationErrors(zodError) {
  return zodError.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));
}

// POST /api/auth/signup
async function signup(req, res) {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Validation failed.",
        errors: formatValidationErrors(parsed.error),
      });
    }

    const result = await registerUser(parsed.data);

    return res.status(201).json({
      message: "User registered successfully.",
      token: result.token,
      user: result.user,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500 ? "Something went wrong during signup." : error.message;

    return res.status(statusCode).json({ message });
  }
}

// POST /api/auth/login
async function login(req, res) {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Validation failed.",
        errors: formatValidationErrors(parsed.error),
      });
    }

    const result = await loginUser(parsed.data);

    return res.status(200).json({
      message: "Login successful.",
      token: result.token,
      user: result.user,
    });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    const message =
      statusCode === 500 ? "Something went wrong during login." : error.message;

    return res.status(statusCode).json({ message });
  }
}

// GET /api/auth/me (protected by authenticate middleware)
async function getMe(req, res) {
  try {
    const user = await getUserById(req.user.id);

    if (!user) {
      return res.status(404).json({
        message: "User not found.",
      });
    }

    return res.status(200).json({
      user,
    });
  } catch (_error) {
    return res.status(500).json({
      message: "Something went wrong while fetching your profile.",
    });
  }
}

export { signup, login, getMe };
