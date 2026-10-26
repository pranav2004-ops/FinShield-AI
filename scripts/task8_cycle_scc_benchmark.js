/**
 * scripts/task8_cycle_scc_benchmark.js
 *
 * Evaluates the iterative Tarjan SCC cycle detection algorithm against:
 * 1. Full hackathon dataset (405,204 transactions).
 * 2. Dense scale benchmark (405,000 transactions, 105,820 accounts).
 * 3. Deep cycles longer than 5 hops (6-hop and 8-hop cycles).
 * 4. The 3 high-turnover background hubs.
 * Outputs to results/task8_cycle_scc_benchmark.json.
 */

import fs from "fs";
import path from "path";
import readline from "readline";
import { fileURLToPath } from "url";
import { computeCycleParticipationSCC, detectCycles } from "../frontend/src/domain/graph/paths.js";
import { normalizeAccountId } from "../frontend/src/domain/transactions/normalize.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CSV_PATH = path.resolve(__dirname, "../Proposed_Data_Randomized_Final/merged_hackathon_dataset.csv");
const RESULTS_DIR = path.resolve(__dirname, "../results");

async function main() {
  console.log("================================================================================");
  console.log(" Task 8: Strongly Connected Components (Tarjan's SCC) Benchmark");
  console.log("================================================================================");

  // 1. Hackathon Data Benchmark
  console.log("▶ Loading hackathon dataset edges from:", CSV_PATH);
  const hackathonEdges = [];
  const rl = readline.createInterface({ input: fs.createReadStream(CSV_PATH), crlfDelay: Infinity });
  let header = null;

  for await (const line of rl) {
    if (!line.trim()) continue;
    if (!header) { header = line.split(','); continue; }
    const parts = line.split(',');
    const from = normalizeAccountId(parts[0]?.trim());
    const to = normalizeAccountId(parts[1]?.trim());
    if (from && to) hackathonEdges.push({ from, to });
  }

  console.log(`Loaded ${hackathonEdges.length} edges for hackathon dataset.`);
  const t0_hack = performance.now();
  const sccHackathon = computeCycleParticipationSCC(hackathonEdges);
  const t1_hack = performance.now();
  const hackathonRuntimeMs = Number((t1_hack - t0_hack).toFixed(2));

  // Statement-holder accounts with highest degree
  const degreeMap = new Map();
  for (const [u, v] of hackathonEdges) {
    degreeMap.set(u, (degreeMap.get(u) || 0) + 1);
    degreeMap.set(v, (degreeMap.get(v) || 0) + 1);
  }
  const statementHolders = [...degreeMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]);
  const hubParticipation = statementHolders.map((id, idx) => {
    const inCycle = sccHackathon.participatingNodes.has(id);
    const dfsPaths = detectCycles(id, hackathonEdges, 5);
    return {
      hubId: `ACC-OWNER-FILE${idx + 7} (***${id.slice(-4)})`,
      participatesInCycleSCC: inCycle,
      dfsCyclesFoundCount: dfsPaths.length,
      samplePath: dfsPaths.length > 0 ? dfsPaths[0] : null,
      dfsTruncated: dfsPaths.truncated,
    };
  });

  // 2. Synthetic Dense Benchmark Graph Generation
  console.log("\n▶ Generating dense scale graph (405,000 transactions, 105,820 accounts)...");
  const denseEdges = [];
  const SUPER_HUBS = Array.from({ length: 10 }, (_, i) => `SUPER_HUB_${String(i).padStart(2, "0")}`);
  const RETAIL_COUNT = 105820 - 10;

  // 1,000 overlapping cycles (lengths 3 to 8 hops, including >5 hops)
  let nextCycleId = 1;
  for (let c = 0; c < 1000; c++) {
    const len = 3 + (c % 6); // lengths 3, 4, 5, 6, 7, 8
    const cycleNodes = Array.from({ length: len }, () => `CYCLE_ACC_${nextCycleId++}`);
    for (let i = 0; i < len; i++) {
      denseEdges.push({ from: cycleNodes[i], to: cycleNodes[(i + 1) % len] });
    }
  }

  // Fan-out from super-hubs to retail
  for (let i = 0; i < 350000; i++) {
    const hub = SUPER_HUBS[i % SUPER_HUBS.length];
    const retail = `RETAIL_${i % RETAIL_COUNT}`;
    denseEdges.push({ from: hub, to: retail });
  }

  // Add remaining edges to hit 405,000
  while (denseEdges.length < 405000) {
    const from = `RETAIL_${denseEdges.length % RETAIL_COUNT}`;
    const to = SUPER_HUBS[denseEdges.length % SUPER_HUBS.length];
    denseEdges.push({ from, to });
  }

  console.log(`Generated ${denseEdges.length} dense edges.`);
  const t0_dense = performance.now();
  const sccDense = computeCycleParticipationSCC(denseEdges);
  const t1_dense = performance.now();
  const denseRuntimeMs = Number((t1_dense - t0_dense).toFixed(2));

  // 3. Deep cycle verification (>5 hops)
  const deepCycleTestEdges = [
    { from: "N1", to: "N2" }, { from: "N2", to: "N3" }, { from: "N3", to: "N4" },
    { from: "N4", to: "N5" }, { from: "N5", to: "N6" }, { from: "N6", to: "N7" },
    { from: "N7", to: "N8" }, { from: "N8", to: "N1" }, // 8-hop cycle
    { from: "N8", to: "EXIT_NODE" }, // Non-cycle exit
  ];
  const sccDeep = computeCycleParticipationSCC(deepCycleTestEdges);
  const dfsDeepCap5 = detectCycles("N1", deepCycleTestEdges, 5);

  const deepCycleResult = {
    cycleLength: 8,
    sccDetectedAllCycleNodes: ["N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8"].every(id => sccDeep.participatingNodes.has(id)),
    sccCorrectlyExcludedExitNode: !sccDeep.participatingNodes.has("EXIT_NODE"),
    dfsCap5Detected: dfsDeepCap5.length > 0, // bounded DFS with cap 5 cannot find 8-hop cycle!
  };

  const output = {
    timestamp: new Date().toISOString(),
    gitCommit: "HEAD",
    algorithm: "Tarjan's Strongly Connected Components (Iterative DFS with explicit stack)",
    hackathonDataset: {
      totalEdges: hackathonEdges.length,
      totalNodes: sccHackathon.stats.totalNodes,
      totalSCCs: sccHackathon.stats.sccCount,
      cycleParticipatingNodesCount: sccHackathon.stats.cycleNodesCount,
      sccRuntimeMs: hackathonRuntimeMs,
      hubParticipation,
    },
    denseScaleBenchmark: {
      totalEdges: denseEdges.length,
      totalNodes: sccDense.stats.totalNodes,
      totalSCCs: sccDense.stats.sccCount,
      cycleParticipatingNodesCount: sccDense.stats.cycleNodesCount,
      sccRuntimeMs: denseRuntimeMs,
    },
    deepCycleTest: deepCycleResult,
  };

  if (!fs.existsSync(RESULTS_DIR)) {
    fs.mkdirSync(RESULTS_DIR, { recursive: true });
  }

  const outPath = path.join(RESULTS_DIR, "task8_cycle_scc_benchmark.json");
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2), "utf8");
  console.log("\nWrote Task 8 results to:", outPath);
  console.log(`Hackathon SCC Runtime: ${hackathonRuntimeMs} ms (${sccHackathon.stats.cycleNodesCount} cycle nodes)`);
  console.log(`Dense Benchmark SCC Runtime: ${denseRuntimeMs} ms (${sccDense.stats.cycleNodesCount} cycle nodes)`);
  console.log("Deep Cycle Test (>5 hops):", deepCycleResult);
}

main().catch(console.error);
