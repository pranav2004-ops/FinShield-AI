import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { sql } from "./db/neon.js";
import { casesRouter } from "./routes/cases.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIST = process.env.FRONTEND_DIST || path.resolve(__dirname, "../../frontend/dist");

const app = express();
const PORT = process.env.PORT || 3001;

// CORS configuration (flexible for local dev and Docker container networking)
const defaultOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3001",
];
const configuredOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map(o => o.trim())
  : defaultOrigins;

app.use(cors({
  origin: configuredOrigins.includes("*") ? "*" : configuredOrigins,
  methods: ["GET", "POST", "OPTIONS"],
}));

// Request size limit
app.use(express.json({ limit: "1mb" }));

// Health status check
app.get("/api/health", (req, res) => {
  res.json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    neonConnected: Boolean(sql)
  });
});

// Cases management routes
app.use("/api/cases", casesRouter);

// Accounts registry endpoint (reads from Neon or falls back)
app.get("/api/accounts", async (req, res) => {
  if (!sql) {
    return res.json({
      status: "mock",
      message: "Neon DATABASE_URL is not set. Running in decoupled mode.",
      accounts: []
    });
  }

  try {
    const result = await sql`SELECT * FROM accounts LIMIT 50`;
    res.json({ status: "success", accounts: result });
  } catch (err) {
    console.error("Neon Query Error:", err);
    res.status(500).json({ error: "Failed to query Neon database", details: err.message });
  }
});

// Serve static frontend assets if available (production / Docker)
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(FRONTEND_DIST, "index.html"));
  });
}

// Safe error handler
app.use((err, req, res, next) => {
  res.status(err.status || 500).json({
    status: "error",
    error: err.message || "Internal server error",
  });
});

app.listen(PORT, () => {
  console.log(`🛡️ FinShield-AI backend server running on http://localhost:${PORT}`);
});

