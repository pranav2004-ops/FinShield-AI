# FinShield-AI — Forensic Scoring Evaluation Report (Phase 1 Baseline)

**Evaluation Date**: 2026-10-25T05:32:32.094Z
**Dataset**: `merged_hackathon_dataset.csv` (4,05,204 transactions, 6,28,013 accounts)
**Evaluation Mode**: Multi-Prevalence Account Split (70% tuning / 30% held-out test)
**Random Seeds Tested**: `[42, 101, 777, 2024, 9999]` (5 seeds)
**Decision Cutoff Threshold**: Risk Score $\ge 60$

---

## 1. Executive Summary & Mandatory Disclaimers

> [!IMPORTANT]
> **CIRCULARITY NOTICE**: Recall on synthetic planted patterns that mirror the engine's internal rule definitions is partly **by construction**. These standard patterns demonstrate that the engine fires as specified, but do not prove performance on novel real-world evasion strategies. The **Adversarial Test Cases** in Section 3 provide the true stress test for threshold brittleness.

> [!NOTE]
> **PRECISION DEFINITION**: All precision figures below are strictly labeled as **`Precision against an assumed-clean background`**. The real-world hackathon transaction dataset is unlabelled and may contain genuine undetected money mules. Background accounts that trigger risk signals are not confirmed errors.

---

## 2. Detection Performance across Prevalence Levels

Evaluated on the **held-out test set (30%)** across 5 fixed seeds. Values reported as **Mean [Min, Max]**:

| Planted Prevalence (% Accounts) | Held-Out Planted Mules (Mean) | Precision against Assumed-Clean Background | Planted-Pattern Recall | F1 Score | False Positive Rate (FPR) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **0.1%** | 178 | 98.5% [96.3%, 100.0%] | 44.2% [39.9%, 50.3%] | 60.9% [56.4%, 66.4%] | 0.0006% [0.0000%, 0.0016%] |
| **1.0%** | 1896 | 99.9% [99.6%, 100.0%] | 43.6% [42.6%, 44.9%] | 60.7% [59.8%, 61.9%] | 0.0006% [0.0000%, 0.0015%] |
| **5.0%** | 9415 | 100.0% [99.9%, 100.0%] | 44.4% [43.8%, 44.7%] | 61.5% [60.9%, 61.8%] | 0.0006% [0.0000%, 0.0014%] |

---

## 3. Standard Typologies vs Adversarial Blindspots

Breakdown of detection recall by pattern category and variant (at 1.0% prevalence, threshold 60):

| Pattern Variant | Category | Typology Description | Recall (Mean) | Range [Min, Max] | Vulnerability / Failure Mode |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **rapid_relay** | `standard` | Rapid Relay (Inflow -> 2 Outflows within 6h, ±5% amount) | **100.0%** | [100.0%, 100.0%] | Standard relay matches fan-out >= 2 and fan-in >= 1. |
| **fan_out_dispersion** | `standard` | Fan-Out Dispersion (1 -> 5 Beneficiaries) | **100.0%** | [100.0%, 100.0%] | High fan-out and structuring triggers maximum score. |
| **fan_in_aggregation** | `standard` | Fan-In Smurfing (4 Remitters -> 1 Aggregator) | **100.0%** | [100.0%, 100.0%] | Fan-in signal + volume bonuses reliably detect. |
| **circular_cycle** | `standard` | Circular Layering Cycle (A -> B -> C -> A) | **0.0%** | [0.0%, 0.0%] | Cycle logic runs in paths.js; account score reaches 46 (sub-threshold). |
| **structuring_near_limit** | `standard` | Structuring Near Threshold (3 tx in ₹90k–₹99.5k) | **0.0%** | [0.0%, 0.0%] | Amounts in [₹90k, ₹100k) trigger structuring signal. |
| **adversarial_sub_band_structuring** | `adversarial` | Sub-Band Structuring (3 tx in ₹82k–₹88k, below ₹90k cutoff) | **0.0%** | [0.0%, 0.0%] | Transfers in ₹82k–₹88k evade hard ₹90k structuring boundary. |
| **adversarial_delayed_relay** | `adversarial` | Delayed Relay (48-hour delay, exceeding 24h rapid window) | **100.0%** | [100.0%, 100.0%] | Delays > 24h evade velocity window in UI turnaround analysis. |
| **adversarial_fee_cut_relay** | `adversarial` | Fee-Cut Relay (20% fee retention, exceeding 5% similarity) | **0.0%** | [0.0%, 0.0%] | 20% fee retention evades tight amount similarity filters. |
| **adversarial_linear_chain** | `adversarial` | Linear Multi-Hop Chain (A -> B -> C -> D, fan-in=1, fan-out=1) | **0.0%** | [0.0%, 0.0%] | 1-in / 1-out linear chains evade fanOut >= 2 relay threshold. |

- **Standard Patterns Combined Recall**: **59.0%**
- **Adversarial Patterns Combined Recall**: **24.6%**

---

## 4. Precision-Recall Curve across Score Thresholds

Performance on the held-out set at 1.0% prevalence across score thresholds (Mean across 5 seeds):

| Threshold Cutoff | Precision against Assumed-Clean Background | Recall | F1 Score | False Positive Rate (FPR) |
| :--- | :--- | :--- | :--- | :--- |
| **Score $\ge 30$** | 70.7% | 100.0% | 82.8% | 0.4053% |
| **Score $\ge 40$** | 99.6% | 89.1% | 94.1% | 0.0034% |
| **Score $\ge 50$** | 99.9% | 54.8% | 70.8% | 0.0006% |
| **Score $\ge 60$** | 99.9% | 43.6% | 60.7% | 0.0006% |
| **Score $\ge 70$** | 99.4% | 11.0% | 19.8% | 0.0006% |
| **Score $\ge 80$** | 99.4% | 11.0% | 19.8% | 0.0006% |

---

## 5. Signal Coverage & Dataset Column Audit

Empirical analysis of which of the 10 risk signals can actually fire on this dataset:

| Signal | Supported by Dataset Columns? | Observed Status on Dataset | Audit Rationale |
| :--- | :--- | :--- | :--- |
| **Rapid Relay / Mule** | Yes | **FIRING** | Inflows, outflows, fan-in, and fan-out are calculated from counterparty pairs. |
| **Structuring** | Yes | **FIRING** | 693 transactions exist in the ₹90,000–₹100,000 sub-threshold window. |
| **Fan-Out Dispersion** | Yes | **FIRING** | Multiple unique beneficiary destinations recorded per remitter. |
| **Fan-In Smurfing** | Yes | **FIRING** | Multiple unique remitters targeting single aggregators. |
| **Round Amounts** | Yes | **FIRING** | Evaluates transfers divisible by ₹1,000 or ₹5,000. |
| **Volume Share** | Yes | **FIRING** | Evaluates an account's share of total network turnover. |
| **Transaction Count** | Yes | **FIRING** | Total observable interactions per account. |
| **Crypto Exit** | No | **CANNOT FIRE** | Evaluator checks `toAccount.startsWith('CRYPTO')`. 0 accounts in dataset match. |
| **Geographic Anomaly** | No | **CANNOT FIRE** | Dataset has no `City`, `State`, or `Location` column; defaults to `'Unknown'`. Anomaly requires $>2$ locations. |
| **Night Activity / Velocity** | Partially (Artifact) | **TIMEZONE ARTIFACT** | Timestamps are pure dates without hour times. UTC parsing in IST creates a 5:30 AM artifact. |

---

## 6. Timestamp & Date Parsing Audit

- **Total Rows Audited**: 4,05,204
- **Unambiguous ISO format (YYYY-MM-DD)**: 2,78,613 (68.8%) — parsed correctly.
- **Indian Banking format (DD-MM-YYYY)**: 1,26,591 (31.2%)
  - **Failed parses (Day > 12)**: 76,433 rows fail in native V8 `new Date()` and result in `timestampValid: false`.
  - **Ambiguous dates (Day $\le$ 12, e.g. 04-05-2025)**: 50,158 rows are parsed as US Month-first (`MM-DD-YYYY`) by V8 instead of Day-first.