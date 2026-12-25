import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  clientUrl: process.env.CLIENT_URL || "",
  mongoUri: process.env.MONGO_URI || "",
  redisUrl: process.env.REDIS_URL || "",
  jwtSecret: process.env.JWT_SECRET || "",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
};

// Return allowed frontend origins from CLIENT_URL (supports comma-separated list).
// Defaults to localhost:5173 during local development.
function getAllowedOrigins() {
  if (!env.clientUrl) {
    return ["http://localhost:5173"];
  }

  return env.clientUrl
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export { getAllowedOrigins };
export default env;
