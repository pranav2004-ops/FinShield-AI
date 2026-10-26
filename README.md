# FinShield-AI — AML & Mule Account Intelligence Platform

<p align="center">
  <a href="https://fin-shield-ai-gamma.vercel.app/"><img src="https://img.shields.io/badge/Live_Demo-Vercel-black?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo on Vercel" /></a>
  <a href="https://hub.docker.com/u/pranav1975"><img src="https://img.shields.io/badge/Docker_Hub-pranav1975-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker Hub" /></a>
  <a href="https://github.com/pranav2004-ops/FinShield-AI"><img src="https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub Repo" /></a>
  <img src="https://img.shields.io/badge/Tests-296%20Passing-success?style=for-the-badge&logo=vitest&logoColor=white" alt="Tests 296 Passing" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="License" />
</p>

---

## 🌐 Project Links & Deployments

| Resource | Link | Description |
| :--- | :--- | :--- |
| 🚀 **Live Web Platform** | **[https://fin-shield-ai-gamma.vercel.app/](https://fin-shield-ai-gamma.vercel.app/)** | Instant client-side AML investigation workspace deployed on Vercel |
| 🐳 **Docker Hub Registry** | **[https://hub.docker.com/u/pranav1975](https://hub.docker.com/u/pranav1975)** | Containerized microservice & unified full-stack image |
| 💻 **Source Code Repository** | **[https://github.com/pranav2004-ops/FinShield-AI](https://github.com/pranav2004-ops/FinShield-AI)** | Main GitHub development repository |

---

## 📖 Executive Summary

**FinShield-AI** is a browser-first, privacy-respecting Anti-Money Laundering (AML) investigation and financial crime intelligence platform engineered for compliance officers, fraud investigators, and forensic auditors.

Built to handle high-velocity transaction data without leaking customer PII, FinShield-AI pairs **11 pure deterministic heuristic signal engines** and **directed graph cycle-detection algorithms** with an optional **Google Gemini 2.5 Flash AI Assistant** running with browser-side zero-PII aliasing.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           FinShield-AI Workflow                             │
└─────────────────────────────────────────────────────────────────────────────┘
  Raw Bank CSVs / Statements 
             │
             ▼
   [ Normalization & Header Aliasing ]  ──► (Strict positive amount verification)
             │
             ├──► [ Deterministic Risk Engine ] ──► 11 Forensic Behavioral Signals
             │                                       (Structuring, Relays, Cycles)
             │
             ├──► [ Directed Graph BFS Engine ]  ──► Topological Layering & Cycles
             │                                       (Lengths 2–5 hops, visual cap)
             │
             ├──► [ Zero-PII Memory Aliasing ]   ──► Real IDs -> ANON-ACC-xxx
             │                                       (Safe Google Gemini LLM synthesis)
             │
             ▼
   [ Investigative Dossier & Reports ] ──► Export Sanitized CSV & Neon Postgres Case
```

---

## 🚀 Quickstart

### Prerequisites
- **Node.js**: v18.0.0 or higher (v22 recommended)
- **npm**: v9.0.0 or higher
- **Docker Desktop** (optional, for containerized run)

---

### 1. Frontend Development (`frontend/`)

```bash
# Navigate to the frontend directory
cd frontend

# Install dependencies
npm install

# Start Vite development server
npm run dev
```
Open **[http://localhost:5173/](http://localhost:5173/)** in your browser.

---

### 2. Backend API Setup (`backend/`)

```bash
# Navigate to the backend directory
cd backend

# Install dependencies
npm install

# Start Express API server (default port 3001)
npm start
```
The REST API starts at **[http://localhost:3001/](http://localhost:3001/)** with health check at `/api/health`.

---

### 3. Docker Deployment (Single Command)

#### Run with Docker Compose (Recommended)
```bash
# Build and launch unified stack (Frontend + Backend)
docker compose up --build -d
```
Access the application at **[http://localhost:8080/](http://localhost:8080/)**.

#### Run Standalone Container
```bash
# Pull and run the pre-built Docker Hub image:
docker run -d -p 8080:80 --name finshield-ai pranav1975/finshield-ai:latest
```

---

## 🧪 Test Suites & Verification

FinShield-AI enforces strict automated test verification covering forensic accuracy, numerical bounding, graph cycle discovery, and security bounds:

### Frontend Unit & Domain Tests (Vitest)
```bash
npm test --prefix frontend
```
* **16 test suites** across **287 automated test cases**.
* Covers normalization, risk signal calculation, graph BFS path discovery, detection regressions, performance equivalence, resilience, zero-PII account aliasing, and DOM XSS/CSV injection sanitization.

### Backend Tests (`node:test`)
```bash
npm test --prefix backend
```
* **2 test suites** (**9 automated tests**).
* Covers Express REST route validation, decoupled database stub resilience, and PostgreSQL migration discovery/execution.

> **Total Automated Tests Passing**: **296 tests** (287 frontend Vitest + 9 backend `node:test`).

### Production Build Verification
```bash
npm run build --prefix frontend
```
Builds an optimized, minified production bundle in `frontend/dist/` without baking in API keys or server credentials.

---

## ⚡ Performance & Empirical Benchmarks

Empirically measured on Windows 11 x64, Node.js v22, Chrome v155:

* **Ingestion Throughput**: Ingested and parsed **405,204 transactions** across **627,986 unique accounts**.
* **Pipeline Speed**: ~4.5 seconds analysis execution in Node.js (~3.8 s streaming CLI / ~2.02 s in-browser CDP).
* **Peak Memory Overhead**: **194.37 MB** peak observed JS heap in Chrome under full dataset ingestion.
* **Large-Scale Topological Search**: On dense graph scale (405,000 transactions over 105,820 accounts), completed in **24.01s** with **494.59 MB** peak heap.
* **60 FPS Canvas Rendering**: Deterministic pruning of top-60 highest risk nodes guarantees interactive graph visualization without UI thread lockup.

---

## 🎯 Detection Typologies & Benchmark Results

Evaluated across 5 fixed random seeds (`[42, 101, 777, 2024, 9999]`) on 70% tuning / 30% held-out test splits ($N_{\text{held-out background}} = 188,396$ accounts, decision threshold $\ge 60$):

| Evaluation Suite | Typology Scope | Planted-Pattern Recall (Mean [Range]) | F1 Score on Planted Splits | False Positive Rate on Assumed-Clean Background | Governance & Generalization Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Suite B (Adversarial Generalization)** | 13 Adversarial Typologies | **31.0%** [29.1%, 32.4%] | **47.3%** | 0.0006% (~1.1 / 188,396) | Detects length-4 cycles, length-5 cycles, 6-hop chains, and relays with benign noise. Frozen before Stage 2 changes. |
| **Suite A (Standard & Adversarial)** | 9 Core Typologies | **66.7%** [66.1%, 67.4%] | **80.0%** | 0.0006% (~1.1 / 188,396) | Standard pattern recall (**79.8%**) synthetic benchmark; adversarial variant recall is **50.4%**. |

---

## 🌟 Key Architecture & Capabilities

### 1. Transaction Ingestion & Normalization (`frontend/src/domain/transactions/`)
- Tolerates 20+ bank statement header aliases, whitespace variance, BOM signatures, and currency formatting.
- Row-isolated synthetic identifier synthesis (`UNKNOWN-BENEFICIARY-ROW-*`) prevents false node collisions.
- Strictly validates positive amounts (never silently converts invalid values to 0).

### 2. Explainable 11-Signal Risk Engine (`frontend/src/domain/risk/`)
- Pure, deterministic scoring bounded between [0, 100] without stochastic jitter.
- Evaluates 11 forensic signals:
  1. **Structuring** (hard & soft threshold sub-bands)
  2. **Repeated Round Amounts**
  3. **High Velocity / Rapid Conduits**
  4. **Volume Share**
  5. **Transaction Count Spike**
  6. **Fan-In Dispersal**
  7. **Fan-Out Aggregation**
  8. **Temporal Pass-Through Relays** (credit-to-debit turnaround with fee retention tolerance)
  9. **Crypto On/Off-Ramp Exits**
  10. **Geographic Anomalies & Jurisdictional Risk**
  11. **Closed Topological Cycles** (`↺`)

### 3. Directed Graph Intelligence (`frontend/src/domain/graph/`)
- Pure graph model with bounded Breadth-First Search (`findPaths`) capped at 5 hops and 50 paths to guarantee zero browser freezes.
- Topological cycle detection (`↺`) discovers circular layering (lengths 2 to 5 hops) with deterministic neighbor exploration capped at `MAX_NEIGHBORS = 30`.
- Risk-ranked graph rendering limits canvas to the top 60 high-risk nodes to maintain silky smooth 60 FPS.

### 4. Zero-PII AI Analyst & Privacy by Design
- **Zero Raw PII to External LLMs**: Browser-only Account ID Aliasing converts real account IDs, names, and identifiers to synthetic tokens (`ANON-ACC-xxx`) before dispatching aggregated summaries to Google Gemini.
- **Client-Side Secret Isolation**: Gemini API keys are never bundled into production builds; investigators store keys securely in their personal browser `localStorage` or rely on the deterministic fallback engine.
- **Injection Protection**: Automatic sanitization protects against DOM XSS (`escapeHtml`) on Leaflet maps and neutralizes CSV Formula Injection (`=`, `+`, `-`, `@`, `\t`, `\r` prefixes escaped).

### 5. Investigative Dossiers & Persistence
- Complete case reporting with client-side pagination (50 accounts/page).
- Exportable audit dossiers in sanitized CSV and JSON formats.
- Serverless case persistence via Express REST API and Neon PostgreSQL (`DATABASE_URL`).

---

## 🔑 Environment Variables

### Frontend (`frontend/.env.local` - Optional)
```env
# Optional: Decoupled Backend Proxy URL (defaults to http://localhost:3001/api)
VITE_API_BASE=http://localhost:3001/api
```

### Backend (`backend/.env` - Optional)
```env
PORT=3001
# Optional: Neon Serverless PostgreSQL connection string
DATABASE_URL=postgresql://user:password@ep-sample-pooler.us-east-2.aws.neon.tech/finshield?sslmode=require
CORS_ORIGIN=http://localhost:5173
```
> *If `DATABASE_URL` is omitted, the backend runs in a graceful decoupled stub mode for local testing without crashing.*

---

## ⚠️ Known Scope & Limitations

1. **No Fraud Labels in Hackathon Data**: The hackathon transaction dataset is unlabelled without ground-truth judicial proof; alerts serve as forensic triage indicators for investigators.
2. **Sparse Graph Topology**: Counterparties derived from unstructured narrations create a fragmented graph where 91.1% of accounts appear in only 1 transaction.
3. **Account Normalization Merging**: Removing non-digits during ingestion (`.replace(/\D/g, '')`) can merge certain fee identifiers or composite transaction strings.
4. **Synthetic Benchmark Calibration**: Planted-pattern detection recall is sensitive to variance outside calibrated structuring windows ($>\$49,000$) or turnaround limits ($>3$ days).

---

## 📄 License

This project is licensed under the **MIT License**.
