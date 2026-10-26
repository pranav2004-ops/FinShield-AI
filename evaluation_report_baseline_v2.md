# FinShield-AI — Forensic Scoring Evaluation Report (Phase 2 Stage 2a Corrected Baseline)

**Evaluation Date**: 2026-10-25T07:20:00.000Z
**Dataset**: `merged_hackathon_dataset.csv` (4,05,204 transactions, 6,27,986 normalized hackathon background accounts)
**Evaluation Mode**: Multi-Prevalence Account Split (70% tuning / 30% held-out test, zero ring-leakage)
**Random Seeds Tested**: `[42, 101, 777, 2024, 9999]` (5 seeds)
**Decision Cutoff Threshold**: Risk Score $\ge 60$
**Execution Performance**: Ingestion 3,815 ms | Scoring 2,537 ms | Peak Heap ~588.3 MB

---

## 1. Stage 2a: Before vs After Date Fix & Baseline Comparison

Empirical comparison of the platform before and after resolving the DD-MM-YYYY date parsing bug, eliminating the 5:30 AM timezone night-activity artifact, and introducing calendar-date precision tagging:

| Metric | Before Date Fix | After (Stage 2a Corrected) | Delta / Forensic Impact |
| :--- | :--- | :--- | :--- |
| **Unparseable Dates (`timestampValid=false`)** | 76,433 rows (18.9%) | **0 rows (0.0%)** | 100% of 405,204 transaction timestamps parsed validly. |
| **Accounts Receiving Fake Night-Activity Points** | 551,663 accounts | **0 accounts** | Eradicated spurious 5:30 AM IST UTC-midnight hour artifact. |
| **Hackathon Background Accounts with Score $\ge 30$** | 106,854 accounts | **855 accounts** | 105,999 false warnings suppressed across background accounts. |
| **Hackathon Background Accounts with Score $\ge 40$** | 20,766 accounts | **19 accounts** | Eliminated spurious medium-risk promotions. |
| **Hackathon Background Accounts with Score $\ge 50$** | 442 accounts | **3 accounts** | High-risk pool narrowed to the 3 statement-holder accounts. |
| **Hackathon Background Accounts with Score $\ge 60$ (Critical)** | 14 accounts | **3 accounts** | Refined to the 3 statement-holder accounts. |
| **Active Subset ($\ge 5$ tx) Flagged Count** | 14 / 14 accounts | **3 / 6 accounts** | 3 statement-holder accounts flagged; 3 non-conduit active accounts cleared. |
| **Planted-Pattern Recall (1% Prev, Thresh 60)** | 43.6% | **43.6%** | Planted mule recall unaffected (independent of fake hours). |
| **Background Specificity on Assumed-Clean Baseline** | 0.0006% FPR | **0.0006% FPR** | Specificity maintained with ~1.1 / 188,396 false flags on held-out background. |
| **Peak Memory Footprint** | ~837 MB | **~588.3 MB** | Stable bounded heap consumption under Node.js v22. |

### Reconciliation of Flagged Account Counts ($\ge 60$):
- **Phase 1 Baseline Report (3 accounts)**: In Phase 1 `scripts/evaluate.js`, background accounts were passed with `hours: []` (empty array), meaning `nightActivitySignal` returned 0 points. Thus, exactly 3 accounts scored $\ge 60$.
- **Stage 2a Pre-Fix Diagnostic (14 accounts)**: When transactions were ingested using native `new Date(...)` in the India Standard Time runtime (UTC+5:30), calendar date strings like `04-05-2025` were parsed as UTC midnight (00:00:00 UTC). Local hour evaluation evaluated to `05:30` (5:30 AM), falling inside the 11 PM – 5 AM window and spuriously adding 25 night-activity points to 551,663 accounts. This pushed 11 additional accounts above 60 (total 14).
- **Stage 2a Corrected Baseline (3 accounts)**: With explicit calendar date parsing and the `timestampPrecision: 'date'` contract, `nightActivitySignal` returns `evaluable: false` (0 contribution, with explicit reason string), returning the flagged count to exactly 3 accounts.

---

## 2. Detection Performance across Prevalence Levels

Evaluated on the **held-out test set (30%)** across 5 fixed seeds. Values reported as **Mean [Min, Max]**:

> **Denominator Specification**:
> - **Planted Mules Denominator**: Actual positive planted mules in held-out test split ($N_{\text{mules}} \approx 178$ at 0.1%, $1,896$ at 1.0%, $9,410$ at 5.0%).
> - **Held-Out False Positive Rate (FPR) Denominator**: Total background accounts in 30% held-out test split ($N_{\text{held-out background}} = 188,396$ accounts).
> - **All Background Accounts Denominator**: $N_{\text{all background}} = 627,986$ accounts.

| Planted Prevalence (% Accounts) | Held-Out Planted Mules (Mean) | Precision against Assumed-Clean Background | Planted-Pattern Recall | F1 Score | False Positive Rate (FPR) [Denom: 188,396] |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **0.1%** | 178 | 98.5% [96.3%, 100.0%] | 44.2% [39.9%, 50.3%] | 60.9% [56.4%, 66.4%] | 0.0006% [0.0000%, 0.0016%] (1.1 / 188,396) |
| **1.0%** | 1896 | 99.9% [99.6%, 100.0%] | 43.6% [42.6%, 44.9%] | 60.7% [59.8%, 61.9%] | 0.0006% [0.0000%, 0.0015%] (1.1 / 188,396) |
| **5.0%** | 9410 | 100.0% [99.9%, 100.0%] | 44.4% [43.8%, 44.7%] | 61.5% [60.9%, 61.8%] | 0.0006% [0.0000%, 0.0014%] (1.1 / 188,396) |

---

## 3. Standard Typologies vs Adversarial Blindspots

Breakdown of detection recall by pattern category and variant (at 1.0% prevalence, threshold 60 across 5 seeds):

| Pattern Variant | Category | Typology Description | Recall (Mean) | Range [Min, Max] | Vulnerability / Root Cause |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **rapid_relay** | `standard` | Rapid Relay (Inflow -> 2 Outflows, same day, ±5% amount) | **100.0%** | [100.0%, 100.0%] | Standard relay matches fan-out $\ge 2$ and fan-in $\ge 1$. |
| **fan_out_dispersion** | `standard` | Fan-Out Dispersion (1 -> 5 Beneficiaries) | **100.0%** | [100.0%, 100.0%] | High fan-out and structuring triggers maximum score. |
| **fan_in_aggregation** | `standard` | Fan-In Smurfing (4 Remitters -> 1 Aggregator) | **100.0%** | [100.0%, 100.0%] | Fan-in signal + volume bonuses reliably detect. |
| **circular_cycle** | `standard` | Circular Layering Cycle (A -> B -> C -> A) | **0.0%** | [0.0%, 0.0%] | Cycle logic runs in `paths.js`; account score reaches 46 (sub-threshold). |
| **structuring_near_limit** | `standard` | Structuring Near Threshold (3 tx in ₹90k–₹99.5k) | **0.0%** | [0.0%, 0.0%] | Amounts in [₹90k, ₹100k) trigger structuring signal. |
| **adversarial_sub_band_structuring** | `adversarial` | Sub-Band Structuring (3 tx in ₹82k–₹88k, below ₹90k cutoff) | **0.0%** | [0.0%, 0.0%] | Transfers in ₹82k–₹88k evade hard ₹90k structuring boundary. |
| **adversarial_delayed_relay** | `adversarial` | Delayed Relay (3-day delay, exceeding rapid window) | **100.0%** | [100.0%, 100.0%] | Date-only background evaluation currently treats all days equivalently. |
| **adversarial_fee_cut_relay** | `adversarial` | Fee-Cut Relay (20% fee retention, exceeding 5% similarity) | **0.0%** | [0.0%, 0.0%] | 20% fee retention evades tight amount similarity filters. |
| **adversarial_linear_chain** | `adversarial` | Linear Multi-Hop Chain (A -> B -> C -> D, fan-in=1, fan-out=1) | **0.0%** | [0.0%, 0.0%] | 1-in / 1-out linear chains evade fanOut $\ge 2$ relay threshold. |

- **Standard Patterns Combined Recall**: **59.0%**
- **Adversarial Patterns Combined Recall**: **24.6%**

> **Circularity Disclosure**: High recall on standard patterns (relay, fan-out, fan-in) is partly by construction because planted synthetic rules closely mirror the heuristic definitions. Adversarial cases (sub-band structuring, 20% fee cuts, linear chains) reveal genuine detection boundaries.

---

## 4. Precision-Recall Curve across Score Thresholds

Performance on the held-out set at 1.0% prevalence across score thresholds (Mean across 5 seeds):

| Threshold Cutoff | Precision against Assumed-Clean Background | Recall | F1 Score | False Positive Rate (FPR) [Denom: 188,396] | FP Count (Mean) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Score $\ge 30$** | 70.7% | 100.0% | 82.8% | 0.4050% | 763.0 / 188,396 |
| **Score $\ge 40$** | 99.6% | 89.1% | 94.1% | 0.0033% | 6.2 / 188,396 |
| **Score $\ge 50$** | 99.9% | 54.8% | 70.8% | 0.0006% | 1.1 / 188,396 |
| **Score $\ge 60$** | 99.9% | 43.6% | 60.7% | 0.0006% | 1.1 / 188,396 |
| **Score $\ge 70$** | 99.4% | 11.0% | 19.8% | 0.0006% | 1.1 / 188,396 |
| **Score $\ge 80$** | 99.4% | 11.0% | 19.8% | 0.0006% | 1.1 / 188,396 |

---

## 5. Account Count Reconciliation & Transaction Distribution

- **Raw CSV Entity Tokens**: **628,013** unique string tokens found across `From_Account` and `To_Account` columns.
- **Canonical Normalized Accounts**: **627,986** accounts.
  - *Reconciliation*: 27 account ID tokens normalized into identical canonical accounts via `normalizeAccountId` (leading zero stripping, whitespace removal, canonical formatting).

### Transaction Distribution Across Normalized Accounts:
- **Accounts with 1 transaction**: **572,171** (91.11%)
- **Accounts with 2 transactions**: **55,809** (8.89%)
- **Accounts with 3-4 transactions**: **0** (0.00%)
- **Active Subset ($\ge 5$ transactions)**: **6 accounts** (0.001%)
  - Exactly 3 accounts scored $\ge 60$: `ACC-OWNER-FILE7` (29,149 tx), `ACC-OWNER-FILE8` (19,895 tx), and `ACC-OWNER-FILE9` (77,547 tx) — statement-holder accounts flagged by the engine, nature unconfirmed.
  - Exactly 3 non-conduit active accounts (7–14 tx) scored $< 60$.

---

## 6. Source Files & Temporal Audit

Audited all 13 source files merged into `merged_hackathon_dataset.csv`:

| Source_File | Row Count | Min Date | Max Date | Is Chronological? | Rows After 2026-10-25 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **12_SOA** | 35,465 | 2024-05-18 | 2027-04-14 | No | 651 |
| **14_SOA** | 16,812 | 2024-05-02 | 2027-04-09 | No | 322 |
| **15_SOA** | 9,936 | 2024-05-18 | 2027-04-14 | No | 147 |
| **16_SOA** | 30,528 | 2024-05-02 | 2027-04-24 | No | 579 |
| **1_SOA** | 36,464 | 2024-05-02 | 2027-04-20 | No | 602 |
| **24_SOA** | 35,394 | 2024-05-02 | 2027-04-14 | No | 598 |
| **25_SOA** | 39,812 | 2024-05-02 | 2027-04-14 | No | 721 |
| **26_SOA** | 33,260 | 2024-05-02 | 2027-04-14 | No | 554 |
| **27_SOA** | 30,683 | 2016-08-04 | 2025-05-03 | No | 0 |
| **28_SOA** | 36,929 | 2024-05-02 | 2027-04-14 | No | 622 |
| **2_SOA** | 34,705 | 2016-08-04 | 2025-05-03 | No | 0 |
| **3_SOA** | 33,889 | 2016-08-04 | 2025-05-03 | No | 0 |
| **48_SOA** | 31,327 | 2024-05-02 | 2027-04-14 | No | 589 |
| **Total** | **405,204** | **2016-08-04** | **2027-04-24** | **All Non-Chronological** | **5,385** |

- **File Count Reconciliation**: 25 files exist on disk in `Proposed_Data_Randomized_Final` (8 legacy `.xls` files + 17 `.xlsx` files). The merger script `merge_hackathon_data.py` only processed 13 `.xlsx` files into `merged_hackathon_dataset.csv`.
- **Future-Dated Rows Handling**: Exactly 5,385 transactions are dated after reference date `2026-10-25`. Per AML engineering standards, these rows are never silently dropped; a data-quality warning is surfaced during import and fully tested in `validate.test.js`.

---

## 7. Memory Footprint Optimization Analysis

Peak heap consumption decreased from ~837 MB (Phase 0) to ~588.3 MB (Stage 2a):
- **Phase 0 Ingestion**: Retained full raw JavaScript row objects with 20+ properties in memory arrays during parsing.
- **Stage 2a Streaming Aggregation**: Employs streaming `readline` processing where line tokens are parsed into primitive numeric sums, Set objects for counterparties, and garbage-collected per chunk on the exact same Windows 11 / Node v22 runtime.

---

## 8. Planted Confound Audit & Zero-PII Compliance

1. **Planted-Pattern Confound Verification**:
   - Planted transactions use date-only precision (`timestampPrecision: 'date'`), identically matching background records.
   - Account IDs use canonical `ACC-9xxxxxxx` syntax.
   - Amounts (₹24,000–₹99,500) fall entirely within the background transaction amount distribution.
   - Transaction counts (1–6 tx) are consistent with realistic multi-hop activity.
   - No ID format, amount range, or transaction count alone identifies a planted mule independent of topology.
2. **Zero-PII Gemini Aliasing**:
   - Client-side aliasing (`createAccountAliaser`) maps account IDs (`ACC-xxxx`) to synthetic tokens (`ANON-ACC-xxx`) before any optional transmission to Google Gemini.
   - User chat inputs containing account numbers are automatically aliased in the browser.
   - LLM responses are translated back to real account IDs locally in the UI.
   - Full test coverage verified in `security.test.js`.