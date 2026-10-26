/**
 * scripts/run_all_verifications.js
 *
 * Master Verification Runner for Stage 2h.
 * Executed via `npm run verify` from the project root.
 *
 * Sequentially executes all verification scripts:
 * 1. Task 1 & 2: Merge provenance & statement-holder accounts audit
 * 2. Task 3: Ingestion audit of 12 unmerged SOA files
 * 3. Task 4: SCC Guard evaluation & dense scale benchmark
 * 4. Task 5: Non-deterministic generator multi-seed template evaluation
 * 5. Task 6: Production browser benchmark via Chrome DevTools Protocol
 * 6. Task 7: 28-digit IDs & ACC-0021 score jump decomposition
 * 7. Task 9: Rigorous dataset license verification
 * 8. Hygiene: Privacy sanitization across all results/*.json
 * 9. Report: Generates results/stage2h_report.md
 */

import { execSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const TASKS = [
  { name: "Task 1 & 2: Merge Provenance & Statement Holders", cmd: "node scripts/stage2h_task1_task2_merge_provenance.js" },
  { name: "Task 3: Unmerged SOA Files Ingestion Audit", cmd: "python scripts/stage2h_task3_unmerged_audit.py" },
  { name: "Task 4: Topological SCC Guard Benchmark", cmd: "node scripts/stage2h_task4_scc_guard.js" },
  { name: "Task 5: Non-Deterministic Generator Multi-Seed Variance", cmd: "node scripts/stage2h_task5_generator_variance.js" },
  { name: "Task 6: Production Browser Benchmark (CDP)", cmd: "node scripts/stage2h_task6_browser_benchmark.js" },
  { name: "Task 7: 28-Digit IDs & ACC-0021 Audit", cmd: "node scripts/stage2h_task7_ids_audit.js" },
  { name: "Task 9: Dataset License Verification", cmd: "node scripts/stage2h_task9_dataset_licenses.js" },
  { name: "Task 8 Hygiene: Privacy Sanitization of Results JSON", cmd: "node scripts/sanitize_results_json.js" },
  { name: "Report Generation: Compile Stage 2h Final Report", cmd: "node scripts/generate_stage2h_report.js" },
];

async function main() {
  console.log("================================================================================");
  console.log(" FinShield-AI: Stage 2h Master Verification Runner");
  console.log("================================================================================\n");

  const startTime = Date.now();

  for (let i = 0; i < TASKS.length; i++) {
    const task = TASKS[i];
    console.log(`\n▶ [${i + 1}/${TASKS.length}] Running ${task.name}...`);
    const t0 = Date.now();
    try {
      execSync(task.cmd, { cwd: ROOT_DIR, stdio: "inherit" });
      const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
      console.log(`✓ Completed in ${elapsed}s`);
    } catch (err) {
      console.error(`❌ Task failed: ${task.name}`);
      console.error(err.message);
      process.exit(1);
    }
  }

  const totalTime = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log("\n================================================================================");
  console.log(` ALL STAGE 2h VERIFICATIONS COMPLETED SUCCESSFULLY in ${totalTime}s`);
  console.log("================================================================================");
}

main();
