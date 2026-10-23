/**
 * backend/test/schema.test.js
 *
 * Phase 11 — PostgreSQL Schema & Migration Tests
 * Uses Node.js native test runner (node:test).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadMigrations, runMigrations } from "../src/db/migrate.js";

describe("PostgreSQL Schema & Migrations", () => {
  it("discovers versioned migration files in correct numerical order", () => {
    const migrations = loadMigrations();
    assert.ok(migrations.length >= 1, "Should find at least 1 migration file");
    assert.equal(migrations[0].filename, "001_initial_schema.sql");
  });

  it("001_initial_schema.sql contains required tables and constraints", () => {
    const migrations = loadMigrations();
    const initialSql = migrations.find(m => m.filename === "001_initial_schema.sql")?.sql || "";

    // Table checks
    assert.ok(initialSql.includes("CREATE TABLE IF NOT EXISTS investigation_cases"), "Must define investigation_cases");
    assert.ok(initialSql.includes("CREATE TABLE IF NOT EXISTS case_flagged_entities"), "Must define case_flagged_entities");

    // Foreign key check
    assert.ok(initialSql.includes("REFERENCES investigation_cases(id) ON DELETE CASCADE"), "Must have cascading foreign key");

    // Integrity constraint checks
    assert.ok(initialSql.includes("CHECK (status IN ('open', 'sar_filed', 'archived', 'closed'))"), "Must validate case status");
    assert.ok(initialSql.includes("CHECK (risk_score >= 0 AND risk_score <= 100)"), "Must clamp risk score");

    // Index checks
    assert.ok(initialSql.includes("CREATE INDEX IF NOT EXISTS idx_cases_created"), "Must index cases by created_at");
    assert.ok(initialSql.includes("CREATE INDEX IF NOT EXISTS idx_flagged_case_id"), "Must index entities by case_id");
  });

  it("handles offline/unconfigured environment gracefully without throwing", async () => {
    // Calling runMigrations without a connection executes dry-run skip
    const prevUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      const res = await runMigrations(null);
      assert.equal(res.skipped, true);
      assert.ok(res.message.includes("DATABASE_URL not configured"));
      assert.equal(res.applied.length, 0);
    } finally {
      if (prevUrl) process.env.DATABASE_URL = prevUrl;
    }
  });

  it("executes migrations against a mock client with exact DDL", async () => {
    const executedQueries = [];
    const mockClient = async (query) => {
      executedQueries.push(query);
      return [];
    };

    const res = await runMigrations(mockClient);
    assert.equal(res.skipped, false);
    assert.equal(res.applied.length, 1);
    assert.equal(res.applied[0], "001_initial_schema.sql");
    assert.equal(executedQueries.length, 1);
    assert.ok(executedQueries[0].includes("CREATE TABLE IF NOT EXISTS investigation_cases"));
  });
});
