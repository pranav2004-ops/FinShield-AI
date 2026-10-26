# FinShield-AI Developer Workflow & Verification Guide

This document outlines engineering standards, testing practices, environment handling, and verification procedures for FinShield-AI contributors.

---

## 1. Development Principles

1. **Pure Domain Modules**:
   - Files in `src/domain/` (`transactions/`, `risk/`, `graph/`, `reports/`) must remain pure JavaScript with zero DOM or UI dependencies.
   - Algorithms must be deterministic and mathematical.
2. **Privacy First**:
   - Never log, store, or transmit raw transaction rows or personal identifiable customer information to external APIs.
3. **No Hardcoded Secrets**:
   - Never hardcode or commit API keys, database credentials, or secret tokens.
   - Front-end source code must **never** read secret API keys through `import.meta.env` as Vite bakes static environment variables directly into client-side production JavaScript chunks.

---

## 2. Local Setup & Execution

### Frontend Workspace (`frontend/`)
```bash
cd frontend
npm install
npm run dev
```
Runs Vite development server on port 5173 with Hot Module Replacement.

### Backend Workspace (`backend/`)
```bash
cd backend
npm install
npm start
```
Runs Express REST service on port 3001.

---

## 3. Verification & Testing Procedures

Before opening a pull request or submitting code changes, execute all non-destructive test suites:

### 1. Frontend Test Suite
```bash
npm test --prefix frontend
```
Runs Vitest across 14 test suites covering:
- Ingestion normalization & schema resilience (`normalize.test.js`, `validate.test.js`)
- Pure risk signal logic & score determinism (`signals.test.js`, `score.test.js`)
- Directed graph traversal & cycle detection (`graph.test.js`)
- High-volume transaction equivalence (`performanceEquivalence.test.js`)
- Offline fallbacks & network resilience (`resilience.test.js`)
- DOM XSS & CSV formula injection security sanitization (`security.test.js`)
- AI adapter deduplication & fallback behavior (`aiAdapter.test.js`)

### 2. Backend Test Suite
```bash
npm test --prefix backend
```
Runs native Node.js test runner (`node:test`) verifying:
- Input validation & rejection on invalid payloads (`test/cases.test.js`)
- Graceful offline operation when database credentials are not present
- Schema DDL validation & migration sequencing (`test/schema.test.js`)

### 3. Production Bundle Verification
```bash
npm run build --prefix frontend
```
Confirms Vite transforms and tree-shakes all modules cleanly into `frontend/dist/`.

---

## 4. Environment Variables Reference

| Variable | Location | Purpose | Required? |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `frontend/.env.local` | Proxy URL for backend API calls | No (defaults to `http://localhost:3001`) |
| `PORT` | `backend/.env` | Express server port | No (defaults to `3001`) |
| `CORS_ORIGIN` | `backend/.env` | Allowed origin for frontend requests | No (defaults to `http://localhost:5173`) |
| `DATABASE_URL` | `backend/.env` | Neon PostgreSQL connection string | No (backend defaults to graceful stub mode) |
| `FINSHIELD_API_KEY` | Browser `localStorage` | Optional user-supplied Gemini API key | No (defaults to local forensic rule engine) |

