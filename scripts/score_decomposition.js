import { generatePlantedPatterns, PATTERN_SPECS } from "./plantedPatternGenerator.js";
import { generateSuiteBPatterns, SUITE_B_SPECS } from "./suiteBGenerator.js";
import { scoreAccount } from "../frontend/src/domain/risk/score.js";
import { DEFAULT_CONFIG } from "../frontend/src/domain/risk/config.js";

const SEEDS = [42, 101, 777, 2024, 9999];
const BASE_ACCOUNT_COUNT = 627986;
const PREVALENCE = 0.01; // 1%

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
  console.log(`\n================================================================================`);
  console.log(` ${suiteName} — Score Decomposition & Multi-Threshold Recall (5 Seeds)`);
  console.log(`================================================================================\n`);

  const specList = Object.entries(specs).map(([name, s]) => ({ name, ...s }));
  const patternStats = {};
  for (const spec of specList) {
    patternStats[spec.name] = {
      name: spec.name,
      category: spec.category,
      scores: [],
      signalPoints: {},
      signalCounts: {},
      evalCount: 0,
      recall40PerSeed: [],
      recall50PerSeed: [],
      recall60PerSeed: [],
    };
  }

  for (const seed of SEEDS) {
    const suite = generator({ baseAccountCount: BASE_ACCOUNT_COUNT, prevalence: PREVALENCE, seed });
    const accMap = buildPlantedAccMap(suite.transactions, suite.rings);
    const totalVolume = suite.transactions.reduce((s, t) => s + t.amount, 0) + 1e9;

    const scoredMules = new Map();
    for (const [id, a] of accMap) {
      const aggregate = {
        id: a.id,
        sent: a.sent,
        received: a.received,
        txCount: a.txCount,
        amounts: a.amounts,
        hours: [],
        locations: [],
        cryptoExits: 0,
        fanOut: a.destinations.size,
        fanIn: a.sources.size,
        firstInMs: a.firstInMs,
        firstOutMs: a.firstOutMs,
        timestampPrecision: "date",
        cycleCount: a.cycleCount,
        cycles: a.cycles,
      };
      const res = scoreAccount(aggregate, totalVolume, DEFAULT_CONFIG);
      scoredMules.set(id, res);
    }

    for (const spec of specList) {
      const stat = patternStats[spec.name];
      const ringsOfPattern = suite.rings.filter(r => r.patternType === spec.name);
      let detected40 = 0;
      let detected50 = 0;
      let detected60 = 0;
      let totalMules = 0;

      for (const ring of ringsOfPattern) {
        const mules = Array.isArray(ring.muleAccounts) ? ring.muleAccounts : Array.from(ring.muleAccounts);
        for (const muleId of mules) {
          const res = scoredMules.get(muleId);
          if (!res) continue;
          totalMules++;
          stat.scores.push(res.riskScore);
          stat.evalCount++;

          if (res.riskScore >= 40) detected40++;
          if (res.riskScore >= 50) detected50++;
          if (res.riskScore >= 60) detected60++;

          for (const sig of res.signals) {
            if (sig.contribution > 0) {
              stat.signalPoints[sig.signal] = (stat.signalPoints[sig.signal] || 0) + sig.contribution;
              stat.signalCounts[sig.signal] = (stat.signalCounts[sig.signal] || 0) + 1;
            }
          }
        }
      }

      stat.recall40PerSeed.push(totalMules > 0 ? detected40 / totalMules : 0);
      stat.recall50PerSeed.push(totalMules > 0 ? detected50 / totalMules : 0);
      stat.recall60PerSeed.push(totalMules > 0 ? detected60 / totalMules : 0);
    }
  }

  console.log("| Pattern Typology | Category | Mean Score | Fired Signals & Avg Points | Recall @40 | Recall @50 | Recall @60 |");
  console.log("| :--- | :--- | :--- | :--- | :--- | :--- | :--- |");

  for (const spec of specList) {
    const stat = patternStats[spec.name];
    const meanScore = stat.scores.length
      ? (stat.scores.reduce((a, b) => a + b, 0) / stat.scores.length).toFixed(1)
      : "0.0";

    const sigParts = Object.entries(stat.signalPoints).map(([sig, pts]) => {
      const avg = (pts / stat.evalCount).toFixed(1);
      return `${sig} (+${avg})`;
    });
    const sigStr = sigParts.join(", ") || "None";

    const fmt = arr => {
      const mean = (arr.reduce((a, b) => a + b, 0) / arr.length * 100).toFixed(1);
      const min = (Math.min(...arr) * 100).toFixed(1);
      const max = (Math.max(...arr) * 100).toFixed(1);
      return `${mean}% [${min}%, ${max}%]`;
    };

    console.log(`| **${stat.name}** | \`${stat.category}\` | **${meanScore}%** | ${sigStr} | ${fmt(stat.recall40PerSeed)} | ${fmt(stat.recall50PerSeed)} | ${fmt(stat.recall60PerSeed)} |`);
  }
}

evaluateSuite("Suite A", generatePlantedPatterns, PATTERN_SPECS);
evaluateSuite("Frozen Suite B", generateSuiteBPatterns, SUITE_B_SPECS);
