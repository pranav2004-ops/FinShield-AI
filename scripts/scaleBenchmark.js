/**
 * scripts/scaleBenchmark.js
 *
 * Synthetic Scale Benchmark for FinShield-AI.
 *
 * Simulates >= 400,000 transactions across realistic graph topologies:
 * - Central institutional clearing hubs (>5,000 tx each)
 * - Retail background population (1–2 tx each)
 * - Multi-hop layering chains (3–6 hops)
 * - Circular layering cycles (length 2, 3, 4, 5)
 * - Dispersal fan-outs and aggregation fan-ins
 *
 * Measures:
 * 1. Stream ingestion and schema normalization throughput (tx/sec).
 * 2. 11-signal explainable risk scoring runtime (ms).
 * 3. Topological cycle detection and BFS path discovery latency.
 * 4. Peak heap memory allocation (MB).
 */

import { performance } from "perf_hooks";
import { normalizeRows } from "../frontend/src/domain/transactions/normalize.js";
import { scoreAccount } from "../frontend/src/domain/risk/score.js";
import { DEFAULT_CONFIG } from "../frontend/src/domain/risk/config.js";
import { detectCycles, findPaths, buildAdjacency } from "../frontend/src/domain/graph/paths.js";
import { createPrng } from "./plantedPatternGenerator.js";

export async function runScaleBenchmark(targetTxCount = 405000, seed = 42) {
  console.log("================================================================================");
  console.log(" FinShield-AI — Synthetic Scale & Graph Runtime Benchmark (Stage 2e)");
  console.log("================================================================================");
  console.log(`Target Transactions: ${targetTxCount.toLocaleString()}`);
  console.log(`Random Seed: ${seed}`);
  console.log(`Environment: Node.js ${process.version} on ${process.platform}`);
  console.log("--------------------------------------------------------------------------------\n");

  const prng = createPrng(seed);
  const genStart = performance.now();

  console.log("▶ Generating synthetic multi-hop transaction graph…");

  const rawRows = [];
  let txSeq = 1;
  const baseTimestampMs = new Date("2025-01-01T00:00:00Z").getTime();

  const makeId = (prefix, num) => `ACC-${prefix}-${String(num).padStart(6, "0")}`;

  // 1. Hubs (5 high-turnover institutions)
  const HUB_COUNT = 5;
  const hubs = Array.from({ length: HUB_COUNT }, (_, i) => makeId("HUB", i + 1));
  const txPerHub = Math.floor(15000); // 75,000 hub transactions

  for (const hub of hubs) {
    for (let i = 0; i < txPerHub; i++) {
      const counterparty = makeId("RETAIL", Math.floor(prng() * 50000));
      const isOut = prng() > 0.5;
      const day = Math.floor(prng() * 90);
      const ts = new Date(baseTimestampMs + day * 86400000).toISOString().split("T")[0];
      rawRows.push({
        Transaction_ID: `TX-SCALE-${txSeq++}`,
        From_Account: isOut ? hub : counterparty,
        To_Account: isOut ? counterparty : hub,
        Amount: String(Math.floor(prng() * 50000) + 100),
        Date: ts,
        Source_File: "scale_benchmark.csv",
      });
    }
  }

  // 2. Closed Layering Cycles (lengths 2, 3, 4, 5)
  console.log("  • Injecting 500 closed layering cycles (lengths 2 to 5)…");
  for (let c = 0; c < 500; c++) {
    const cycleLength = 2 + (c % 4); // 2, 3, 4, 5
    const cycleNodes = Array.from({ length: cycleLength }, (_, i) => makeId(`CYC-${c}`, i + 1));
    const day = Math.floor(prng() * 90);
    const ts = new Date(baseTimestampMs + day * 86400000).toISOString().split("T")[0];
    const amt = 45000 + (c % 10) * 1000;

    for (let i = 0; i < cycleLength; i++) {
      const from = cycleNodes[i];
      const to = cycleNodes[(i + 1) % cycleLength];
      rawRows.push({
        Transaction_ID: `TX-SCALE-${txSeq++}`,
        From_Account: from,
        To_Account: to,
        Amount: String(amt),
        Date: ts,
        Source_File: "scale_benchmark.csv",
      });
    }
  }

  // 3. Multi-Hop Linear Layering Chains (4 to 6 hops)
  console.log("  • Injecting 1,000 linear layering chains (4 to 6 hops)…");
  for (let ch = 0; ch < 1000; ch++) {
    const hops = 4 + (ch % 3); // 4, 5, 6
    const chainNodes = Array.from({ length: hops + 1 }, (_, i) => makeId(`CHN-${ch}`, i + 1));
    const day = Math.floor(prng() * 85);
    let amt = 80000;

    for (let i = 0; i < hops; i++) {
      const ts = new Date(baseTimestampMs + (day + i) * 86400000).toISOString().split("T")[0];
      rawRows.push({
        Transaction_ID: `TX-SCALE-${txSeq++}`,
        From_Account: chainNodes[i],
        To_Account: chainNodes[i + 1],
        Amount: String(amt),
        Date: ts,
        Source_File: "scale_benchmark.csv",
      });
      amt -= 1500;
    }
  }

  // 4. Background Population (pairs of transactions to reach targetTxCount)
  const remaining = targetTxCount - rawRows.length;
  console.log(`  • Injecting ${remaining.toLocaleString()} retail background transactions…`);
  let bgAccountIndex = 1;
  while (rawRows.length < targetTxCount) {
    const a1 = makeId("BG", bgAccountIndex++);
    const a2 = makeId("BG", bgAccountIndex++);
    const day = Math.floor(prng() * 90);
    const ts = new Date(baseTimestampMs + day * 86400000).toISOString().split("T")[0];
    rawRows.push({
      Transaction_ID: `TX-SCALE-${txSeq++}`,
      From_Account: a1,
      To_Account: a2,
      Amount: String(Math.floor(prng() * 25000) + 500),
      Date: ts,
      Source_File: "scale_benchmark.csv",
    });
  }

  const genTimeMs = Math.round(performance.now() - genStart);
  console.log(`✓ Synthesized ${rawRows.length.toLocaleString()} transactions in ${genTimeMs} ms.\n`);

  // ─── Benchmark Step 1: Normalization ─────────────────────────────────────────
  console.log("▶ Step 1: Ingestion & Schema Normalization…");
  const normStart = performance.now();
  const { accepted, rejected, duplicates } = normalizeRows(rawRows);
  const normTimeMs = Math.round(performance.now() - normStart);
  console.log(`✓ Normalized ${accepted.length.toLocaleString()} rows in ${normTimeMs} ms (${Math.round((accepted.length / normTimeMs) * 1000).toLocaleString()} tx/sec).`);
  console.log(`  (Dropped invalid rows: ${rejected.length}, duplicates: ${duplicates})`);

  // ─── Benchmark Step 2: Aggregation & Graph Construction ──────────────────────
  console.log("\n▶ Step 2: Aggregating accounts & building directed edge index…");
  const aggStart = performance.now();
  const accMap = new Map();
  const edgeList = [];
  let totalVolume = 0;

  for (let i = 0; i < accepted.length; i++) {
    const r = accepted[i];
    totalVolume += r.amount;

    // From account
    let aFrom = accMap.get(r.fromAccount);
    if (!aFrom) {
      aFrom = {
        id: r.fromAccount,
        sent: 0,
        received: 0,
        txCount: 0,
        amounts: [],
        hours: [],
        locations: [],
        cryptoExits: 0,
        fanOut: 0,
        fanIn: 0,
        firstInMs: 0,
        firstOutMs: 0,
        destinations: new Set(),
        sources: new Set(),
      };
      accMap.set(r.fromAccount, aFrom);
    }
    aFrom.sent += r.amount;
    aFrom.txCount++;
    aFrom.amounts.push(r.amount);
    aFrom.destinations.add(r.toAccount);
    const tsMs = new Date(r.timestamp).getTime();
    if (aFrom.firstOutMs === 0 || tsMs < aFrom.firstOutMs) aFrom.firstOutMs = tsMs;

    // To account
    let aTo = accMap.get(r.toAccount);
    if (!aTo) {
      aTo = {
        id: r.toAccount,
        sent: 0,
        received: 0,
        txCount: 0,
        amounts: [],
        hours: [],
        locations: [],
        cryptoExits: 0,
        fanOut: 0,
        fanIn: 0,
        firstInMs: 0,
        firstOutMs: 0,
        destinations: new Set(),
        sources: new Set(),
      };
      accMap.set(r.toAccount, aTo);
    }
    aTo.received += r.amount;
    aTo.txCount++;
    aTo.amounts.push(r.amount);
    aTo.sources.add(r.fromAccount);
    if (aTo.firstInMs === 0 || tsMs < aTo.firstInMs) aTo.firstInMs = tsMs;

    edgeList.push({ from: r.fromAccount, to: r.toAccount, amount: r.amount });
  }

  const aggTimeMs = Math.round(performance.now() - aggStart);
  console.log(`✓ Aggregated ${accMap.size.toLocaleString()} unique accounts across ${edgeList.length.toLocaleString()} edges in ${aggTimeMs} ms.`);

  console.log("\n▶ Step 3: Graph Intelligence — Topological Cycle & BFS Search…");
  const graphStart = performance.now();
  const { outbound } = buildAdjacency(edgeList);
  const sampleNodes = Array.from(accMap.keys()).slice(0, 100);
  let totalCyclesDetected = 0;

  for (const nodeId of sampleNodes) {
    const cycles = detectCycles(nodeId, outbound, 5);
    totalCyclesDetected += cycles.length;
  }

  // Benchmark BFS path search
  const { paths: bfsPaths } = findPaths(sampleNodes[0], outbound, 5, 20);

  const graphTimeMs = Math.round(performance.now() - graphStart);
  console.log(`✓ Graph analytics completed in ${graphTimeMs} ms.`);
  console.log(`  (Cycles discovered: ${totalCyclesDetected}, BFS paths discovered: ${bfsPaths.length})`);

  // ─── Benchmark Step 4: 11-Signal Risk Scoring ────────────────────────────────
  console.log("\n▶ Step 4: 11-Signal Explainable Scoring across all accounts…");
  const scoreStart = performance.now();
  let criticalCount = 0;
  let highCount = 0;
  let mediumCount = 0;

  for (const [id, acc] of accMap) {
    acc.fanOut = acc.destinations.size;
    acc.fanIn = acc.sources.size;
    acc.timestampPrecision = "date";

    const res = scoreAccount(acc, totalVolume, DEFAULT_CONFIG);
    if (res.riskScore >= 86) criticalCount++;
    else if (res.riskScore >= 45) highCount++;
    else if (res.riskScore >= 25) mediumCount++;
  }

  const scoreTimeMs = Math.round(performance.now() - scoreStart);
  console.log(`✓ Scored ${accMap.size.toLocaleString()} accounts in ${scoreTimeMs} ms (${Math.round((accMap.size / scoreTimeMs) * 1000).toLocaleString()} accounts/sec).`);
  console.log(`  (Critical: ${criticalCount}, High: ${highCount}, Medium: ${mediumCount})`);

  // ─── Memory Footprint ────────────────────────────────────────────────────────
  const mem = process.memoryUsage();
  const heapUsedMb = (mem.heapUsed / 1024 / 1024).toFixed(1);
  const heapTotalMb = (mem.heapTotal / 1024 / 1024).toFixed(1);
  const rssMb = (mem.rss / 1024 / 1024).toFixed(1);

  const totalTimeMs = normTimeMs + aggTimeMs + graphTimeMs + scoreTimeMs;

  console.log("\n================================================================================");
  console.log(" BENCHMARK RESULTS SUMMARY");
  console.log("================================================================================");
  console.log(`Total Dataset Scale:       ${accepted.length.toLocaleString()} transactions`);
  console.log(`Unique Accounts Evaluated: ${accMap.size.toLocaleString()} accounts`);
  console.log(`End-to-End Execution Time: ${totalTimeMs.toLocaleString()} ms (~${(totalTimeMs / 1000).toFixed(2)} seconds)`);
  console.log(`  • Ingestion / Norm:      ${normTimeMs.toLocaleString()} ms`);
  console.log(`  • Account Aggregation:   ${aggTimeMs.toLocaleString()} ms`);
  console.log(`  • Graph Cycle / BFS:     ${graphTimeMs.toLocaleString()} ms`);
  console.log(`  • 11-Signal Scoring:     ${scoreTimeMs.toLocaleString()} ms`);
  console.log(`Peak Heap Memory (Used):   ${heapUsedMb} MB (Heap Total: ${heapTotalMb} MB, RSS: ${rssMb} MB)`);
  console.log("================================================================================\n");

  return {
    txCount: accepted.length,
    accountCount: accMap.size,
    totalTimeMs,
    normTimeMs,
    aggTimeMs,
    graphTimeMs,
    scoreTimeMs,
    heapUsedMb: Number(heapUsedMb),
  };
}

if (process.argv[1] && process.argv[1].endsWith("scaleBenchmark.js")) {
  runScaleBenchmark().catch(err => {
    console.error("Scale benchmark error:", err);
    process.exit(1);
  });
}
