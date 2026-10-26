/**
 * frontend/src/test/phase2Enhancements.test.js
 *
 * Dedicated test suite verifying Stages 2b–2e:
 * 1. Stage 2b: Centralized Config Module & Regression Equivalence
 * 2. Stage 2c: Soft Structuring Detection & Reason Transparency
 * 3. Stage 2d: Temporal Relay Matching & Linear Chain Detection
 * 4. Stage 2e: Multi-Hop Topological Cycle Participation Scoring
 */

import { describe, it, expect } from "vitest";
import { DEFAULT_CONFIG, createConfig } from "../domain/risk/config.js";
import { scoreAccount } from "../domain/risk/score.js";
import {
  structuringSignal,
  mulePatternSignal,
  cycleParticipationSignal,
} from "../domain/risk/signals.js";
import { detectCycles } from "../domain/graph/paths.js";

const makeAcc = (overrides = {}) => ({
  id: "ACC-TEST-001",
  sent: 0,
  received: 0,
  txCount: 0,
  amounts: [],
  hours: [],
  locations: [],
  cryptoExits: 0,
  fanOut: 0,
  fanIn: 0,
  ...overrides,
});

// ─── Stage 2b: Centralized Config Module ──────────────────────────────────────
describe("Stage 2b — Centralized Config Module", () => {
  it("exports a frozen or comprehensive DEFAULT_CONFIG with all operational parameters", () => {
    expect(DEFAULT_CONFIG).toHaveProperty("riskBands");
    expect(DEFAULT_CONFIG).toHaveProperty("weights");
    expect(DEFAULT_CONFIG).toHaveProperty("structuring");
    expect(DEFAULT_CONFIG).toHaveProperty("relay");
    expect(DEFAULT_CONFIG).toHaveProperty("cycles");
    expect(DEFAULT_CONFIG.structuring.reportingLimit).toBe(100000);
    expect(DEFAULT_CONFIG.relay.feeRetentionTolerance).toBe(0.35);
  });

  it("createConfig creates a deep-merged config with custom overrides", () => {
    const custom = createConfig({
      structuring: { softLowerBound: 65000 },
      relay: { windowDays: 5 },
    });
    expect(custom.structuring.softLowerBound).toBe(65000);
    expect(custom.structuring.hardLowerBound).toBe(90000); // Unchanged default
    expect(custom.relay.windowDays).toBe(5);
    expect(custom.relay.minFanOut).toBe(2); // Unchanged default
  });

  it("REGRESSION EQUIVALENCE: produces identical scores when called with default config or omitting config", () => {
    const testAccounts = [
      makeAcc({ sent: 50000, received: 50000, txCount: 2, fanIn: 1, fanOut: 2, amounts: [50000, 25000, 25000] }),
      makeAcc({ sent: 190000, received: 0, txCount: 2, amounts: [95000, 95000], fanOut: 2 }),
      makeAcc({ cryptoExits: 2, sent: 200000, txCount: 3, fanOut: 4, locations: ["Offshore", "Dubai", "Singapore"] }),
    ];

    for (const acc of testAccounts) {
      const scoreWithoutParam = scoreAccount(acc, 5000000);
      const scoreWithDefault = scoreAccount(acc, 5000000, DEFAULT_CONFIG);
      expect(scoreWithDefault.riskScore).toBe(scoreWithoutParam.riskScore);
      expect(scoreWithDefault.riskLevel).toBe(scoreWithoutParam.riskLevel);
      expect(scoreWithDefault.flags).toEqual(scoreWithoutParam.flags);
    }
  });
});

// ─── Stage 2c: Soft Structuring ───────────────────────────────────────────────
describe("Stage 2c — Soft Structuring", () => {
  it("detects traditional hard structuring in ₹90k–₹100k with maximum contribution", () => {
    const res = structuringSignal([95000, 96000]);
    expect(res.contribution).toBe(DEFAULT_CONFIG.weights.structuring.max);
    expect(res.observedValue.hardCount).toBe(2);
    expect(res.explanation).toContain("between ₹90,000 and ₹99,999");
    expect(res.explanation).toContain("amounts:");
  });

  it("detects adversarial sub-band structuring in ₹82k–₹88k (previously 0 recall)", () => {
    const res = structuringSignal([82500, 85000, 88200]);
    expect(res.contribution).toBeGreaterThan(0);
    expect(res.observedValue.softCount).toBe(3);
    expect(res.observedValue.hardCount).toBe(0);
    expect(res.explanation).toContain("soft structuring sub-band");
    expect(res.explanation).toContain("₹70,000–₹99,999");
    expect(res.explanation).toContain("amounts:");
  });

  it("detects Suite B sub-band structuring in ₹70k–₹80k band", () => {
    const res = structuringSignal([72500, 78200, 75000]);
    expect(res.contribution).toBeGreaterThan(0);
    expect(res.observedValue.softCount).toBe(3);
    expect(res.explanation).toContain("soft structuring sub-band");
  });

  it("does not fire on single transaction or amounts below soft threshold", () => {
    const singleTx = structuringSignal([75000]);
    expect(singleTx.contribution).toBe(0);

    const normalAmounts = structuringSignal([25000, 30000, 45000]);
    expect(normalAmounts.contribution).toBe(0);
  });
});

// ─── Stage 2d: Temporal Relay & Linear Chain Matching ─────────────────────────
describe("Stage 2d — Temporal Relay Matching & Linear Chains", () => {
  it("detects temporal relay conduit with date-only precision and states 'days' in reason", () => {
    const baseMs = new Date("2025-02-01T00:00:00Z").getTime();
    const nextDayMs = baseMs + 86400000;

    const res = mulePatternSignal({
      fanIn: 1,
      fanOut: 1, // Linear conduit (1 in, 1 out)
      sent: 45000,
      received: 48000,
      firstInMs: baseMs,
      firstOutMs: nextDayMs,
      timestampPrecision: "date",
    });

    expect(res.contribution).toBe(DEFAULT_CONFIG.weights.mulePattern.max);
    expect(res.observedValue.isTemporalRelay).toBe(true);
    expect(res.explanation).toContain("Temporal relay conduit");
    expect(res.explanation).toContain("calendar day(s)");
    expect(res.explanation).toContain("window evaluated in days on date-only timestamps");
    expect(res.explanation).toContain("fee retention");
  });

  it("detects temporal relay conduit with datetime precision and states 'hours' in reason", () => {
    const baseMs = new Date("2025-02-01T10:00:00Z").getTime();
    const fourHoursLaterMs = baseMs + 4 * 3600000;

    const res = mulePatternSignal({
      fanIn: 1,
      fanOut: 1,
      sent: 49000,
      received: 50000,
      firstInMs: baseMs,
      firstOutMs: fourHoursLaterMs,
      timestampPrecision: "datetime",
    });

    expect(res.contribution).toBe(DEFAULT_CONFIG.weights.mulePattern.max);
    expect(res.observedValue.isTemporalRelay).toBe(true);
    expect(res.explanation).toContain("Temporal relay conduit");
    expect(res.explanation).toContain("hours (window evaluated in hours on datetime timestamps)");
  });

  it("tolerates fee retention up to 35% in temporal relay", () => {
    const baseMs = new Date("2025-02-01T00:00:00Z").getTime();
    // Inflow 60k, outflow 39k (35% fee cut)
    const res = mulePatternSignal({
      fanIn: 1,
      fanOut: 1,
      received: 60000,
      sent: 39000,
      firstInMs: baseMs,
      firstOutMs: baseMs + 86400000,
      timestampPrecision: "date",
    });

    expect(res.contribution).toBe(DEFAULT_CONFIG.weights.mulePattern.max);
    expect(res.observedValue.isTemporalRelay).toBe(true);
  });

  it("detects intermediate nodes in linear multi-hop chains (A -> B -> C -> D)", () => {
    // Intermediate node B has fanIn=1, fanOut=1
    const baseMs = 1738368000000;
    const nodeB = makeAcc({
      id: "ACC-NODE-B",
      fanIn: 1,
      fanOut: 1,
      received: 50000,
      sent: 48000,
      firstInMs: baseMs,
      firstOutMs: baseMs + 86400000, // 1 day later
      timestampPrecision: "date",
      txCount: 2,
    });

    const scored = scoreAccount(nodeB, 1000000);
    expect(scored.flags).toContain("Mule Pattern");
    expect(scored.riskScore).toBeGreaterThanOrEqual(25);
  });
});

// ─── Stage 2e: Topological Cycle Participation ────────────────────────────────
describe("Stage 2e — Multi-Hop Cycle Detection & Participation Scoring", () => {
  it("detects length-3 cycle (A -> B -> C -> A)", () => {
    const edges = [
      { from: "A", to: "B" },
      { from: "B", to: "C" },
      { from: "C", to: "A" },
    ];
    const cyclesA = detectCycles("A", edges, 5);
    expect(cyclesA.length).toBeGreaterThan(0);
    expect(cyclesA[0]).toEqual(["A", "B", "C", "A"]);
  });

  it("detects length-4 and length-5 cycles", () => {
    const edges4 = [
      { from: "A", to: "B" },
      { from: "B", to: "C" },
      { from: "C", to: "D" },
      { from: "D", to: "A" },
    ];
    const cycles4 = detectCycles("A", edges4, 5);
    expect(cycles4.length).toBeGreaterThan(0);
    expect(cycles4[0]).toEqual(["A", "B", "C", "D", "A"]);

    const edges5 = [
      { from: "A", to: "B" },
      { from: "B", to: "C" },
      { from: "C", to: "D" },
      { from: "D", to: "E" },
      { from: "E", to: "A" },
    ];
    const cycles5 = detectCycles("A", edges5, 5);
    expect(cycles5.length).toBeGreaterThan(0);
    expect(cycles5[0]).toEqual(["A", "B", "C", "D", "E", "A"]);
  });

  it("awards cycle participation points and marks 'Cycle Layering' flag in scoreAccount", () => {
    const cyclingAcc = makeAcc({
      id: "ACC-CYCLE-01",
      sent: 50000,
      received: 50000,
      txCount: 2,
      fanIn: 1,
      fanOut: 1,
      cycleCount: 1,
      cycles: [["ACC-CYCLE-01", "ACC-CYCLE-02", "ACC-CYCLE-03", "ACC-CYCLE-01"]],
    });

    const scored = scoreAccount(cyclingAcc, 1000000);
    expect(scored.flags).toContain("Cycle Layering");
    const cycleSignal = scored.signals.find(s => s.signal === "cycleParticipation");
    expect(cycleSignal.contribution).toBe(14);
    expect(cycleSignal.explanation).toContain("Topological layering cycle detected");
    expect(cycleSignal.explanation).toContain("ACC-CYCLE-01 ➔ ACC-CYCLE-02 ➔ ACC-CYCLE-03 ➔ ACC-CYCLE-01");
  });
});
