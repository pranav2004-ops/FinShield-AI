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
  const nightTxs = hours.filter(h => h >= NIGHT_HOUR_START && h < NIGHT_HOUR_END).length;
  const ratio = hours.length > 0 ? nightTxs / hours.length : 0;
  const { max } = SIGNAL_WEIGHTS.nightActivity;

  let contribution = 0;
  if (ratio > 0.7)       contribution = max;          // 22
  else if (ratio > 0.4)  contribution = Math.round(max * 0.64);  // 14
  else if (ratio > 0.2)  contribution = Math.round(max * 0.32);  // 7

  return {
    signal: "nightActivity",
    observedValue: { nightTxs, totalTxs: hours.length, ratio: Math.round(ratio * 100) },
    contribution,
    explanation: hours.length === 0
      ? "No timestamp data — night activity signal unavailable."
      : `${Math.round(ratio * 100)}% of transactions occurred between ` +
        `${String(NIGHT_HOUR_START).padStart(2,"0")}:00–${String(NIGHT_HOUR_END).padStart(2,"0")}:00.`,
  };
}

// ─── Round amounts ───────────────────────────────────────────────────────────────
/**
 * @param {number[]} amounts
 * @returns {SignalResult}
 */
export function roundAmountsSignal(amounts) {
  const roundCount = amounts.filter(a =>
    ROUND_DIVISORS.some(d => a % d === 0)
  ).length;
  const ratio = amounts.length > 0 ? roundCount / amounts.length : 0;
  const { max } = SIGNAL_WEIGHTS.roundAmounts;

  let contribution = 0;
  if (ratio > 0.7)       contribution = max;          // 14
  else if (ratio > 0.4)  contribution = Math.round(max * 0.57); // 8

  return {
    signal: "roundAmounts",
    observedValue: { roundCount, totalAmounts: amounts.length, ratio: Math.round(ratio * 100) },
    contribution,
    explanation: amounts.length === 0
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
  const uniqueCount = new Set(locations.filter(Boolean)).size;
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

// ─── High velocity ───────────────────────────────────────────────────────────────
/**
 * @param {number}   txCount
 * @param {number[]} hours - transaction hours (0–23)
 * @returns {SignalResult}
 */
export function highVelocitySignal(txCount, hours) {
  const window = hours.length >= 2
    ? Math.max(...hours) - Math.min(...hours)
    : Infinity;
  const isHighVelocity = txCount >= VELOCITY_MIN_TX &&
                          hours.length >= 2 &&
                          window <= VELOCITY_WINDOW_HRS;
  const { max } = SIGNAL_WEIGHTS.highVelocity;

  return {
    signal: "highVelocity",
    observedValue: { txCount, hourWindow: hours.length >= 2 ? window : null },
    contribution: isHighVelocity ? max : 0,
    explanation: isHighVelocity
      ? `${txCount} transactions within a ${window}-hour window.`
      : `Transaction velocity within normal parameters.`,
  };
}

// ─── Structuring ─────────────────────────────────────────────────────────────────
/**
 * @param {number[]} amounts
 * @returns {SignalResult}
 */
export function structuringSignal(amounts) {
  const matchCount = amounts.filter(a => a >= STRUCTURING_LOWER && a < STRUCTURING_UPPER).length;
  const isStructuring = matchCount >= 2;
  const { max } = SIGNAL_WEIGHTS.structuring;

  return {
    signal: "structuring",
    observedValue: { matchCount, range: `${STRUCTURING_LOWER}–${STRUCTURING_UPPER - 1}` },
    contribution: isStructuring ? max : 0,
    explanation: isStructuring
      ? `${matchCount} transactions between ₹${STRUCTURING_LOWER.toLocaleString()} and ₹${(STRUCTURING_UPPER - 1).toLocaleString()} — potential sub-threshold splitting.`
      : "No structuring pattern detected.",
  };
}

// ─── Mule pattern ────────────────────────────────────────────────────────────────
/**
 * @param {{ fanOut: number, fanIn: number, sent: number, received: number, hasCrypto: boolean, nightRatio: number, multiLocation: boolean }} params
 * @returns {SignalResult}
 */
export function mulePatternSignal({ fanOut, fanIn, sent, received, hasCrypto, nightRatio, multiLocation }) {
  const isRelayMule  = fanOut >= RELAY_MIN_FAN_OUT && fanIn >= RELAY_MIN_FAN_IN && sent > 0 && received > 0;
  const isFanOutMule = fanOut >= FANOUT_MULE_MIN   && sent > 0 && (hasCrypto || nightRatio > 0.3 || multiLocation);
  const isMule = isRelayMule || isFanOutMule;
  const { max } = SIGNAL_WEIGHTS.mulePattern;

  return {
    signal: "mulePattern",
    observedValue: { fanOut, fanIn, isRelayMule, isFanOutMule },
    contribution: isMule ? max : 0,
    explanation: isMule
      ? isRelayMule
        ? `Relay mule pattern: receives from ${fanIn} source(s) and forwards to ${fanOut} destination(s).`
        : `Fan-out mule pattern: ${fanOut} destinations with suspicious co-signals.`
      : "No mule relay pattern detected.",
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

