/**
 * src/test/score.test.js
 *
 * Unit tests for the risk score combiner.
 * Covers: score bounds (0–100), risk band mapping, high-risk accounts,
 * safe accounts, missing data handling, and score reproducibility.
 */

import { describe, it, expect } from "vitest";
import { scoreAccount } from "../domain/risk/score.js";
import { scoreToLevel, RISK_BANDS } from "../domain/risk/thresholds.js";

// ─── Helpers ─────────────────────────────────────────────────────────────────────
const makeAcc = (overrides = {}) => ({
  id: "ACC-0001",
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

// ─── Score bounds ─────────────────────────────────────────────────────────────────
describe("scoreAccount — bounds", () => {
  it("score is always ≥ 0", () => {
    const { riskScore } = scoreAccount(makeAcc(), 1000000);
    expect(riskScore).toBeGreaterThanOrEqual(0);
  });

  it("score is always ≤ 100", () => {
    const maxAcc = makeAcc({
      id: "ACC-9999",
      sent: 10000000, received: 10000000, txCount: 100,
      amounts: Array(100).fill(95000),
      hours: Array(100).fill(2),
      locations: ["Mumbai", "Dubai", "Moscow", "London"],
      cryptoExits: 10, fanOut: 20, fanIn: 15,
    });
    const { riskScore } = scoreAccount(maxAcc, 1);
    expect(riskScore).toBeLessThanOrEqual(100);
  });

  it("score is an integer", () => {
    const { riskScore } = scoreAccount(makeAcc(), 100000);
    expect(Number.isInteger(riskScore)).toBe(true);
  });
});

// ─── Risk level assignment ────────────────────────────────────────────────────────
describe("scoreToLevel", () => {
  it("maps score 0–9 to safe", () => {
    expect(scoreToLevel(0)).toBe("safe");
    expect(scoreToLevel(9)).toBe("safe");
  });

  it("maps score 10–24 to low", () => {
    expect(scoreToLevel(10)).toBe("low");
    expect(scoreToLevel(24)).toBe("low");
  });

  it("maps score 25–44 to medium", () => {
    expect(scoreToLevel(25)).toBe("medium");
    expect(scoreToLevel(44)).toBe("medium");
  });

  it("maps score 45–85 to high", () => {
    expect(scoreToLevel(45)).toBe("high");
    expect(scoreToLevel(85)).toBe("high");
  });

  it("maps score 86–100 to critical", () => {
    expect(scoreToLevel(86)).toBe("critical");
    expect(scoreToLevel(100)).toBe("critical");
  });

  it("all bands are contiguous with no gap", () => {
    // Every integer 0–100 must map to a level
    for (let i = 0; i <= 100; i++) {
      const level = scoreToLevel(i);
      expect(["safe", "low", "medium", "high", "critical"]).toContain(level);
    }
  });
});

// ─── Score reproducibility ────────────────────────────────────────────────────────
describe("scoreAccount — reproducibility", () => {
  it("same input always produces same score", () => {
    const acc = makeAcc({ id: "ACC-4821", sent: 234000, received: 310000, txCount: 3,
      amounts: [234000, 187500, 310000], hours: [2, 2, 1],
      locations: ["Mumbai", "Delhi"], cryptoExits: 0, fanOut: 2, fanIn: 2 });
    const s1 = scoreAccount(acc, 1000000).riskScore;
    const s2 = scoreAccount(acc, 1000000).riskScore;
    expect(s1).toBe(s2);
  });

  it("accounts with identical financial behavior receive identical scores regardless of account ID", () => {
    const base = {
      sent: 25000, received: 15000, txCount: 2,
      amounts: [25000, 15000], hours: [14, 15],
      locations: ["Mumbai"], cryptoExits: 0, fanOut: 1, fanIn: 1,
    };
    const s1 = scoreAccount(makeAcc({ id: "ACC-0001", ...base }), 1000000).riskScore;
    const s2 = scoreAccount(makeAcc({ id: "ACC-0002", ...base }), 1000000).riskScore;
    const s3 = scoreAccount(makeAcc({ id: "ACC-0013", ...base }), 1000000).riskScore;
    const s4 = scoreAccount(makeAcc({ id: "ACC-9999", ...base }), 1000000).riskScore;
    expect(s1).toBe(s2);
    expect(s2).toBe(s3);
    expect(s3).toBe(s4);
  });
});

// ─── High-risk account ────────────────────────────────────────────────────────────
describe("scoreAccount — high-risk account", () => {
  it("account with crypto exit, night activity, and mule pattern scores high", () => {
    const acc = makeAcc({
      id: "ACC-1001",
      sent: 500000, received: 600000, txCount: 8,
      amounts: [95000, 95000, 98000, 90000],
      hours: [2, 3, 1, 4, 2, 3, 1, 5],
      locations: ["Mumbai", "Dubai", "Moscow"],
      cryptoExits: 2, fanOut: 4, fanIn: 3,
    });
    const { riskScore, riskLevel } = scoreAccount(acc, 1000000);
    expect(riskScore).toBeGreaterThanOrEqual(45);
    expect(["high", "critical"]).toContain(riskLevel);
  });
});

// ─── Safe account ─────────────────────────────────────────────────────────────────
describe("scoreAccount — safe/low-risk account", () => {
  it("single daytime transfer with no suspicious signals scores low", () => {
    const acc = makeAcc({
      id: "ACC-0002",
      sent: 5000, received: 0, txCount: 1,
      amounts: [5000], hours: [10],
      locations: ["Mumbai"],
      cryptoExits: 0, fanOut: 1, fanIn: 0,
    });
    const { riskScore } = scoreAccount(acc, 1000000);
    // Should not be high or critical
    expect(riskScore).toBeLessThan(45);
  });
});

// ─── Flags ───────────────────────────────────────────────────────────────────────
describe("scoreAccount — flags", () => {
  it("crypto exit flag fires when cryptoExits > 0", () => {
    const acc = makeAcc({ cryptoExits: 1, sent: 50000, fanOut: 1 });
    const { flags } = scoreAccount(acc, 100000);
    expect(flags).toContain("Crypto Exit");
  });

  it("no flags when all signals are zero", () => {
    const { flags } = scoreAccount(makeAcc(), 1000000);
    // Magnitude bonuses don't produce flags — flags come from signals only
    expect(flags.filter(f => f !== "High Activity" && f !== "High Volume")).toHaveLength(0);
  });
});

// ─── Missing data handling ────────────────────────────────────────────────────────
describe("scoreAccount — missing data", () => {
  it("accounts with no hours do not crash", () => {
    expect(() => scoreAccount(makeAcc({ hours: [] }), 100000)).not.toThrow();
  });

  it("accounts with no amounts do not crash", () => {
    expect(() => scoreAccount(makeAcc({ amounts: [] }), 100000)).not.toThrow();
  });

  it("totalDatasetVolume of 0 does not cause division by zero", () => {
    expect(() => scoreAccount(makeAcc(), 0)).not.toThrow();
  });

  it("accounts with empty locations do not crash", () => {
    expect(() => scoreAccount(makeAcc({ locations: [] }), 100000)).not.toThrow();
  });
});

// ─── signals array ────────────────────────────────────────────────────────────────
describe("scoreAccount — signals array", () => {
  it("returns a non-empty signals array", () => {
    const { signals } = scoreAccount(makeAcc(), 100000);
    expect(Array.isArray(signals)).toBe(true);
    expect(signals.length).toBeGreaterThan(0);
  });

  it("each signal has signal, observedValue, contribution, explanation", () => {
    const { signals } = scoreAccount(makeAcc(), 100000);
    for (const s of signals) {
      expect(s).toHaveProperty("signal");
      expect(s).toHaveProperty("observedValue");
      expect(s).toHaveProperty("contribution");
      expect(s).toHaveProperty("explanation");
      expect(typeof s.contribution).toBe("number");
    }
  });

  it("all signal contributions are non-negative", () => {
    const acc = makeAcc({
      sent: 100000, received: 50000, txCount: 4,
      amounts: [95000, 90000], hours: [2, 3, 14, 16],
      locations: ["Mumbai", "Dubai", "London"],
      cryptoExits: 1, fanOut: 3, fanIn: 2,
    });
    const { signals } = scoreAccount(acc, 500000);
    for (const s of signals) {
      expect(s.contribution).toBeGreaterThanOrEqual(0);
    }
  });
});

