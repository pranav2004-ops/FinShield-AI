# FinShield-AI System Architecture

This document describes the software architecture, data flow, computational engines, and security boundaries of FinShield-AI.

---

## 1. System Overview

```mermaid
flowchart TD
    subgraph Client ["Client Browser (frontend)"]
        CSV[Raw CSV / XLSX Data] --> Norm[normalizeRows: Alias Map, Clean, Row-Isolated IDs]
        Norm --> Val[validateFileStructure: Structural Checks]
        Norm --> Engine[analyzeTransactions: Parallel Signal Extraction]
        
        subgraph PureDomain ["Pure Domain Layer (Zero UI Dependencies)"]
            Engine --> Signals[10 Pure Behavioral Signals]
            Signals --> Score[scoreAccount: Weighted Bounded 0-100 Score]
            Engine --> GraphBuilder[buildGraph & buildAdjacency]
            GraphBuilder --> BFS[findPaths: 5-hop / 50-path bounded BFS]
            GraphBuilder --> Cycles[detectCycles: Circular Layering]
        end

        Engine --> UI[React 19 Investigation Workspace]
        UI --> MapView[Leaflet Geo Map: XSS Sanitized]
        UI --> Export[formatReport: Formula Sanitized CSV / JSON]
        UI --> AIAdapter[aiAdapter: Deduplication, Fallback Engine]
    end

    subgraph Backend ["Backend API (backend)"]
        UI -.->|POST /api/cases| CaseAPI[Express REST: cases.js]
        CaseAPI --> NeonDB[(PostgreSQL / Neon Serverless)]
    end

    subgraph ExternalAI ["External AI Provider (Optional)"]
        AIAdapter -.->|Consent Authorized High-Level Stats Only| Gemini[Google Gemini 2.5 Flash]
    end
```

---

## 2. Ingestion & Normalization (`src/domain/transactions/`)

- **Alias Resolution**: Normalizes disparate banking export headers (e.g. `Sender Account`, `From_Acc`, `Debit_Account`, `Source` → `senderId`).
- **Data Sanitization**: Removes currency symbols (`$`, `₹`, `€`), commas, whitespace, and Unicode BOM prefixes.
- **Row-Isolated Identifier Synthesis**: When counterparty accounts are missing in source spreadsheets, each blank cell is resolved to `UNKNOWN-BENEFICIARY-ROW-${sourceRow}`. This guarantees that multiple unrelated transactions with missing counterparties do **not** falsely merge into a single massive artificial node in the graph.
- **Strict Amount Validation**: Non-numeric or non-positive values trigger explicit parsing errors rather than silently coercing invalid transactions to 0.

---

### 3. Risk Engine & Signal Detection (`src/domain/risk/`)

The risk scoring pipeline is implemented as pure, side-effect-free mathematical functions with deterministic output guarantees, incorporating 11 forensic signals (10 deterministic behavioral signals + 1 topological graph cycle participation signal):

$$ \text{Score} = \min\left(100, \, \sum_{i=1}^{11} \text{Score}(S_i) \times W_i\right) $$

| Signal Name | Weight | Behavioral Trigger |
| :--- | :--- | :--- |
| `mulePatternSignal (temporal relay)` | 0.20 | Credit-to-debit temporal conduit matching within configurable turnaround window (3 days for date-only timestamps, 72h for datetimes) with fee retention tolerance up to 35%, and linear chain transit conduits. |
| `structuringSignal` | 0.15 | Hard structuring (₹90,000–₹99,999) and soft sub-band structuring (₹70,000–₹89,999) with min 2 repetitions. |
| `cycleParticipationSignal` | 0.14 | Topological graph cycle participation in closed layering loops (length 2 to 5 hops). |
| `fanOutSignal` | 0.12 | One source dispersing funds to multiple disparate destinations. |
| `fanInSignal` | 0.12 | Multiple accounts funneling funds into a single collector account. |
| `cryptoExitSignal` | 0.10 | Transactions terminating at known cryptocurrency exchange entities. |
| `highVelocitySignal`| 0.08 | Unusually high transaction frequency per unit time (evaluable on datetime data). |
| `nightActivitySignal`| 0.08 | Elevated ratio of transactions executed during off-hours (00:00–06:00, evaluable on datetime data). |
| `roundAmountSignal` | 0.05 | Repeated large round-denomination transfers (divisible by ₹1,000 or ₹5,000). |
| `volumeShareSignal` | 0.05 | Share of total network volume exceeding statistical thresholds. |
| `txCountSignal`     | 0.05 | Absolute transaction frequency scaling. |

**Key Properties**:
- **No Non-Deterministic Jitter**: Arbitrary random seeds and ID hashes have been completely removed.
- **Explainability**: Each scored account contains an explicit breakdown of contributing signals with point weights and natural-language justifications.
- **Bounded Graph Cycles**: Length capped at 5 hops, and neighbor exploration capped at `MAX_NEIGHBORS = 30` chosen deterministically via lexicographical sorting. Truncations are tracked and reported.

---

## 4. Directed Graph Model (`src/domain/graph/`)

- **Adjacency Representation**: Directed graph constructed as forward and reverse adjacency maps (`Map<string, Set<string>>`).
- **Bounded Path Search**: `findPaths` executes Breadth-First Search with an enforced hard maximum depth of 5 hops (`MAX_HOP_DEPTH = 5`) and a maximum result cap of 50 paths (`MAX_PATHS = 50`). This prevents $O(V!)$ combinatorial explosions on dense money networks.
- **Topological Cycle Detection**: Graph paths identify circular transaction sequences where illicit funds cycle back to originating entities (`A → B → C → A`).
- **Visual Node Capping**: On large datasets (e.g. 10,000+ records), graph rendering visualizes the top 60 highest-risk nodes to prevent DOM/SVG rendering bottlenecks while preserving complete underlying data in tabular analysis.

---

## 5. AI Assistant & Fallback (`src/services/ai/aiAdapter.js`)

- **Single Entry Point**: All AI requests funnel through `callAI()`.
- **Zero Raw PII Transmission**: AI prompts receive only high-level aggregated summary statistics (e.g., account counts, top risk scores, high-risk flag names). Raw transaction logs, sender names, and card numbers are never sent.
- **Deduplication Window**: In-flight concurrent requests with identical payloads are deduplicated across a 2-second sliding window.
- **Deterministic Forensic Fallback**: If an API key is not configured or an external network error occurs, the adapter produces rule-based forensic analysis clearly labeled:
  ```
  [DETERMINISTIC FALLBACK — FinShield-AI Local Forensic Engine]
  This analysis was computed locally using deterministic AML rules and was not generated by a language model.
  ```

---

## 6. Backend Persistence & Data Schema (`backend/`)

- **REST Interface**: Express 4 server providing `POST /api/cases` and `GET /api/cases`.
- **Server-Side Validation**: Validates required fields, enum status boundaries (`open`, `investigating`, `closed`, `escalated`), and non-negative volume.
- **PostgreSQL Database**: Zero-dependency migration runner discovers and applies versioned SQL scripts.
- **Database Tables**:
  - `investigation_cases`: High-level case dossiers (title, summary, status, total accounts, high-risk count, mule count, total volume).
  - `case_accounts`: Associated high-risk accounts (account ID, name, risk score, risk level, is mule, flags array).
  - `case_notes`: Timestamped forensic investigator notes.
- **Privacy Boundary**: No raw individual transaction records are stored in the database.

