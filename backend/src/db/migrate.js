/**
 * backend/src/db/migrate.js
 *
 * Migration runner for FinShield-AI backend.
 * Reads versioned SQL migration files and executes them against Neon PostgreSQL.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// Load .env using native Node 20+ loadEnvFile or optional dotenv
try {
  if (typeof process.loadEnvFile === "function") {
    const envPath = path.resolve(process.cwd(), ".env");
    if (fs.existsSync(envPath)) process.loadEnvFile(envPath);
  }
} catch {
  // Ignore missing local .env
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, "migrations");

/**
 * Read all SQL migration files sorted by version prefix.
 * @returns {Array<{ filename: string, sql: string }>}
 */
export function loadMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  const files = fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith(".sql")).sort();
  return files.map(filename => ({
    filename,
    sql: fs.readFileSync(path.join(MIGRATIONS_DIR, filename), "utf8"),
  }));
}

/**
 * Execute pending migrations against the provided SQL client.
 * @param {Function} [customSql] - optional neon client instance
 * @returns {Promise<{ applied: string[], skipped: boolean, message: string }>}
 */
export async function runMigrations(customSql) {
  const connectionString = process.env.DATABASE_URL;
  let client = customSql;

  if (!client && connectionString) {
    try {
      const { neon } = await import("@neondatabase/serverless");
      client = neon(connectionString);
    } catch {
      return {
        applied: [],
        skipped: true,
        message: "DATABASE_URL present but @neondatabase/serverless is not installed. Run npm install in backend/ to enable live execution.",
      };
    }
  }

  const migrations = loadMigrations();
  if (migrations.length === 0) {
    return { applied: [], skipped: true, message: "No migration files found." };
  }

  if (!client) {
    const filenames = migrations.map(m => m.filename).join(", ");
    return {
      applied: [],
      skipped: true,
      message: `DATABASE_URL not configured. Discovered ${migrations.length} migration(s) [${filenames}]. Migration skipped in offline/stub mode.`,
    };
  }

  const applied = [];
  for (const { filename, sql } of migrations) {
    // Execute DDL statement
    await client(sql);
    applied.push(filename);
  }

  return {
    applied,
    skipped: false,
    message: `Successfully executed ${applied.length} migration(s): ${applied.join(", ")}`,
  };
}

// CLI entry point
if (process.argv[1] && process.argv[1].endsWith("migrate.js")) {
  runMigrations()
    .then(res => {
      console.log(res.message);
      process.exit(0);
    })
    .catch(err => {
      console.error("❌ Migration failed:", err.message);
      process.exit(1);
    });
}
