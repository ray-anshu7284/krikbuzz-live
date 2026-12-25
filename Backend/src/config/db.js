import dns from "node:dns";
import mongoose from "mongoose";

// Guard so connectDB() only runs once even if imported/called multiple times.
let isConnecting = false;

// Never allow a MongoDB URI or credentials to appear in console logs.
function sanitizeErrorMessage(message) {
  return String(message || "").replace(
    /mongodb(?:\+srv)?:\/\/[^\s"']+/gi,
    "[REDACTED_URI]"
  );
}

// Print simple, beginner-friendly hints based on the real underlying MongoDB error.
function logConnectionHints(error) {
  const details = [];

  if (error.reason && error.reason.servers) {
    for (const [host, info] of error.reason.servers.entries()) {
      if (info && info.error) {
        const cause = info.error.cause;
        const code = (cause && cause.code) || info.error.code || info.error.name;
        const msg = sanitizeErrorMessage(info.error.message);
        details.push(`${host} -> ${code}: ${msg}`);
      }
    }
  }

  const combinedText = `${error.code || ""} ${error.message || ""} ${details.join(" ")}`.toLowerCase();

  if (details.length > 0) {
    console.error("Shard error details:");
    for (let i = 0; i < details.length; i++) {
      console.error(`  - ${details[i]}`);
    }
  }

  if (
    combinedText.includes("err_ssl_tlsv1_alert_internal_error") ||
    combinedText.includes("ssl alert number 80") ||
    combinedText.includes("whitelist")
  ) {
    console.error(
      "Likely cause: Your current IP address is NOT allowed in MongoDB Atlas -> Network Access."
    );
  } else if (
    combinedText.includes("querysrv") ||
    combinedText.includes("econnrefused") ||
    combinedText.includes("enotfound")
  ) {
    console.error(
      "Likely cause: DNS SRV lookup failed (network/DNS blocked _mongodb._tcp lookup, or cluster host is paused/wrong)."
    );
  } else if (
    error.code === 18 ||
    error.code === 8000 ||
    combinedText.includes("auth") ||
    combinedText.includes("bad auth")
  ) {
    console.error(
      "Likely cause: Incorrect MongoDB username or password in Backend/.env (check URL encoding for special characters)."
    );
  } else if (combinedText.includes("timed out") || combinedText.includes("etimedout")) {
    console.error(
      "Likely cause: Network/firewall blocked outbound port 27017, or Atlas cluster is paused."
    );
  }
}

// Connect Node.js to MongoDB Atlas using Mongoose.
async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    console.log(
      `MongoDB already connected (database: ${mongoose.connection.name})`
    );
    return mongoose.connection;
  }

  if (isConnecting) {
    console.log("MongoDB connection attempt already in progress.");
    return mongoose.connection;
  }

  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error("MONGO_URI is missing in your .env file.");
  }

  // Basic format check so invalid strings fail with a clear message.
  const hasValidScheme =
    mongoUri.startsWith("mongodb://") || mongoUri.startsWith("mongodb+srv://");

  if (!hasValidScheme) {
    throw new Error(
      "MONGO_URI must start with mongodb:// or mongodb+srv://."
    );
  }

  // On some Windows/local networks, Node defaults to 127.0.0.1 for DNS,
  // which refuses MongoDB Atlas SRV lookups (querySrv ECONNREFUSED).
  const defaultDns = dns.getServers();
  if (
    mongoUri.startsWith("mongodb+srv://") &&
    defaultDns.length === 1 &&
    defaultDns[0] === "127.0.0.1"
  ) {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  }

  isConnecting = true;

  try {
    const connection = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
    });

    console.log(
      `MongoDB connected successfully (database: ${connection.connection.name})`
    );
    return connection;
  } catch (error) {
    console.error(
      "MongoDB connection failed:",
      sanitizeErrorMessage(error.message)
    );
    logConnectionHints(error);
    throw error;
  } finally {
    isConnecting = false;
  }
}

export default connectDB;
