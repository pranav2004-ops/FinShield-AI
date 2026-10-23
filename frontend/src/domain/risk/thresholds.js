/**
 * src/domain/risk/thresholds.js
 *
 * Single source of truth for risk-band boundaries and signal weights.
 * All values are intentionally explicit so they can be tested and
 * adjusted without hunting through analyzeTransactions().
 *
 * NOTE: These thresholds are heuristic starting points, NOT regulatory
 * standards. They must not be presented as legal determinations.
 */

// ─── Risk band boundaries (score 0–100) ────────────────────────────────────────
// Levels: safe < 10 | low < 25 | medium < 45 | high ≤ 85 | critical > 85
export const RISK_BANDS = [
  { level: "critical", min: 86, max: 100 },
  { level: "high",     min: 45, max: 85  },
  { level: "medium",   min: 25, max: 44  },
  { level: "low",      min: 10, max: 24  },
  { level: "safe",     min: 0,  max: 9   },
];

/**
 * Derive the risk level label from a numeric score.
 * @param {number} score – clamped 0–100
 * @returns {"critical"|"high"|"medium"|"low"|"safe"}
 */
export function scoreToLevel(score) {
  for (const band of RISK_BANDS) {
    if (score >= band.min && score <= band.max) return band.level;
  }
  return "safe";
}

// ─── Signal weights ─────────────────────────────────────────────────────────────
// Each entry defines the maximum contribution a signal can add to the score.
// Using tiered scoring within each signal keeps the system explainable.
export const SIGNAL_WEIGHTS = {
  // Behavioural
  nightActivity:  { max: 22, description: "Proportion of transactions between 00:00–05:59" },
  roundAmounts:   { max: 14, description: "Proportion of amounts divisible by 1000 or 5000 (structuring indicator)" },
  geoAnomaly:     { max: 16, description: "Transactions span more than 2 distinct locations" },
  cryptoExit:     { max: 22, description: "Any transfer to a crypto address" },
  highVelocity:   { max: 16, description: "≥3 transactions within a 6-hour window" },
  structuring:    { max: 14, description: "≥2 transactions in the 90k–100k range (sub-threshold splitting)" },
  mulePattern:    { max: 14, description: "Relay (recv+send) or high-fan-out with suspicious co-signals" },

  // Network
  fanOut:         { max: 14, description: "Number of unique destination accounts" },
  fanIn:          { max:  8, description: "Number of unique source accounts" },

  // Volume
  volumeShare:    { max: 16, description: "Account's share of total transaction volume" },

  // Activity count
  txCount:        { max:  8, description: "Total transaction count" },

  // Per-account magnitude bonuses (prevent identical scores for different magnitudes)
  sentBonus:      { max: 12, description: "Absolute sent amount bonus" },
  receivedBonus:  { max:  9, description: "Absolute received amount bonus" },
  txBonus:        { max: 10, description: "Transaction count bonus" },
  fanOutBonus:    { max: 12, description: "Fan-out magnitude bonus" },
  fanInBonus:     { max:  8, description: "Fan-in magnitude bonus" },
  idSeed:         { max: 0, description: "Deprecated synthetic jitter (set to 0 to prevent arbitrary score variation)" },
};

// ─── Structuring detection thresholds ──────────────────────────────────────────
export const STRUCTURING_LOWER = 90000;  // inclusive
export const STRUCTURING_UPPER = 100000; // exclusive

// ─── Night activity window (local hours, 24h) ──────────────────────────────────
export const NIGHT_HOUR_START = 0;  // inclusive
export const NIGHT_HOUR_END   = 6;  // exclusive (00:00–05:59)

// ─── Velocity detection ─────────────────────────────────────────────────────────
export const VELOCITY_MIN_TX      = 3;  // minimum transactions
export const VELOCITY_WINDOW_HRS  = 6;  // all within N hours

// ─── Round amount detection ──────────────────────────────────────────────────────
export const ROUND_DIVISORS = [1000, 5000];

// ─── Mule pattern thresholds ────────────────────────────────────────────────────
export const RELAY_MIN_FAN_OUT = 2;
export const RELAY_MIN_FAN_IN  = 1;
export const FANOUT_MULE_MIN   = 3;

