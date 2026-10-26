/**
 * src/domain/evaluation/metrics.js
 *
 * Pure evaluation metric calculation module for AML forensic scoring.
 *
 * IMPORTANT DESIGN CONTRACT:
 * - "Precision" is strictly labeled as "precisionAgainstAssumedClean" across all
 *   returns and exports. Because the background dataset lacks verified fraud labels,
 *   background accounts flagged as risky are not confirmed false positives — they
 *   are unlabelled real-world bank accounts.
 * - All metric computations are pure functions with zero I/O or DOM dependencies.
 */

/**
 * Compute confusion matrix for a set of scored accounts given ground-truth positives.
 *
 * @param {Array<{ id: string, riskScore: number }> | Map<string, number>} scoredAccounts
 * @param {Set<string> | Map<string, any>} positiveGroundTruth - Set of true positive IDs (e.g. planted mules)
 * @param {number} threshold - Score cutoff (>= threshold is predicted positive)
 * @returns {{ tp: number, fp: number, tn: number, fn: number, total: number }}
 */
export function calculateConfusionMatrix(scoredAccounts, positiveGroundTruth, threshold = 60) {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  const groundTruthSet = positiveGroundTruth instanceof Set
    ? positiveGroundTruth
    : new Set(positiveGroundTruth instanceof Map ? positiveGroundTruth.keys() : positiveGroundTruth);

  const entries = Array.isArray(scoredAccounts)
    ? scoredAccounts
    : Array.from(scoredAccounts.entries()).map(([id, riskScore]) => ({ id, riskScore }));

  for (let i = 0; i < entries.length; i++) {
    const { id, riskScore } = entries[i];
    const isPredictedPositive = typeof riskScore === "number" && riskScore >= threshold;
    const isActualPositive = groundTruthSet.has(id);

    if (isPredictedPositive && isActualPositive) {
      tp++;
    } else if (isPredictedPositive && !isActualPositive) {
      fp++;
    } else if (!isPredictedPositive && isActualPositive) {
      fn++;
    } else {
      tn++;
    }
  }

  return { tp, fp, tn, fn, total: tp + fp + tn + fn };
}

/**
 * Compute evaluation metrics from a confusion matrix.
 *
 * @param {{ tp: number, fp: number, tn: number, fn: number }} cm
 * @returns {{
 *   precisionAgainstAssumedClean: number,
 *   recall: number,
 *   f1: number,
 *   fpr: number,
 *   tp: number,
 *   fp: number,
 *   tn: number,
 *   fn: number
 * }}
 */
export function computeMetrics({ tp, fp, tn, fn }) {
  const safeTp = tp || 0;
  const safeFp = fp || 0;
  const safeTn = tn || 0;
  const safeFn = fn || 0;

  const predictedPositives = safeTp + safeFp;
  const actualPositives = safeTp + safeFn;
  const actualNegatives = safeFp + safeTn;

  const precisionAgainstAssumedClean = predictedPositives > 0 ? safeTp / predictedPositives : 0;
  const recall = actualPositives > 0 ? safeTp / actualPositives : 0;
  const f1 = (precisionAgainstAssumedClean + recall) > 0
    ? (2 * precisionAgainstAssumedClean * recall) / (precisionAgainstAssumedClean + recall)
    : 0;
  const fpr = actualNegatives > 0 ? safeFp / actualNegatives : 0;

  return {
    precisionAgainstAssumedClean,
    recall,
    f1,
    fpr,
    tp: safeTp,
    fp: safeFp,
    tn: safeTn,
    fn: safeFn,
  };
}

/**
 * Evaluate scores across multiple score thresholds (e.g. 30 to 80).
 *
 * @param {Array<{ id: string, riskScore: number }>} scoredAccounts
 * @param {Set<string>} positiveGroundTruth
 * @param {number[]} [thresholds=[30, 40, 50, 60, 70, 80]]
 * @returns {Array<{ threshold: number } & ReturnType<typeof computeMetrics>>}
 */
export function sweepThresholds(
  scoredAccounts,
  positiveGroundTruth,
  thresholds = [30, 40, 50, 60, 70, 80]
) {
  return thresholds.map(threshold => {
    const cm = calculateConfusionMatrix(scoredAccounts, positiveGroundTruth, threshold);
    const m = computeMetrics(cm);
    return { threshold, ...m };
  });
}

/**
 * Calculate recall for subsets of positive accounts (e.g. standard vs adversarial pattern types).
 *
 * @param {Array<{ id: string, riskScore: number }> | Map<string, number>} scoredAccounts
 * @param {Record<string, Set<string> | string[]>} patternGroups - Map of category -> array/set of account IDs
 * @param {number} threshold
 * @returns {Record<string, { total: number, detected: number, recall: number }>}
 */
export function computeSubgroupRecall(scoredAccounts, patternGroups, threshold = 60) {
  const scoreMap = scoredAccounts instanceof Map
    ? scoredAccounts
    : new Map(scoredAccounts.map(a => [a.id, a.riskScore]));

  const results = {};

  for (const [groupName, accounts] of Object.entries(patternGroups)) {
    const accList = accounts instanceof Set ? Array.from(accounts) : accounts;
    let detected = 0;

    for (let i = 0; i < accList.length; i++) {
      const id = accList[i];
      const score = scoreMap.get(id) ?? 0;
      if (score >= threshold) {
        detected++;
      }
    }

    const total = accList.length;
    results[groupName] = {
      total,
      detected,
      recall: total > 0 ? detected / total : 0,
    };
  }

  return results;
}

/**
 * Aggregate metrics across multiple seeds, returning mean and [min, max] range.
 *
 * @param {Array<ReturnType<typeof computeMetrics>>} runs
 * @returns {Record<string, { mean: number, min: number, max: number }>}
 */
export function aggregateSeedRuns(runs) {
  if (!runs || runs.length === 0) return {};

  const keys = ["precisionAgainstAssumedClean", "recall", "f1", "fpr", "tp", "fp", "tn", "fn"];
  const summary = {};

  for (const key of keys) {
    const values = runs.map(r => r[key] ?? 0);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const sum = values.reduce((a, b) => a + b, 0);
    const mean = sum / values.length;

    summary[key] = { mean, min, max };
  }

  return summary;
}
