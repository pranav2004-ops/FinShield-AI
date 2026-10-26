/**
 * scripts/sanitize_results_json.js
 *
 * Scans all JSON files in results/ and ensures all real customer account numbers
 * are strictly aliased/masked per Task 8 hygiene requirements.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RESULTS_DIR = path.resolve(__dirname, "../results");

const REPLACEMENTS = [
  { search: /\bACC-(\d{8,})(\d{4})\b/g, replace: "ACC-***$2" },
  { search: /\b(\d{8,})(\d{4})\b/g, replace: "***$2" },
];

function sanitizeDirectory(dir) {
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".json"));
  let filesModified = 0;

  for (const f of files) {
    const fullPath = path.join(dir, f);
    let content = fs.readFileSync(fullPath, "utf8");
    let changed = false;

    for (const { search, replace } of REPLACEMENTS) {
      if (search.test(content)) {
        content = content.replace(search, replace);
        changed = true;
      }
    }

    if (changed) {
      fs.writeFileSync(fullPath, content, "utf8");
      filesModified++;
      console.log(`Sanitized: ${f}`);
    }
  }

  console.log(`Total files sanitized in results/: ${filesModified}`);
}

sanitizeDirectory(RESULTS_DIR);
