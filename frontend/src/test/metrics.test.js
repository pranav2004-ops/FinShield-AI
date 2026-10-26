/**
 * src/test/metrics.test.js
 *
 * Unit tests for pure evaluation metrics calculation module.
 */

import { describe, it, expect } from "vitest";
import {
  calculateConfusionMatrix,
  computeMetrics,
  sweepThresholds,
  computeSubgroupRecall,
  aggregateSeedRuns,
} from "../domain/evaluation/metrics.js";

describe("calculateConfusionMatrix", () => {
  it("correctly categorizes TP, FP, TN, FN", () => {
    const scored = [
      { id: "A1", riskScore: 75 }, // TP: pred pos, actual pos
      { id: "A2", riskScore: 30 }, // FN: pred neg, actual pos
      { id: "A3", riskScore: 80 }, // FP: pred pos, actual neg
      { id: "A4", riskScore: 10 }, // TN: pred neg, actual neg
    ];
    const groundTruth = new Set(["A1", "A2"]);

    const cm = calculateConfusionMatrix(scored, groundTruth, 60);
    expect(cm).toEqual({
      tp: 1,
      fp: 1,
      tn: 1,
      fn: 1,
      total: 4,
    });
  });

  it("handles empty lists gracefully", () => {
    const cm = calculateConfusionMatrix([], new Set(), 60);
    expect(cm).toEqual({ tp: 0, fp: 0, tn: 0, fn: 0, total: 0 });
  });

  it("handles Map input for scored accounts", () => {
    const scoredMap = new Map([
      ["M1", 85],
      ["M2", 20],
      ["B1", 10],
    ]);
    const groundTruth = new Set(["M1", "M2"]);
    const cm = calculateConfusionMatrix(scoredMap, groundTruth, 60);
    expect(cm).toEqual({ tp: 1, fp: 0, tn: 1, fn: 1, total: 3 });
  });
});

describe("computeMetrics", () => {
  it("computes precision against assumed clean, recall, F1, and FPR accurately", () => {
    const cm = { tp: 80, fp: 20, tn: 900, fn: 20 };
    const m = computeMetrics(cm);

    // Precision = 80 / (80 + 20) = 0.80
    expect(m.precisionAgainstAssumedClean).toBeCloseTo(0.80, 4);
    // Recall = 80 / (80 + 20) = 0.80
    expect(m.recall).toBeCloseTo(0.80, 4);
    // F1 = 2 * 0.8 * 0.8 / 1.6 = 0.80
    expect(m.f1).toBeCloseTo(0.80, 4);
    // FPR = 20 / (20 + 900) = 20 / 920 ≈ 0.02174
    expect(m.fpr).toBeCloseTo(20 / 920, 4);
  });

  it("handles zero division safely when there are zero predictions", () => {
    const cm = { tp: 0, fp: 0, tn: 100, fn: 10 };
    const m = computeMetrics(cm);

    expect(m.precisionAgainstAssumedClean).toBe(0);
    expect(m.recall).toBe(0);
    expect(m.f1).toBe(0);
    expect(m.fpr).toBe(0);
  });

  it("handles zero division when all actuals are negative", () => {
    const cm = { tp: 0, fp: 0, tn: 100, fn: 0 };
    const m = computeMetrics(cm);

    expect(m.precisionAgainstAssumedClean).toBe(0);
    expect(m.recall).toBe(0);
    expect(m.f1).toBe(0);
    expect(m.fpr).toBe(0);
  });

  it("verifies the exact key 'precisionAgainstAssumedClean' is present (Requirement 4)", () => {
    const m = computeMetrics({ tp: 10, fp: 10, tn: 80, fn: 0 });
    expect(m).toHaveProperty("precisionAgainstAssumedClean");
    expect(m.precisionAgainstAssumedClean).toBe(0.5);
  });
});

describe("sweepThresholds", () => {
  it("evaluates across threshold spectrum monotonically", () => {
    const scored = [
      { id: "M1", riskScore: 85 },
      { id: "M2", riskScore: 65 },
      { id: "M3", riskScore: 45 },
      { id: "B1", riskScore: 70 },
      { id: "B2", riskScore: 35 },
    ];
    const groundTruth = new Set(["M1", "M2", "M3"]);

    const results = sweepThresholds(scored, groundTruth, [40, 60, 80]);
    expect(results).toHaveLength(3);

    expect(results[0].threshold).toBe(40);
    // At threshold 40: M1 (85), M2 (65), M3 (45) all detected => Recall = 3/3 = 1.0
    expect(results[0].recall).toBe(1.0);

    expect(results[1].threshold).toBe(60);
    // At threshold 60: M1 (85), M2 (65) detected => Recall = 2/3 ≈ 0.6667
    expect(results[1].recall).toBeCloseTo(2 / 3, 4);

    expect(results[2].threshold).toBe(80);
    // At threshold 80: only M1 (85) detected => Recall = 1/3 ≈ 0.3333
    expect(results[2].recall).toBeCloseTo(1 / 3, 4);
  });
});

describe("computeSubgroupRecall", () => {
  it("calculates breakdown for standard vs adversarial pattern cohorts", () => {
    const scored = [
      { id: "std_1", riskScore: 75 },
      { id: "std_2", riskScore: 65 },
      { id: "adv_1", riskScore: 40 },
      { id: "adv_2", riskScore: 35 },
    ];

    const subgroups = {
      standard: ["std_1", "std_2"],
      adversarial: ["adv_1", "adv_2"],
    };

    const res = computeSubgroupRecall(scored, subgroups, 60);

    expect(res.standard.total).toBe(2);
    expect(res.standard.detected).toBe(2);
    expect(res.standard.recall).toBe(1.0);

    expect(res.adversarial.total).toBe(2);
    expect(res.adversarial.detected).toBe(0);
    expect(res.adversarial.recall).toBe(0.0);
  });
});

describe("aggregateSeedRuns", () => {
  it("computes accurate mean and range across 5 seed runs", () => {
    const runs = [
      { precisionAgainstAssumedClean: 0.80, recall: 0.90, f1: 0.85, fpr: 0.02, tp: 10, fp: 2, tn: 100, fn: 1 },
      { precisionAgainstAssumedClean: 0.82, recall: 0.92, f1: 0.87, fpr: 0.01, tp: 11, fp: 1, tn: 101, fn: 1 },
      { precisionAgainstAssumedClean: 0.78, recall: 0.88, f1: 0.83, fpr: 0.03, tp: 9, fp: 3, tn: 99, fn: 2 },
      { precisionAgainstAssumedClean: 0.84, recall: 0.94, f1: 0.89, fpr: 0.01, tp: 12, fp: 1, tn: 101, fn: 1 },
      { precisionAgainstAssumedClean: 0.76, recall: 0.86, f1: 0.81, fpr: 0.03, tp: 8, fp: 3, tn: 99, fn: 2 },
    ];

    const agg = aggregateSeedRuns(runs);

    expect(agg.recall.mean).toBeCloseTo(0.90, 4);
    expect(agg.recall.min).toBe(0.86);
    expect(agg.recall.max).toBe(0.94);

    expect(agg.precisionAgainstAssumedClean.mean).toBeCloseTo(0.80, 4);
    expect(agg.precisionAgainstAssumedClean.min).toBe(0.76);
    expect(agg.precisionAgainstAssumedClean.max).toBe(0.84);
  });
});
