/**
 * src/test/detectionRegression.test.js
 *
 * Phase 6 — Meaningful Detection Regression Tests
 *
 * Systematic regression suite testing:
 * 1. Normal activity baseline and negative cases (one unusual transaction != fraud).
 * 2. Suspicious activity patterns (mule relay, structuring, high fan-in/fan-out, crypto exit).
 * 3. Malformed data handling (missing fields, malformed amounts, unparseable timestamps, zero amounts).
 * 4. Identifier invariance (account ID changes do not affect scores or signals).
 * 5. Counterparty isolation (un-narrated rows do not form artificial account-to-account edges).
 * 6. Deterministic reproducibility across repeated iterations.
 */

import { describe, it, expect } from "vitest";
import { normalizeRows, parseAmount, parseTimestamp } from "../domain/transactions/normalize.js";
import { scoreAccount } from "../domain/risk/score.js";
import { scoreToLevel, RISK_BANDS, SIGNAL_WEIGHTS } from "../domain/risk/thresholds.js";
import {
  nightActivitySignal,
  roundAmountsSignal,
  structuringSignal,
  mulePatternSignal,
  fanOutSignal,
  fanInSignal,
  cryptoExitSignal,
} from "../domain/risk/signals.js";
import { buildGraph } from "../domain/graph/buildGraph.js";
import { buildAdjacency, findPaths } from "../domain/graph/paths.js";

// Helper to construct synthetic aggregated account state
const createMockAccount = (overrides = {}) => ({
  id: "ACC-1001",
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

describe("Phase 6 Detection Regressions — Normal Baseline & Negative Cases", () => {
  it("classifies regular retail customer activity as safe/low risk", () => {
    // Normal person: regular salary received, household bill payments in daytime, varied non-round amounts
    const customer = createMockAccount({
      id: "ACC-RETAIL-01",
      received: 74320, // Net salary after tax
      sent: 24850,     // Everyday spend / non-round utility & expenses
      txCount: 2,
      amounts: [74320, 24850],
      hours: [10, 14], // Daytime
      locations: ["Bengaluru"],
      cryptoExits: 0,
      fanIn: 1,  // Employer
      fanOut: 1, // Merchant
    });

    // In a realistic dataset with total volume 10,000,000
    const result = scoreAccount(customer, 10000000);
    expect(result.riskScore).toBeLessThan(25);
    expect(["safe", "low"]).toContain(result.riskLevel);
    expect(result.flags).not.toContain("Mule Pattern");
    expect(result.flags).not.toContain("Crypto Exit");
    expect(result.flags).not.toContain("Structuring");
  });

  it("negative test: a single unusual transaction does not trigger critical or high risk", () => {
    // Single late night payment (e.g. medical emergency or airport taxi)
    const singleNightTx = createMockAccount({
      id: "ACC-RETAIL-02",
      sent: 2500,
      received: 0,
      txCount: 1,
      amounts: [2500],
      hours: [2], // 2 AM
      locations: ["Mumbai"],
      cryptoExits: 0,
      fanIn: 0,
      fanOut: 1,
    });

    const result = scoreAccount(singleNightTx, 100000);
    // Should NOT be high or critical just because of 1 night purchase
    expect(result.riskScore).toBeLessThan(45);
    expect(["safe", "low", "medium"]).toContain(result.riskLevel);
  });

  it("negative test: standard round bill payment does not mark account as high risk", () => {
    // Paying ₹10,000 rent once
    const rentPayer = createMockAccount({
      id: "ACC-RETAIL-03",
      sent: 10000,
      received: 0,
      txCount: 1,
      amounts: [10000],
      hours: [11],
      locations: ["Delhi"],
      cryptoExits: 0,
      fanIn: 0,
      fanOut: 1,
    });

    const result = scoreAccount(rentPayer, 100000);
    expect(result.riskScore).toBeLessThan(35);
  });
});

describe("Phase 6 Detection Regressions — Suspicious Mule & Layering Patterns", () => {
  it("flags multi-source fan-in + multi-destination fan-out relay mule with high risk score", () => {
    // Typical pass-through mule: 4 incoming victims -> 3 outgoing hops + crypto exit, rapid night movement
    const relayMule = createMockAccount({
      id: "ACC-MULE-99",
      received: 395000,
      sent: 390000, // Near 100% pass-through
      txCount: 8,
      amounts: [98000, 99000, 99500, 98500, 130000, 130000, 130000],
      hours: [1, 2, 2, 3, 3, 4],
      locations: ["Mumbai", "Dubai"],
      cryptoExits: 1,
      fanIn: 4,
      fanOut: 3,
    });

    const result = scoreAccount(relayMule, 1000000);
    expect(result.riskScore).toBeGreaterThanOrEqual(45);
    expect(["high", "critical"]).toContain(result.riskLevel);
    expect(result.flags).toContain("Mule Pattern");
    expect(result.flags).toContain("Crypto Exit");
    expect(result.flags).toContain("Night Activity");
  });

  it("triggers Structuring signal when transactions hover just below statutory thresholds", () => {
    // Multiple transactions in the 90,000 - 99,999 range (just below the 100,000 statutory reporting bar)
    const structuringTxs = createMockAccount({
      id: "ACC-STRUCT-01",
      sent: 385000,
      received: 0,
      txCount: 4,
      amounts: [95000, 96000, 98500, 95500],
      hours: [11, 12, 13, 14],
      locations: ["Delhi"],
      cryptoExits: 0,
      fanIn: 0,
      fanOut: 2,
    });

    const result = scoreAccount(structuringTxs, 5000000);
    const structSignal = result.signals.find(s => s.signal === "structuring");
    expect(structSignal).toBeDefined();
    expect(structSignal.contribution).toBeGreaterThan(0);
    expect(result.flags).toContain("Structuring");
  });

  it("mule pattern signal requires both incoming and outgoing flow (pass-through)", () => {
    // Only sender (pure remitter, no inward transfers)
    const pureSender = createMockAccount({
      sent: 500000,
      received: 0,
      fanIn: 0,
      fanOut: 5,
      txCount: 5,
    });
    const senderRes = mulePatternSignal(pureSender);
    expect(senderRes.contribution).toBe(0);

    // Only receiver (pure sink, no outward transfers)
    const pureReceiver = createMockAccount({
      sent: 0,
      received: 500000,
      fanIn: 5,
      fanOut: 0,
      txCount: 5,
    });
    const receiverRes = mulePatternSignal(pureReceiver);
    expect(receiverRes.contribution).toBe(0);

    // Balanced pass-through mule (turnover ratio near 1.0)
    const balancedMule = createMockAccount({
      sent: 490000,
      received: 500000,
      fanIn: 3,
      fanOut: 3,
      txCount: 6,
    });
    const muleRes = mulePatternSignal(balancedMule);
    expect(muleRes.contribution).toBe(SIGNAL_WEIGHTS.mulePattern.max);
  });
});

describe("Phase 6 Detection Regressions — Malformed Data & Robustness", () => {
  it("normalization discards malformed amounts without crashing downstream scoring", () => {
    const rawBatch = [
      { From_Account: "ACC-01", To_Account: "ACC-02", Amount: "NOT_AN_AMOUNT", Timestamp: "2025-01-15 10:00" },
      { From_Account: "ACC-01", To_Account: "ACC-02", Amount: "-25000", Timestamp: "2025-01-15 10:00" },
      { From_Account: "ACC-01", To_Account: "ACC-02", Amount: "", Timestamp: "2025-01-15 10:00" },
      { From_Account: "ACC-01", To_Account: "ACC-02", Amount: "15000", Timestamp: "2025-01-15 10:00" },
    ];

    const { accepted, rejected } = normalizeRows(rawBatch);
    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(3);
    expect(accepted[0].amount).toBe(15000);

    // Downstream score computation remains safe
    expect(() => scoreAccount(createMockAccount({ sent: accepted[0].amount }), 15000)).not.toThrow();
  });

  it("normalization flags invalid timestamps without creating invalid Date objects", () => {
    const rawBatch = [
      { From_Account: "ACC-01", To_Account: "ACC-02", Amount: "1000", Timestamp: "INVALID_DATE_XYZ" },
      { From_Account: "ACC-03", To_Account: "ACC-04", Amount: "2000", Timestamp: null },
    ];

    const { accepted } = normalizeRows(rawBatch);
    expect(accepted).toHaveLength(2);
    expect(accepted[0].timestampValid).toBe(false);
    expect(accepted[0].timestamp).toBeNull();
    expect(accepted[1].timestampValid).toBe(false);
    expect(accepted[1].timestamp).toBeNull();

    // Verify night activity signal handles empty hours safely
    expect(nightActivitySignal([]).contribution).toBe(0);
  });

  it("handles zero total dataset volume without zero-division or NaN", () => {
    const account = createMockAccount({ sent: 0, received: 0, txCount: 0 });
    const scored = scoreAccount(account, 0);
    expect(Number.isFinite(scored.riskScore)).toBe(true);
    expect(scored.riskScore).toBe(0);
    expect(scored.riskLevel).toBe("safe");
  });
});

describe("Phase 6 Detection Regressions — Identifier Invariance & Anti-Collusion", () => {
  it("produces identical scores, signals, and risk levels across arbitrarily different account IDs", () => {
    const behavioralTemplate = {
      sent: 120000,
      received: 150000,
      txCount: 6,
      amounts: [45000, 48000, 57000, 60000],
      hours: [1, 2, 14, 15],
      locations: ["Mumbai", "Goa"],
      cryptoExits: 1,
      fanIn: 2,
      fanOut: 2,
    };

    const idsToTest = [
      "ACC-0001",
      "ACC-1337",
      "ACC-4821",
      "ACC-9999",
      "ACC-98765432101234",
      "CUST_ALPHA_77",
    ];

    const scores = idsToTest.map(id => {
      const res = scoreAccount(createMockAccount({ id, ...behavioralTemplate }), 1000000);
      return {
        score: res.riskScore,
        level: res.riskLevel,
        flags: res.flags.sort().join(","),
        signals: res.signals.map(s => `${s.signal}:${s.contribution}`).join("|"),
      };
    });

    const first = scores[0];
    for (let i = 1; i < scores.length; i++) {
      expect(scores[i].score).toBe(first.score);
      expect(scores[i].level).toBe(first.level);
      expect(scores[i].flags).toBe(first.flags);
      expect(scores[i].signals).toBe(first.signals);
    }
  });

  it("un-narrated SOA counterparties remain isolated and do not construct artificial multi-account edges", () => {
    // Two distinct accounts with un-narrated debit transactions
    const rawSOA = [
      {
        "Ac_No": "ACC-PRIMARY-01",
        "Dr_Amt": "50000",
        "Cr_Amt": "0",
        "Narration": "", // un-narrated
      },
      {
        "Ac_No": "ACC-PRIMARY-02",
        "Dr_Amt": "75000",
        "Cr_Amt": "0",
        "Narration": "", // un-narrated
      },
    ];

    const { accepted } = normalizeRows(rawSOA);
    expect(accepted).toHaveLength(2);

    // Verify row isolation
    const dest1 = accepted[0].toAccount;
    const dest2 = accepted[1].toAccount;
    expect(dest1).not.toBe(dest2);
    expect(dest1).toContain("UNKNOWN-BENEFICIARY");
    expect(dest2).toContain("UNKNOWN-BENEFICIARY");

    // Build graph from these transactions
    const mockAccounts = [
      { id: "ACC-PRIMARY-01", riskScore: 20 },
      { id: "ACC-PRIMARY-02", riskScore: 20 },
      { id: dest1, riskScore: 0 },
      { id: dest2, riskScore: 0 },
    ];
    const { edges } = buildGraph(accepted, mockAccounts);

    // Build adjacency and ensure no path exists between ACC-PRIMARY-01 and ACC-PRIMARY-02
    const adj = buildAdjacency(edges);
    const { paths } = findPaths("ACC-PRIMARY-01", adj.outbound, 4);

    const reachesPrimary02 = paths.some(path => path.includes("ACC-PRIMARY-02"));
    expect(reachesPrimary02).toBe(false);
  });
});

describe("Phase 6 Detection Regressions — Determinism Across Iterations", () => {
  it("repeated scoring runs on identical input yield byte-for-byte identical output", () => {
    const complexAcc = createMockAccount({
      id: "ACC-COMPLEX",
      sent: 450000,
      received: 520000,
      txCount: 12,
      amounts: [49000, 48000, 95000, 12000, 8000, 99000],
      hours: [1, 2, 2, 3, 14, 15, 22],
      locations: ["Delhi", "Mumbai", "Kolkata"],
      cryptoExits: 1,
      fanIn: 3,
      fanOut: 4,
    });

    const baselineJson = JSON.stringify(scoreAccount(complexAcc, 2000000));

    for (let iteration = 0; iteration < 50; iteration++) {
      const currentJson = JSON.stringify(scoreAccount(complexAcc, 2000000));
      expect(currentJson).toBe(baselineJson);
    }
  });
});
