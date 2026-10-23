import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { sql } from "./db/neon.js";
import { casesRouter } from "./routes/cases.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// CORS configuration (allow Vite dev server)
app.use(cors({
  origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
  methods: ["GET", "POST"],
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

