# FinShield-AI — AML & Mule Account Intelligence Platform

FinShield-AI is a browser-first, privacy-respecting Anti-Money Laundering (AML) investigation and financial crime intelligence platform designed for compliance officers, fraud analysts, and forensic auditors.

---

## 🚀 Quickstart

### Prerequisites
- **Node.js**: v18.0.0 or higher
- **npm**: v9.0.0 or higher

### 1. Frontend Setup (`frontend`)
```bash
# Navigate to the frontend directory
cd frontend

# Install dependencies
npm install

# Start Vite development server
npm run dev
```
Open **[http://localhost:5173/](http://localhost:5173/)** in your browser.

### 2. Backend Setup (`backend`)
```bash
# Navigate to the backend directory
cd backend

# Install dependencies
npm install

# Start Express API server (default port 3001)
npm start
```

---

## 🧪 Test Suites

### Frontend Unit & Domain Tests (Vitest)
```bash
npm test --prefix frontend
```
Runs 16 test suites across 279 automated test cases covering normalization, risk signal calculation, graph path discovery, detection regressions, performance equivalence, resilience, zero-PII account aliasing, and security sanitization.

### Backend Tests (`node:test`)
```bash
npm test --prefix backend
```
Runs 2 test suites (9 automated tests) covering Express REST route validation, decoupled database stub resilience, and PostgreSQL migration discovery/execution.

**Total Automated Tests Passing: 288 tests** (279 frontend Vitest + 9 backend `node:test`).

### Production Build Verification
```bash
npm run build --prefix frontend
```
Builds optimized production bundle into `frontend/dist/` without baking in API keys or server credentials.

---

## ⚡ Performance Benchmarks (Empirically Measured)

Measured on local environment (Windows 11 x64, Node.js v22.19.0, Chrome v155):
- **Hackathon Ingestion Dataset**: 405,204 transactions across 627,986 unique accounts.
- **Real Chrome Tab Execution (Full Dataset via CDP)**: **~2.02 seconds** end-to-end ingestion and analysis, **194.37 MB** peak observed JS heap in Chrome.
- **CLI Streaming Pipeline**: ~4.5 seconds in browser / ~3.8 seconds CLI streaming (~588.3 MB heap under streaming primitive aggregation).
- **Dense Scale Benchmark (405,000 tx over 105,820 accounts)**: **24.01 seconds** end-to-end execution, **494.59 MB** peak heap allocation, with 20 nodes with degree > 30 deterministically truncated during topological search.
- **Directed Graph Pruning**: Top 60 highest-risk accounts extracted for interactive canvas rendering to maintain 60 FPS without freezing the main UI thread.

---

## 🎯 Detection & Generalization Benchmarks

Evaluated across 5 fixed random seeds (`[42, 101, 777, 2024, 9999]`) on 70% tuning / 30% held-out test splits ($N_{\text{held-out background}} = 188,396$ accounts, decision threshold $\ge 60$):

| Evaluation Suite | Typology Scope | Precision against Assumed-Clean Background | Planted-Pattern Recall (Mean [Range]) | F1 Score | Governance & Generalization Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Suite B (Headline Generalization)** | 13 Adversarial Typologies | **99.8%** | **31.0%** [29.1%, 32.4%] | **47.3%** | **Frozen before Stage 2 code changes; its parameters were known when the soft-structuring band was chosen.** Generalizes out-of-the-box to 100% recall on length-4 cycles, length-5 cycles, 6-hop chains, and relays with benign noise. |
| **Suite A (Standard & Adversarial)** | 9 Core Typologies | **99.9%** | **66.7%** [66.1%, 67.4%] | **80.0%** | Standard pattern recall (**79.8%**) is partly **by construction** because synthetic rules mirror heuristic definitions; adversarial variant recall is **50.4%**. |

---

## 🔑 Environment Configuration

### Frontend (`frontend/`)
Create `frontend/.env.local` (optional):
```env
# Optional: Decoupled Backend Proxy URL
VITE_API_BASE_URL=http://localhost:3001
```
> **Security Notice**: Google Gemini API keys are **never** bundled or read from static build variables (`import.meta.env`). Investigators can optionally provide their own Gemini API key directly into browser `localStorage` via the in-app Settings tab, or rely on the built-in deterministic rule-based forensic fallback.

### Backend (`backend/`)
Create `backend/.env` (optional):
```env
PORT=3001
# Optional: Neon Serverless PostgreSQL connection string
DATABASE_URL=postgresql://user:password@ep-sample-pooler.us-east-2.aws.neon.tech/finshield?sslmode=require
CORS_ORIGIN=http://localhost:5173
```
> If `DATABASE_URL` is omitted, the backend runs in a graceful decoupled stub mode for local testing without crashing.

---

## 🌟 Key Architecture & Capabilities

1. **Transaction Ingestion & Normalization (`frontend/src/domain/transactions/`)**
   - Tolerates 20+ header aliases, whitespace variance, BOM signatures, and currency formatting.
   - Row-isolated synthetic identifier synthesis (`UNKNOWN-BENEFICIARY-ROW-*`) to prevent false node collisions.
   - Strictly validates positive amounts (never silently converts invalid values to 0).

2. **Explainable Risk Scoring Engine (`frontend/src/domain/risk/`)**
   - 11 pure forensic signal evaluators (10 deterministic behavioral signals + 1 topological graph cycle participation signal): Structuring (hard and soft sub-band), Repeated Round Amounts, Fan-Out, Fan-In, Volume Share, Transaction Count, Temporal Relay Conduits (credit-to-debit matching with turnaround window and fee retention tolerance), Crypto Exits, Geo Anomaly, Night Activity (evaluable on datetime data), and Closed Topological Cycles.
   - Bounded [0, 100] scoring without non-deterministic random jitter.

3. **Directed Graph Intelligence (`frontend/src/domain/graph/`)**
   - Pure graph model with bounded Breadth-First Search (`findPaths`) capped at 5 hops and 50 paths to guarantee zero browser freezes.
   - Topological cycle detection (`↺`) for circular layering of illicit funds (lengths 2 to 5 hops), with deterministic neighbor exploration capped at `MAX_NEIGHBORS = 30` and truncation reporting.
   - Visual capping of top-60 high-risk nodes to maintain 60 FPS rendering on 10,000+ transaction datasets.

4. **Investigative Dossiers & Case Management**
   - Client-side pagination (50 accounts/page) in Risk Analysis.
   - Sanitized CSV evidence and JSON dossier exports with formula-injection neutralization (`sanitizeCsvCell`).
   - "Save Case" integration to persist investigation summaries to Neon PostgreSQL via Express REST API.

5. **Security & Privacy by Design**
   - DOM XSS sanitization (`escapeHtml`) on Leaflet map popups.
   - CSV formula injection protection (`=`, `+`, `-`, `@`, `\t`, `\r` prefixes escaped).
   - Zero raw transaction PII transmitted to AI models or backend persistence.
   - Browser-only Account ID Aliasing: Real account IDs, irregular ID forms, and placeholders (`UNKNOWN-BENEFICIARY-ROW-N`, `UNKNOWN_COUNTERPARTY`) are anonymized in memory to synthetic tokens (`ANON-ACC-xxx`) before any external LLM request and mapped back locally for UI inspection.

---

## ⚠️ Limitations

1. **No Fraud Labels in Hackathon Data**: The hackathon transaction dataset is completely unlabelled. There are no confirmed ground-truth positive or negative fraud labels. Real-world financial crime status cannot be objectively confirmed for any background account.
2. **Background Has Almost No Multi-Hop Structure**: In the 627,986 background accounts, 91.11% appear in exactly 1 transaction, 8.89% appear in 2 transactions, and only 6 accounts appear $\ge 5$ times. Real banking networks have dense, branching retail communities. Because this background is topologically trivial, precision and false-positive rates measured against it do not reflect real-world false-positive rates on dense banking graphs.
3. **Flag Threshold Requires Multiple Signals**: The critical decision threshold ($\ge 60$) intentionally requires multiple correlating risk signals to trigger. Single-signal patterns (such as isolated structuring near regulatory limits, which scores 50 points) remain sub-threshold by design to avoid massive false-positive floods, requiring corroborating conduit or volume signals to reach the critical tier.
4. **Cycle Length and Neighbor Exploration Caps**: To prevent combinatorial explosion ($O(V!)$) on high-degree institutional nodes, cycle detection is strictly capped at a maximum path depth of 5 hops, and neighbor exploration is capped at `MAX_NEIGHBORS = 30` (chosen deterministically via lexicographical sorting). Cycles exceeding 5 hops or routes through nodes beyond their top 30 sorted neighbors are not traversed.
5. **Precision is Against an Assumed-Clean Background**: All precision and FPR metrics are evaluated against an assumed-clean background. Background accounts that trigger risk signals (including the 3 high-turnover clearing hubs) are unconfirmed entities, not confirmed benign accounts; false positives represent divergence from the assumed-clean hypothesis rather than verified detection errors.
