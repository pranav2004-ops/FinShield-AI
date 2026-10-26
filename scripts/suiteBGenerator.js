/**
 * scripts/suiteBGenerator.js
 *
 * Frozen Evaluation Test Suite B for FinShield-AI.
 *
 * PURPOSE:
 * Holds out novel adversarial variants, diverse fee retentions, varied time delays,
 * long linear chains, higher-order cycles, split structuring, and benign noise.
 *
 * STRICT GOVERNANCE:
 * - This suite is generated ONCE and FROZEN prior to any Stage 2b-2e detection code edits.
 * - Detection rules must NOT be tuned against Suite B.
 * - Suite B evaluates generalizability on unseen variants.
 */

import { createPrng } from "./plantedPatternGenerator.js";

export const SUITE_B_SPECS = {
  suite_b_sub_band_structuring_70k_80k: {
    category: "adversarial_generalization",
    label: "Sub-Band Structuring in ₹70k–₹80k band (3 tx)",
    mulesPerRing: 1,
  },
  suite_b_sub_band_structuring_mixed_85k_89k: {
    category: "adversarial_generalization",
    label: "Sub-Band Structuring in ₹85k–₹89.9k band (3 tx)",
    mulesPerRing: 1,
  },
  suite_b_fee_retention_8pct: {
    category: "adversarial_generalization",
    label: "Relay with 8% Fee Retention",
    mulesPerRing: 1,
  },
  suite_b_fee_retention_35pct: {
    category: "adversarial_generalization",
    label: "Relay with 35% Fee Retention (High Fee Evasion)",
    mulesPerRing: 1,
  },
  suite_b_delay_1day: {
    category: "adversarial_generalization",
    label: "Temporal Relay with 1-Day Delay",
    mulesPerRing: 1,
  },
  suite_b_delay_2days: {
    category: "adversarial_generalization",
    label: "Temporal Relay with 2-Day Delay",
    mulesPerRing: 1,
  },
  suite_b_delay_3days: {
    category: "adversarial_generalization",
    label: "Temporal Relay with 3-Day Delay",
    mulesPerRing: 1,
  },
  suite_b_linear_chain_4hop: {
    category: "adversarial_generalization",
    label: "Linear Multi-Hop Chain of 4 Hops (A -> B -> C -> D -> E)",
    mulesPerRing: 3,
  },
  suite_b_linear_chain_6hop: {
    category: "adversarial_generalization",
    label: "Linear Multi-Hop Chain of 6 Hops (A -> B -> C -> D -> E -> F -> G)",
    mulesPerRing: 5,
  },
  suite_b_cycle_length_4: {
    category: "adversarial_generalization",
    label: "Higher-Order Layering Cycle of Length 4 (A -> B -> C -> D -> A)",
    mulesPerRing: 4,
  },
  suite_b_cycle_length_5: {
    category: "adversarial_generalization",
    label: "Higher-Order Layering Cycle of Length 5 (A -> B -> C -> D -> E -> A)",
    mulesPerRing: 5,
  },
  suite_b_split_structuring_multi_account: {
    category: "adversarial_generalization",
    label: "Structuring Split Across 3 Source Accounts to 1 Mule",
    mulesPerRing: 1,
  },
  suite_b_relay_with_benign_noise: {
    category: "adversarial_generalization",
    label: "Conduit Relay Interspersed with 4 Benign Low-Value Transactions",
    mulesPerRing: 1,
  },
};

function formatDate(ms) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Generate frozen Suite B synthetic transactions and ground truth.
 *
 * @param {object} options
 * @param {number} options.baseAccountCount
 * @param {number} [options.prevalence=0.01]
 * @param {number} [options.seed=42]
 */
export function generateSuiteBPatterns({ baseAccountCount, prevalence = 0.01, seed = 42 }) {
  const prng = createPrng(seed + 5555); // Distinct pseudo-random stream
  const targetMules = Math.max(13, Math.round(baseAccountCount * prevalence));

  const patternKeys = Object.keys(SUITE_B_SPECS);
  const targetPerPattern = Math.max(1, Math.floor(targetMules / patternKeys.length));

  const transactions = [];
  const plantedMules = new Set();
  const plantedAccounts = new Map();
  const rings = [];
  const patternStats = {};

  let ringSeq = 1;
  let globalAccSeq = 50000;
  const baseTimestampMs = new Date("2025-01-15T00:00:00Z").getTime();

  const makeCanonicalAccId = () => {
    return `ACC-9${String((seed + 77) % 1000).padStart(3, "0")}${String(globalAccSeq++).padStart(5, "0")}`;
  };

  for (const patternKey of patternKeys) {
    let mulesGenerated = 0;
    let ringCount = 0;

    while (mulesGenerated < targetPerPattern) {
      const ringId = `RING-B-${seed}-${String(ringSeq++).padStart(4, "0")}`;
      const ringAccounts = new Set();
      const ringMuleAccounts = new Set();
      const ringTxs = [];

      const dayOffset = Math.floor(prng() * 60) * 86400 * 1000;
      const ringBaseTime = baseTimestampMs + dayOffset;
      const baseDateStr = formatDate(ringBaseTime);

      if (patternKey === "suite_b_sub_band_structuring_70k_80k") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringMuleAccounts.add(mule);

        const amounts = [72500, 78200, 75000];
        amounts.forEach((amt, idx) => {
          ringTxs.push({
            transactionId: `TX-${ringId}-${idx + 1}`,
            fromAccount: src,
            toAccount: mule,
            amount: amt,
            timestamp: baseDateStr,
            timestampValid: true,
            timestampPrecision: "date",
            location: "Delhi",
            accountName: "SubBand Structuring Entity",
            isPlanted: true,
            ringId,
          });
        });
      } else if (patternKey === "suite_b_sub_band_structuring_mixed_85k_89k") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringMuleAccounts.add(mule);

        const amounts = [86200, 88900, 87400];
        amounts.forEach((amt, idx) => {
          ringTxs.push({
            transactionId: `TX-${ringId}-${idx + 1}`,
            fromAccount: src,
            toAccount: mule,
            amount: amt,
            timestamp: baseDateStr,
            timestampValid: true,
            timestampPrecision: "date",
            location: "Delhi",
            accountName: "High SubBand Entity",
            isPlanted: true,
            ringId,
          });
        });
      } else if (patternKey === "suite_b_fee_retention_8pct") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        const dst = makeCanonicalAccId();
        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringAccounts.add(dst);
        ringMuleAccounts.add(mule);

        // Inflow 50,000, outflow 46,000 (8% fee cut)
        ringTxs.push({
          transactionId: `TX-${ringId}-1`,
          fromAccount: src,
          toAccount: mule,
          amount: 50000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Bengaluru",
          accountName: "Payer",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-2`,
          fromAccount: mule,
          toAccount: dst,
          amount: 46000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Bengaluru",
          accountName: "Final Dest",
          isPlanted: true,
          ringId,
        });
      } else if (patternKey === "suite_b_fee_retention_35pct") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        const dst = makeCanonicalAccId();
        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringAccounts.add(dst);
        ringMuleAccounts.add(mule);

        // Inflow 60,000, outflow 39,000 (35% fee cut)
        ringTxs.push({
          transactionId: `TX-${ringId}-1`,
          fromAccount: src,
          toAccount: mule,
          amount: 60000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Hyderabad",
          accountName: "Payer",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-2`,
          fromAccount: mule,
          toAccount: dst,
          amount: 39000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Hyderabad",
          accountName: "Final Dest",
          isPlanted: true,
          ringId,
        });
      } else if (patternKey === "suite_b_delay_1day") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        const dst = makeCanonicalAccId();
        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringAccounts.add(dst);
        ringMuleAccounts.add(mule);

        const nextDateStr = formatDate(ringBaseTime + 86400 * 1000); // 1 day later
        ringTxs.push({
          transactionId: `TX-${ringId}-1`,
          fromAccount: src,
          toAccount: mule,
          amount: 45000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Chennai",
          accountName: "Source 1d",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-2`,
          fromAccount: mule,
          toAccount: dst,
          amount: 43000,
          timestamp: nextDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Chennai",
          accountName: "Dest 1d",
          isPlanted: true,
          ringId,
        });
      } else if (patternKey === "suite_b_delay_2days") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        const dst = makeCanonicalAccId();
        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringAccounts.add(dst);
        ringMuleAccounts.add(mule);

        const nextDateStr = formatDate(ringBaseTime + 2 * 86400 * 1000); // 2 days later
        ringTxs.push({
          transactionId: `TX-${ringId}-1`,
          fromAccount: src,
          toAccount: mule,
          amount: 45000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Chennai",
          accountName: "Source 2d",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-2`,
          fromAccount: mule,
          toAccount: dst,
          amount: 43000,
          timestamp: nextDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Chennai",
          accountName: "Dest 2d",
          isPlanted: true,
          ringId,
        });
      } else if (patternKey === "suite_b_delay_3days") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        const dst = makeCanonicalAccId();
        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringAccounts.add(dst);
        ringMuleAccounts.add(mule);

        const nextDateStr = formatDate(ringBaseTime + 3 * 86400 * 1000); // 3 days later
        ringTxs.push({
          transactionId: `TX-${ringId}-1`,
          fromAccount: src,
          toAccount: mule,
          amount: 45000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Chennai",
          accountName: "Source 3d",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-2`,
          fromAccount: mule,
          toAccount: dst,
          amount: 43000,
          timestamp: nextDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Chennai",
          accountName: "Dest 3d",
          isPlanted: true,
          ringId,
        });
      } else if (patternKey === "suite_b_linear_chain_4hop") {
        const n1 = makeCanonicalAccId();
        const n2 = makeCanonicalAccId();
        const n3 = makeCanonicalAccId();
        const n4 = makeCanonicalAccId();
        const n5 = makeCanonicalAccId();

        [n1, n2, n3, n4, n5].forEach(n => ringAccounts.add(n));
        [n2, n3, n4].forEach(n => ringMuleAccounts.add(n)); // 3 conduit intermediaries

        ringTxs.push({ transactionId: `TX-${ringId}-1`, fromAccount: n1, toAccount: n2, amount: 60000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-2`, fromAccount: n2, toAccount: n3, amount: 58000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-3`, fromAccount: n3, toAccount: n4, amount: 56000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-4`, fromAccount: n4, toAccount: n5, amount: 54000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
      } else if (patternKey === "suite_b_linear_chain_6hop") {
        const nodes = [makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId()];
        nodes.forEach(n => ringAccounts.add(n));
        for (let i = 1; i <= 5; i++) ringMuleAccounts.add(nodes[i]); // 5 conduit intermediaries

        let amt = 80000;
        for (let i = 0; i < 6; i++) {
          ringTxs.push({
            transactionId: `TX-${ringId}-${i + 1}`,
            fromAccount: nodes[i],
            toAccount: nodes[i + 1],
            amount: amt,
            timestamp: baseDateStr,
            timestampValid: true,
            timestampPrecision: "date",
            isPlanted: true,
            ringId,
          });
          amt -= 2000;
        }
      } else if (patternKey === "suite_b_cycle_length_4") {
        const [a, b, c, d] = [makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId()];
        [a, b, c, d].forEach(n => { ringAccounts.add(n); ringMuleAccounts.add(n); });

        ringTxs.push({ transactionId: `TX-${ringId}-1`, fromAccount: a, toAccount: b, amount: 50000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-2`, fromAccount: b, toAccount: c, amount: 49000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-3`, fromAccount: c, toAccount: d, amount: 48000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-4`, fromAccount: d, toAccount: a, amount: 47000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
      } else if (patternKey === "suite_b_cycle_length_5") {
        const [a, b, c, d, e] = [makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId()];
        [a, b, c, d, e].forEach(n => { ringAccounts.add(n); ringMuleAccounts.add(n); });

        ringTxs.push({ transactionId: `TX-${ringId}-1`, fromAccount: a, toAccount: b, amount: 55000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-2`, fromAccount: b, toAccount: c, amount: 54000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-3`, fromAccount: c, toAccount: d, amount: 53000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-4`, fromAccount: d, toAccount: e, amount: 52000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-5`, fromAccount: e, toAccount: a, amount: 51000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
      } else if (patternKey === "suite_b_split_structuring_multi_account") {
        const [s1, s2, s3, mule] = [makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId()];
        [s1, s2, s3, mule].forEach(n => ringAccounts.add(n));
        ringMuleAccounts.add(mule);

        ringTxs.push({ transactionId: `TX-${ringId}-1`, fromAccount: s1, toAccount: mule, amount: 88000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-2`, fromAccount: s2, toAccount: mule, amount: 89500, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-3`, fromAccount: s3, toAccount: mule, amount: 87000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
      } else if (patternKey === "suite_b_relay_with_benign_noise") {
        const [src, mule, dst, b1, b2] = [makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId(), makeCanonicalAccId()];
        [src, mule, dst, b1, b2].forEach(n => ringAccounts.add(n));
        ringMuleAccounts.add(mule);

        // Core relay
        ringTxs.push({ transactionId: `TX-${ringId}-1`, fromAccount: src, toAccount: mule, amount: 48000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-2`, fromAccount: mule, toAccount: dst, amount: 45000, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });

        // Benign retail noise (low amounts, e.g. grocery / coffee)
        ringTxs.push({ transactionId: `TX-${ringId}-3`, fromAccount: mule, toAccount: b1, amount: 350, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
        ringTxs.push({ transactionId: `TX-${ringId}-4`, fromAccount: b2, toAccount: mule, amount: 500, timestamp: baseDateStr, timestampValid: true, timestampPrecision: "date", isPlanted: true, ringId });
      }

      transactions.push(...ringTxs);
      for (const m of ringMuleAccounts) {
        plantedMules.add(m);
        plantedAccounts.set(m, { patternKey, ringId, category: "adversarial_generalization" });
      }

      rings.push({
        ringId,
        patternType: patternKey,
        category: "adversarial_generalization",
        accounts: Array.from(ringAccounts),
        muleAccounts: ringMuleAccounts,
        transactions: ringTxs,
      });

      mulesGenerated += ringMuleAccounts.size;
      ringCount++;
    }

    patternStats[patternKey] = { rings: ringCount, mules: mulesGenerated };
  }

  return {
    transactions,
    plantedMules,
    plantedAccounts,
    rings,
    patternStats,
  };
}
