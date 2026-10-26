/**
 * scripts/stage2h_task5_generator_variance.js
 *
 * Stage 2h Task 5: Non-Deterministic Generator & Multi-Seed Template Evaluation
 *
 * Randomizes amounts (±15%), timing (1-5 days jitter), ring sizes (3-7 nodes),
 * and noise transactions using Mulberry32 PRNG so that 5-seed ranges reflect actual
 * empirical variance rather than static numbers.
 *
 * Measures:
 * 1. Per-pattern pass rate (% of seeds where planted mule scores >= 60).
 * 2. Score margin vs 60 (Mean Score - 60).
 * 3. Min, max, mean, and range of scores across 5 seeds [42, 43, 44, 45, 46].
 * 4. Headline summary: "N of M templates detected" with detection pass rates.
 *
 * Outputs to results/stage2h_task5_generator_variance.json.
 */

import fs from "fs";
import path from "path";
import readline from "readline";
import { fileURLToPath } from "url";
import { scoreAccount } from "../frontend/src/domain/risk/score.js";
import { DEFAULT_CONFIG } from "../frontend/src/domain/risk/config.js";
import { computeCycleParticipationSCC } from "../frontend/src/domain/graph/paths.js";
import { normalizeAccountId } from "../frontend/src/domain/transactions/normalize.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CSV_PATH = path.resolve(__dirname, "../Proposed_Data_Randomized_Final/merged_hackathon_dataset.csv");
const RESULTS_DIR = path.resolve(__dirname, "../results");

const SEEDS = [42, 43, 44, 45, 46];

// PRNG generator
function createPrng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatDate(ms) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// 12 Distinct Pattern Templates (combining Suite A standard + adversarial + Suite B advanced typologies)
const TEMPLATE_SPECS = [
  // Suite A: Standard Typologies
  { id: "T01_rapid_relay", suite: "Suite A", category: "Standard", name: "Rapid Relay Pass-Through" },
  { id: "T02_fan_out_dispersion", suite: "Suite A", category: "Standard", name: "Fan-Out Dispersion" },
  { id: "T03_fan_in_aggregation", suite: "Suite A", category: "Standard", name: "Fan-In Smurfing Aggregator" },
  { id: "T04_circular_layering_cycle", suite: "Suite A", category: "Standard", name: "Closed Multi-Hop Layering Cycle" },
  { id: "T05_structuring_near_limit", suite: "Suite A", category: "Standard", name: "Structuring Near Threshold (90k-100k)" },

  // Suite A: Adversarial Blindspot Variations
  { id: "T06_adversarial_sub_band", suite: "Suite A", category: "Adversarial", name: "Sub-Band Structuring (75k-89k)" },
  { id: "T07_adversarial_delayed_relay", suite: "Suite A", category: "Adversarial", name: "Delayed Relay (2-5 days hold)" },
  { id: "T08_adversarial_fee_cut_relay", suite: "Suite A", category: "Adversarial", name: "Fee-Cut Relay (15-30% retention)" },
  { id: "T09_adversarial_linear_chain", suite: "Suite A", category: "Adversarial", name: "Linear Multi-Hop Chain (In=1, Out=1)" },

  // Suite B: Advanced Typologies
  { id: "T10_crypto_off_ramp", suite: "Suite B", category: "Advanced", name: "Crypto Asset Exit Mule" },
  { id: "T11_high_velocity_burst", suite: "Suite B", category: "Advanced", name: "High-Velocity Burst Smurfing" },
  { id: "T12_multi_hop_deep_cycle", suite: "Suite B", category: "Advanced", name: "Deep Layering Cycle (6-8 hops)" },
];

/**
 * Generates synthetic transactions with randomized parameters for a given template and seed.
 */
function generateTemplateRings(templateId, seed, prng, baseTimestampMs) {
  let accSeq = 1000 + (seed % 100) * 100;
  const makeId = () => `ACC-9${String(seed % 1000).padStart(3, "0")}${String(accSeq++).padStart(5, "0")}`;

  const dayOffset = Math.floor(prng() * 90) * 86400 * 1000;
  const baseTime = baseTimestampMs + dayOffset;
  const baseDate = formatDate(baseTime);

  const txs = [];
  const mules = new Set();
  const ringId = `RING-${templateId}-${seed}`;

  switch (templateId) {
    case "T01_rapid_relay": {
      const src = makeId(), mule = makeId(), dst1 = makeId(), dst2 = makeId();
      mules.add(mule);
      // Randomize amount: 35k to 85k
      const inAmt = Math.round(35000 + prng() * 50000);
      const splitRatio = 0.45 + prng() * 0.1; // 45-55%
      const outAmt1 = Math.round(inAmt * splitRatio);
      const outAmt2 = Math.round(inAmt * (1 - splitRatio) * (0.95 + prng() * 0.04));

      txs.push({ from: src, to: mule, amount: inAmt, timestamp: baseDate });
      txs.push({ from: mule, to: dst1, amount: outAmt1, timestamp: baseDate });
      txs.push({ from: mule, to: dst2, amount: outAmt2, timestamp: baseDate });
      // Add optional noise transaction
      if (prng() > 0.5) {
        txs.push({ from: mule, to: makeId(), amount: Math.round(500 + prng() * 2000), timestamp: baseDate });
      }
      break;
    }
    case "T02_fan_out_dispersion": {
      const src = makeId(), mule = makeId();
      mules.add(mule);
      const numDst = 4 + Math.floor(prng() * 4); // 4 to 7
      const totalIn = Math.round(250000 + prng() * 400000);
      txs.push({ from: src, to: mule, amount: totalIn, timestamp: baseDate });
      const perDst = Math.round(totalIn / numDst);
      for (let i = 0; i < numDst; i++) {
        const amt = Math.round(perDst * (0.9 + prng() * 0.2));
        txs.push({ from: mule, to: makeId(), amount: amt, timestamp: baseDate });
      }
      break;
    }
    case "T03_fan_in_aggregation": {
      const mule = makeId(), dst = makeId();
      mules.add(mule);
      const numSrc = 3 + Math.floor(prng() * 4); // 3 to 6
      let total = 0;
      for (let i = 0; i < numSrc; i++) {
        const amt = Math.round(30000 + prng() * 45000);
        total += amt;
        txs.push({ from: makeId(), to: mule, amount: amt, timestamp: baseDate });
      }
      txs.push({ from: mule, to: dst, amount: Math.round(total * 0.96), timestamp: baseDate });
      break;
    }
    case "T04_circular_layering_cycle": {
      const cycleLen = 3 + Math.floor(prng() * 3); // 3, 4, 5
      const ringNodes = Array.from({ length: cycleLen }, () => makeId());
      ringNodes.forEach(n => mules.add(n));
      const baseAmt = Math.round(50000 + prng() * 40000);
      for (let i = 0; i < cycleLen; i++) {
        const hopAmt = Math.round(baseAmt * (1 - i * (0.01 + prng() * 0.03)));
        const hopDate = formatDate(baseTime + i * 86400 * 1000);
        txs.push({ from: ringNodes[i], to: ringNodes[(i + 1) % cycleLen], amount: hopAmt, timestamp: hopDate });
      }
      break;
    }
    case "T05_structuring_near_limit": {
      const mule = makeId(), dst = makeId();
      mules.add(mule);
      const numTxs = 3 + Math.floor(prng() * 3); // 3 to 5
      for (let i = 0; i < numTxs; i++) {
        // Amounts between 91,000 and 99,500
        const amt = Math.round(91000 + prng() * 8500);
        const day = formatDate(baseTime + Math.floor(prng() * 3) * 86400 * 1000);
        txs.push({ from: mule, to: dst, amount: amt, timestamp: day });
      }
      break;
    }
    case "T06_adversarial_sub_band": {
      const mule = makeId(), dst = makeId();
      mules.add(mule);
      const numTxs = 3 + Math.floor(prng() * 3); // 3 to 5
      for (let i = 0; i < numTxs; i++) {
        // Amounts between 75,000 and 89,000 (below traditional 90k boundary)
        const amt = Math.round(75000 + prng() * 14000);
        const day = formatDate(baseTime + Math.floor(prng() * 3) * 86400 * 1000);
        txs.push({ from: mule, to: dst, amount: amt, timestamp: day });
      }
      break;
    }
    case "T07_adversarial_delayed_relay": {
      const src = makeId(), mule = makeId(), dst = makeId();
      mules.add(mule);
      const inAmt = Math.round(40000 + prng() * 50000);
      const delayDays = 2 + Math.floor(prng() * 4); // 2 to 5 days
      const outDate = formatDate(baseTime + delayDays * 86400 * 1000);
      txs.push({ from: src, to: mule, amount: inAmt, timestamp: baseDate });
      txs.push({ from: mule, to: dst, amount: Math.round(inAmt * 0.95), timestamp: outDate });
      break;
    }
    case "T08_adversarial_fee_cut_relay": {
      const src = makeId(), mule = makeId(), dst = makeId();
      mules.add(mule);
      const inAmt = Math.round(60000 + prng() * 50000);
      // Retention fee 18% to 32% (exceeding traditional 5% boundary)
      const feePct = 0.18 + prng() * 0.14;
      const outAmt = Math.round(inAmt * (1 - feePct));
      txs.push({ from: src, to: mule, amount: inAmt, timestamp: baseDate });
      txs.push({ from: mule, to: dst, amount: outAmt, timestamp: baseDate });
      break;
    }
    case "T09_adversarial_linear_chain": {
      const chainLen = 3 + Math.floor(prng() * 3); // 3 to 5 hops
      const nodes = Array.from({ length: chainLen }, () => makeId());
      for (let i = 1; i < chainLen - 1; i++) mules.add(nodes[i]);
      const baseAmt = Math.round(35000 + prng() * 40000);
      for (let i = 0; i < chainLen - 1; i++) {
        const amt = Math.round(baseAmt * (1 - i * 0.03));
        const day = formatDate(baseTime + i * 86400 * 1000);
        txs.push({ from: nodes[i], to: nodes[i + 1], amount: amt, timestamp: day });
      }
      break;
    }
    case "T10_crypto_off_ramp": {
      const src = makeId(), mule = makeId();
      mules.add(mule);
      const inAmt = Math.round(80000 + prng() * 120000);
      txs.push({ from: src, to: mule, amount: inAmt, timestamp: baseDate });
      txs.push({ from: mule, to: `CRYPTO-BINANCE-${seed}`, amount: Math.round(inAmt * 0.98), timestamp: baseDate });
      break;
    }
    case "T11_high_velocity_burst": {
      const src = makeId(), mule = makeId();
      mules.add(mule);
      const count = 4 + Math.floor(prng() * 4); // 4 to 7 rapid transfers
      for (let i = 0; i < count; i++) {
        const amt = Math.round(15000 + prng() * 25000);
        txs.push({ from: src, to: mule, amount: amt, timestamp: baseDate });
      }
      for (let i = 0; i < Math.floor(count / 2); i++) {
        const amt = Math.round(20000 + prng() * 30000);
        txs.push({ from: mule, to: makeId(), amount: amt, timestamp: baseDate });
      }
      break;
    }
    case "T12_multi_hop_deep_cycle": {
      const deepLen = 6 + Math.floor(prng() * 3); // 6, 7, 8 hops
      const deepNodes = Array.from({ length: deepLen }, () => makeId());
      deepNodes.forEach(n => mules.add(n));
      const baseAmt = Math.round(45000 + prng() * 35000);
      for (let i = 0; i < deepLen; i++) {
        const amt = Math.round(baseAmt * (1 - i * 0.02));
        const day = formatDate(baseTime + i * 86400 * 1000);
        txs.push({ from: deepNodes[i], to: deepNodes[(i + 1) % deepLen], amount: amt, timestamp: day });
      }
      break;
    }
  }

  return { txs, mules };
}

async function main() {
  console.log("================================================================================");
  console.log(" Stage 2h Task 5: Non-Deterministic Generator & Multi-Seed Evaluation");
  console.log("================================================================================");

  const baseTimestampMs = new Date("2025-01-10T00:00:00Z").getTime();
  const templateResults = [];

  for (const tSpec of TEMPLATE_SPECS) {
    const seedScores = [];
    let detectedInSeedCount = 0;

    for (const seed of SEEDS) {
      const prng = createPrng(seed * 1000 + tSpec.id.charCodeAt(1));
      const { txs, mules } = generateTemplateRings(tSpec.id, seed, prng, baseTimestampMs);

      // Aggregate accounts
      const accs = {};
      let vol = 0;
      function getAcc(id) {
        if (!accs[id]) accs[id] = { id, sent: 0, received: 0, txCount: 0, amounts: [], hours: [], locations: new Set(), cryptoExits: 0, sources: new Set(), destinations: new Set() };
        return accs[id];
      }

      const edges = [];
      for (const t of txs) {
        vol += t.amount;
        edges.push({ from: t.from, to: t.to });
        const aFrom = getAcc(t.from);
        aFrom.sent += t.amount;
        aFrom.txCount++;
        aFrom.amounts.push(t.amount);
        aFrom.destinations.add(t.to);
        if (t.to.startsWith("CRYPTO")) aFrom.cryptoExits++;

        const aTo = getAcc(t.to);
        aTo.received += t.amount;
        aTo.txCount++;
        aTo.sources.add(t.from);
      }

      // Topological cycles with SCC guard
      const sccRes = computeCycleParticipationSCC(edges, {
        minCycleLength: DEFAULT_CONFIG.cycles.minCycleLength,
        maxSccSize: DEFAULT_CONFIG.cycles.maxSccSize,
        includeSelfLoops: false,
      });

      // Score the planted mules
      let maxMuleScore = 0;
      for (const muleId of mules) {
        const agg = accs[muleId];
        if (!agg) continue;
        const inCycle = sccRes.participatingNodes.has(muleId);
        const res = scoreAccount({
          ...agg,
          fanOut: agg.destinations.size,
          fanIn: agg.sources.size,
          locations: [],
          participatesInCycle: inCycle,
          cycleCount: inCycle ? 1 : 0,
        }, vol);

        if (res.riskScore > maxMuleScore) maxMuleScore = res.riskScore;
      }

      seedScores.push(maxMuleScore);
      if (maxMuleScore >= 60) detectedInSeedCount++;
    }

    const meanScore = Number((seedScores.reduce((a, b) => a + b, 0) / seedScores.length).toFixed(1));
    const minScore = Math.min(...seedScores);
    const maxScore = Math.max(...seedScores);
    const passRatePct = Number(((detectedInSeedCount / SEEDS.length) * 100).toFixed(1));
    const scoreMarginVs60 = Number((meanScore - 60).toFixed(1));

    templateResults.push({
      templateId: tSpec.id,
      templateName: tSpec.name,
      suite: tSpec.suite,
      category: tSpec.category,
      seedsEvaluated: SEEDS,
      seedScores,
      minScore,
      maxScore,
      meanScore,
      scoreRange: `${minScore} - ${maxScore}`,
      scoreMarginVs60: scoreMarginVs60 >= 0 ? `+${scoreMarginVs60}` : `${scoreMarginVs60}`,
      passRatePct,
      detectedInSeeds: `${detectedInSeedCount}/${SEEDS.length}`,
      isConsistentlyDetected: passRatePct === 100,
    });
  }

  // Summary headline calculations
  const totalTemplates = templateResults.length;
  const templatesConsistentlyDetected = templateResults.filter(t => t.passRatePct === 100).length;
  const templatesDetectedAtLeastOnce = templateResults.filter(t => t.passRatePct > 0).length;
  const overallMeanPassRatePct = Number(
    (templateResults.reduce((sum, t) => sum + t.passRatePct, 0) / totalTemplates).toFixed(1)
  );

  console.log("\n================================================================================");
  console.log(` HEADLINE: ${templatesConsistentlyDetected} of ${totalTemplates} templates detected with 100% pass rate`);
  console.log(` Overall Mean Pass Rate across all 12 templates: ${overallMeanPassRatePct}%`);
  console.log("================================================================================");

  templateResults.forEach(t => {
    console.log(` [${t.templateId}] ${t.templateName.padEnd(42)} | Pass Rate: ${String(t.passRatePct).padStart(5)}% | Mean: ${String(t.meanScore).padStart(4)} (Margin: ${t.scoreMarginVs60.padStart(5)}) | Range: [${t.scoreRange}]`);
  });

  const output = {
    timestamp: new Date().toISOString(),
    gitCommit: "HEAD",
    headlineSummary: {
      templatesEvaluatedCount: totalTemplates,
      templatesConsistentlyDetectedCount: templatesConsistentlyDetected,
      templatesDetectedAtLeastOnceCount: templatesDetectedAtLeastOnce,
      overallMeanPassRatePct,
      headlineStatement: `${templatesConsistentlyDetected} of ${totalTemplates} templates detected across all 5 seeds (100% pass rate); ${templatesDetectedAtLeastOnce} of ${totalTemplates} detected with average pass rate of ${overallMeanPassRatePct}%.`,
    },
    seeds: SEEDS,
    perTemplateResults: templateResults,
  };

  fs.writeFileSync(
    path.join(RESULTS_DIR, "stage2h_task5_generator_variance.json"),
    JSON.stringify(output, null, 2),
    "utf8"
  );

  console.log("\n✓ Output written to results/stage2h_task5_generator_variance.json");
}

main().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
