/**
 * src/test/signals.test.js
 *
 * Unit tests for pure signal functions.
 * Each signal is tested in isolation: contribution amount, zero case,
 * missing data, and boundary conditions.
 */

import { describe, it, expect } from "vitest";
import {
  nightActivitySignal,
  roundAmountsSignal,
  geoAnomalySignal,
  cryptoExitSignal,
  highVelocitySignal,
  structuringSignal,
  mulePatternSignal,
  fanOutSignal,
  fanInSignal,
  volumeShareSignal,
  txCountSignal,
} from "../domain/risk/signals.js";
import { SIGNAL_WEIGHTS } from "../domain/risk/thresholds.js";

// ─── Night activity ───────────────────────────────────────────────────────────────
describe("nightActivitySignal", () => {
  it("returns zero and explicit not evaluable explanation for date-only data (empty hours)", () => {
    const r = nightActivitySignal([]);
    expect(r.contribution).toBe(0);
    expect(r.explanation).toBe("Not evaluable on date-only data — timestamps contain calendar dates without time of day.");
    expect(r.observedValue.evaluable).toBe(false);
  });

  it("returns zero for all daytime transactions", () => {
    expect(nightActivitySignal([8, 10, 14, 17]).contribution).toBe(0);
  });

  it("returns max when all transactions are at night (>70%)", () => {
    // All at 02:00
    const result = nightActivitySignal([2, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
    expect(result.contribution).toBe(SIGNAL_WEIGHTS.nightActivity.max);
  });

  it("returns mid tier when night ratio is between 40–70%", () => {
    // 5 night / 8 total = 62.5%
    const hours = [2, 2, 2, 2, 2, 10, 14, 17];
    const r = nightActivitySignal(hours);
    expect(r.contribution).toBeGreaterThan(0);
    expect(r.contribution).toBeLessThan(SIGNAL_WEIGHTS.nightActivity.max);
  });

  it("returns low tier when night ratio is between 20–40%", () => {
    // 2 night / 8 total = 25%
    const hours = [2, 3, 10, 14, 17, 18, 20, 22];
    const r = nightActivitySignal(hours);
    expect(r.contribution).toBeGreaterThan(0);
    expect(r.contribution).toBeLessThan(SIGNAL_WEIGHTS.nightActivity.max / 2);
  });

  it("includes ratio in observedValue", () => {
    const r = nightActivitySignal([2, 10]);
    expect(r.observedValue).toHaveProperty("ratio");
    expect(r.observedValue.ratio).toBe(50);
  });

  it("hour 5 is within night window", () => {
    // 00:00–05:59 → hours 0–5 inclusive
    const r = nightActivitySignal([5, 5, 5, 5, 5, 5, 5, 5, 5, 5]);
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.nightActivity.max);
  });

  it("hour 6 is NOT within night window", () => {
    const r = nightActivitySignal([6, 6, 6, 6, 6, 6, 6, 6, 6, 6]);
    expect(r.contribution).toBe(0);
  });
});

// ─── Round amounts ────────────────────────────────────────────────────────────────
describe("roundAmountsSignal", () => {
  it("returns zero for no amounts", () => {
    expect(roundAmountsSignal([]).contribution).toBe(0);
  });

  it("returns zero for non-round amounts", () => {
    expect(roundAmountsSignal([1234, 5678, 9101]).contribution).toBe(0);
  });

  it("returns max when all amounts are round (>70%)", () => {
    const r = roundAmountsSignal([1000, 5000, 10000, 50000, 100000]);
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.roundAmounts.max);
  });

  it("detects amounts divisible by 5000", () => {
    const r = roundAmountsSignal([5000, 10000, 15000, 20000, 25000]);
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.roundAmounts.max);
  });

  it("mid tier for 40–70% round amounts", () => {
    // 3 round / 5 total = 60%
    const r = roundAmountsSignal([1000, 5000, 10000, 1234, 5678]);
    expect(r.contribution).toBeGreaterThan(0);
    expect(r.contribution).toBeLessThan(SIGNAL_WEIGHTS.roundAmounts.max);
  });
});

// ─── Geo anomaly ─────────────────────────────────────────────────────────────────
describe("geoAnomalySignal", () => {
  it("returns zero for 0 locations", () => {
    expect(geoAnomalySignal([]).contribution).toBe(0);
  });

  it("returns zero for 1 or 2 locations", () => {
    expect(geoAnomalySignal(["Mumbai"]).contribution).toBe(0);
    expect(geoAnomalySignal(["Mumbai", "Delhi"]).contribution).toBe(0);
  });

  it("returns max for more than 2 locations", () => {
    const r = geoAnomalySignal(["Mumbai", "Delhi", "Moscow"]);
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.geoAnomaly.max);
  });

  it("ignores null/undefined locations", () => {
    const r = geoAnomalySignal([null, undefined, "Mumbai"]);
    expect(r.contribution).toBe(0); // only 1 valid location
  });

  it("deduplcates locations (same city repeated)", () => {
    const r = geoAnomalySignal(["Mumbai", "Mumbai", "Mumbai"]);
    expect(r.contribution).toBe(0); // only 1 unique location
  });
});

// ─── Crypto exit ──────────────────────────────────────────────────────────────────
describe("cryptoExitSignal", () => {
  it("returns zero for no crypto exits", () => {
    expect(cryptoExitSignal(0).contribution).toBe(0);
  });

  it("returns max for any crypto exit", () => {
    expect(cryptoExitSignal(1).contribution).toBe(SIGNAL_WEIGHTS.cryptoExit.max);
    expect(cryptoExitSignal(5).contribution).toBe(SIGNAL_WEIGHTS.cryptoExit.max);
  });
});

// ─── High velocity ────────────────────────────────────────────────────────────────
describe("highVelocitySignal", () => {
  it("returns zero and explicit not evaluable explanation for date-only data (empty hours)", () => {
    const r = highVelocitySignal(5, []);
    expect(r.contribution).toBe(0);
    expect(r.explanation).toBe("Not evaluable on date-only data — timestamps contain calendar dates without time of day.");
    expect(r.observedValue.evaluable).toBe(false);
  });

  it("returns zero for fewer than 3 transactions", () => {
    expect(highVelocitySignal(2, [1, 2]).contribution).toBe(0);
  });

  it("returns zero when fewer than 2 hour data points", () => {
    expect(highVelocitySignal(5, [2]).contribution).toBe(0);
  });

  it("returns zero when window is more than 6 hours", () => {
    // txCount=5, hours spread over 7 hours
    expect(highVelocitySignal(5, [0, 7]).contribution).toBe(0);
  });

  it("returns max for 3+ transactions within 6 hours", () => {
    const r = highVelocitySignal(3, [1, 4]);
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.highVelocity.max);
  });

  it("returns max for exactly 6-hour window", () => {
    const r = highVelocitySignal(3, [0, 6]);
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.highVelocity.max);
  });
});

// ─── Structuring ─────────────────────────────────────────────────────────────────
describe("structuringSignal", () => {
  it("returns zero for no amounts", () => {
    expect(structuringSignal([]).contribution).toBe(0);
  });

  it("returns zero for amounts outside 90k–100k", () => {
    expect(structuringSignal([50000, 200000]).contribution).toBe(0);
  });

  it("returns zero for only 1 amount in range (need ≥2)", () => {
    expect(structuringSignal([95000]).contribution).toBe(0);
  });

  it("returns max for 2+ amounts in 90k–100k range", () => {
    const r = structuringSignal([92000, 98000]);
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.structuring.max);
  });

  it("100000 is outside the range (exclusive upper bound)", () => {
    expect(structuringSignal([100000, 100000]).contribution).toBe(0);
  });

  it("90000 is within range (inclusive lower bound)", () => {
    expect(structuringSignal([90000, 90000]).contribution).toBe(SIGNAL_WEIGHTS.structuring.max);
  });
});

// ─── Mule pattern ────────────────────────────────────────────────────────────────
describe("mulePatternSignal", () => {
  const base = { fanOut: 0, fanIn: 0, sent: 0, received: 0, hasCrypto: false, nightRatio: 0, multiLocation: false };

  it("returns zero for low fan-out and fan-in", () => {
    expect(mulePatternSignal({ ...base, fanOut: 1, fanIn: 1, sent: 100, received: 100 }).contribution).toBe(0);
  });

  it("detects relay mule (fanOut≥2, fanIn≥1, sent>0, received>0)", () => {
    const r = mulePatternSignal({ ...base, fanOut: 2, fanIn: 1, sent: 100, received: 200 });
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.mulePattern.max);
  });

  it("detects fan-out mule (fanOut≥3, sent>0, hasCrypto=true)", () => {
    const r = mulePatternSignal({ ...base, fanOut: 3, sent: 100, hasCrypto: true });
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.mulePattern.max);
  });

  it("detects fan-out mule with high nightRatio", () => {
    const r = mulePatternSignal({ ...base, fanOut: 3, sent: 100, nightRatio: 0.5 });
    expect(r.contribution).toBe(SIGNAL_WEIGHTS.mulePattern.max);
  });

  it("returns zero for fan-out=3 without suspicious co-signals", () => {
    const r = mulePatternSignal({ ...base, fanOut: 3, sent: 100 }); // no crypto, nightRatio=0, multiLocation=false
    expect(r.contribution).toBe(0);
  });

  it("relay pattern requires received>0", () => {
    const r = mulePatternSignal({ ...base, fanOut: 2, fanIn: 1, sent: 100, received: 0 });
    expect(r.contribution).toBe(0);
  });
});

// ─── Fan-out ──────────────────────────────────────────────────────────────────────
describe("fanOutSignal", () => {
  it("returns 0 for fanOut=0", () => expect(fanOutSignal(0).contribution).toBe(0));
  it("returns 0 for fanOut=1", () => expect(fanOutSignal(1).contribution).toBe(0));
  it("returns low tier for fanOut=2", () => {
    const r = fanOutSignal(2);
    expect(r.contribution).toBeGreaterThan(0);
    expect(r.contribution).toBeLessThan(SIGNAL_WEIGHTS.fanOut.max);
  });
  it("returns mid tier for fanOut=3", () => {
    expect(fanOutSignal(3).contribution).toBeGreaterThan(fanOutSignal(2).contribution);
  });
  it("returns max for fanOut≥5", () => {
    expect(fanOutSignal(5).contribution).toBe(SIGNAL_WEIGHTS.fanOut.max);
    expect(fanOutSignal(10).contribution).toBe(SIGNAL_WEIGHTS.fanOut.max);
  });
});

// ─── Fan-in ───────────────────────────────────────────────────────────────────────
describe("fanInSignal", () => {
  it("returns 0 for fanIn=0", () => expect(fanInSignal(0).contribution).toBe(0));
  it("returns 0 for fanIn=1", () => expect(fanInSignal(1).contribution).toBe(0));
  it("returns non-zero for fanIn=2", () => {
    expect(fanInSignal(2).contribution).toBeGreaterThan(0);
  });
  it("returns max for fanIn≥3", () => {
    expect(fanInSignal(3).contribution).toBe(SIGNAL_WEIGHTS.fanIn.max);
    expect(fanInSignal(10).contribution).toBe(SIGNAL_WEIGHTS.fanIn.max);
  });
});

// ─── Volume share ─────────────────────────────────────────────────────────────────
describe("volumeShareSignal", () => {
  it("returns 0 for 0% share", () => expect(volumeShareSignal(0).contribution).toBe(0));
  it("returns max for 100% share", () => {
    expect(volumeShareSignal(1).contribution).toBe(SIGNAL_WEIGHTS.volumeShare.max);
  });
  it("never exceeds max", () => {
    expect(volumeShareSignal(999).contribution).toBeLessThanOrEqual(SIGNAL_WEIGHTS.volumeShare.max);
  });
});

// ─── TX count ─────────────────────────────────────────────────────────────────────
describe("txCountSignal", () => {
  it("returns 0 for txCount=0", () => expect(txCountSignal(0).contribution).toBe(0));
  it("returns 0 for txCount=1", () => expect(txCountSignal(1).contribution).toBe(0));
  it("returns non-zero for txCount=2", () => expect(txCountSignal(2).contribution).toBeGreaterThan(0));
  it("returns max for txCount≥5", () => {
    expect(txCountSignal(5).contribution).toBe(SIGNAL_WEIGHTS.txCount.max);
    expect(txCountSignal(100).contribution).toBe(SIGNAL_WEIGHTS.txCount.max);
  });
  it("txCount=3 returns more than txCount=2", () => {
    expect(txCountSignal(3).contribution).toBeGreaterThan(txCountSignal(2).contribution);
  });
});

