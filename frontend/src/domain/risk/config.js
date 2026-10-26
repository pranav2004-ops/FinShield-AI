/**
 * frontend/src/domain/risk/config.js
 *
 * Centralized Configuration Module for AML Risk Scoring.
 *
 * Consolidates all weights, cutoffs, windows, and thresholds across the
 * platform into a single declarative, configurable contract.
 */

export const DEFAULT_CONFIG = {
  // ── Risk Band Cutoffs (0–100) ────────────────────────────────────────────────
  riskBands: [
    { level: "critical", min: 86, max: 100 },
    { level: "high",     min: 45, max: 85  },
    { level: "medium",   min: 25, max: 44  },
    { level: "low",      min: 10, max: 24  },
    { level: "safe",     min: 0,  max: 9   },
  ],

  // ── Signal Maximum Weights ───────────────────────────────────────────────────
  weights: {
    nightActivity:      { max: 22, description: "Proportion of transactions between 00:00–05:59" },
    roundAmounts:       { max: 14, description: "Proportion of amounts divisible by 1000 or 5000 (structuring indicator)" },
    geoAnomaly:         { max: 16, description: "Transactions span more than 2 distinct locations" },
    cryptoExit:         { max: 22, description: "Any transfer to a crypto address" },
    highVelocity:       { max: 16, description: "≥3 transactions within a 6-hour window" },
    structuring:        { max: 14, description: "Clustering of transactions below reporting threshold" },
    mulePattern:        { max: 14, description: "Relay (recv+send) or high-fan-out with suspicious co-signals" },
    fanOut:             { max: 14, description: "Number of unique destination accounts" },
    fanIn:              { max:  8, description: "Number of unique source accounts" },
    volumeShare:        { max: 16, description: "Account's share of total transaction volume" },
    txCount:            { max:  8, description: "Total transaction count" },
    cycleParticipation: { max: 14, description: "Direct topological participation in closed layering cycles" },

    // Per-account magnitude bonuses
    sentBonus:          { max: 12, description: "Absolute sent amount bonus" },
    receivedBonus:      { max:  9, description: "Absolute received amount bonus" },
    txBonus:            { max: 10, description: "Transaction count bonus" },
    fanOutBonus:        { max: 12, description: "Fan-out magnitude bonus" },
    fanInBonus:         { max:  8, description: "Fan-in magnitude bonus" },
    idSeed:             { max: 0,  description: "Deterministic 0 jitter" },
  },

  // ── Structuring Signal Parameters ────────────────────────────────────────────
  structuring: {
    reportingLimit: 100000,
    upperBound:     100000, // exclusive
    hardLowerBound: 90000,  // traditional hard boundary
    softLowerBound: 70000,  // soft sub-band boundary (Stage 2c)
    minRepetition:  2,
  },

  // ── Night Activity Window (Local 24h Hours) ──────────────────────────────────
  nightActivity: {
    startHour: 0,
    endHour:   6,
  },

  // ── High Velocity Window ─────────────────────────────────────────────────────
  velocity: {
    minTx:      3,
    windowHrs:  6,
  },

  // ── Round Amount Detection ───────────────────────────────────────────────────
  roundAmounts: {
    divisors: [1000, 5000],
  },

  // ── Mule & Relay Turnaround Matching ─────────────────────────────────────────
  relay: {
    minFanOut:          2,
    minFanIn:           1,
    fanoutMuleMin:      3,
    windowHours:        24,   // For datetime precision data
    windowDays:         3,    // For calendar date-only data (e.g. 1-3 days)
    feeRetentionTolerance: 0.35, // Tolerates up to 35% fee retention
  },

  // ── Topological Cycle Detection (Stage 2h SCC Guard) ────────────────────────
  cycles: {
    maxCycleLength: 5,
    minCycleLength: 3,              // Excludes bilateral 2-cycles (A <-> B refunds/corrections) from layering
    maxSccSize: 50,                 // Suppresses false alarms from large commercial clearing hubs (>50 nodes)
    requireConsistentAmounts: true, // Prefer time-ordered cycles with consistent pass-through amounts
    weight: 14,
  },
};

/**
 * Creates a merged config with user overrides.
 * @param {object} [overrides={}]
 * @returns {object}
 */
export function createConfig(overrides = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...overrides,
    weights: {
      ...DEFAULT_CONFIG.weights,
      ...(overrides.weights || {}),
    },
    structuring: {
      ...DEFAULT_CONFIG.structuring,
      ...(overrides.structuring || {}),
    },
    nightActivity: {
      ...DEFAULT_CONFIG.nightActivity,
      ...(overrides.nightActivity || {}),
    },
    velocity: {
      ...DEFAULT_CONFIG.velocity,
      ...(overrides.velocity || {}),
    },
    roundAmounts: {
      ...DEFAULT_CONFIG.roundAmounts,
      ...(overrides.roundAmounts || {}),
    },
    relay: {
      ...DEFAULT_CONFIG.relay,
      ...(overrides.relay || {}),
    },
    cycles: {
      ...DEFAULT_CONFIG.cycles,
      ...(overrides.cycles || {}),
    },
  };
}
