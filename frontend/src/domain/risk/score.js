/**
 * src/domain/risk/score.js
 *
 * Combines all signal contributions into a final 0–100 risk score.
 * This is the only place where signal points are summed — keeping it
 * here makes the math auditable and testable.
 *
 * The per-account magnitude bonuses are also applied here to ensure
 * that accounts with the same flag-set but different transaction
 * magnitudes receive distinct (non-tied) scores.
 */

import { DEFAULT_CONFIG } from "./config.js";
import { SIGNAL_WEIGHTS, scoreToLevel } from "./thresholds.js";
import {
  nightActivitySignal,
  roundAmountsSignal,
  geoAnomalySignal,
  cryptoExitSignal,
  highVelocitySignal,
  structuringSignal,
  mulePatternSignal,
  fanOutSignal,
  fanInSignal,
  volumeShareSignal,
  txCountSignal,
  cycleParticipationSignal,
} from "./signals.js";

/**
 * Compute the risk score and explainable signal list for a single account.
 *
 * @param {AccountAggregate} acc
 * @param {number} totalDatasetVolume - sum of all sent+received across the dataset
 * @param {object} [config=DEFAULT_CONFIG] - centralized risk scoring configuration
 * @returns {ScoredAccount}
 *
 * @typedef {object} AccountAggregate
 * @property {string}   id
 * @property {number}   sent
 * @property {number}   received
 * @property {number}   txCount
 * @property {number[]} amounts
 * @property {number[]} hours
 * @property {string[]} locations
 * @property {number}   cryptoExits
 * @property {number}   fanOut        - unique destinations
 * @property {number}   fanIn         - unique sources
 * @property {number}   [firstInMs]
 * @property {number}   [firstOutMs]
 * @property {number}   [turnaroundMs]
 * @property {string}   [timestampPrecision]
 * @property {number}   [cycleCount]
 * @property {Array}    [cycles]
 *
 * @typedef {object} ScoredAccount
 * @property {string}   id
 * @property {number}   riskScore   - 0–100
 * @property {string}   riskLevel   - critical|high|medium|low|safe
 * @property {string[]} flags       - short display labels
 * @property {SignalResult[]} signals  - full explainable breakdown
 */
export function scoreAccount(acc, totalDatasetVolume, config = DEFAULT_CONFIG) {
  const cfg = config || DEFAULT_CONFIG;
  const weights = cfg.weights || SIGNAL_WEIGHTS;

  const volume = totalDatasetVolume > 0 ? totalDatasetVolume : 1;
  const volumeShare = (acc.sent + acc.received) / volume;

  const nightRatio = acc.nightRatio !== undefined
    ? acc.nightRatio
    : (Array.isArray(acc.hours) && acc.hours.length > 0
      ? acc.hours.filter(h => h >= 0 && h < 6).length / acc.hours.length
      : 0);
  const multiLocation = Array.isArray(acc.locations)
    ? new Set(acc.locations.filter(Boolean)).size > 2
    : Boolean(acc.locations?.uniqueLocations > 2);

  const cycleCount = acc.cycleCount !== undefined
    ? acc.cycleCount
    : (Array.isArray(acc.cycles) ? acc.cycles.length : (acc.inCycle ? 1 : 0));
  const cyclePaths = Array.isArray(acc.cycles) ? acc.cycles : [];

  // ── Compute each signal ──────────────────────────────────────────────────────
  const signalResults = [
    nightActivitySignal(acc.hours),
    roundAmountsSignal(acc.amounts),
    geoAnomalySignal(acc.locations),
    cryptoExitSignal(acc.cryptoExits),
    highVelocitySignal(acc.txCount, acc.hours),
    structuringSignal(acc.amounts, cfg.structuring),
    mulePatternSignal({
      fanOut: acc.fanOut,
      fanIn: acc.fanIn,
      sent: acc.sent,
      received: acc.received,
      hasCrypto: acc.cryptoExits > 0,
      nightRatio,
      multiLocation,
      firstInMs: acc.firstInMs,
      firstOutMs: acc.firstOutMs,
      turnaroundMs: acc.turnaroundMs,
      timestampPrecision: acc.timestampPrecision,
    }, cfg.relay),
    fanOutSignal(acc.fanOut),
    fanInSignal(acc.fanIn),
    volumeShareSignal(volumeShare),
    txCountSignal(acc.txCount),
    cycleParticipationSignal(cycleCount, cyclePaths, cfg.cycles),
  ];

  // ── Sum signal contributions ─────────────────────────────────────────────────
  let score = signalResults.reduce((sum, s) => sum + s.contribution, 0);

  // ── Per-account magnitude bonuses (scale with observable transaction volume)
  const sentBonusLimit   = weights.sentBonus?.max ?? 12;
  const recvBonusLimit   = weights.receivedBonus?.max ?? 9;
  const txBonusLimit     = weights.txBonus?.max ?? 10;
  const fanOutBonusLimit = weights.fanOutBonus?.max ?? 12;
  const fanInBonusLimit  = weights.fanInBonus?.max ?? 8;

  const sentBonus   = Math.min(Math.round(acc.sent     / 40000 * 7), sentBonusLimit);
  const recvBonus   = Math.min(Math.round(acc.received / 40000 * 5), recvBonusLimit);
  const txBonus     = Math.min(acc.txCount * 1.5,  txBonusLimit);
  const fanOutBonus = Math.min(acc.fanOut  * 2.5,  fanOutBonusLimit);
  const fanInBonus  = Math.min(acc.fanIn   * 2,    fanInBonusLimit);

  score += sentBonus + recvBonus + txBonus + fanOutBonus + fanInBonus;

  // ── Clamp to 0–100 ──────────────────────────────────────────────────────────
  score = Math.max(0, Math.min(100, Math.round(score)));

  const level = scoreToLevel(score, cfg.riskBands);

  // ── Derive display flags from signals that fired ─────────────────────────────
  const flags = [];
  signalResults.forEach(s => {
    if (s.contribution > 0) {
      const LABELS = {
        nightActivity:      "Night Activity",
        roundAmounts:       "Round Amounts",
        geoAnomaly:         "Geo Anomaly",
        cryptoExit:         "Crypto Exit",
        highVelocity:       "High Velocity",
        structuring:        "Structuring",
        mulePattern:        "Mule Pattern",
        fanOut:             "Fan-Out",
        fanIn:              "Fan-In",
        volumeShare:        "High Volume",
        txCount:            "High Activity",
        cycleParticipation: "Cycle Layering",
      };
      if (LABELS[s.signal]) flags.push(LABELS[s.signal]);
    }
  });

  return { id: acc.id, riskScore: score, riskLevel: level, flags, signals: signalResults };
}
