/**
 * scripts/denseScaleBenchmark.js
 *
 * Dense Graph Scale Benchmark for FinShield-AI.
 *
 * Simulates >= 400,000 transactions across ~100,000 accounts with:
 * - Heavy-tailed degree distribution (10 institutional super-hubs, 50 merchant hubs)
 * - Long multi-hop chains (6 to 10 hops)
 * - Overlapping cycles (intersecting length 3, 4, 5 cycles with shared nodes)
 * - Benign repeat customer-merchant traffic
 *
 * Reports:
 * 1. Elapsed time per stage (Ingestion, Graph Aggregation, Topological Cycle Analysis, Risk Scoring).
 * 2. Peak heap memory allocation per stage.
 * 3. Truncation counts at MAX_NEIGHBORS = 30.
 */

import { performance } from "perf_hooks";
import { normalizeRows } from "../frontend/src/domain/transactions/normalize.js";
import { scoreAccount } from "../frontend/src/domain/risk/score.js";
import { DEFAULT_CONFIG } from "../frontend/src/domain/risk/config.js";
import { detectCycles, findPaths, buildAdjacency } from "../frontend/src/domain/graph/paths.js";
import { createPrng } from "./plantedPatternGenerator.js";

function getHeapMb() {
  if (global.gc) global.gc();
  return (process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2);
}

export async function runDenseScaleBenchmark(targetTxCount = 405000, targetAccounts = 100000, seed = 42) {
  console.log("================================================================================");
  console.log(" FinShield-AI — Dense Graph Scale & Cycle Truncation Benchmark (Stage 2f)");
  console.log("================================================================================");
  console.log(`Target Transactions: ${targetTxCount.toLocaleString()}`);
  console.log(`Target Account Population: ~${targetAccounts.toLocaleString()}`);
  console.log(`Graph Topology: Heavy-tailed, overlapping cycles, long chains, repeat traffic`);
  console.log(`Random Seed: ${seed}`);
  console.log(`Runtime: Node.js ${process.version} on ${process.platform}`);
  console.log("--------------------------------------------------------------------------------\n");

  const prng = createPrng(seed);
  const makeId = (prefix, num) => `ACC-${prefix}-${String(num).padStart(6, "0")}`;
  const baseTs = new Date("2025-01-01T00:00:00Z").getTime();

  console.log("▶ Generating synthetic dense graph transactions…");
  const rawRows = [];
  let txSeq = 1;

  // 1. 10 Institutional Super-Hubs (10 x 8,000 = 80,000 txs)
  const SUPER_HUBS = 10;
  const superHubIds = Array.from({ length: SUPER_HUBS }, (_, i) => makeId("SHUB", i + 1));
  for (const hub of superHubIds) {
    for (let i = 0; i < 8000; i++) {
      const counterparty = makeId("RETAIL", Math.floor(prng() * 50000) + 1);
      const isOut = prng() > 0.5;
      const day = Math.floor(prng() * 90);
      const ts = new Date(baseTs + day * 86400000).toISOString().split("T")[0];
      rawRows.push({
        Transaction_ID: `TX-DENSE-${txSeq++}`,
        From_Account: isOut ? hub : counterparty,
        To_Account: isOut ? counterparty : hub,
        Amount: String(Math.floor(prng() * 40000) + 500),
        Date: ts,
        Source_File: "dense_scale_data.csv",
      });
    }
  }

  // 2. 50 Merchant Hubs (50 x 1,200 = 60,000 txs)
  const MERCHANT_HUBS = 50;
  const merchantIds = Array.from({ length: MERCHANT_HUBS }, (_, i) => makeId("MERCH", i + 1));
  for (const merch of merchantIds) {
    for (let i = 0; i < 1200; i++) {
      const customer = makeId("RETAIL", Math.floor(prng() * targetAccounts) + 1);
      const day = Math.floor(prng() * 90);
      const ts = new Date(baseTs + day * 86400000).toISOString().split("T")[0];
      rawRows.push({
        Transaction_ID: `TX-DENSE-${txSeq++}`,
        From_Account: customer,
        To_Account: merch,
        Amount: String(Math.floor(prng() * 15000) + 100),
        Date: ts,
        Source_File: "dense_scale_data.csv",
      });
    }
  }

  // 3. Overlapping Closed Cycles (1,000 cycles sharing bridge nodes)
  console.log("  • Injecting 1,000 overlapping closed layering cycles (lengths 3 to 5)…");
  const bridgeNodes = Array.from({ length: 20 }, (_, i) => makeId("BRIDGE", i + 1));
  for (let c = 0; c < 1000; c++) {
    const cycleLength = 3 + (c % 3); // 3, 4, 5
    const bridge = bridgeNodes[c % bridgeNodes.length];
    const cycleNodes = [bridge];
    for (let j = 1; j < cycleLength; j++) {
      cycleNodes.push(makeId(`CYCN-${c}`, j));
    }
    const day = Math.floor(prng() * 90);
    const ts = new Date(baseTs + day * 86400000).toISOString().split("T")[0];
    const amt = 48000 + (c % 10) * 1500;

    for (let i = 0; i < cycleLength; i++) {
      rawRows.push({
        Transaction_ID: `TX-DENSE-${txSeq++}`,
        From_Account: cycleNodes[i],
        To_Account: cycleNodes[(i + 1) % cycleLength],
        Amount: String(amt),
        Date: ts,
        Source_File: "dense_scale_data.csv",
      });
    }
  }

  // 4. Long Linear Chains (500 chains of 6 to 10 hops)
  console.log("  • Injecting 500 long linear chains (6 to 10 hops)…");
  for (let ch = 0; ch < 500; ch++) {
    const hops = 6 + (ch % 5); // 6, 7, 8, 9, 10
    const chainNodes = Array.from({ length: hops + 1 }, (_, i) => makeId(`CHAIN-${ch}`, i + 1));
    const day = Math.floor(prng() * 80);
    let amt = 85000;
    for (let i = 0; i < hops; i++) {
      const ts = new Date(baseTs + (day + i) * 86400000).toISOString().split("T")[0];
      rawRows.push({
        Transaction_ID: `TX-DENSE-${txSeq++}`,
        From_Account: chainNodes[i],
        To_Account: chainNodes[i + 1],
        Amount: String(Math.round(amt)),
        Date: ts,
        Source_File: "dense_scale_data.csv",
      });
      amt *= 0.98; // 2% fee cut per hop
    }
  }

  // 5. Benign Repeat Traffic between Retail Accounts until targetTxCount reached
  console.log("  • Injecting benign repeat retail customer traffic…");
  while (rawRows.length < targetTxCount) {
    const fromId = makeId("RETAIL", Math.floor(prng() * targetAccounts) + 1);
    const toId = makeId("RETAIL", Math.floor(prng() * targetAccounts) + 1);
    if (fromId === toId) continue;
    const day = Math.floor(prng() * 90);
    const ts = new Date(baseTs + day * 86400000).toISOString().split("T")[0];
    rawRows.push({
      Transaction_ID: `TX-DENSE-${txSeq++}`,
      From_Account: fromId,
      To_Account: toId,
      Amount: String(Math.floor(prng() * 25000) + 50),
      Date: ts,
      Source_File: "dense_scale_data.csv",
    });
  }

  console.log(`✓ Generated ${rawRows.length.toLocaleString()} total synthetic transactions.\n`);

  // Stage 1: Ingestion & Normalization
  console.log("▶ Stage 1: Ingestion & Normalization Benchmarking…");
  const t1Start = performance.now();
  const normResult = normalizeRows(rawRows);
  const t1End = performance.now();
  const t1Time = (t1End - t1Start).toFixed(2);
  const t1Mem = getHeapMb();
  console.log(`  • Normalization completed in ${t1Time} ms (${Math.round((rawRows.length / (t1Time / 1000))).toLocaleString()} tx/sec)`);
  console.log(`  • Heap memory after Stage 1: ~${t1Mem} MB\n`);

  // Stage 2: Account Aggregation & Edge Graph Indexing
  console.log("▶ Stage 2: Account Aggregation & Edge Graph Indexing…");
  const t2Start = performance.now();
  const accMap = new Map();
  const outboundEdges = new Map();
  let totalVolume = 0;

  for (let i = 0; i < normResult.accepted.length; i++) {
    const tx = normResult.accepted[i];
    const amt = tx.amount;
    totalVolume += amt;
    const tsMs = new Date(tx.timestamp).getTime();

    // From
    let aFrom = accMap.get(tx.fromAccount);
    if (!aFrom) {
      aFrom = {
        id: tx.fromAccount, sent: 0, received: 0, txCount: 0, amounts: [], hours: [],
        locations: [], cryptoExits: 0, destinations: new Set(), sources: new Set(),
        firstInMs: 0, firstOutMs: 0, timestampPrecision: "date", cycleCount: 0, cycles: [],
      };
      accMap.set(tx.fromAccount, aFrom);
    }
    aFrom.sent += amt;
    aFrom.txCount++;
    if (aFrom.amounts.length < 30) aFrom.amounts.push(amt);
    aFrom.destinations.add(tx.toAccount);
    if (tsMs > 0 && (aFrom.firstOutMs === 0 || tsMs < aFrom.firstOutMs)) aFrom.firstOutMs = tsMs;

    // To
    let aTo = accMap.get(tx.toAccount);
    if (!aTo) {
      aTo = {
        id: tx.toAccount, sent: 0, received: 0, txCount: 0, amounts: [], hours: [],
        locations: [], cryptoExits: 0, destinations: new Set(), sources: new Set(),
        firstInMs: 0, firstOutMs: 0, timestampPrecision: "date", cycleCount: 0, cycles: [],
      };
      accMap.set(tx.toAccount, aTo);
    }
    aTo.received += amt;
    aTo.txCount++;
    if (aTo.amounts.length < 30) aTo.amounts.push(amt);
    aTo.sources.add(tx.fromAccount);
    if (tsMs > 0 && (aTo.firstInMs === 0 || tsMs < aTo.firstInMs)) aTo.firstInMs = tsMs;

    // Outbound adjacency set
    let outSet = outboundEdges.get(tx.fromAccount);
    if (!outSet) {
      outSet = new Set();
      outboundEdges.set(tx.fromAccount, outSet);
    }
    outSet.add(tx.toAccount);
  }

  const outboundMap = new Map();
  for (const [k, s] of outboundEdges) {
    outboundMap.set(k, Array.from(s));
  }

  const t2End = performance.now();
  const t2Time = (t2End - t2Start).toFixed(2);
  const t2Mem = getHeapMb();
  console.log(`  • Aggregated ${accMap.size.toLocaleString()} accounts & indexed ${outboundMap.size.toLocaleString()} graph nodes in ${t2Time} ms`);
  console.log(`  • Heap memory after Stage 2: ~${t2Mem} MB\n`);

  // Stage 3: Topological Cycle Detection & BFS Path Analysis with Truncation Tracking
  console.log("▶ Stage 3: Topological Cycle Detection & BFS Path Analysis…");
  const t3Start = performance.now();
  let totalCyclesDetected = 0;
  let totalTruncatedSearches = 0;
  const globalTruncatedSet = new Set();

  // Audit degree across ALL nodes in the dense graph
  for (const [nodeId, outList] of outboundMap) {
    if (outList.length > 30) {
      globalTruncatedSet.add(nodeId);
    }
  }

  // Sample 500 multi-degree candidate nodes (including super hubs, merchant hubs, bridge nodes, cycle participants, and retail)
  const candidateNodes = [
    ...superHubIds,
    ...merchantIds.slice(0, 20),
    ...bridgeNodes,
    ...Array.from(accMap.keys()).filter(id => {
      const a = accMap.get(id);
      return a.destinations.size >= 1 && a.sources.size >= 1;
    }).slice(0, 450)
  ];

  for (const nodeId of candidateNodes) {
    const cycles = detectCycles(nodeId, outboundMap, 5);
    totalCyclesDetected += cycles.length;
    if (cycles.truncated) {
      totalTruncatedSearches++;
    }
    const a = accMap.get(nodeId);
    if (a && cycles.length > 0) {
      a.cycleCount = cycles.length;
      a.cycles = cycles.slice(0, 3);
    }
  }

  // BFS search benchmark
  const { paths: sampleBfsPaths } = findPaths(superHubIds[0], outboundMap, 5, 20);

  const t3End = performance.now();
  const t3Time = (t3End - t3Start).toFixed(2);
  const t3Mem = getHeapMb();
  console.log(`  • Evaluated ${candidateNodes.length} candidate nodes (cycles: ${totalCyclesDetected}, BFS paths: ${sampleBfsPaths.length}) in ${t3Time} ms`);
  console.log(`  • Nodes in dense graph with degree > 30 (truncated during search): ${globalTruncatedSet.size}`);
  console.log(`  • Searches that encountered degree truncation: ${totalTruncatedSearches}`);
  console.log(`  • Heap memory after Stage 3: ~${t3Mem} MB\n`);

  // Stage 4: 11-Signal Risk Scoring
  console.log("▶ Stage 4: 11-Signal Risk Scoring…");
  const t4Start = performance.now();
  let gte30 = 0, gte40 = 0, gte50 = 0, gte60 = 0;

  for (const [id, acc] of accMap) {
    const aggregate = {
      id: acc.id,
      sent: acc.sent,
      received: acc.received,
      txCount: acc.txCount,
      amounts: acc.amounts,
      hours: [],
      locations: [],
      cryptoExits: 0,
      fanOut: acc.destinations.size,
      fanIn: acc.sources.size,
      firstInMs: acc.firstInMs,
      firstOutMs: acc.firstOutMs,
      timestampPrecision: "date",
      cycleCount: acc.cycleCount,
      cycles: acc.cycles,
    };
    const scored = scoreAccount(aggregate, totalVolume, DEFAULT_CONFIG);
    if (scored.riskScore >= 30) gte30++;
    if (scored.riskScore >= 40) gte40++;
    if (scored.riskScore >= 50) gte50++;
    if (scored.riskScore >= 60) gte60++;
  }

  const t4End = performance.now();
  const t4Time = (t4End - t4Start).toFixed(2);
  const t4Mem = getHeapMb();
  console.log(`  • Scored ${accMap.size.toLocaleString()} accounts in ${t4Time} ms (${Math.round((accMap.size / (t4Time / 1000))).toLocaleString()} accounts/sec)`);
  console.log(`  • Score distribution: ≥30: ${gte30.toLocaleString()}, ≥40: ${gte40.toLocaleString()}, ≥50: ${gte50.toLocaleString()}, ≥60: ${gte60.toLocaleString()}`);
  console.log(`  • Heap memory after Stage 4: ~${t4Mem} MB\n`);

  const totalTime = (parseFloat(t1Time) + parseFloat(t2Time) + parseFloat(t3Time) + parseFloat(t4Time)).toFixed(2);
  console.log("================================================================================");
  console.log(" Dense Graph Scale Benchmark Summary");
  console.log("================================================================================");
  console.log(`Total Elapsed Time: ${totalTime} ms (~${(totalTime / 1000).toFixed(2)} s)`);
  console.log(`Peak Heap Allocation: ~${t4Mem} MB`);
  console.log(`Total Truncated Nodes (>30 outgoing degree): ${globalTruncatedSet.size}`);
  console.log("================================================================================\n");

  return {
    rawTxCount: rawRows.length,
    accountCount: accMap.size,
    t1Time, t1Mem,
    t2Time, t2Mem,
    t3Time, t3Mem,
    t4Time, t4Mem,
    totalTime,
    peakHeap: t4Mem,
    truncatedNodeCount: globalTruncatedSet.size,
    scoreDist: { gte30, gte40, gte50, gte60 }
  };
}

if (process.argv[1] && process.argv[1].endsWith("denseScaleBenchmark.js")) {
  runDenseScaleBenchmark().catch(console.error);
}
