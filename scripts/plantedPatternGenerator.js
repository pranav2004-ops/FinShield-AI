/**
 * scripts/plantedPatternGenerator.js
 *
 * Synthetic planted pattern generator for FinShield-AI evaluation harness (Suite A).
 *
 * PURPOSE:
 * Injects documented synthetic patterns (standard AML typologies + adversarial variants)
 * into transaction data to measure planted-pattern recall and precision
 * against an assumed-clean background.
 *
 * RIGOROUS METHODOLOGY (Confound-Free):
 * 1. Prevalence is defined at the ACCOUNT level (not transaction count).
 * 2. Every pattern is generated as an isolated "Ring" with a unique `ringId`.
 * 3. All accounts participating in a ring are linked to that `ringId` so that
 *    train/test splitting (70% tuning / 30% held-out) never separates members of a ring.
 * 4. Account IDs use canonical bank format (ACC-9xxxxxxx), completely indistinguishable
 *    from background account formats.
 * 5. Timestamps use pure calendar dates (YYYY-MM-DD) matching background date-only precision.
 * 6. Includes both standard patterns and adversarial boundary cases.
 */

/**
 * Mulberry32 deterministic pseudo-random number generator.
 * @param {number} seed
 * @returns {() => number}
 */
export function createPrng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PATTERN_SPECS = {
  // ── Standard Patterns ─────────────────────────────────────────────────────────
  rapid_relay: {
    category: "standard",
    label: "Rapid Relay (Inflow -> 2 Outflows, same day, ±5% amount)",
    mulesPerRing: 1,
  },
  fan_out_dispersion: {
    category: "standard",
    label: "Fan-Out Dispersion (1 -> 5 Beneficiaries)",
    mulesPerRing: 1,
  },
  fan_in_aggregation: {
    category: "standard",
    label: "Fan-In Smurfing (4 Remitters -> 1 Aggregator)",
    mulesPerRing: 1,
  },
  circular_cycle: {
    category: "standard",
    label: "Circular Layering Cycle (A -> B -> C -> A)",
    mulesPerRing: 3,
  },
  structuring_near_limit: {
    category: "standard",
    label: "Structuring Near Threshold (3 tx in ₹90k–₹99.5k)",
    mulesPerRing: 1,
  },

  // ── Adversarial Patterns (Testing Blindspots) ────────────────────────────────
  adversarial_sub_band_structuring: {
    category: "adversarial",
    label: "Sub-Band Structuring (3 tx in ₹82k–₹88k, below ₹90k cutoff)",
    mulesPerRing: 1,
  },
  adversarial_delayed_relay: {
    category: "adversarial",
    label: "Delayed Relay (3-day delay, exceeding rapid window)",
    mulesPerRing: 1,
  },
  adversarial_fee_cut_relay: {
    category: "adversarial",
    label: "Fee-Cut Relay (20% fee retention, exceeding 5% similarity)",
    mulesPerRing: 1,
  },
  adversarial_linear_chain: {
    category: "adversarial",
    label: "Linear Multi-Hop Chain (A -> B -> C -> D, fan-in=1, fan-out=1)",
    mulesPerRing: 2,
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
 * Generate synthetic transactions and ground truth for planted patterns (Suite A).
 *
 * @param {object} options
 * @param {number} options.baseAccountCount - Total background accounts
 * @param {number} [options.prevalence=0.01] - Account prevalence (e.g. 0.001, 0.01, 0.05)
 * @param {number} [options.seed=42] - Fixed random seed
 * @returns {{
 *   transactions: Array<object>,
 *   plantedMules: Set<string>,
 *   plantedAccounts: Map<string, object>,
 *   rings: Array<object>,
 *   patternStats: Record<string, { rings: number, mules: number }>
 * }}
 */
export function generatePlantedPatterns({ baseAccountCount, prevalence = 0.01, seed = 42 }) {
  const prng = createPrng(seed);
  const targetMules = Math.max(9, Math.round(baseAccountCount * prevalence));

  const patternKeys = Object.keys(PATTERN_SPECS);
  const targetPerPattern = Math.max(1, Math.floor(targetMules / patternKeys.length));

  const transactions = [];
  const plantedMules = new Set();
  const plantedAccounts = new Map();
  const rings = [];
  const patternStats = {};

  let ringSeq = 1;
  let globalAccSeq = 1000;
  const baseTimestampMs = new Date("2025-01-10T00:00:00Z").getTime();

  // Generate canonical ACC-9xxxxxxx IDs so planted accounts are structurally indistinguishable from background
  const makeCanonicalAccId = () => {
    return `ACC-9${String(seed % 1000).padStart(3, "0")}${String(globalAccSeq++).padStart(5, "0")}`;
  };

  for (const patternKey of patternKeys) {
    const spec = PATTERN_SPECS[patternKey];
    let mulesGenerated = 0;
    let ringCount = 0;

    while (mulesGenerated < targetPerPattern) {
      const ringId = `RING-${seed}-${String(ringSeq++).padStart(4, "0")}`;
      const ringAccounts = new Set();
      const ringMuleAccounts = new Set();
      const ringTxs = [];

      // Day-level offset using PRNG (pure date-only)
      const dayOffset = Math.floor(prng() * 60) * 86400 * 1000;
      const ringBaseTime = baseTimestampMs + dayOffset;
      const baseDateStr = formatDate(ringBaseTime);

      if (patternKey === "rapid_relay") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        const dst1 = makeCanonicalAccId();
        const dst2 = makeCanonicalAccId();

        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringAccounts.add(dst1);
        ringAccounts.add(dst2);
        ringMuleAccounts.add(mule);

        // Inflow: 48,000 to mule on baseDate
        ringTxs.push({
          transactionId: `TX-${ringId}-1`,
          fromAccount: src,
          toAccount: mule,
          amount: 48000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Mumbai",
          accountName: "Business Remitter",
          isPlanted: true,
          ringId,
        });

        // Outflows: 24,000 each on same date
        ringTxs.push({
          transactionId: `TX-${ringId}-2`,
          fromAccount: mule,
          toAccount: dst1,
          amount: 24000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Mumbai",
          accountName: "Vendor Settlement 1",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-3`,
          fromAccount: mule,
          toAccount: dst2,
          amount: 24000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Mumbai",
          accountName: "Vendor Settlement 2",
          isPlanted: true,
          ringId,
        });

        mulesGenerated += 1;
      } else if (patternKey === "fan_out_dispersion") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringMuleAccounts.add(mule);

        ringTxs.push({
          transactionId: `TX-${ringId}-IN`,
          fromAccount: src,
          toAccount: mule,
          amount: 500000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Delhi",
          accountName: "Corporate Transfer",
          isPlanted: true,
          ringId,
        });

        for (let b = 1; b <= 5; b++) {
          const dst = makeCanonicalAccId();
          ringAccounts.add(dst);
          ringTxs.push({
            transactionId: `TX-${ringId}-OUT-${b}`,
            fromAccount: mule,
            toAccount: dst,
            amount: 98000,
            timestamp: baseDateStr,
            timestampValid: true,
            timestampPrecision: "date",
            location: "Delhi",
            accountName: `Disbursement Payee ${b}`,
            isPlanted: true,
            ringId,
          });
        }
        mulesGenerated += 1;
      } else if (patternKey === "fan_in_aggregation") {
        const mule = makeCanonicalAccId();
        const dst = makeCanonicalAccId();
        ringAccounts.add(mule);
        ringAccounts.add(dst);
        ringMuleAccounts.add(mule);

        for (let s = 1; s <= 4; s++) {
          const src = makeCanonicalAccId();
          ringAccounts.add(src);
          ringTxs.push({
            transactionId: `TX-${ringId}-IN-${s}`,
            fromAccount: src,
            toAccount: mule,
            amount: 45000,
            timestamp: baseDateStr,
            timestampValid: true,
            timestampPrecision: "date",
            location: "Bengaluru",
            accountName: `Smurfing Source ${s}`,
            isPlanted: true,
            ringId,
          });
        }

        ringTxs.push({
          transactionId: `TX-${ringId}-OUT`,
          fromAccount: mule,
          toAccount: dst,
          amount: 175000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Bengaluru",
          accountName: "Consolidated Destination",
          isPlanted: true,
          ringId,
        });
        mulesGenerated += 1;
      } else if (patternKey === "circular_cycle") {
        const m1 = makeCanonicalAccId();
        const m2 = makeCanonicalAccId();
        const m3 = makeCanonicalAccId();

        ringAccounts.add(m1);
        ringAccounts.add(m2);
        ringAccounts.add(m3);
        ringMuleAccounts.add(m1);
        ringMuleAccounts.add(m2);
        ringMuleAccounts.add(m3);

        ringTxs.push({
          transactionId: `TX-${ringId}-C1`,
          fromAccount: m1,
          toAccount: m2,
          amount: 150000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Hyderabad",
          accountName: "Network Node 1",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-C2`,
          fromAccount: m2,
          toAccount: m3,
          amount: 148000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Hyderabad",
          accountName: "Network Node 2",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-C3`,
          fromAccount: m3,
          toAccount: m1,
          amount: 146000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Hyderabad",
          accountName: "Network Node 3",
          isPlanted: true,
          ringId,
        });
        mulesGenerated += 3;
      } else if (patternKey === "structuring_near_limit") {
        const mule = makeCanonicalAccId();
        ringAccounts.add(mule);
        ringMuleAccounts.add(mule);

        for (let i = 1; i <= 3; i++) {
          const dst = makeCanonicalAccId();
          ringAccounts.add(dst);
          const amt = 92000 + Math.floor(prng() * 6000);
          ringTxs.push({
            transactionId: `TX-${ringId}-STR-${i}`,
            fromAccount: mule,
            toAccount: dst,
            amount: amt,
            timestamp: baseDateStr,
            timestampValid: true,
            timestampPrecision: "date",
            location: "Kolkata",
            accountName: `Sub-Threshold Payee ${i}`,
            isPlanted: true,
            ringId,
          });
        }
        mulesGenerated += 1;
      } else if (patternKey === "adversarial_sub_band_structuring") {
        const mule = makeCanonicalAccId();
        ringAccounts.add(mule);
        ringMuleAccounts.add(mule);

        for (let i = 1; i <= 3; i++) {
          const dst = makeCanonicalAccId();
          ringAccounts.add(dst);
          const amt = 82000 + Math.floor(prng() * 6000);
          ringTxs.push({
            transactionId: `TX-${ringId}-ADV-STR-${i}`,
            fromAccount: mule,
            toAccount: dst,
            amount: amt,
            timestamp: baseDateStr,
            timestampValid: true,
            timestampPrecision: "date",
            location: "Chennai",
            accountName: `Adversarial Sub-Band Payee ${i}`,
            isPlanted: true,
            ringId,
          });
        }
        mulesGenerated += 1;
      } else if (patternKey === "adversarial_delayed_relay") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        const dst1 = makeCanonicalAccId();
        const dst2 = makeCanonicalAccId();

        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringAccounts.add(dst1);
        ringAccounts.add(dst2);
        ringMuleAccounts.add(mule);

        ringTxs.push({
          transactionId: `TX-${ringId}-ADV-DEL-1`,
          fromAccount: src,
          toAccount: mule,
          amount: 50000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Pune",
          accountName: "Delayed Remitter",
          isPlanted: true,
          ringId,
        });

        // 3 days later (> 2 calendar days)
        const delayedDateStr = formatDate(ringBaseTime + 3 * 86400 * 1000);
        ringTxs.push({
          transactionId: `TX-${ringId}-ADV-DEL-2`,
          fromAccount: mule,
          toAccount: dst1,
          amount: 25000,
          timestamp: delayedDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Pune",
          accountName: "Delayed Beneficiary 1",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-ADV-DEL-3`,
          fromAccount: mule,
          toAccount: dst2,
          amount: 25000,
          timestamp: delayedDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Pune",
          accountName: "Delayed Beneficiary 2",
          isPlanted: true,
          ringId,
        });
        mulesGenerated += 1;
      } else if (patternKey === "adversarial_fee_cut_relay") {
        const src = makeCanonicalAccId();
        const mule = makeCanonicalAccId();
        const dst = makeCanonicalAccId();

        ringAccounts.add(src);
        ringAccounts.add(mule);
        ringAccounts.add(dst);
        ringMuleAccounts.add(mule);

        ringTxs.push({
          transactionId: `TX-${ringId}-ADV-CUT-1`,
          fromAccount: src,
          toAccount: mule,
          amount: 100000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Ahmedabad",
          accountName: "Fee Cut Remitter",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-ADV-CUT-2`,
          fromAccount: mule,
          toAccount: dst,
          amount: 80000, // 20% retained fee
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Ahmedabad",
          accountName: "Fee Cut Beneficiary",
          isPlanted: true,
          ringId,
        });
        mulesGenerated += 1;
      } else if (patternKey === "adversarial_linear_chain") {
        const src = makeCanonicalAccId();
        const m1 = makeCanonicalAccId();
        const m2 = makeCanonicalAccId();
        const dst = makeCanonicalAccId();

        ringAccounts.add(src);
        ringAccounts.add(m1);
        ringAccounts.add(m2);
        ringAccounts.add(dst);
        ringMuleAccounts.add(m1);
        ringMuleAccounts.add(m2);

        ringTxs.push({
          transactionId: `TX-${ringId}-ADV-LIN-1`,
          fromAccount: src,
          toAccount: m1,
          amount: 75000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Surat",
          accountName: "Chain Originator",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-ADV-LIN-2`,
          fromAccount: m1,
          toAccount: m2,
          amount: 75000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Surat",
          accountName: "Chain Conduit 1",
          isPlanted: true,
          ringId,
        });
        ringTxs.push({
          transactionId: `TX-${ringId}-ADV-LIN-3`,
          fromAccount: m2,
          toAccount: dst,
          amount: 75000,
          timestamp: baseDateStr,
          timestampValid: true,
          timestampPrecision: "date",
          location: "Surat",
          accountName: "Chain Destination",
          isPlanted: true,
          ringId,
        });
        mulesGenerated += 2;
      }

      ringCount++;
      transactions.push(...ringTxs);
      rings.push({
        ringId,
        accounts: ringAccounts,
        muleAccounts: ringMuleAccounts,
        patternType: patternKey,
        category: spec.category,
      });

      for (const acc of ringAccounts) {
        const isMule = ringMuleAccounts.has(acc);
        if (isMule) plantedMules.add(acc);
        plantedAccounts.set(acc, {
          id: acc,
          ringId,
          isPlantedMule: isMule,
          patternType: patternKey,
          category: spec.category,
        });
      }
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
