/**
 * backend/test/cases.test.js
 *
 * Phase 12 — Case Management Routes & Validation Tests
 * Uses Node.js native test runner (node:test).
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { casesRouter } from "../src/routes/cases.js";

// Helper to create an ephemeral test app
function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/cases", casesRouter);
  return app;
}

// Minimal in-memory request simulator
async function sendRequest(app, method, url, body = null) {
  const server = app.listen(0);
  const port = server.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, json };
  } finally {
    server.close();
  }
}

describe("Case Routes & Server-Side Validation", () => {
  const app = createTestApp();

  it("rejects POST /api/cases when title is missing or empty", async () => {
    const res = await sendRequest(app, "POST", "/api/cases", {
      total_volume: 50000,
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.status, "error");
    assert.ok(res.json.error.includes("title"));
  });

  it("rejects POST /api/cases when status is invalid", async () => {
    const res = await sendRequest(app, "POST", "/api/cases", {
      title: "Valid Case Title",
      status: "INVALID_STATUS_XYZ",
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.status, "error");
    assert.ok(res.json.error.includes("status"));
  });

  it("rejects POST /api/cases when total_volume is negative", async () => {
    const res = await sendRequest(app, "POST", "/api/cases", {
      title: "Valid Case Title",
      total_volume: -500,
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.status, "error");
    assert.ok(res.json.error.includes("total_volume"));
  });

  it("accepts valid case payload and operates gracefully in decoupled mode", async () => {
    const validCase = {
      title: "Oct 2026 Structuring Ring",
      status: "open",
      total_volume: 450000,
      total_accounts: 5,
      mule_count: 2,
      analyst_note: "Identified rapid night dispersion pattern.",
      flagged_accounts: [
        { id: "ACC-4821", name: "Ravi Kumar", riskScore: 88, riskLevel: "critical", isMule: true },
        { id: "ACC-7731", name: "Neha Singh", riskScore: 65, riskLevel: "high", isMule: true },
      ],
    };

    const res = await sendRequest(app, "POST", "/api/cases", validCase);
    assert.equal(res.status, 201);
    assert.ok(["success", "decoupled"].includes(res.json.status));
    assert.ok(res.json.caseId);
    assert.ok(res.json.caseId.startsWith("CASE-"));
  });

  it("GET /api/cases returns array without crashing when database is unconfigured", async () => {
    const res = await sendRequest(app, "GET", "/api/cases");
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.json.cases));
  });
});

