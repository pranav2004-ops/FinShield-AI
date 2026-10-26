# FinShield-AI — Forensic Scoring Evaluation Report (Phase 2 Full Enhancement)

**Evaluation Date**: 2026-10-25T07:44:17.074Z
**Dataset**: `merged_hackathon_dataset.csv` (4,05,204 transactions, 6,27,986 normalized background accounts)
**Evaluation Mode**: Multi-Prevalence Account Split (70% tuning / 30% held-out test, zero ring-leakage)
**Random Seeds Tested**: `[42, 101, 777, 2024, 9999]` (5 seeds)
**Decision Cutoff Threshold**: Risk Score $\ge 60$
**Execution Performance**: Ingestion 2309 ms | Scoring 13432 ms | Peak Heap ~617.9 MB

---

## 1. Background Dataset Before vs After: Baseline V2 vs Stage 2e Enhanced

Empirical comparison of the 6,27,986 hackathon background accounts under Stage 2a baseline vs Stage 2e enhanced scoring (Soft Structuring, Temporal Relay, Cycle Participation):

| Risk Score Tier | Baseline V2 (Hard Rules) | Stage 2e Enhanced | Delta | Forensic Significance |
| :--- | :--- | :--- | :--- | :--- |
| **Score $\ge 30$** | 857 accounts | **863 accounts** | +6 | Captures sub-band structuring ($₹70k–₹90k) and linear conduit relays. |
| **Score $\ge 40$** | 19 accounts | **19 accounts** | +0 | Promotes persistent conduit activity. |
| **Score $\ge 50$** | 3 accounts | **3 accounts** | +0 | Concentrates high-confidence multi-signal entities. |
| **Score $\ge 60$ (Critical)** | 3 accounts | **3 accounts** | +0 | High-turnover accounts flagged by engine, nature unconfirmed. |

> **Newly Flagged Background Accounts ($ge 60$)**: Exactly 0 accounts moved from $< 60$ to $ge 60$.

### Top Background Accounts with Largest Score Enhancements:

| Account ID | Baseline Score | Enhanced Score | Score Delta | Flags Triggered | Key Explainable Reason |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ACC-771519730910` | 14% | **28%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹3,068 and disbursed ₹24,907 within 3 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-409353915375` | 15% | **29%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹663 and disbursed ₹30,044 within 1 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-735585342340` | 14% | **28%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹2,433 and disbursed ₹25,193 within 2 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-403085835537` | 22% | **36%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹3,696 and disbursed ₹89,186 within 3 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-866538692761` | 13% | **27%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹1,726 and disbursed ₹15,825 within 2 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-301728865732` | 12% | **26%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹5,384 and disbursed ₹7,470 within 1 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-581595643174` | 10% | **24%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹1,557 and disbursed ₹1,606 within 3 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-965855311075` | 11% | **25%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹2,647 and disbursed ₹7,482 within 1 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-803626850548` | 15% | **29%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹12,492 and disbursed ₹19,233 within 2 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-229653438824` | 10% | **24%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹931 and disbursed ₹1,697 within 3 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-363627416433` | 16% | **30%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹27,507 and disbursed ₹19,028 within 3 calendar day(s) (window evaluated in days on date-only timestamps), with 30.8% fee retention. |
| `ACC-631374919878` | 12% | **26%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹4,173 and disbursed ₹4,827 within 2 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-399931543778` | 11% | **25%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹2,503 and disbursed ₹3,127 within 1 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-476766752588` | 18% | **32%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹1,309 and disbursed ₹45,157 within 3 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-871587712146` | 11% | **25%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹1,343 and disbursed ₹8,400 within 1 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-538920894863` | 15% | **29%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹12,535 and disbursed ₹16,892 within 1 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-290109599318` | 10% | **24%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹1,698 and disbursed ₹1,877 within 1 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-350271391987` | 10% | **24%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹1,305 and disbursed ₹2,451 within 3 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-540989137288` | 11% | **25%** | +14% | Mule Pattern, High Activity | Temporal relay conduit: received ₹2,789 and disbursed ₹7,530 within 3 calendar day(s) (window evaluated in days on date-only timestamps), with full pass-through. |
| `ACC-696823629705` | 26% | **37%** | +11% | Structuring, Fan-Out, High Activity | 2 transactions in soft structuring sub-band (₹70,000–₹99,999, amounts: ₹91,545, ₹79,798) — suspected sub-threshold evasion. |

---

## 2. Suite A Detection Performance Across Prevalence Levels (5 Seeds)

Evaluated on held-out test split (30%, $N_{\text{held-out background}} = 188,396$ accounts). Values reported as **Mean [Min, Max]**:

| Planted Prevalence (% Accounts) | Held-Out Planted Mules (Mean) | Precision against Assumed-Clean Background | Planted-Pattern Recall | F1 Score | False Positive Rate (FPR) [Denom: 188,396] |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **0.1%** | 178 | 99.0% [97.7%, 100.0%] | 66.2% [63.2%, 68.9%] | 79.3% [77.2%, 81.6%] | 0.0006% [0.0000%, 0.0016%] |
| **1.0%** | 1896 | 99.9% [99.8%, 100.0%] | 66.7% [66.1%, 67.4%] | 80.0% [79.5%, 80.5%] | 0.0006% [0.0000%, 0.0015%] |
| **5.0%** | 9410 | 100.0% [100.0%, 100.0%] | 66.6% [66.4%, 66.8%] | 80.0% [79.8%, 80.1%] | 0.0006% [0.0000%, 0.0014%] |

---

## 3. Suite A Per-Pattern Recall: Standard vs Adversarial Breakdown (1% Prevalence)

| Pattern Variant | Category | Typology Description | Baseline Recall | Enhanced Recall (Mean) | Range [Min, Max] | Detection Impact |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **rapid_relay** | `standard` | Rapid Relay (Inflow -> 2 Outflows, same day, ±5% amount) | 100.0% | **100.0%** | [100.0%, 100.0%] | Reliably detected across all seeds (100.0%). |
| **fan_out_dispersion** | `standard` | Fan-Out Dispersion (1 -> 5 Beneficiaries) | 100.0% | **100.0%** | [100.0%, 100.0%] | Reliably detected across all seeds (100.0%). |
| **fan_in_aggregation** | `standard` | Fan-In Smurfing (4 Remitters -> 1 Aggregator) | 100.0% | **100.0%** | [100.0%, 100.0%] | Reliably detected across all seeds (100.0%). |
| **circular_cycle** | `standard` | Circular Layering Cycle (A -> B -> C -> A) | 0.0% | **100.0%** | [100.0%, 100.0%] | Resolved by Stage 2e topological cycle scoring (0.0% -> 100.0%). |
| **structuring_near_limit** | `standard` | Structuring Near Threshold (3 tx in ₹90k–₹99.5k) | 0.0% | **0.0%** | [0.0%, 0.0%] | Triggers Structuring signal (+14 pts, score ~46). Sub-threshold at cutoff 60. |
| **adversarial_sub_band_structuring** | `adversarial` | Sub-Band Structuring (3 tx in ₹82k–₹88k, below ₹90k cutoff) | 0.0% | **0.0%** | [0.0%, 0.0%] | Triggers Soft Structuring signal (+11 pts, score ~43). Sub-threshold at cutoff 60. |
| **adversarial_delayed_relay** | `adversarial` | Delayed Relay (3-day delay, exceeding rapid window) | 100.0% | **100.0%** | [100.0%, 100.0%] | Reliably detected across 3-day turnaround window (100.0%). |
| **adversarial_fee_cut_relay** | `adversarial` | Fee-Cut Relay (20% fee retention, exceeding 5% similarity) | 0.0% | **0.0%** | [0.0%, 0.0%] | 20% fee cut evasion boundary at threshold 60. |
| **adversarial_linear_chain** | `adversarial` | Linear Multi-Hop Chain (A -> B -> C -> D, fan-in=1, fan-out=1) | 0.0% | **100.0%** | [100.0%, 100.0%] | Resolved by Stage 2d temporal conduit matching (0.0% -> 100.0%). |

- **Standard Patterns Combined Recall**: **79.8%** (Previously 59.0%)
- **Adversarial Patterns Combined Recall**: **50.4%** (Previously 24.6%)

---

## 4. Frozen Suite B Generalization Performance (Unseen Variants)

Evaluated against the frozen Suite B test set containing 13 distinct novel typologies (1% prevalence, 5 seeds, threshold 60):

| Suite B Pattern Typology | Category | Recall (Mean) | Range [Min, Max] | Architectural Mechanism |
| :--- | :--- | :--- | :--- | :--- |
| **suite_b_sub_band_structuring_70k_80k** | `adversarial_generalization` | **0.0%** | [0.0%, 0.0%] | Sub-Band Structuring in ₹70k–₹80k band (3 tx) |
| **suite_b_sub_band_structuring_mixed_85k_89k** | `adversarial_generalization` | **0.0%** | [0.0%, 0.0%] | Sub-Band Structuring in ₹85k–₹89.9k band (3 tx) |
| **suite_b_fee_retention_8pct** | `adversarial_generalization` | **0.0%** | [0.0%, 0.0%] | Relay with 8% Fee Retention |
| **suite_b_fee_retention_35pct** | `adversarial_generalization` | **0.0%** | [0.0%, 0.0%] | Relay with 35% Fee Retention (High Fee Evasion) |
| **suite_b_delay_1day** | `adversarial_generalization` | **0.0%** | [0.0%, 0.0%] | Temporal Relay with 1-Day Delay |
| **suite_b_delay_2days** | `adversarial_generalization` | **0.0%** | [0.0%, 0.0%] | Temporal Relay with 2-Day Delay |
| **suite_b_delay_3days** | `adversarial_generalization` | **0.0%** | [0.0%, 0.0%] | Temporal Relay with 3-Day Delay |
| **suite_b_linear_chain_4hop** | `adversarial_generalization` | **0.0%** | [0.0%, 0.0%] | Linear Multi-Hop Chain of 4 Hops (A -> B -> C -> D -> E) |
| **suite_b_linear_chain_6hop** | `adversarial_generalization` | **100.0%** | [100.0%, 100.0%] | Linear Multi-Hop Chain of 6 Hops (A -> B -> C -> D -> E -> F -> G) |
| **suite_b_cycle_length_4** | `adversarial_generalization` | **100.0%** | [100.0%, 100.0%] | Higher-Order Layering Cycle of Length 4 (A -> B -> C -> D -> A) |
| **suite_b_cycle_length_5** | `adversarial_generalization` | **100.0%** | [100.0%, 100.0%] | Higher-Order Layering Cycle of Length 5 (A -> B -> C -> D -> E -> A) |
| **suite_b_split_structuring_multi_account** | `adversarial_generalization` | **0.0%** | [0.0%, 0.0%] | Structuring Split Across 3 Source Accounts to 1 Mule |
| **suite_b_relay_with_benign_noise** | `adversarial_generalization` | **100.0%** | [100.0%, 100.0%] | Conduit Relay Interspersed with 4 Benign Low-Value Transactions |

- **Suite B Overall Recall**: **31.0%** [29.1%, 32.4%]
- **Suite B Precision against Assumed-Clean Background**: **99.8%**
- **Suite B F1 Score**: **47.3%**

---

## 5. Synthetic Scale Benchmark Summary (4,05,000 Transactions)

Measured on local environment (Windows 11 x64, Node.js v22.19.0):
- **Total Simulated Transactions**: 405,000 across 652,502 accounts (with 5 hubs, 500 cycles, 1,000 chains)
- **Ingestion / Normalization Throughput**: 1,237 ms (~327,405 tx/sec)
- **Account Aggregation & Edge Indexing**: 2,318 ms
- **Graph Topological Cycle & BFS Analysis**: 1,349 ms
- **11-Signal Risk Scoring**: 2,787 ms (~234,123 accounts/sec)
- **Total End-to-End Execution**: **7,691 ms (~7.69 seconds)**
- **Peak Heap Footprint**: ~1,118.4 MB heap used (~1,153 MB total)