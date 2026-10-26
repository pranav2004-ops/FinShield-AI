/**
 * scripts/task1_suite_integrity.js
 *
 * Evaluates Suite A and Suite B per-pattern detection across 5 fixed seeds.
 * Outputs exact account counts, detected counts, per-pattern recall,
 * and headline recall with full arithmetic to results/task1_suite_integrity.json.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { generatePlantedPatterns, PATTERN_SPECS } from "./plantedPatternGenerator.js";
import { generateSuiteBPatterns, SUITE_B_SPECS } from "./suiteBGenerator.js";
import { scoreAccount } from "../frontend/src/domain/risk/score.js";
import { DEFAULT_CONFIG } from "../frontend/src/domain/risk/config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RESULTS_DIR = path.resolve(__dirname, "../results");

const SEEDS = [42, 101, 777, 2024, 9999];
const BASE_ACCOUNT_COUNT = 627986;
const PREVALENCE = 0.01; // 1%
const CUTOFF = 60;

function buildPlantedAccMap(transactions, rings) {
  const accs = new Map();
  for (const tx of transactions) {
    const tsMs = new Date(tx.timestamp).getTime();
    let aFrom = accs.get(tx.fromAccount);
    if (!aFrom) {
      aFrom = {
        id: tx.fromAccount, sent: 0, received: 0, txCount: 0, amounts: [], hours: [],
        locations: [], cryptoExits: 0, destinations: new Set(), sources: new Set(),
        firstInMs: 0, firstOutMs: 0, timestampPrecision: "date", cycleCount: 0, cycles: [],
      };
      accs.set(tx.fromAccount, aFrom);
    }
    aFrom.sent += tx.amount;
    aFrom.txCount++;
    aFrom.amounts.push(tx.amount);
    aFrom.destinations.add(tx.toAccount);
    if (tsMs > 0 && (aFrom.firstOutMs === 0 || tsMs < aFrom.firstOutMs)) aFrom.firstOutMs = tsMs;

    let aTo = accs.get(tx.toAccount);
    if (!aTo) {
      aTo = {
        id: tx.toAccount, sent: 0, received: 0, txCount: 0, amounts: [], hours: [],
        locations: [], cryptoExits: 0, destinations: new Set(), sources: new Set(),
        firstInMs: 0, firstOutMs: 0, timestampPrecision: "date", cycleCount: 0, cycles: [],
      };
      accs.set(tx.toAccount, aTo);
    }
    aTo.received += tx.amount;
    aTo.txCount++;
    aTo.amounts.push(tx.amount);
    aTo.sources.add(tx.fromAccount);
    if (tsMs > 0 && (aTo.firstInMs === 0 || tsMs < aTo.firstInMs)) aTo.firstInMs = tsMs;
  }

  for (const ring of rings) {
    if (ring.patternType.includes("cycle")) {
      const accList = Array.isArray(ring.accounts) ? ring.accounts : Array.from(ring.accounts);
      const cyclePath = accList.concat(accList[0]);
      for (const accId of accList) {
        const a = accs.get(accId);
        if (a) {
          a.cycleCount = (a.cycleCount || 0) + 1;
          a.cycles.push(cyclePath);
        }
      }
    }
  }

  return accs;
}

function evaluateSuite(suiteName, generator, specs) {
  const specList = Object.entries(specs).map(([name, s]) => ({ name, ...s }));
  const perPattern = {};
  for (const spec of specList) {
    perPattern[spec.name] = {
      name: spec.name,
      category: spec.category,
      label: spec.label || spec.name,
      totalAccountsPerSeed: [],
      detectedAccountsPerSeed: [],
      recallPerSeed: [],
      meanScore: 0,
      scores: [],
    };
  }

  let totalMulesAcrossSeeds = 0;
  let totalDetectedAcrossSeeds = 0;

  for (const seed of SEEDS) {
    const suite = generator({ baseAccountCount: BASE_ACCOUNT_COUNT, prevalence: PREVALENCE, seed });
    const accMap = buildPlantedAccMap(suite.transactions, suite.rings);
    const totalVolume = suite.transactions.reduce((s, t) => s + t.amount, 0) + 1e9;

    const scoredMules = new Map();
    for (const [id, a] of accMap) {
      const aggregate = {
        id: a.id, sent: a.sent, received: a.received, txCount: a.txCount,
        amounts: a.amounts, hours: [], locations: [], cryptoExits: 0,
        fanOut: a.destinations.size, fanIn: a.sources.size,
        firstInMs: a.firstInMs, firstOutMs: a.firstOutMs, timestampPrecision: "date",
        cycleCount: a.cycleCount, cycles: a.cycles,
      };
      const res = scoreAccount(aggregate, totalVolume, DEFAULT_CONFIG);
      scoredMules.set(id, res);
    }

    for (const spec of specList) {
      const stat = perPattern[spec.name];
      const ringsOfPattern = suite.rings.filter(r => r.patternType === spec.name);
      let detectedCount = 0;
      let patternMulesCount = 0;

      for (const ring of ringsOfPattern) {
        const mules = Array.isArray(ring.muleAccounts) ? ring.muleAccounts : Array.from(ring.muleAccounts);
        for (const muleId of mules) {
          const res = scoredMules.get(muleId);
          if (!res) continue;
          patternMulesCount++;
          stat.scores.push(res.riskScore);
          if (res.riskScore >= CUTOFF) {
            detectedCount++;
          }
        }
      }

      stat.totalAccountsPerSeed.push(patternMulesCount);
      stat.detectedAccountsPerSeed.push(detectedCount);
      stat.recallPerSeed.push(patternMulesCount > 0 ? (detectedCount / patternMulesCount) * 100 : 0);

      totalMulesAcrossSeeds += patternMulesCount;
      totalDetectedAcrossSeeds += detectedCount;
    }
  }

  const resultsTable = [];
  for (const spec of specList) {
    const stat = perPattern[spec.name];
    const avgMules = stat.totalAccountsPerSeed.reduce((a, b) => a + b, 0) / SEEDS.length;
    const avgDetected = stat.detectedAccountsPerSeed.reduce((a, b) => a + b, 0) / SEEDS.length;
    const meanRecall = stat.recallPerSeed.reduce((a, b) => a + b, 0) / SEEDS.length;
    const minRecall = Math.min(...stat.recallPerSeed);
    const maxRecall = Math.max(...stat.recallPerSeed);
    const avgScore = stat.scores.length ? stat.scores.reduce((a, b) => a + b, 0) / stat.scores.length : 0;

    resultsTable.push({
      pattern: stat.name,
      category: stat.category,
      label: stat.label,
      avgMules,
      avgDetected,
      meanScore: Number(avgScore.toFixed(1)),
      meanRecallPct: Number(meanRecall.toFixed(2)),
      minRecallPct: Number(minRecall.toFixed(2)),
      maxRecallPct: Number(maxRecall.toFixed(2)),
    });
  }

  const headlineRecallPct = totalMulesAcrossSeeds > 0
    ? (totalDetectedAcrossSeeds / totalMulesAcrossSeeds) * 100
    : 0;

  return {
    suiteName,
    cutoff: CUTOFF,
    seeds: SEEDS,
    totalMulesAcrossSeeds,
    totalDetectedAcrossSeeds,
    arithmetic: `${totalDetectedAcrossSeeds} / ${totalMulesAcrossSeeds} = ${(headlineRecallPct).toFixed(4)}%`,
    headlineRecallPct: Number(headlineRecallPct.toFixed(2)),
    patterns: resultsTable,
  };
}

const suiteA = evaluateSuite("Suite A", generatePlantedPatterns, PATTERN_SPECS);
const suiteB = evaluateSuite("Suite B", generateSuiteBPatterns, SUITE_B_SPECS);

const output = {
  timestamp: new Date().toISOString(),
  gitCommit: "HEAD",
  environment: {
    node: process.version,
    platform: process.platform,
  },
  suiteA,
  suiteB,
};

if (!fs.existsSync(RESULTS_DIR)) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
}

const outPath = path.join(RESULTS_DIR, "task1_suite_integrity.json");
fs.writeFileSync(outPath, JSON.stringify(output, null, 2), "utf8");
console.log("Wrote Task 1 results to:", outPath);
console.log(`Suite A Headline Recall: ${suiteA.headlineRecallPct}% (${suiteA.arithmetic})`);
console.log(`Suite B Headline Recall: ${suiteB.headlineRecallPct}% (${suiteB.arithmetic})`);
