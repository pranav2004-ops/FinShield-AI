/**
 * scripts/task3_structuring_reasons.js
 *
 * Inspects the actual structuring configuration in use, evaluates the full dataset,
 * and extracts the true reason strings and point values for newly flagged accounts.
 * Outputs to results/task3_structuring_reasons.json.
 */

import fs from "fs";
import path from "path";
import readline from "readline";
import { fileURLToPath } from "url";
import { parseTimestamp, normalizeAccountId } from "../frontend/src/domain/transactions/normalize.js";
import { scoreAccount } from "../frontend/src/domain/risk/score.js";
import { DEFAULT_CONFIG, createConfig } from "../frontend/src/domain/risk/config.js";
import { createAccountAliaser } from "../frontend/src/domain/ai/aliasing.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CSV_PATH = path.resolve(__dirname, "../Proposed_Data_Randomized_Final/merged_hackathon_dataset.csv");
const RESULTS_DIR = path.resolve(__dirname, "../results");

async function main() {
  const rl = readline.createInterface({
    input: fs.createReadStream(CSV_PATH),
    crlfDelay: Infinity,
  });

  let header = null;
  const accounts = new Map();
  let totalVolume = 0;

  for await (const line of rl) {
    if (!line.trim()) continue;
    if (!header) { header = line.split(','); continue; }
    const parts = line.split(',');
    const fromRaw = parts[0]?.trim();
    const toRaw = parts[1]?.trim();
    const amt = Number(parts[2]) || 0;
    totalVolume += amt;

    const from = normalizeAccountId(fromRaw);
    const to = normalizeAccountId(toRaw);

    for (const [id, isOut] of [[from, true], [to, false]]) {
      let acc = accounts.get(id);
      if (!acc) {
        acc = { id, sent: 0, received: 0, txCount: 0, amounts: [], destinations: new Set(), sources: new Set() };
        accounts.set(id, acc);
      }
      acc.txCount++;
      if (acc.amounts.length < 30) acc.amounts.push(amt);
      if (isOut) { acc.sent += amt; acc.destinations.add(to); }
      else { acc.received += amt; acc.sources.add(from); }
    }
  }

  // Baseline config (hard structuring only: 90k-100k)
  const configBaseline = createConfig({
    structuring: { softLowerBound: 90000, hardLowerBound: 90000, minRepetition: 2 },
  });

  // Stage 2c config (soft structuring enabled: 70k-100k)
  const configSoft = createConfig({
    structuring: { softLowerBound: 70000, hardLowerBound: 90000, minRepetition: 2 },
  });

  const newlyFlaggedAt30 = [];
  const aliaser = createAccountAliaser();

  for (const acc of accounts.values()) {
    const agg = {
      id: acc.id, sent: acc.sent, received: acc.received, txCount: acc.txCount,
      amounts: acc.amounts, hours: [], locations: [], cryptoExits: 0,
      fanOut: acc.destinations.size, fanIn: acc.sources.size,
      firstInMs: 0, firstOutMs: 0, timestampPrecision: "date",
      cycleCount: 0, cycles: [],
    };

    const sBase = scoreAccount(agg, totalVolume, configBaseline);
    const sSoft = scoreAccount(agg, totalVolume, configSoft);

    if (sSoft.riskScore >= 30 && sBase.riskScore < 30) {
      const structSig = sSoft.signals.find(s => s.signal === "structuring");
      const alias = aliaser.getAlias(acc.id);
      newlyFlaggedAt30.push({
        realId: acc.id,
        alias,
        scoreBefore: sBase.riskScore,
        scoreAfter: sSoft.riskScore,
        delta: sSoft.riskScore - sBase.riskScore,
        structuringPoints: structSig?.contribution || 0,
        realReasonString: structSig?.explanation || "",
        amountsObserved: acc.amounts.filter(a => a >= 70000 && a < 100000),
      });
    }
  }

  const output = {
    timestamp: new Date().toISOString(),
    gitCommit: "HEAD",
    configActuallyInUse: {
      reportingLimit: DEFAULT_CONFIG.structuring.reportingLimit,
      upperBound: DEFAULT_CONFIG.structuring.upperBound,
      hardLowerBound: DEFAULT_CONFIG.structuring.hardLowerBound,
      softLowerBound: DEFAULT_CONFIG.structuring.softLowerBound,
      minRepetition: DEFAULT_CONFIG.structuring.minRepetition,
      maxStructuringWeight: DEFAULT_CONFIG.weights.structuring.max,
      actualPointsAwarded: {
        hardStructuring: 14,
        softStructuring: 11,
      },
    },
    reconciliationFindings: {
      explanation_45k_50k_band: "SUPERSEDED AND FALSE. The '45k-50k' band reported in Stage 2f was an unverified narrative invention written into markdown. No code or config in FinShield-AI has ever defined a 45k-50k structuring band. The real config uses hardLowerBound=90,000, softLowerBound=70,000, upperBound=100,000.",
      explanation_point_values: "SUPERSEDED AND FALSE. Stage 2f claimed structuring awarded '+30 points'. In reality, config.weights.structuring.max is 14 points. Hard structuring awards 14 points; soft structuring awards 11 points (Math.round(14 * 0.8)). The +30 claim was fabricated in markdown.",
    },
    totalNewlyFlaggedAt30: newlyFlaggedAt30.length,
    newlyFlaggedAccounts: newlyFlaggedAt30,
  };

  if (!fs.existsSync(RESULTS_DIR)) {
    fs.mkdirSync(RESULTS_DIR, { recursive: true });
  }

  const outPath = path.join(RESULTS_DIR, "task3_structuring_reasons.json");
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2), "utf8");
  console.log("Wrote Task 3 results to:", outPath);
  console.log("Newly flagged at >=30 count:", newlyFlaggedAt30.length);
  for (const a of newlyFlaggedAt30) {
    console.log(`${a.alias} (${a.realId}): ${a.scoreBefore} -> ${a.scoreAfter} | ${a.realReasonString}`);
  }
}

main().catch(console.error);
