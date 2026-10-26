/**
 * src/domain/risk/thresholds.js
 *
 * Single source of truth for risk-band boundaries and signal weights.
 * Values are wired to the centralized DEFAULT_CONFIG for unified configuration.
 */

import { DEFAULT_CONFIG } from "./config.js";

// ─── Risk band boundaries (score 0–100) ────────────────────────────────────────
export const RISK_BANDS = DEFAULT_CONFIG.riskBands;

/**
 * Derive the risk level label from a numeric score.
 * @param {number} score – clamped 0–100
 * @returns {"critical"|"high"|"medium"|"low"|"safe"}
 */
export function scoreToLevel(score, bands = RISK_BANDS) {
  const activeBands = bands || RISK_BANDS;
  for (const band of activeBands) {
    if (score >= band.min && score <= band.max) return band.level;
  }
  return "safe";
}

// ─── Signal weights ─────────────────────────────────────────────────────────────
export const SIGNAL_WEIGHTS = DEFAULT_CONFIG.weights;

// ─── Structuring detection thresholds ──────────────────────────────────────────
export const STRUCTURING_LOWER = DEFAULT_CONFIG.structuring.hardLowerBound;  // 90000
export const STRUCTURING_UPPER = DEFAULT_CONFIG.structuring.upperBound;      // 100000

// ─── Night activity window (local hours, 24h) ──────────────────────────────────
export const NIGHT_HOUR_START = DEFAULT_CONFIG.nightActivity.startHour;      // 0
export const NIGHT_HOUR_END   = DEFAULT_CONFIG.nightActivity.endHour;        // 6

// ─── Velocity detection ─────────────────────────────────────────────────────────
export const VELOCITY_MIN_TX      = DEFAULT_CONFIG.velocity.minTx;           // 3
export const VELOCITY_WINDOW_HRS  = DEFAULT_CONFIG.velocity.windowHrs;       // 6

// ─── Round amount detection ──────────────────────────────────────────────────────
export const ROUND_DIVISORS = DEFAULT_CONFIG.roundAmounts.divisors;

// ─── Mule pattern thresholds ────────────────────────────────────────────────────
export const RELAY_MIN_FAN_OUT = DEFAULT_CONFIG.relay.minFanOut;             // 2
export const RELAY_MIN_FAN_IN  = DEFAULT_CONFIG.relay.minFanIn;              // 1
export const FANOUT_MULE_MIN   = DEFAULT_CONFIG.relay.fanoutMuleMin;          // 3
