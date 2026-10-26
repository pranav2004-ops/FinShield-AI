import fs from "fs";
import path from "path";
import crypto from "crypto";

const dir = "Proposed_Data_Randomized_Final";
const files = fs.readdirSync(dir).filter(f => (f.endsWith(".xls") || f.endsWith(".xlsx")) && !f.startsWith("~$"));
files.sort();

console.log("Total files found:", files.length);

const fileStats = [];
const hashMap = new Map();

for (const f of files) {
  const p = path.join(dir, f);
  const stat = fs.statSync(p);
  const content = fs.readFileSync(p);
  const hash = crypto.createHash("sha256").update(content).digest("hex");
  
  if (!hashMap.has(hash)) {
    hashMap.set(hash, []);
  }
  hashMap.get(hash).push(f);

  fileStats.push({
    name: f,
    size: stat.size,
    hash: hash
  });
}

console.log("\n--- 25 Files Audit ---");
fileStats.forEach((f, idx) => {
  console.log(`${idx + 1}. ${f.name.padEnd(15)} | Size: ${String(f.size).padStart(8)} bytes | SHA256: ${f.hash}`);
});

console.log("\n--- Duplicate / Empty Files ---");
let duplicates = 0;
for (const [h, list] of hashMap.entries()) {
  if (list.length > 1) {
    console.log(`Duplicate hash ${h}: [${list.join(", ")}]`);
    duplicates += (list.length - 1);
  }
}
if (duplicates === 0) console.log("No exact byte duplicate files found.");
const emptyFiles = fileStats.filter(f => f.size === 0);
console.log("Empty files (0 bytes):", emptyFiles.length ? emptyFiles.map(f => f.name) : "None (0 empty files)");

// Now check duplicate Transaction_ID values in merged_hackathon_dataset.csv
console.log("\n--- Transaction ID Duplicates in merged_hackathon_dataset.csv ---");
import readline from "readline";

const rl = readline.createInterface({
  input: fs.createReadStream(path.join(dir, "merged_hackathon_dataset.csv")),
  crlfDelay: Infinity,
});

let header = null;
const txnIdCounts = new Map();
let totalRows = 0;
const rawAccCounts = new Map();
const rawAccVolumes = new Map();

rl.on("line", (line) => {
  if (!line.trim()) return;
  if (!header) {
    header = line.split(",").map(h => h.trim());
    return;
  }
  totalRows++;
  const parts = line.split(",");
  const fromAcc = parts[0]?.trim();
  const toAcc = parts[1]?.trim();
  const amt = Number(parts[2]) || 0;
  const txnId = parts[6]?.trim();

  if (txnId) {
    const prev = txnIdCounts.get(txnId) || 0;
    txnIdCounts.set(txnId, prev + 1);
  }

  for (const acc of [fromAcc, toAcc]) {
    if (acc) {
      rawAccCounts.set(acc, (rawAccCounts.get(acc) || 0) + 1);
      rawAccVolumes.set(acc, (rawAccVolumes.get(acc) || 0) + amt);
    }
  }
});

rl.on("close", () => {
  console.log(`Total rows scanned: ${totalRows}`);
  let uniqueTxnIds = txnIdCounts.size;
  let dupedTxnIdCount = 0;
  let totalDupeInstances = 0;

  for (const [id, count] of txnIdCounts.entries()) {
    if (count > 1) {
      dupedTxnIdCount++;
      totalDupeInstances += (count - 1);
    }
  }

  console.log(`Unique Transaction_IDs: ${uniqueTxnIds}`);
  console.log(`Duplicate Transaction_ID values: ${dupedTxnIdCount}`);
  console.log(`Total duplicate row occurrences: ${totalDupeInstances}`);

  // Dynamically identify statement-holder accounts (>10,000 transactions)
  const targetAccounts = new Set(
    [...rawAccCounts.entries()].filter(([acc, count]) => count > 10000).map(e => e[0])
  );
  const accountTxnDuplicates = new Map();
  const accountDupeVolume = new Map();
  for (const a of targetAccounts) {
    accountTxnDuplicates.set(a, 0);
    accountDupeVolume.set(a, 0);
  }

  // Now scan once more to see how duplicate Transaction_IDs affect statement-holder accounts
  const rl2 = readline.createInterface({
    input: fs.createReadStream(path.join(dir, "merged_hackathon_dataset.csv")),
    crlfDelay: Infinity,
  });

  let h2 = null;
  rl2.on("line", (line) => {
    if (!line.trim()) return;
    if (!h2) { h2 = true; return; }
    const parts = line.split(",");
    const fromAcc = parts[0]?.trim();
    const toAcc = parts[1]?.trim();
    const amt = Number(parts[2]) || 0;
    const txnId = parts[6]?.trim();

    if (txnId && txnIdCounts.get(txnId) > 1) {
      for (const acc of [fromAcc, toAcc]) {
        if (targetAccounts.has(acc)) {
          accountTxnDuplicates.set(acc, accountTxnDuplicates.get(acc) + 1);
          accountDupeVolume.set(acc, accountDupeVolume.get(acc) + amt);
        }
      }
    }
  });

  rl2.on("close", () => {
    console.log("\n--- Statement-Holder Accounts Impact ---");
    let idx = 1;
    for (const acc of targetAccounts) {
      const masked = `ACC-OWNER-STATEMENT-${idx++} (***${acc.slice(-4)})`;
      console.log(`Account ${masked}:`);
      console.log(`  Total transactions: ${rawAccCounts.get(acc)}`);
      console.log(`  Total volume: ₹${rawAccVolumes.get(acc).toLocaleString("en-IN")}`);
      console.log(`  Transactions with duplicate Transaction_ID: ${accountTxnDuplicates.get(acc)}`);
      console.log(`  Volume in duplicate Transaction_IDs: ₹${accountDupeVolume.get(acc).toLocaleString("en-IN")}`);
    }
  });
});
