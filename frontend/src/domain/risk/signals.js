/**
 * src/domain/risk/signals.js
 *
 * Pure, independently testable signal functions.
 * Each function receives account-level aggregated data and returns
 * a structured signal object: { value, contribution, explanation }.
 *
 * Weights are imported from thresholds.js so there is a single source of truth.
 */

import {
  SIGNAL_WEIGHTS,
  NIGHT_HOUR_START,
  NIGHT_HOUR_END,
  ROUND_DIVISORS,
  STRUCTURING_LOWER,
  STRUCTURING_UPPER,
  VELOCITY_MIN_TX,
  VELOCITY_WINDOW_HRS,
  RELAY_MIN_FAN_OUT,
  RELAY_MIN_FAN_IN,
  FANOUT_MULE_MIN,
} from "./thresholds.js";
import { DEFAULT_CONFIG } from "./config.js";

/**
 * @typedef {object} SignalResult
 * @property {string}  signal       - signal identifier
 * @property {*}       observedValue
 * @property {number}  contribution - points added to score
 * @property {string}  explanation  - human-readable explanation
 */

// ─── Night activity ──────────────────────────────────────────────────────────────
/**
 * @param {number[]} hours - transaction hours (0–23)
 * @returns {SignalResult}
 */
export function nightActivitySignal(hours) {
  const isArr = Array.isArray(hours);
  const total = isArr ? hours.length : (hours?.totalTxs ?? 0);
  const nightTxs = isArr
    ? hours.filter(h => h >= NIGHT_HOUR_START && h < NIGHT_HOUR_END).length
    : (hours?.nightTxs ?? 0);

  if (total === 0 || hours?.evaluable === false) {
    return {
      signal: "nightActivity",
      observedValue: { nightTxs: 0, totalTxs: 0, ratio: 0, evaluable: false },
      contribution: 0,
      explanation: "Not evaluable on date-only data — timestamps contain calendar dates without time of day.",
    };
  }

  const ratio = nightTxs / total;
  const { max } = SIGNAL_WEIGHTS.nightActivity;

  let contribution = 0;
  if (ratio > 0.7)       contribution = max;          // 22
  else if (ratio > 0.4)  contribution = Math.round(max * 0.64);  // 14
  else if (ratio > 0.2)  contribution = Math.round(max * 0.32);  // 7

  return {
    signal: "nightActivity",
    observedValue: { nightTxs, totalTxs: total, ratio: Math.round(ratio * 100), evaluable: true },
    contribution,
    explanation: `${Math.round(ratio * 100)}% of transactions occurred between ` +
      `${String(NIGHT_HOUR_START).padStart(2,"0")}:00–${String(NIGHT_HOUR_END).padStart(2,"0")}:00.`,
  };
}

// ─── Round amounts ───────────────────────────────────────────────────────────────
/**
 * @param {number[]|object} amounts
 * @returns {SignalResult}
 */
export function roundAmountsSignal(amounts) {
  const isArr = Array.isArray(amounts);
  const roundCount = isArr
    ? amounts.filter(a => ROUND_DIVISORS.some(d => a % d === 0)).length
    : (amounts?.roundCount ?? 0);
  const total = isArr ? amounts.length : (amounts?.totalAmounts ?? 0);
  const ratio = total > 0 ? roundCount / total : 0;
  const { max } = SIGNAL_WEIGHTS.roundAmounts;

  let contribution = 0;
  if (ratio > 0.7)       contribution = max;          // 14
  else if (ratio > 0.4)  contribution = Math.round(max * 0.57); // 8

  return {
    signal: "roundAmounts",
    observedValue: { roundCount, totalAmounts: total, ratio: Math.round(ratio * 100) },
    contribution,
    explanation: total === 0
      ? "No amounts to analyze."
      : `${Math.round(ratio * 100)}% of amounts are divisible by ${ROUND_DIVISORS.join(" or ")}.`,
  };
}

// ─── Geographic anomaly ──────────────────────────────────────────────────────────
/**
 * @param {string[]} locations
 * @returns {SignalResult}
 */
export function geoAnomalySignal(locations) {
  const uniqueCount = Array.isArray(locations)
    ? new Set(locations.filter(Boolean)).size
    : (locations?.uniqueLocations ?? 0);
  const isAnomaly = uniqueCount > 2;
  const { max } = SIGNAL_WEIGHTS.geoAnomaly;

  return {
    signal: "geoAnomaly",
    observedValue: { uniqueLocations: uniqueCount },
    contribution: isAnomaly ? max : 0,
    explanation: isAnomaly
      ? `Transactions span ${uniqueCount} distinct locations — geographic inconsistency detected.`
      : `Transactions span ${uniqueCount} location(s) — within normal range.`,
  };
}

// ─── Crypto exit ─────────────────────────────────────────────────────────────────
/**
 * @param {number} cryptoExitCount - number of transfers to crypto addresses
 * @returns {SignalResult}
 */
export function cryptoExitSignal(cryptoExitCount) {
  const { max } = SIGNAL_WEIGHTS.cryptoExit;
  return {
    signal: "cryptoExit",
    observedValue: { cryptoExitCount },
    contribution: cryptoExitCount > 0 ? max : 0,
    explanation: cryptoExitCount > 0
      ? `${cryptoExitCount} transfer(s) to a crypto address detected.`
      : "No crypto exit transfers detected.",
  };
}

// ─── High velocity ───────────────────────────────────────────────────────
/**
 * @param {number}   txCount
 * @param {number[]|object} hours - transaction hours (0–23) or aggregate
 * @returns {SignalResult}
 */
export function highVelocitySignal(txCount, hours) {
  const isArr = Array.isArray(hours);
  const totalHours = isArr ? hours.length : (hours?.totalHours ?? 0);

  if (totalHours === 0 || hours?.evaluable === false) {
    return {
      signal: "highVelocity",
      observedValue: { txCount, hourWindow: null, evaluable: false },
      contribution: 0,
      explanation: "Not evaluable on date-only data — timestamps contain calendar dates without time of day.",
    };
  }

  const window = isArr
    ? (hours.length >= 2 ? Math.max(...hours) - Math.min(...hours) : Infinity)
    : (hours?.window ?? Infinity);
  const hasWindow = isArr ? hours.length >= 2 : (hours?.hasWindow ?? false);
  const isHighVelocity = txCount >= VELOCITY_MIN_TX &&
                          hasWindow &&
                          window <= VELOCITY_WINDOW_HRS;
  const { max } = SIGNAL_WEIGHTS.highVelocity;

  return {
    signal: "highVelocity",
    observedValue: { txCount, hourWindow: hasWindow ? window : null, evaluable: true },
    contribution: isHighVelocity ? max : 0,
    explanation: isHighVelocity
      ? `${txCount} transactions within a ${window}-hour window.`
      : `Transaction velocity within normal parameters.`,
  };
}

// ─── Structuring (Stage 2c: Soft Sub-Band & Hard Thresholds) ───────────────────
/**
 * @param {number[]|object} amounts
 * @param {object} [config]
 * @returns {SignalResult}
 */
export function structuringSignal(amounts, config = DEFAULT_CONFIG.structuring) {
  const isArr = Array.isArray(amounts);
  const amtList = isArr ? amounts : (amounts?.amounts || []);
  const hardLower = config?.hardLowerBound ?? STRUCTURING_LOWER;
  const softLower = config?.softLowerBound ?? 70000;
  const upper = config?.upperBound ?? STRUCTURING_UPPER;
  const minRep = config?.minRepetition ?? 2;

  const hardMatches = amtList.filter(a => a >= hardLower && a < upper);
  const softMatches = amtList.filter(a => a >= softLower && a < hardLower);
  const totalMatches = hardMatches.concat(softMatches);

  const { max } = SIGNAL_WEIGHTS.structuring;

  let contribution = 0;
  let explanation = "No structuring pattern detected.";

  if (hardMatches.length >= minRep) {
    contribution = max; // full 14 points
    const sampleAmts = hardMatches.slice(0, 3).map(a => `₹${Math.round(a).toLocaleString("en-IN")}`).join(", ");
    explanation = `${hardMatches.length} transactions between ₹${hardLower.toLocaleString("en-IN")} and ₹${(upper - 1).toLocaleString("en-IN")} (amounts: ${sampleAmts}) — potential sub-threshold splitting.`;
  } else if (totalMatches.length >= minRep && softMatches.length > 0) {
    // Soft sub-band structuring detected (e.g. ₹70k–₹89.9k)
    contribution = Math.min(max, Math.round(max * 0.75 + (totalMatches.length >= 3 ? 3 : 0)));
    const sampleAmts = totalMatches.slice(0, 3).map(a => `₹${Math.round(a).toLocaleString("en-IN")}`).join(", ");
    explanation = `${totalMatches.length} transactions in soft structuring sub-band (₹${softLower.toLocaleString("en-IN")}–₹${(upper - 1).toLocaleString("en-IN")}, amounts: ${sampleAmts}) — suspected sub-threshold evasion.`;
  }

  return {
    signal: "structuring",
    observedValue: {
      matchCount: totalMatches.length,
      hardCount: hardMatches.length,
      softCount: softMatches.length,
      range: `${softLower}–${upper - 1}`,
    },
    contribution,
    explanation,
  };
}

// ─── Mule & Relay Pattern (Stage 2d: Temporal Matching & Linear Chains) ───────
/**
 * @param {object} params
 * @param {number} params.fanOut
 * @param {number} params.fanIn
 * @param {number} params.sent
 * @param {number} params.received
 * @param {boolean} [params.hasCrypto]
 * @param {number} [params.nightRatio]
 * @param {boolean} [params.multiLocation]
 * @param {number} [params.firstInMs]
 * @param {number} [params.firstOutMs]
 * @param {number|null} [params.turnaroundMs]
 * @param {string} [params.timestampPrecision]
 * @param {object} [config]
 * @returns {SignalResult}
 */
export function mulePatternSignal({
  fanOut = 0,
  fanIn = 0,
  sent = 0,
  received = 0,
  hasCrypto = false,
  nightRatio = 0,
  multiLocation = false,
  firstInMs = 0,
  firstOutMs = 0,
  turnaroundMs = null,
  timestampPrecision = "date",
} = {}, config = DEFAULT_CONFIG.relay) {
  const { max } = SIGNAL_WEIGHTS.mulePattern;
  const minFanOut = config?.minFanOut ?? RELAY_MIN_FAN_OUT;
  const minFanIn = config?.minFanIn ?? RELAY_MIN_FAN_IN;
  const feeTol = config?.feeRetentionTolerance ?? 0.35;
  const winHours = config?.windowHours ?? 24;
  const winDays = config?.windowDays ?? 3;

  let isTemporalRelay = false;
  let temporalExplanation = "";

  // 1. Temporal credit-to-debit matching
  const hasTiming = (firstInMs > 0 && firstOutMs > 0) || (turnaroundMs !== null && turnaroundMs !== undefined);
  if (hasTiming && sent > 0 && received > 0 && fanIn >= 1 && fanOut >= 1) {
    const diffMs = turnaroundMs !== null && turnaroundMs !== undefined ? turnaroundMs : (firstOutMs - firstInMs);
    if (diffMs >= 0) {
      const isDateOnly = timestampPrecision === "date";
      const diffDays = diffMs / 86400000;
      const diffHours = diffMs / 3600000;
      const withinWindow = isDateOnly ? diffDays <= winDays : diffHours <= winHours;

      // Fee retention: outflow matches inflow within fee tolerance (up to 35% retained)
      const feeCut = received > sent ? (received - sent) / received : 0;
      const amountMatched = feeCut <= feeTol || (sent >= received * (1 - feeTol));

      if (withinWindow && amountMatched) {
        isTemporalRelay = true;
        const windowDesc = isDateOnly
          ? `${Math.max(0, Math.round(diffDays))} calendar day(s) (window evaluated in days on date-only timestamps)`
          : `${diffHours.toFixed(1)} hours (window evaluated in hours on datetime timestamps)`;
        const feeDesc = feeCut > 0 ? `${(feeCut * 100).toFixed(1)}% fee retention` : "full pass-through";
        temporalExplanation = `Temporal relay conduit: received ₹${Math.round(received).toLocaleString("en-IN")} and disbursed ₹${Math.round(sent).toLocaleString("en-IN")} within ${windowDesc}, with ${feeDesc}.`;
      }
    }
  }

  // 2. Structural topologies (classic fan-in/fan-out and fan-out dispersion)
  const isRelayMule = fanOut >= minFanOut && fanIn >= minFanIn && sent > 0 && received > 0;
  const isFanOutMule = fanOut >= (config?.fanoutMuleMin ?? FANOUT_MULE_MIN) && sent > 0 && (hasCrypto || nightRatio > 0.3 || multiLocation);
  const isMule = isTemporalRelay || isRelayMule || isFanOutMule;

  let explanation = "No mule relay pattern detected.";
  if (isMule) {
    if (isTemporalRelay) {
      explanation = temporalExplanation;
    } else if (isRelayMule) {
      explanation = `Relay mule pattern: receives from ${fanIn} source(s) and forwards to ${fanOut} destination(s).`;
    } else {
      explanation = `Fan-out mule pattern: ${fanOut} destinations with suspicious co-signals.`;
    }
  }

  return {
    signal: "mulePattern",
    observedValue: {
      fanOut,
      fanIn,
      isRelayMule,
      isFanOutMule,
      isTemporalRelay,
      turnaroundMs,
      timestampPrecision,
    },
    contribution: isMule ? max : 0,
    explanation,
  };
}

// ─── Cycle Participation (Stage 2e) ──────────────────────────────────────────
/**
 * @param {number} [cycleCount=0]
 * @param {Array<string[]>} [cyclePaths=[]]
 * @param {object} [config]
 * @returns {SignalResult}
 */
export function cycleParticipationSignal(cycleCount = 0, cyclePaths = [], config = DEFAULT_CONFIG.cycles) {
  const count = typeof cycleCount === "number" ? cycleCount : (cyclePaths.length || 0);
  const maxWeight = config?.weight ?? 14;
  const hasCycle = count > 0;

  let explanation = "No circular layering cycles detected.";
  if (hasCycle) {
    const sample = cyclePaths[0];
    const sampleStr = Array.isArray(sample) ? sample.join(" ➔ ") : "A ➔ B ➔ … ➔ A";
    explanation = `Topological layering cycle detected: account participates in ${count} closed fund cycle(s) (e.g. ${sampleStr}).`;
  }

  return {
    signal: "cycleParticipation",
    observedValue: { cycleCount: count, cyclePaths: cyclePaths.slice(0, 3) },
    contribution: hasCycle ? maxWeight : 0,
    explanation,
  };
}

// ─── Fan-out ─────────────────────────────────────────────────────────────────────
/**
 * @param {number} fanOut
 * @returns {SignalResult}
 */
export function fanOutSignal(fanOut) {
  const { max } = SIGNAL_WEIGHTS.fanOut;
  let contribution = 0;
  if (fanOut >= 5)       contribution = max;          // 14
  else if (fanOut >= 3)  contribution = Math.round(max * 0.57); // 8
  else if (fanOut >= 2)  contribution = Math.round(max * 0.29); // 4

  return {
    signal: "fanOut",
    observedValue: { fanOut },
    contribution,
    explanation: `Sends to ${fanOut} unique destination account(s).`,
  };
}

// ─── Fan-in ──────────────────────────────────────────────────────────────────────
/**
 * @param {number} fanIn
 * @returns {SignalResult}
 */
export function fanInSignal(fanIn) {
  const { max } = SIGNAL_WEIGHTS.fanIn;
  let contribution = 0;
  if (fanIn >= 3)       contribution = max;          // 8
  else if (fanIn >= 2)  contribution = Math.round(max * 0.5); // 4

  return {
    signal: "fanIn",
    observedValue: { fanIn },
    contribution,
    explanation: `Receives from ${fanIn} unique source account(s).`,
  };
}

// ─── Volume share ────────────────────────────────────────────────────────────────
/**
 * @param {number} volumeShare - fraction of total dataset volume (0–1)
 * @returns {SignalResult}
 */
export function volumeShareSignal(volumeShare) {
  const { max } = SIGNAL_WEIGHTS.volumeShare;
  const contribution = Math.min(Math.round(volumeShare * 60), max);

  return {
    signal: "volumeShare",
    observedValue: { percent: Math.round(volumeShare * 100) },
    contribution,
    explanation: `Account represents ${Math.round(volumeShare * 100)}% of total dataset volume.`,
  };
}

// ─── Transaction count ───────────────────────────────────────────────────────────
/**
 * @param {number} txCount
 * @returns {SignalResult}
 */
export function txCountSignal(txCount) {
  const { max } = SIGNAL_WEIGHTS.txCount;
  let contribution = 0;
  if (txCount >= 5)      contribution = max;          // 8
  else if (txCount >= 3) contribution = Math.round(max * 0.5); // 4
  else if (txCount >= 2) contribution = Math.round(max * 0.25); // 2

  return {
    signal: "txCount",
    observedValue: { txCount },
    contribution,
    explanation: `${txCount} total transaction(s) involving this account.`,
  };
}

