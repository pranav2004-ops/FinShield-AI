import fs from "fs";
import path from "path";
import readline from "readline";
import { fileURLToPath } from "url";
import { parseTimestamp, normalizeAccountId } from "../frontend/src/domain/transactions/normalize.js";
import { scoreAccount } from "../frontend/src/domain/risk/score.js";
import { createConfig } from "../frontend/src/domain/risk/config.js";
import { createAccountAliaser } from "../frontend/src/domain/ai/aliasing.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CSV_PATH = path.resolve(__dirname, "../Proposed_Data_Randomized_Final/merged_hackathon_dataset.csv");

async function main() {
  console.log("Loading transactions from:", CSV_PATH);
  const tzSetting = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;
  console.log("Current System Timezone Setting:", tzSetting);

  // We will load transactions and test:
  // 1. Phase 1 baseline logic: date-only, no night hours evaluated (hours: [])
  // 2. Pre-fix 2a logic: naive new Date(tsRaw).getHours() evaluated in current TZ
  // 3. Stage 2b (BASELINE_CONFIG)
  // 4. Stage 2c (BASELINE + soft structuring)
  // 5. Stage 2d (2c + temporal relay)
  // 6. Stage 2e (2d + cycle scoring)

  const rl = readline.createInterface({
    input: fs.createReadStream(CSV_PATH),
    crlfDelay: Infinity,
  });

  let header = null;
  const rawAccounts = new Map();
  let totalVolume = 0;
  let rowCount = 0;

  for await (const line of rl) {
    if (!line.trim()) continue;
    if (!header) {
      header = line.split(",").map(h => h.trim());
      continue;
    }
    rowCount++;
    const parts = line.split(",");
    const fromRaw = parts[0]?.trim();
    const toRaw = parts[1]?.trim();
    const amt = Number(parts[2]) || 0;
    const tsRaw = parts[3]?.trim();

    totalVolume += amt;

    const parsedTs = parseTimestamp(tsRaw);
    const tsMs = parsedTs.valid ? new Date(parsedTs.iso).getTime() : 0;

    // Naive pre-fix date parsing:
    const naiveDate = new Date(tsRaw);
    const naiveHour = !isNaN(naiveDate.getTime()) ? naiveDate.getHours() : -1;

    const from = normalizeAccountId(fromRaw);
    const to = normalizeAccountId(toRaw);

    for (const [id, isOut] of [[from, true], [to, false]]) {
      let acc = rawAccounts.get(id);
      if (!acc) {
        acc = {
          id,
          sent: 0,
          received: 0,
          txCount: 0,
          amounts: [],
          hoursDateOnly: [],      // Phase 1 (no hour extraction from dates)
          hoursNaive: [],         // Pre-fix 2a (naive .getHours())
          destinations: new Set(),
          sources: new Set(),
          firstInMs: 0,
          firstOutMs: 0,
          timestampPrecision: "date",
        };
        rawAccounts.set(id, acc);
      }
      acc.txCount++;
      if (acc.amounts.length < 30) acc.amounts.push(amt);
      if (naiveHour >= 0 && acc.hoursNaive.length < 30) acc.hoursNaive.push(naiveHour);

      if (isOut) {
        acc.sent += amt;
        acc.destinations.add(to);
        if (tsMs > 0 && (acc.firstOutMs === 0 || tsMs < acc.firstOutMs)) acc.firstOutMs = tsMs;
      } else {
        acc.received += amt;
        acc.sources.add(from);
        if (tsMs > 0 && (acc.firstInMs === 0 || tsMs < acc.firstInMs)) acc.firstInMs = tsMs;
      }
    }
  }

  console.log(`Loaded ${rowCount} transactions across ${rawAccounts.size} accounts.\n`);

  // Configurations
  const configPhase1 = createConfig({
    structuring: { softLowerBound: 90000, hardLowerBound: 90000, minRepetition: 2 },
    relay: { minFanOut: 2, minFanIn: 1, windowDays: 0 },
    cycles: { weight: 0 },
  });

  const config2b = createConfig({
    structuring: { softLowerBound: 90000, hardLowerBound: 90000, minRepetition: 2 },
    relay: { minFanOut: 2, minFanIn: 1, windowDays: 0 },
    cycles: { weight: 0 },
  });

  const config2c = createConfig({
    structuring: { softLowerBound: 70000, hardLowerBound: 90000, minRepetition: 2 },
    relay: { minFanOut: 2, minFanIn: 1, windowDays: 0 },
    cycles: { weight: 0 },
  });

  const config2d = createConfig({
    structuring: { softLowerBound: 70000, hardLowerBound: 90000, minRepetition: 2 },
    relay: { minFanOut: 2, minFanIn: 1, windowDays: 3, feeRetentionTolerance: 0.35 },
    cycles: { weight: 0 },
  });

  const config2e = createConfig({
    structuring: { softLowerBound: 70000, hardLowerBound: 90000, minRepetition: 2 },
    relay: { minFanOut: 2, minFanIn: 1, windowDays: 3, feeRetentionTolerance: 0.35 },
    cycles: { weight: 14 },
  });

  // Test 1: Phase 1 baseline (hoursDateOnly = [])
  let countPhase1_60 = 0;
  let countPreFix2a_60 = 0;

  // Track scores across stages for every account
  const scores2b = new Map();
  const scores2c = new Map();
  const scores2d = new Map();
  const scores2e = new Map();

  const reasons2c = new Map();
  const reasons2d = new Map();
  const reasons2e = new Map();

  let counts2b = { 30: 0, 40: 0, 50: 0, 60: 0 };
  let counts2c = { 30: 0, 40: 0, 50: 0, 60: 0 };
  let counts2d = { 30: 0, 40: 0, 50: 0, 60: 0 };
  let counts2e = { 30: 0, 40: 0, 50: 0, 60: 0 };

  for (const acc of rawAccounts.values()) {
    const baseAggregate = {
      id: acc.id,
      sent: acc.sent,
      received: acc.received,
      txCount: acc.txCount,
      amounts: acc.amounts,
      locations: [],
      cryptoExits: 0,
      fanOut: acc.destinations.size,
      fanIn: acc.sources.size,
      firstInMs: acc.firstInMs || 0,
      firstOutMs: acc.firstOutMs || 0,
      timestampPrecision: "date",
      cycleCount: 0,
      cycles: [],
    };

    // 1. Phase 1 score (hours: [])
    const sP1 = scoreAccount({ ...baseAggregate, hours: [] }, totalVolume, configPhase1);
    if (sP1.riskScore >= 60) countPhase1_60++;

    // 2. Pre-fix 2a score (with naive hours in local timezone)
    const sPreFix = scoreAccount({
      ...baseAggregate,
      hours: acc.hoursNaive,
      timestampPrecision: "datetime"
    }, totalVolume, configPhase1);
    if (sPreFix.riskScore >= 60) countPreFix2a_60++;

    // 3. Stage 2b
    const s2b = scoreAccount({ ...baseAggregate, hours: [] }, totalVolume, config2b);
    scores2b.set(acc.id, s2b.riskScore);
    if (s2b.riskScore >= 30) counts2b[30]++;
    if (s2b.riskScore >= 40) counts2b[40]++;
    if (s2b.riskScore >= 50) counts2b[50]++;
    if (s2b.riskScore >= 60) counts2b[60]++;

    // 4. Stage 2c
    const s2c = scoreAccount({ ...baseAggregate, hours: [] }, totalVolume, config2c);
    scores2c.set(acc.id, s2c.riskScore);
    if (s2c.riskScore >= 30) counts2c[30]++;
    if (s2c.riskScore >= 40) counts2c[40]++;
    if (s2c.riskScore >= 50) counts2c[50]++;
    if (s2c.riskScore >= 60) counts2c[60]++;
    if (s2c.riskScore > s2b.riskScore) {
      const structSig = s2c.signals?.find(b => b.signal === "structuring");
      reasons2c.set(acc.id, { before: s2b.riskScore, after: s2c.riskScore, reason: structSig?.explanation || "" });
    }

    // 5. Stage 2d
    const s2d = scoreAccount({ ...baseAggregate, hours: [] }, totalVolume, config2d);
    scores2d.set(acc.id, s2d.riskScore);
    if (s2d.riskScore >= 30) counts2d[30]++;
    if (s2d.riskScore >= 40) counts2d[40]++;
    if (s2d.riskScore >= 50) counts2d[50]++;
    if (s2d.riskScore >= 60) counts2d[60]++;
    if (s2d.riskScore > s2c.riskScore) {
      const muleSig = s2d.signals?.find(b => b.signal === "mulePattern");
      reasons2d.set(acc.id, { before: s2c.riskScore, after: s2d.riskScore, reason: muleSig?.explanation || "" });
    }

    // 6. Stage 2e
    const s2e = scoreAccount({ ...baseAggregate, hours: [] }, totalVolume, config2e);
    scores2e.set(acc.id, s2e.riskScore);
    if (s2e.riskScore >= 30) counts2e[30]++;
    if (s2e.riskScore >= 40) counts2e[40]++;
    if (s2e.riskScore >= 50) counts2e[50]++;
    if (s2e.riskScore >= 60) counts2e[60]++;
    if (s2e.riskScore > s2d.riskScore) {
      const cycSig = s2e.signals?.find(b => b.signal === "cycleParticipation");
      reasons2e.set(acc.id, { before: s2d.riskScore, after: s2e.riskScore, reason: cycSig?.explanation || "" });
    }
  }

  console.log("=== ITEM 1: 3 vs 14 RECONCILIATION EVIDENCE ===");
  console.log(`TZ Setting: ${tzSetting}`);
  console.log(`Phase 1 Baseline (date-only / no fake hours): Background Accounts >= 60 = ${countPhase1_60}`);
  console.log(`Pre-fix 2a Code (naive new Date() in ${tzSetting}): Background Accounts >= 60 = ${countPreFix2a_60}`);
  console.log(`Delta: +${countPreFix2a_60 - countPhase1_60} accounts elevated by fake night hours.\n`);

  console.log("=== ITEM 4: RECONCILING >=30 COUNTS (855 vs 857) ===");
  console.log("Stage 2b (BASELINE_CONFIG) counts:", counts2b);

  console.log("\n=== ITEM 5: INCREMENTAL STAGE BREAKDOWNS (2c, 2d, 2e) ===");
  console.log("Stage 2b (Baseline):", counts2b);
  console.log("Stage 2c (+Soft Structuring):", counts2c);
  console.log("Stage 2d (+Temporal Relay):", counts2d);
  console.log("Stage 2e (+Cycle Scoring):", counts2e);

  const aliaser = createAccountAliaser();

  // Newly flagged at >=60:
  const new60_2c = [...scores2c.entries()].filter(([id, s]) => s >= 60 && scores2b.get(id) < 60);
  const new60_2d = [...scores2d.entries()].filter(([id, s]) => s >= 60 && scores2c.get(id) < 60);
  const new60_2e = [...scores2e.entries()].filter(([id, s]) => s >= 60 && scores2d.get(id) < 60);

  console.log(`\nNewly flagged at >=60 in Stage 2c: ${new60_2c.length}`);
  console.log(`Newly flagged at >=60 in Stage 2d: ${new60_2d.length}`);
  console.log(`Newly flagged at >=60 in Stage 2e: ${new60_2e.length}`);

  // Newly flagged at >=30:
  const new30_2c = [...scores2c.entries()].filter(([id, s]) => s >= 30 && scores2b.get(id) < 30);
  const new30_2d = [...scores2d.entries()].filter(([id, s]) => s >= 30 && scores2c.get(id) < 30);
  const new30_2e = [...scores2e.entries()].filter(([id, s]) => s >= 30 && scores2d.get(id) < 30);

  console.log(`\nNewly flagged at >=30 in Stage 2c: ${new30_2c.length}`);
  if (new30_2c.length > 0) {
    console.log("Top newly flagged accounts in Stage 2c (at >=30):");
    new30_2c.slice(0, 20).forEach(([id, s], i) => {
      const info = reasons2c.get(id);
      console.log(`  ${i + 1}. ${aliaser.getAlias(id)}: Score ${info?.before}% -> ${info?.after}% | Reason: ${info?.reason}`);
    });
  }

  console.log(`\nNewly flagged at >=30 in Stage 2d: ${new30_2d.length}`);
  if (new30_2d.length > 0) {
    console.log("Top newly flagged accounts in Stage 2d (at >=30):");
    new30_2d.slice(0, 20).forEach(([id, s], i) => {
      const info = reasons2d.get(id);
      console.log(`  ${i + 1}. ${aliaser.getAlias(id)}: Score ${info?.before}% -> ${info?.after}% | Reason: ${info?.reason}`);
    });
  }

  console.log(`\nNewly flagged at >=30 in Stage 2e: ${new30_2e.length}`);
  if (new30_2e.length > 0) {
    console.log("Top newly flagged accounts in Stage 2e (at >=30):");
    new30_2e.slice(0, 20).forEach(([id, s], i) => {
      const info = reasons2e.get(id);
      console.log(`  ${i + 1}. ${aliaser.getAlias(id)}: Score ${info?.before}% -> ${info?.after}% | Reason: ${info?.reason}`);
    });
  }
}

main().catch(console.error);
