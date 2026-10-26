import { useState, useEffect, useRef, useCallback, useMemo, createContext, useContext } from "react";
// ─── Domain modules (Phase 2) ───────────────────────────────────────────────────
import { normalizeRows } from "./domain/transactions/normalize.js";
import { validateFileStructure, buildImportSummary } from "./domain/transactions/validate.js";
import { scoreAccount } from "./domain/risk/score.js";
import { buildGraph, layoutNodes } from "./domain/graph/buildGraph.js";
import { buildAdjacency, findPaths, getNeighbors, detectCycles, MAX_HOP_DEPTH, MAX_PATHS } from "./domain/graph/paths.js";
// ─── AI adapter & Aliasing (Zero PII) ─────────────────────────────────────────
import { callAI as _adapterCallAI, isAIConfigured, buildFallbackResponse } from "./services/ai/aiAdapter.js";
import { createAccountAliaser } from "./domain/ai/aliasing.js";
// ─── Report builder (Phase 4) ────────────────────────────────────────────────
import { buildReport, reportToCSV, reportToJSON, downloadText } from "./domain/reports/formatReport.js";
// ─── Security Sanitization (Phase 13) ──────────────────────────────────────────
import { escapeHtml, sanitizeCsvCell } from "./utils/sanitize.js";
// ─── API Client (Phase 12) ────────────────────────────────────────────────────
import { saveInvestigationCase, fetchSavedCases } from "./services/api/apiClient.js";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, RadarChart, Radar,
  PolarGrid, PolarAngleAxis, PolarRadiusAxis
} from "recharts";

// ─── THEME ─────────────────────────────────────────────────────────────────────
const THEMES = {
  dark: {
    "--bg":         "#020817",
    "--bg2":        "#0d1b2e",
    "--surface":    "#0a1628",
    "--surface2":   "#0f1f35",
    "--border":     "#1e3a5f",
    "--text":       "#e2e8f0",
    "--text2":      "#94a3b8",
    "--text3":      "#475569",
    "--accent":     "#00ff88",
    "--accent2":    "#10b981",
    "--danger":     "#ff4444",
    "--warn":       "#fbbf24",
    "--info":       "#60a5fa",
    "--nav-bg":     "#050d1a",
    "--nav-active": "#00ff88",
    "--glow":       "rgba(0,255,136,0.12)",
    "--glow2":      "rgba(0,255,136,0.06)",
    "--shadow":     "rgba(0,0,0,0.5)",
    "--overlay":    "rgba(2,8,23,0.85)",
  },
  light: {
    "--bg":         "#f0f4f8",
    "--bg2":        "#e2e8f0",
    "--surface":    "#ffffff",
    "--surface2":   "#f8fafc",
    "--border":     "#cbd5e1",
    "--text":       "#0f172a",
    "--text2":      "#475569",
    "--text3":      "#94a3b8",
    "--accent":     "#059669",
    "--accent2":    "#10b981",
    "--danger":     "#dc2626",
    "--warn":       "#d97706",
    "--info":       "#2563eb",
    "--nav-bg":     "#ffffff",
    "--nav-active": "#059669",
    "--glow":       "rgba(5,150,105,0.12)",
    "--glow2":      "rgba(5,150,105,0.06)",
    "--shadow":     "rgba(15,23,42,0.12)",
    "--overlay":    "rgba(240,244,248,0.92)",
  }
};

// ─── GLOBAL CSS ────────────────────────────────────────────────────────────────
const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;600;700&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  html, body, #root { height: 100%; overflow: hidden; }
  body { font-family: 'DM Sans', system-ui, sans-serif; overflow: hidden; background: var(--bg); color: var(--text); transition: background 0.25s, color 0.25s; }

  /* Animations */
  @keyframes pulse        { 0%,100%{opacity:1}    50%{opacity:0.35} }
  @keyframes slideUp      { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:none} }
  @keyframes fadeIn       { from{opacity:0}        to{opacity:1} }
  @keyframes scaleIn      { from{opacity:0;transform:scale(0.96)} to{opacity:1;transform:scale(1)} }
  @keyframes glowPulse    { 0%,100%{box-shadow:0 0 10px var(--glow)} 50%{box-shadow:0 0 28px var(--glow),0 0 48px var(--glow2)} }
  @keyframes aiBounce     { 0%,100%{transform:translateY(0);opacity:0.3} 50%{transform:translateY(-5px);opacity:1} }
  @keyframes tickerScroll { 0%{transform:translateX(0)} 100%{transform:translateX(-50%)} }
  @keyframes spin         { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
  @keyframes barFill      { from{width:0} to{width:var(--w)} }
  @keyframes shimmer      { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
  @keyframes dropZoneAnim { 0%,100%{border-color:var(--border)} 50%{border-color:var(--accent)} }

  .anim-slideup  { animation: slideUp 0.25s ease forwards; display:flex; flex-direction:column; min-height:100%; }
  .anim-fadein   { animation: fadeIn 0.2s ease both; }
  .anim-scalein  { animation: scaleIn 0.25s ease both; }
  .anim-glow     { animation: glowPulse 2.5s ease-in-out infinite; }

  /* Scrollbars */
  ::-webkit-scrollbar { width:4px; height:4px; }
  ::-webkit-scrollbar-track { background:transparent; }
  ::-webkit-scrollbar-thumb { background:var(--border); border-radius:2px; }
  ::-webkit-scrollbar-thumb:hover { background:var(--accent); }

  /* Badges */
  .badge { display:inline-flex;align-items:center;gap:3px;padding:2px 7px;border-radius:20px;font-size:10px;font-weight:700;flex-shrink:0;letter-spacing:0.03em;white-space:nowrap; }
  .badge-red    { background:rgba(220,38,38,0.12);  color:var(--danger); border:1px solid rgba(220,38,38,0.25); }
  .badge-yellow { background:rgba(217,119,6,0.12);  color:var(--warn);   border:1px solid rgba(217,119,6,0.25); }
  .badge-green  { background:rgba(16,185,129,0.12); color:#10b981;       border:1px solid rgba(16,185,129,0.25); }
  .badge-blue   { background:rgba(37,99,235,0.12);  color:var(--info);   border:1px solid rgba(37,99,235,0.2); }
  .badge-purple { background:rgba(139,92,246,0.12); color:#8b5cf6;       border:1px solid rgba(139,92,246,0.2); }

  /* Cards */
  .card { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:20px; box-shadow:0 1px 4px var(--shadow); transition:box-shadow 0.2s, border-color 0.2s; }
  .card:hover { box-shadow:0 4px 18px var(--shadow); }
  .card-flat { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:20px; }

  /* Buttons */
  .btn { padding:8px 16px; border-radius:8px; border:none; cursor:pointer; font-family:inherit; font-size:13px; font-weight:500; transition:all 0.18s; display:inline-flex; align-items:center; gap:6px; white-space:nowrap; }
  .btn-primary { background:var(--accent); color:#000; font-weight:600; }
  .btn-primary:hover { filter:brightness(1.1); box-shadow:0 4px 14px var(--glow); }
  .btn-ghost   { background:var(--bg2); color:var(--text2); border:1px solid var(--border); }
  .btn-ghost:hover { border-color:var(--accent); color:var(--accent); }
  .btn-outline { background:transparent; border:1px solid var(--border); color:var(--text); }
  .btn-outline:hover { border-color:var(--accent); color:var(--accent); }
  .btn-danger  { background:var(--danger); color:#fff; }
  .btn-danger:hover { filter:brightness(1.1); }
  .btn:disabled { opacity:0.5; cursor:not-allowed; pointer-events:none; }

  /* Inputs */
  .inp { padding:9px 13px; border-radius:8px; border:1px solid var(--border); background:var(--bg2); color:var(--text); font-family:inherit; font-size:13px; outline:none; transition:border-color 0.18s, box-shadow 0.18s; width:100%; }
  .inp:focus { border-color:var(--accent); box-shadow:0 0 0 3px var(--glow2); }
  select.inp { appearance:none; -webkit-appearance:none; background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E"); background-repeat:no-repeat; background-position:right 10px center; padding-right:30px; cursor:pointer; }

  /* Tables */
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th { text-align:left; padding:9px 14px; font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:0.06em; color:var(--text3); border-bottom:1px solid var(--border); background:var(--bg2); white-space:nowrap; }
  td { padding:10px 14px; border-bottom:1px solid var(--border); color:var(--text2); vertical-align:middle; }
  tr:last-child td { border-bottom:none; }
  tr:hover td { background:var(--bg2); }

  /* Range inputs */
  input[type=range] { width:100%; -webkit-appearance:none; height:5px; border-radius:3px; background:var(--border); outline:none; cursor:pointer; accent-color:var(--accent); }
  input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width:15px; height:15px; border-radius:50%; background:var(--accent); cursor:pointer; }

  /* Topbar */
  .topbar { display:flex; align-items:center; justify-content:space-between; padding:0 20px; height:58px; border-bottom:1px solid var(--border); background:var(--surface); position:sticky; top:0; z-index:100; transition:background 0.25s, border-color 0.25s; flex-shrink:0; backdrop-filter:blur(8px); }

  /* Mono */
  .mono { font-family:'JetBrains Mono',monospace; }

  /* Shimmer skeleton */
  .skeleton { background:linear-gradient(90deg,var(--bg2) 25%,var(--border) 50%,var(--bg2) 75%); background-size:200% 100%; animation:shimmer 1.4s infinite; border-radius:6px; }

  /* Drop zone */
  .drop-zone { border:2px dashed var(--border); border-radius:14px; padding:40px; text-align:center; cursor:pointer; transition:all 0.2s; }
  .drop-zone:hover, .drop-zone.drag-over { border-color:var(--accent); background:var(--glow2); animation:dropZoneAnim 1.5s ease-in-out infinite; }

  input::placeholder { color: var(--text3); }

  /* Risk bar */
  .risk-bar-wrap { width:100%; height:5px; background:var(--border); border-radius:3px; overflow:hidden; }
  .risk-bar-fill { height:100%; border-radius:3px; transition:width 0.6s ease; }

  /* Sidebar */
  .sidebar { width:234px; min-height:100vh; background:var(--nav-bg); display:flex; flex-direction:column; position:fixed; left:0; top:0; z-index:200; border-right:1px solid var(--border); transition:width 0.25s cubic-bezier(0.4,0,0.2,1), box-shadow 0.25s; overflow:hidden; }
  .sidebar.collapsed { width:56px; }
  
  .sidebar-label { transition:opacity 0.2s, width 0.2s; white-space:nowrap; overflow:hidden; }
  .sidebar.collapsed .sidebar-label { opacity:0; width:0; pointer-events:none; }
  .sidebar.collapsed .sidebar-section { opacity:0; height:0; overflow:hidden; padding:0; }
  .nav-item { display:flex; align-items:center; gap:10px; padding:8px 12px; border-radius:8px; cursor:pointer; transition:all 0.18s; font-size:13px; font-weight:500; color:var(--text3); border:1px solid transparent; }
  .nav-item:hover { background:var(--bg2); color:var(--text2); }
  .nav-item.active { background:rgba(16,185,129,0.12); color:var(--nav-active); border-color:rgba(16,185,129,0.2); }

  /* Tag pill */
  .tag { display:inline-flex; align-items:center; padding:2px 8px; border-radius:20px; font-size:11px; font-weight:600; background:var(--bg2); border:1px solid var(--border); color:var(--text3); }

  /* Tab content wrapper */
  .tab-content { display:flex; flex-direction:column; min-height:100%; }

  /* Responsive grid helpers */
  .grid-4 { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:14px; }
  .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
  .grid-5 { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:12px; }
  @media(max-width:1100px) { .grid-4 { grid-template-columns:repeat(2,minmax(0,1fr)); } }
  @media(max-width:900px)  { .grid-2 { grid-template-columns:1fr; } .grid-5 { grid-template-columns:repeat(3,minmax(0,1fr)); } }
  @media(max-width:700px)  { .grid-4 { grid-template-columns:1fr 1fr; } }
`;

// ─── SAMPLE DATA ───────────────────────────────────────────────────────────────
const SAMPLE_DATA = [
  {Account_Name:"Ravi Kumar",    From_Account:"ACC-4821", To_Account:"ACC-1192",    Amount:234000, Time_of_Activity:"2025-01-14 02:14", Location:"Mumbai"},
  {Account_Name:"Ravi Kumar",    From_Account:"ACC-4821", To_Account:"ACC-7731",    Amount:187500, Time_of_Activity:"2025-01-14 02:31", Location:"Mumbai"},
  {Account_Name:"Priya Sharma",  From_Account:"ACC-9901", To_Account:"ACC-4821",    Amount:310000, Time_of_Activity:"2025-01-14 01:45", Location:"Delhi"},
  {Account_Name:"Priya Sharma",  From_Account:"ACC-9901", To_Account:"ACC-1192",    Amount:198000, Time_of_Activity:"2025-01-14 03:10", Location:"Delhi"},
  {Account_Name:"Priya Sharma",  From_Account:"ACC-9901", To_Account:"ACC-7731",    Amount:220000, Time_of_Activity:"2025-01-14 03:22", Location:"Moscow"},
  {Account_Name:"Amit Verma",    From_Account:"ACC-1192", To_Account:"ACC-3310",    Amount:98000,  Time_of_Activity:"2025-01-14 03:01", Location:"Mumbai"},
  {Account_Name:"Amit Verma",    From_Account:"ACC-1192", To_Account:"ACC-6671",    Amount:89000,  Time_of_Activity:"2025-01-14 03:45", Location:"Dubai"},
  {Account_Name:"Neha Singh",    From_Account:"ACC-7731", To_Account:"ACC-5542",    Amount:175000, Time_of_Activity:"2025-01-14 04:12", Location:"Chennai"},
  {Account_Name:"Neha Singh",    From_Account:"ACC-7731", To_Account:"CRYPTO-USDT", Amount:95200,  Time_of_Activity:"2025-01-14 04:38", Location:"Unknown"},
  {Account_Name:"Kiran Rao",     From_Account:"ACC-3310", To_Account:"ACC-6671",    Amount:76000,  Time_of_Activity:"2025-01-14 05:00", Location:"Hyderabad"},
  {Account_Name:"Vikram Das",    From_Account:"ACC-5542", To_Account:"ACC-2290",    Amount:142000, Time_of_Activity:"2025-01-14 06:00", Location:"Bangalore"},
  {Account_Name:"Sunita Patel",  From_Account:"ACC-2290", To_Account:"ACC-3310",    Amount:38000,  Time_of_Activity:"2025-01-14 07:15", Location:"Ahmedabad"},
  {Account_Name:"Rahul Mehta",   From_Account:"ACC-6671", To_Account:"CRYPTO-USDT", Amount:62000,  Time_of_Activity:"2025-01-14 08:30", Location:"Unknown"},
  {Account_Name:"Deepa Nair",    From_Account:"ACC-0011", To_Account:"ACC-4821",    Amount:500000, Time_of_Activity:"2025-01-14 00:55", Location:"Kolkata"},
  {Account_Name:"Deepa Nair",    From_Account:"ACC-0011", To_Account:"ACC-9901",    Amount:480000, Time_of_Activity:"2025-01-14 01:02", Location:"Kolkata"},
  {Account_Name:"Arjun Tiwari",  From_Account:"ACC-8812", To_Account:"ACC-5542",    Amount:27000,  Time_of_Activity:"2025-01-14 09:00", Location:"Pune"},
  {Account_Name:"Meera Joshi",   From_Account:"ACC-7531", To_Account:"ACC-2290",    Amount:15000,  Time_of_Activity:"2025-01-14 10:30", Location:"Jaipur"},
];

const NODE_COLORS = { critical:"#ef4444", high:"#f97316", medium:"#f59e0b", low:"#10b981", safe:"#3b82f6" };

// ─── DETERMINISTIC NAME GENERATOR ─────────────────────────────────────────────
const FIRST_NAMES = [
  "Aarav","Aditi","Akash","Amit","Ananya","Anil","Anjali","Arjun","Aryan","Ashok",
  "Deepa","Deepak","Divya","Gaurav","Geeta","Harish","Isha","Karan","Kavita","Kiran",
  "Kunal","Lakshmi","Manish","Meera","Mohit","Neeraj","Neha","Nikhil","Pooja","Pradeep",
  "Priya","Rahul","Raj","Rajesh","Rakesh","Ravi","Rohit","Sachin","Sanjay","Sangeeta",
  "Seema","Shweta","Sneha","Sunil","Sunita","Suresh","Swati","Tanya","Usha","Vikram",
  "Vinod","Vishal","Vivek","Yash","Zara","Abhishek","Aisha","Alok","Amita","Ankit"
];
const LAST_NAMES = [
  "Agarwal","Banerjee","Bhat","Chandra","Chopra","Das","Desai","Dubey","Dutta","Gandhi",
  "Gupta","Iyer","Jain","Joshi","Kapoor","Kaur","Khan","Kumar","Malhotra","Mehta",
  "Mishra","Nair","Patel","Pillai","Rao","Reddy","Saxena","Shah","Sharma","Singh",
  "Sinha","Soni","Srivastava","Thakur","Tiwari","Trivedi","Varma","Verma","Yadav","Prasad"
];

function generateName(accountId) {
  // Hash the account ID to get a stable index
  let hash = 0;
  for (let i = 0; i < accountId.length; i++) {
    hash = ((hash << 5) - hash) + accountId.charCodeAt(i);
    hash |= 0;
  }
  const h = Math.abs(hash);
  const first = FIRST_NAMES[h % FIRST_NAMES.length];
  const last  = LAST_NAMES[(h >> 4) % LAST_NAMES.length];
  return `${first} ${last}`;
}

// ─── ANALYSIS ENGINE (Phase 2: delegates to domain modules) ───────────────────
// analyzeTransactions wraps the pure domain modules with async batching and
// memory optimizations to scale to 400,000+ transaction datasets without freezing.
async function analyzeTransactions(rows, onProgress) {
  if (!rows || rows.length === 0) return {
    accounts: [], risky: [], mules: [], rawRows: [], normalizedRows: [], graph: null,
    summary: { total:0, critical:0, high:0, medium:0, muleCount:0, totalVolume:0, cryptoExits:0, nightTxs:0, avgRisk:0 }
  };

  onProgress?.({ stage: "Normalizing transactions…", percent: 10 });
  await new Promise(r => setTimeout(r, 0));

  // ── Normalize rows through the domain layer ──────────────────────────────────
  const { accepted, rejected } = normalizeRows(rows);
  if (rows && rows.length > 0 && accepted.length === 0) {
    const topReason = rejected[0]?.reasons?.[0] || "Invalid file format or missing required account/amount columns.";
    const err = new Error(`All ${rows.length} rows were rejected: ${topReason}`);
    err.rejectionCount = rejected.length;
    err.topReason = topReason;
    throw err;
  }
  const goodRows = accepted;
  const isLarge = goodRows.length > 10000;

  onProgress?.({ stage: "Aggregating account networks…", percent: 30 });
  await new Promise(r => setTimeout(r, 0));

  // ── Build account aggregates ─────────────────────────────────────────────────
  const accs = {};
  const nameLookup = {};

  for (let idx = 0; idx < goodRows.length; idx++) {
    const row = goodRows[idx];
    const from = row.fromAccount;
    const to   = row.toAccount;
    const amt  = row.amount;
    const loc  = row.location || "Unknown";
    const name = row.accountName || "";
    const hour = row.timestampValid && row.timestamp && row.timestampPrecision === "datetime"
      ? (() => { try { return new Date(row.timestamp).getUTCHours(); } catch { return -1; } })()
      : -1;

    if (from && name && name !== from) nameLookup[from] = name;

    const initAcc = id => {
      if (!accs[id]) accs[id] = {
        id, sent: 0, received: 0, txCount: 0,
        destinations: new Set(), sources: new Set(),
        amounts: [], hours: [], locations: new Set(),
        cryptoExits: 0,
        firstIn: null, lastIn: null, firstInMs: 0, lastInMs: 0,
        firstOut: null, lastOut: null, firstOutMs: 0, lastOutMs: 0,
        inflows: [],
        outflows: []
      };
    };

    initAcc(from);
    initAcc(to);

    const ts = row.timestampValid && row.timestamp ? row.timestamp : null;
    const tsMs = ts ? (() => { try { return new Date(ts).getTime() || 0; } catch { return 0; } })() : 0;

    const aFrom = accs[from];
    aFrom.sent += amt;
    aFrom.txCount += 1;
    if (!isLarge || aFrom.amounts.length < 50) aFrom.amounts.push(amt);
    aFrom.destinations.add(to);
    if (hour >= 0) aFrom.hours.push(hour);
    aFrom.locations.add(loc);
    if (to.startsWith("CRYPTO")) aFrom.cryptoExits++;
    if (tsMs > 0) {
      if (aFrom.firstOutMs === 0 || tsMs < aFrom.firstOutMs) { aFrom.firstOutMs = tsMs; aFrom.firstOut = ts; }
      if (tsMs > aFrom.lastOutMs) { aFrom.lastOutMs = tsMs; aFrom.lastOut = ts; }
    }
    if (!isLarge || aFrom.outflows.length < 20) {
      aFrom.outflows.push({ from, to, amount: amt, timestamp: ts, tsMs, txId: row.transactionId, location: loc, rawRow: row.sourceRow, narr: row.metadata?.NARRATION || "" });
    }

    const aTo = accs[to];
    aTo.received += amt;
    aTo.sources.add(from);
    if (tsMs > 0) {
      if (aTo.firstInMs === 0 || tsMs < aTo.firstInMs) { aTo.firstInMs = tsMs; aTo.firstIn = ts; }
      if (tsMs > aTo.lastInMs) { aTo.lastInMs = tsMs; aTo.lastIn = ts; }
    }
    if (!isLarge || aTo.inflows.length < 20) {
      aTo.inflows.push({ from, to, amount: amt, timestamp: ts, tsMs, txId: row.transactionId, location: loc, rawRow: row.sourceRow, narr: row.metadata?.NARRATION || "" });
    }

    if (isLarge && idx % 35000 === 0 && idx > 0) {
      const pct = 30 + Math.round((idx / goodRows.length) * 30);
      onProgress?.({ stage: `Aggregating accounts… (${idx.toLocaleString()} / ${goodRows.length.toLocaleString()})`, percent: pct });
      await new Promise(r => setTimeout(r, 0));
    }
  }

  const totalVolume = Object.values(accs).reduce((s, a) => s + a.sent + a.received, 0) || 1;
  const accList = Object.values(accs);

  onProgress?.({ stage: "Evaluating 10 behavioral risk signals…", percent: 65 });
  await new Promise(r => setTimeout(r, 0));

  // ── Score each account via domain scoreAccount() ────────────────────────────
  const scored = [];
  const emptySignals = [];

  for (let idx = 0; idx < accList.length; idx++) {
    const acc = accList[idx];
    const fanOut = acc.destinations.size;
    const fanIn = acc.sources.size;

    const aggregate = {
      id:          acc.id,
      sent:        acc.sent,
      received:    acc.received,
      txCount:     acc.txCount,
      amounts:     acc.amounts,
      hours:       acc.hours,
      locations:   [...acc.locations],
      cryptoExits: acc.cryptoExits,
      fanOut,
      fanIn,
    };

    const { riskScore, riskLevel, flags, signals } = scoreAccount(aggregate, totalVolume);

    const volumeShare = (acc.sent + acc.received) / totalVolume;
    const nightTxs   = acc.hours.filter(h => h >= 0 && h < 6).length;
    const nightRatio  = acc.hours.length > 0 ? nightTxs / acc.hours.length : 0;
    const roundCount  = acc.amounts.filter(a => a % 1000 === 0 || a % 5000 === 0).length;
    const roundRatio  = acc.amounts.length > 0 ? roundCount / acc.amounts.length : 0;
    const avgAmt      = acc.amounts.length > 0 ? acc.amounts.reduce((a,b)=>a+b,0)/acc.amounts.length : 0;
    const isRelayMule = fanOut >= 2 && fanIn >= 1 && acc.sent > 0 && acc.received > 0;
    const isFanOutMule = fanOut >= 3 && acc.sent > 0 && (acc.cryptoExits > 0 || nightRatio > 0.3 || acc.locations.size > 2);
    const isStatementOwner = acc.isStatementOwner || (acc.txCount > 5000 && (fanOut > 1000 || fanIn > 1000));
    const isMuleCandidate = !isStatementOwner && (isRelayMule || isFanOutMule);

    let turnaroundMs = null;
    let turnaroundSpeedLabel = "N/A";
    if (acc.firstInMs > 0 && acc.firstOutMs > 0) {
      const diff = Math.abs(acc.firstOutMs - acc.firstInMs);
      turnaroundMs = diff;
      const hours = diff / (1000 * 60 * 60);
      if (hours <= 2) turnaroundSpeedLabel = "⚡ Ultra-Fast Pass-Through (rapid turnaround)";
      else if (hours <= 12) turnaroundSpeedLabel = "⚡ Rapid Relay (sub-day)";
      else if (hours <= 24) turnaroundSpeedLabel = "⚠️ Same-Day Dispersion";
      else if (hours <= 72) turnaroundSpeedLabel = "⏱️ Fast Drainage (< 3 days)";
      else turnaroundSpeedLabel = "Standard Hold Period";
    }

    scored.push({
      id:           acc.id,
      name:         nameLookup[acc.id] || generateName(acc.id),
      txCount:      acc.txCount,
      sent:         acc.sent,
      received:     acc.received,
      netFlow:      acc.received - acc.sent,
      destinations: fanOut,
      sources:      fanIn,
      locations:    [...acc.locations],
      cryptoExits:  acc.cryptoExits,
      nightRatio:   Math.round(nightRatio * 100),
      roundRatio:   Math.round(roundRatio * 100),
      avgAmt,
      riskScore,
      riskLevel,
      flags,
      signals:      (riskScore > 0 || !isLarge) ? signals : emptySignals,
      isMule:       isMuleCandidate && (riskLevel === "high" || riskLevel === "critical"),
      isStatementOwner,
      volumeShare:  Math.round(volumeShare * 100),
      firstIn:      acc.firstIn,
      lastIn:       acc.lastIn,
      firstOut:     acc.firstOut,
      lastOut:      acc.lastOut,
      turnaroundMs,
      turnaroundSpeedLabel,
      inflows:      acc.inflows,
      outflows:     acc.outflows,
    });

    if (isLarge && idx % 35000 === 0 && idx > 0) {
      const pct = 65 + Math.round((idx / accList.length) * 20);
      onProgress?.({ stage: `Evaluating risk signals… (${idx.toLocaleString()} / ${accList.length.toLocaleString()})`, percent: pct });
      await new Promise(r => setTimeout(r, 0));
    }
  }

  scored.sort((a, b) => b.riskScore - a.riskScore);

  const risky = scored.filter(a => a.riskScore >= 35);
  const mules = scored.filter(a => a.isMule);

  onProgress?.({ stage: "Building money network graph…", percent: 88 });
  await new Promise(r => setTimeout(r, 0));

  // Build graph data from normalized rows + scored accounts
  // For massive datasets (> 600 nodes), focus the graph on the top-risk / mule / crypto nodes
  let graphRows = goodRows;
  let graphAccounts = scored;
  if (scored.length > 500) {
    const focusAccounts = scored.slice(0, 300);
    const focusSet = new Set(focusAccounts.map(a => a.id));
    mules.forEach(m => focusSet.add(m.id));
    graphAccounts = scored.filter(a => focusSet.has(a.id));
    graphRows = goodRows.filter(r => focusSet.has(r.fromAccount) && focusSet.has(r.toAccount));
  }
  const graphData = buildGraph(graphRows, graphAccounts);

  onProgress?.({ stage: "Analysis complete!", percent: 100 });
  await new Promise(r => setTimeout(r, 0));

  return {
    accounts: scored,
    risky,
    mules,
    rawRows: rows.length < 5000 ? rows : rows.slice(0, 100),
    normalizedRows: goodRows.length < 5000 ? goodRows : goodRows.slice(0, 100),
    graph: graphData,
    summary: {
      total:         scored.length,
      critical:      scored.filter(a => a.riskLevel === "critical").length,
      high:          scored.filter(a => a.riskLevel === "high").length,
      medium:        scored.filter(a => a.riskLevel === "medium").length,
      muleCount:     mules.length,
      totalVolume,
      cryptoExits:   goodRows.filter(r => r.toAccount && r.toAccount.startsWith("CRYPTO")).length,
      nightTxs:      goodRows.filter(r => { try { if (!r.timestampValid || r.timestampPrecision !== "datetime") return false; const h=new Date(r.timestamp).getUTCHours(); return h>=0&&h<6; } catch{return false;} }).length,
      avgRisk:       scored.length > 0 ? Math.round(scored.reduce((s,a)=>s+a.riskScore,0)/scored.length) : 0,
    }
  };
}

// ─── CSV / XLSX PARSER ─────────────────────────────────────────────────────────
async function parseFile(file, onProgress) {
  const ext = file.name.split(".").pop().toLowerCase();

  if (ext === "csv" || ext === "txt") {
    const parseCSVLine = (line) => {
      const result = []; let cur = ""; let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { inQ = !inQ; }
        else if (ch === ',' && !inQ) { result.push(cur.trim()); cur = ""; }
        else { cur += ch; }
      }
      result.push(cur.trim());
      return result;
    };

    // If file is smaller than 2MB, fast parse
    if (file.size < 2 * 1024 * 1024) {
      const text = await file.text();
      const lines = text.trim().split("\n").filter(l => l.trim());
      if (lines.length < 2) throw new Error("File is empty or has no data rows.");
      const headers = parseCSVLine(lines[0]);
      return lines.slice(1).map(line => {
        const vals = parseCSVLine(line);
        const obj = {};
        for (let i = 0; i < headers.length; i++) {
          obj[headers[i]] = vals[i] || "";
        }
        return obj;
      });
    }

    // For large files (e.g. 40MB+ merged dataset), stream and parse in chunks to keep UI 100% responsive
    const CHUNK_SIZE = 2 * 1024 * 1024; // 2MB
    let offset = 0;
    let remainder = "";
    let headers = null;
    const rows = [];

    while (offset < file.size) {
      const slice = file.slice(offset, offset + CHUNK_SIZE);
      const chunkText = remainder + await slice.text();
      offset += CHUNK_SIZE;

      const lines = chunkText.split("\n");
      remainder = lines.pop(); // keep last incomplete line

      let startIdx = 0;
      if (!headers && lines.length > 0) {
        const firstLine = lines[0].trim();
        if (firstLine) {
          headers = parseCSVLine(firstLine);
          startIdx = 1;
        }
      }

      if (headers) {
        for (let i = startIdx; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          const vals = parseCSVLine(line);
          const obj = {};
          for (let j = 0; j < headers.length; j++) {
            obj[headers[j]] = vals[j] || "";
          }
          rows.push(obj);
        }
      }

      const pct = Math.min(100, Math.round((offset / file.size) * 100));
      onProgress?.({ stage: `Parsing spreadsheet… ${pct}% (${rows.length.toLocaleString()} rows)`, percent: pct });
      await new Promise(r => setTimeout(r, 0));
    }

    if (remainder && remainder.trim() && headers) {
      const vals = parseCSVLine(remainder.trim());
      const obj = {};
      for (let j = 0; j < headers.length; j++) {
        obj[headers[j]] = vals[j] || "";
      }
      rows.push(obj);
    }

    if (rows.length === 0) throw new Error("File is empty or has no data rows.");
    return rows;
  }

  if (ext === "xlsx" || ext === "xls") {
    // Dynamically load SheetJS from CDN
    await new Promise((res, rej) => {
      if (window.XLSX) { res(); return; }
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
      s.onload = res; s.onerror = () => rej(new Error("Could not load XLSX library."));
      document.head.appendChild(s);
    });
    const buf  = await file.arrayBuffer();
    const wb   = window.XLSX.read(buf, { type:"array" });
    const ws   = wb.Sheets[wb.SheetNames[0]];
    return window.XLSX.utils.sheet_to_json(ws, { raw:false, defval:"" });
  }

  throw new Error(`Unsupported file type: .${ext}`);
}

// ─── ICONS ─────────────────────────────────────────────────────────────────────
const Ic = {
  Dashboard: ()=><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>,
  Upload:    ()=><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>,
  Scan:      ()=><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><rect x="7" y="7" width="10" height="10" rx="1"/></svg>,
  Timeline:  ()=><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/></svg>,
  Network:   ()=><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="5" r="3"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/><line x1="12" y1="8" x2="5" y2="16"/><line x1="12" y1="8" x2="19" y2="16"/></svg>,
  AI:        ()=><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96-.46 2.5 2.5 0 0 1-1.07-4.69A3 3 0 1 1 9.5 2z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96-.46 2.5 2.5 0 0 0 1.07-4.69A3 3 0 1 0 14.5 2z"/></svg>,
  Settings:  ()=><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  Sun:       ()=><svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>,
  Moon:      ()=><svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>,
  Search:    ()=><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>,
  Send:      ()=><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>,
  Close:     ()=><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>,
  Download:  ()=><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  Alert:     ()=><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>,
  MapPin:    ()=><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>,
  Check:     ()=><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>,
  ChevDown:  ()=><svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"/></svg>,
  Table:     ()=><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/></svg>,
  Refresh:   ()=><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>,
  Eye:       ()=><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>,
  Trash:     ()=><svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>,
};

// ─── HELPERS ───────────────────────────────────────────────────────────────────
const fmtAmt = n => n >= 10000000 ? `₹${(n/10000000).toFixed(2)}Cr` : n >= 100000 ? `₹${(n/100000).toFixed(1)}L` : `₹${n.toLocaleString("en-IN")}`;
const fmtDate = d => {
  if (!d) return "—";
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
  } catch { return String(d); }
};
const fmtDuration = ms => {
  if (ms === null || ms === undefined || ms < 0) return "—";
  const mins = Math.round(ms / (1000 * 60));
  if (mins < 60) return `${mins} min${mins !== 1 ? "s" : ""}`;
  const hours = (ms / (1000 * 60 * 60)).toFixed(1);
  if (Number(hours) < 48) return `${hours} hrs`;
  const days = (ms / (1000 * 60 * 60 * 24)).toFixed(1);
  return `${days} days`;
};
const riskBadgeType = l => ({critical:"red",high:"red",medium:"yellow",low:"green",safe:"blue"}[l]||"blue");
const riskBadgeLabel = l => ({critical:"⚡ CRIT",high:"● HIGH",medium:"● MED",low:"● LOW",safe:"✓ SAFE"}[l]||l);

function AiDots() {
  return <div style={{display:"flex",gap:4}}>{[0,0.18,0.36].map((d,i)=><div key={i} style={{width:7,height:7,borderRadius:"50%",background:"var(--accent)",animation:`aiBounce 1.1s ${d}s ease-in-out infinite`}}/>)}</div>;
}

function Toggle({ checked, onChange }) {
  return (
    <div onClick={()=>onChange()} style={{position:"relative",width:42,height:22,flexShrink:0,cursor:"pointer",borderRadius:11,transition:"background 0.22s",background:checked?"var(--accent)":"var(--border)"}}>
      <div style={{position:"absolute",width:16,height:16,top:3,left:checked?23:3,borderRadius:"50%",background:"white",transition:"left 0.22s",boxShadow:"0 1px 3px rgba(0,0,0,0.25)"}}/>
    </div>
  );
}

function Badge({ type="red", style={}, children }) {
  return <span className={`badge badge-${type}`} style={style}>{children}</span>;
}

function SectionLabel({ children, style={} }) {
  return <div style={{fontSize:10,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.09em",color:"var(--text3)",marginBottom:6,...style}}>{children}</div>;
}

function Divider({ my=16 }) {
  return <div style={{height:1,background:"var(--border)",margin:`${my}px 0`}}/>;
}

function RiskScoreRing({ score, size=80 }) {
  const c = score>=75?"#ef4444":score>=55?"#f97316":score>=35?"#f59e0b":score>=15?"#10b981":"#3b82f6";
  const r = (size/2)-6;
  const circ = 2*Math.PI*r;
  const dash = (score/100)*circ;
  return (
    <div style={{position:"relative",width:size,height:size,display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{position:"absolute",top:0,left:0,transform:"rotate(-90deg)"}}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--border)" strokeWidth={5}/>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={c} strokeWidth={5}
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" style={{transition:"stroke-dasharray 0.8s ease"}}/>
      </svg>
      <span style={{position:"relative",fontSize:size*0.22,fontWeight:700,color:c,fontFamily:"'JetBrains Mono',monospace",lineHeight:1}}>{score}%</span>
    </div>
  );
}

// ─── APP CONTEXT ───────────────────────────────────────────────────────────────
const AppCtx = createContext({});
const useApp = () => useContext(AppCtx);

// ── Build notifications from analysisResult ──
function buildNotifications(result) {
  if (!result) return [];
  const { accounts, mules, summary } = result;
  const now = new Date();
  const fmt = (minsAgo) => {
    if (minsAgo < 1) return "just now";
    if (minsAgo < 60) return `${minsAgo}m ago`;
    return `${Math.floor(minsAgo/60)}h ago`;
  };
  const notifs = [];
  let t = 0; // stagger times

  // Import complete (always first)
  notifs.push({ id:"import", icon:"✅", text:`Import complete — ${summary.total} accounts analysed`, time:fmt(t++), read:false, tag:"Import" });

  // Mule detections
  mules.slice(0,3).forEach((a,i) => {
    notifs.push({ id:`mule-${a.id}`, icon:"🎯", text:`Mule account detected: ${a.id} (${a.name}) — ${a.riskScore}% risk`, time:fmt(++t), read:false, tag:"Mule" });
  });
  if (mules.length > 3)
    notifs.push({ id:"mule-more", icon:"🎯", text:`${mules.length - 3} more mule candidates flagged`, time:fmt(++t), read:false, tag:"Mule" });

  // Critical accounts
  accounts.filter(a => a.riskLevel === "critical" && !a.isMule).slice(0,2).forEach(a => {
    notifs.push({ id:`crit-${a.id}`, icon:"⚡", text:`Critical risk: ${a.id} (${a.name}) scored ${a.riskScore}%`, time:fmt(++t), read:false, tag:"Critical" });
  });

  // Crypto exits
  if (summary.cryptoExits > 0)
    notifs.push({ id:"crypto", icon:"🪙", text:`${summary.cryptoExits} crypto exit${summary.cryptoExits>1?"s":""} detected across network`, time:fmt(++t), read:false, tag:"Crypto" });

  // Night transactions
  if (summary.nightTxs > 0)
    notifs.push({ id:"night", icon:"🌙", text:`${summary.nightTxs} night-hour transaction${summary.nightTxs>1?"s":""} flagged (12AM–6AM)`, time:fmt(++t), read:true, tag:"Behavioral" });

  // High avg risk
  if (summary.avgRisk >= 70)
    notifs.push({ id:"avgrisk", icon:"🚨", text:`High average risk score: ${summary.avgRisk}% across all accounts`, time:fmt(++t), read:true, tag:"Summary" });

  // STR reminder if mules found
  if (mules.length > 0)
    notifs.push({ id:"str", icon:"📋", text:`STR filing required — ${mules.length} mule candidate${mules.length>1?"s":""} confirmed`, time:fmt(++t), read:true, tag:"Regulatory" });

  return notifs;
}

// ─── TOPBAR ────────────────────────────────────────────────────────────────────
function TopBar({ title, subtitle, extra }) {
  const { theme, setTheme, toggleSidebar, notifications, setNotifications } = useApp();
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchVal, setSearchVal] = useState("");
  const markAllRead = () => setNotifications(ns => ns.map(n => ({...n, read:true})));
  const unread = notifications.filter(n=>!n.read).length;

  const notifRef = useRef(null);
  useEffect(() => {
    if (!notifOpen) return;
    const handler = (e) => { if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [notifOpen]);

  return (
    <div className="topbar" style={{gap:0,padding:"0 20px",height:58}}>
      {/* Left — hamburger + title */}
      <div style={{display:"flex",alignItems:"center",gap:12,minWidth:0,flex:"0 0 auto"}}>
        <button className="btn btn-ghost" style={{padding:"7px 9px",flexShrink:0}} onClick={toggleSidebar}>
          <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="3" y1="6"  x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
          </svg>
        </button>
        <div style={{minWidth:0}}>
          <div style={{fontSize:17,fontWeight:700,color:"var(--text)",letterSpacing:"-0.02em",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:260}}>{title}</div>
          {subtitle && <div style={{fontSize:11,color:"var(--text2)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:260}}>{subtitle}</div>}
        </div>
      </div>

      {/* Center — search */}
      <div style={{flex:1,display:"flex",justifyContent:"center",padding:"0 24px"}}>
        <div style={{display:"flex",alignItems:"center",gap:8,padding:"8px 14px",background:"var(--bg2)",border:"1px solid var(--border)",borderRadius:24,width:"100%",maxWidth:420,transition:"box-shadow 0.2s, border-color 0.2s"}}
          onFocus={e=>e.currentTarget.style.borderColor="var(--accent)"}
          onBlur={e=>e.currentTarget.style.borderColor="var(--border)"}
        >
          <Ic.Search/>
          <input
            placeholder="Search accounts, transactions…"
            value={searchVal}
            onChange={e=>setSearchVal(e.target.value)}
            style={{border:"none",outline:"none",background:"transparent",color:"var(--text)",fontSize:13,flex:1,fontFamily:"inherit"}}
          />
          <span style={{fontSize:11,padding:"2px 7px",borderRadius:6,background:"var(--surface2)",border:"1px solid var(--border)",color:"var(--text3)",fontFamily:"'JetBrains Mono',monospace",flexShrink:0}}>⌘K</span>
        </div>
      </div>

      {/* Right — actions */}
      <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
        {extra && <div style={{marginRight:6}}>{extra}</div>}

        {/* Theme toggle */}
        <button className="btn btn-ghost" style={{padding:"8px 9px",borderRadius:"50%",width:36,height:36,justifyContent:"center"}}
          onClick={()=>setTheme&&setTheme(theme==="dark"?"light":"dark")} title="Toggle theme">
          {theme==="dark" ? <Ic.Sun/> : <Ic.Moon/>}
        </button>

        {/* Notification bell */}
        <div style={{position:"relative"}} ref={notifRef}>
          <button className="btn btn-ghost"
            style={{padding:"8px 9px",borderRadius:"50%",width:36,height:36,justifyContent:"center",background:notifOpen?"var(--glow2)":"",borderColor:notifOpen?"var(--accent)":""}}
            onClick={()=>setNotifOpen(o=>!o)} title="Notifications">
            <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
            </svg>
          </button>
          {unread > 0 && (
            <div style={{position:"absolute",top:2,right:2,width:17,height:17,borderRadius:"50%",background:"var(--danger)",color:"#fff",fontSize:10,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",border:"2px solid var(--surface)",pointerEvents:"none"}}>
              {unread}
            </div>
          )}

          {/* Notification dropdown */}
          {notifOpen && (
            <div className="anim-scalein" style={{position:"absolute",top:"calc(100% + 8px)",right:0,width:340,background:"var(--surface)",border:"1px solid var(--border)",borderRadius:14,boxShadow:"0 8px 32px var(--shadow)",zIndex:500,overflow:"hidden"}}>
              {/* Header */}
              <div style={{padding:"12px 16px",borderBottom:"1px solid var(--border)",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div style={{fontSize:13,fontWeight:700,color:"var(--text)"}}>Notifications</div>
                {unread > 0
                  ? <span style={{fontSize:11,padding:"2px 8px",borderRadius:10,background:"rgba(220,38,38,0.12)",color:"var(--danger)",fontWeight:600}}>{unread} new</span>
                  : <span style={{fontSize:11,color:"var(--text3)"}}>All caught up</span>
                }
              </div>

              {/* Empty state */}
              {notifications.length === 0 && (
                <div style={{padding:"28px 16px",textAlign:"center"}}>
                  <div style={{fontSize:28,marginBottom:8}}>📭</div>
                  <div style={{fontSize:13,fontWeight:600,color:"var(--text)",marginBottom:4}}>No notifications yet</div>
                  <div style={{fontSize:12,color:"var(--text3)"}}>Import data to generate alerts</div>
                </div>
              )}

              {/* Notification list */}
              <div style={{maxHeight:360,overflowY:"auto"}}>
                {notifications.map((n,idx)=>{
                  const tagColors = {
                    Mule:       {bg:"rgba(124,58,237,0.15)",  color:"#a78bfa"},
                    Critical:   {bg:"rgba(220,38,38,0.12)",   color:"#f87171"},
                    Crypto:     {bg:"rgba(245,158,11,0.12)",  color:"#fbbf24"},
                    Behavioral: {bg:"rgba(96,165,250,0.12)",  color:"#60a5fa"},
                    Regulatory: {bg:"rgba(16,185,129,0.12)",  color:"#34d399"},
                    Import:     {bg:"rgba(16,185,129,0.12)",  color:"#34d399"},
                    Summary:    {bg:"rgba(220,38,38,0.12)",   color:"#f87171"},
                  };
                  const tc = tagColors[n.tag] || {bg:"var(--bg2)",color:"var(--text3)"};
                  return (
                    <div key={n.id}
                      style={{padding:"10px 16px",borderBottom:idx<notifications.length-1?"1px solid var(--border)":"none",display:"flex",gap:10,alignItems:"flex-start",background:n.read?"transparent":"var(--glow2)",transition:"background 0.15s",cursor:"pointer"}}
                      onClick={()=>setNotifications(ns=>ns.map(x=>x.id===n.id?{...x,read:true}:x))}
                      onMouseEnter={e=>e.currentTarget.style.background="var(--bg2)"}
                      onMouseLeave={e=>e.currentTarget.style.background=n.read?"transparent":"var(--glow2)"}>
                      <div style={{fontSize:15,flexShrink:0,marginTop:2}}>{n.icon}</div>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:12,color:"var(--text)",fontWeight:n.read?400:600,lineHeight:1.45,marginBottom:4}}>{n.text}</div>
                        <div style={{display:"flex",alignItems:"center",gap:6}}>
                          <span style={{fontSize:10,color:"var(--text3)"}}>{n.time}</span>
                          {n.tag && <span style={{fontSize:9,padding:"1px 6px",borderRadius:8,background:tc.bg,color:tc.color,fontWeight:700,border:`1px solid ${tc.color}33`}}>{n.tag}</span>}
                        </div>
                      </div>
                      {!n.read && <div style={{width:7,height:7,borderRadius:"50%",background:"var(--accent)",flexShrink:0,marginTop:5,flexShrink:0}}/>}
                    </div>
                  );
                })}
              </div>

              {/* Footer actions */}
              {notifications.length > 0 && (
                <div style={{padding:"9px 16px",borderTop:"1px solid var(--border)",display:"flex",gap:8}}>
                  {unread > 0 && <button className="btn btn-ghost" style={{fontSize:12,flex:1,justifyContent:"center"}} onClick={markAllRead}>✓ Mark all read</button>}
                  <button className="btn btn-ghost" style={{fontSize:12,flex:1,justifyContent:"center"}} onClick={()=>setNotifications([])}>🗑 Clear all</button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Divider */}
        <div style={{width:1,height:28,background:"var(--border)",margin:"0 4px"}}/>

        {/* Admin avatar */}
        <div style={{display:"flex",alignItems:"center",gap:9,padding:"4px 8px",borderRadius:10,cursor:"pointer",transition:"background 0.15s"}}
          onMouseEnter={e=>e.currentTarget.style.background="var(--bg2)"}
          onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
          <div style={{width:34,height:34,borderRadius:"50%",background:"linear-gradient(135deg,#3b82f6,#8b5cf6)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,fontWeight:700,color:"white",flexShrink:0,boxShadow:"0 2px 8px rgba(99,102,241,0.35)"}}>
            SR
          </div>
          <div style={{display:"flex",flexDirection:"column",minWidth:0}}>
            <div style={{fontSize:13,fontWeight:700,color:"var(--text)",lineHeight:1.2,whiteSpace:"nowrap"}}>Admin</div>
            <div style={{fontSize:11,color:"var(--text3)",whiteSpace:"nowrap"}}>AML Operations</div>
          </div>
          <Ic.ChevDown/>
        </div>
      </div>
    </div>
  );
}

// ─── ALERT TICKER ──────────────────────────────────────────────────────────────
function buildTickerMessages(analysisResult) {
  if (!analysisResult) return null; // no data = no ticker

  const { accounts, mules, summary } = analysisResult;
  const msgs = [];

  // Mule accounts (cap top 6)
  mules.slice(0, 6).forEach(a => {
    msgs.push({ t:`🎯 MULE DETECTED: ${a.id} (${a.name}) — Score ${a.riskScore}% · ${a.flags.slice(0,2).join(", ")}`, c:"#a78bfa" });
  });

  // Critical accounts (cap top 6)
  accounts.filter(a => a.riskLevel === "critical" && !a.isMule).slice(0, 6).forEach(a => {
    msgs.push({ t:`⚡ CRITICAL RISK: ${a.id} (${a.name}) — ${a.riskScore}% · Flags: ${a.flags.slice(0,2).join(", ")}`, c:"var(--danger)" });
  });

  // Crypto exits (cap top 4)
  accounts.filter(a => a.cryptoExits > 0).slice(0, 4).forEach(a => {
    msgs.push({ t:`🪙 CRYPTO EXIT: ${a.id} — ${a.cryptoExits} conversion${a.cryptoExits>1?"s":""} detected`, c:"var(--warn)" });
  });

  // High fan-out (cap top 4)
  accounts.filter(a => (a.destinations||0) >= 3 && !a.isMule).slice(0, 4).forEach(a => {
    msgs.push({ t:`🔀 FAN-OUT PATTERN: ${a.id} (${a.name}) — ${a.destinations} outbound accounts`, c:"var(--warn)" });
  });

  // Night transactions (cap top 4)
  accounts.filter(a => (a.nightRatio||0) >= 60).slice(0, 4).forEach(a => {
    msgs.push({ t:`🌙 NIGHT ACTIVITY: ${a.id} — ${a.nightRatio}% of transactions between 12AM–6AM`, c:"var(--warn)" });
  });

  // Multi-location (cap top 4)
  accounts.filter(a => (a.locations||[]).length >= 2).slice(0, 4).forEach(a => {
    msgs.push({ t:`📍 MULTI-LOCATION: ${a.id} — Active in ${a.locations.join(", ")}`, c:"var(--info)" });
  });

  // Summary alerts
  if (summary.cryptoExits > 0)
    msgs.push({ t:`🪙 ${summary.cryptoExits} Crypto exit${summary.cryptoExits>1?"s":""} detected across network`, c:"var(--warn)" });
  if (summary.nightTxs > 0)
    msgs.push({ t:`🌙 ${summary.nightTxs} night-hour transaction${summary.nightTxs>1?"s":""} flagged (12AM–6AM)`, c:"var(--warn)" });
  if (summary.muleCount > 0)
    msgs.push({ t:`⚠️ ${summary.muleCount} potential mule account${summary.muleCount>1?"s":""} — relay/fan-out pattern confirmed`, c:"#a78bfa" });
  if (summary.critical > 0)
    msgs.push({ t:`🚨 ${summary.critical} account${summary.critical>1?"s":""} at CRITICAL risk — immediate review required`, c:"var(--danger)" });

  msgs.push({ t:`✅ Analysis complete — ${summary.total.toLocaleString()} accounts scored · Avg risk: ${summary.avgRisk}%`, c:"var(--accent)" });

  return msgs;
}

function LiveTicker({ analysisResult }) {
  const [time, setTime] = useState(()=>new Date().toLocaleTimeString());
  useEffect(()=>{ const t=setInterval(()=>setTime(new Date().toLocaleTimeString()),1000); return ()=>clearInterval(t); },[]);

  const msgs = buildTickerMessages(analysisResult);

  // No data loaded — show a static waiting bar
  if (!msgs) {
    return (
      <div style={{background:"var(--nav-bg)",backdropFilter:"blur(8px)",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",height:36,flexShrink:0,position:"sticky",top:58,zIndex:90,padding:"0 18px",gap:10}}>
        <div style={{width:6,height:6,borderRadius:"50%",background:"var(--border)",flexShrink:0}}/>
        <span style={{fontSize:12,color:"var(--text3)"}}>No analysis data — import a spreadsheet to generate live alerts</span>
        <div style={{marginLeft:"auto",color:"var(--text3)",fontSize:11,fontFamily:"'JetBrains Mono',monospace"}}>{time}</div>
      </div>
    );
  }

  const d = [...msgs, ...msgs]; // duplicate for seamless loop
  const duration = Math.max(30, d.length * 4); // scale speed to message count

  return (
    <div style={{background:"var(--nav-bg)",backdropFilter:"blur(8px)",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",overflow:"hidden",height:36,flexShrink:0,position:"sticky",top:58,zIndex:90}}>
      <div style={{display:"flex",alignItems:"center",gap:6,padding:"0 14px",background:"#dc2626",color:"white",fontSize:11,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em",height:"100%",flexShrink:0}}>
        <div style={{width:5,height:5,background:"white",borderRadius:"50%",animation:"pulse 1s infinite"}}/>
        ALERTS
      </div>
      <div style={{flex:1,overflow:"hidden"}}>
        <div style={{display:"flex",gap:36,animation:`tickerScroll ${duration}s linear infinite`,width:"max-content",alignItems:"center",height:36}}>
          {d.map((item,i)=>(
            <span key={i} style={{display:"inline-flex",alignItems:"center",gap:8,whiteSpace:"nowrap",fontSize:12,color:item.c,fontWeight:500}}>
              {item.t}<span style={{color:"var(--text3)",opacity:0.4}}>·</span>
            </span>
          ))}
        </div>
      </div>
      <div style={{color:"var(--text3)",fontSize:11,fontFamily:"'JetBrains Mono',monospace",paddingRight:14,flexShrink:0,borderLeft:"1px solid var(--border)",paddingLeft:14}}>{time}</div>
    </div>
  );
}

// ─── ANIMATED BACKGROUND ───────────────────────────────────────────────────────
function AnimatedBackground({ theme, sidebarWidth=234 }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animId;
    const isDark = theme === "dark";

    const resize = () => {
      canvas.width  = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    // Nodes
    const NODE_COUNT = 38;
    const nodes = Array.from({length: NODE_COUNT}, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      r: Math.random() * 2.2 + 1,
      pulse: Math.random() * Math.PI * 2,
    }));

    // Orbs
    const ORBS = [
      { x: 0.15, y: 0.2,  r: 260, color: isDark ? "rgba(0,255,136,0.045)" : "rgba(5,150,105,0.07)" },
      { x: 0.75, y: 0.65, r: 320, color: isDark ? "rgba(99,102,241,0.04)" : "rgba(99,102,241,0.06)" },
      { x: 0.5,  y: 0.85, r: 200, color: isDark ? "rgba(239,68,68,0.03)"  : "rgba(239,68,68,0.04)"  },
      { x: 0.88, y: 0.15, r: 180, color: isDark ? "rgba(251,191,36,0.03)" : "rgba(217,119,6,0.05)"  },
    ];

    let t = 0;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Draw soft orbs
      ORBS.forEach(o => {
        const grd = ctx.createRadialGradient(
          o.x * canvas.width, o.y * canvas.height, 0,
          o.x * canvas.width, o.y * canvas.height, o.r
        );
        grd.addColorStop(0, o.color);
        grd.addColorStop(1, "transparent");
        ctx.beginPath();
        ctx.arc(o.x * canvas.width, o.y * canvas.height, o.r, 0, Math.PI * 2);
        ctx.fillStyle = grd;
        ctx.fill();
      });

      // Move nodes
      nodes.forEach(n => {
        n.x += n.vx; n.y += n.vy; n.pulse += 0.018;
        if (n.x < 0 || n.x > canvas.width)  n.vx *= -1;
        if (n.y < 0 || n.y > canvas.height) n.vy *= -1;
      });

      // Draw edges between nearby nodes
      const edgeColor = isDark ? "rgba(0,255,136," : "rgba(5,150,105,";
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.sqrt(dx*dx + dy*dy);
          if (dist < 145) {
            const alpha = (1 - dist/145) * (isDark ? 0.18 : 0.13);
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.strokeStyle = edgeColor + alpha + ")";
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }
      }

      // Draw nodes
      nodes.forEach(n => {
        const pulse = 0.7 + 0.3 * Math.sin(n.pulse);
        const nodeColor = isDark ? `rgba(0,255,136,${pulse * 0.55})` : `rgba(5,150,105,${pulse * 0.45})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r * pulse, 0, Math.PI * 2);
        ctx.fillStyle = nodeColor;
        ctx.fill();
      });

      t++;
      animId = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(animId); window.removeEventListener("resize", resize); };
  }, [theme]);

  return (
    <canvas ref={canvasRef} style={{position:"fixed",top:0,left:sidebarWidth,right:0,bottom:0,width:`calc(100vw - ${sidebarWidth}px)`,height:"100vh",zIndex:0,pointerEvents:"none",opacity:1,transition:"left 0.25s cubic-bezier(0.4,0,0.2,1), width 0.25s cubic-bezier(0.4,0,0.2,1)"}}/>
  );
}

// ─── SIDEBAR ───────────────────────────────────────────────────────────────────
const NAV = [
  {id:"dashboard", label:"Overview",        Icon:Ic.Dashboard, section:"Core"},
  {id:"import",    label:"Import & Analyze", Icon:Ic.Upload},
  {id:"risk",      label:"Risk Analysis",    Icon:Ic.Scan},
  {id:"network",   label:"Network Graph",    Icon:Ic.Network},
  {id:"geomap",    label:"Geo Map",          Icon:Ic.MapPin},
  {id:"ai",        label:"AI Analyst",       Icon:Ic.AI, badge:"GEMINI", section:"Intelligence"},
  {id:"settings",  label:"Settings",         Icon:Ic.Settings, section:"System"},
];

function Sidebar({ tab, setTab, theme, setTheme, open, setOpen }) {
  return (
    <div className={`sidebar${open?"":" collapsed"}`}>
      {/* Logo */}
      <div style={{padding:"14px 16px",borderBottom:"1px solid var(--border)",flexShrink:0}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <div style={{width:38,height:38,borderRadius:10,overflow:"hidden",flexShrink:0,boxShadow:"0 2px 12px rgba(0,200,255,0.3)"}}>
            <img src="data:image/png;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAJeAm0DASIAAhEBAxEB/8QAHQAAAQQDAQEAAAAAAAAAAAAAAAQFBgcBAggDCf/EAFkQAAEDAwEFBAYHBAcFBAYJBQECAwQABREGBxIhMUETUWFxCBQigZGhFSMyQlKxwTNictEWJEOCkqLhCWOywvAlNERTFyZkc6PxJzVFZXWDhZOk0kZUhJT/xAAbAQACAwEBAQAAAAAAAAAAAAAABAIDBQEGB//EADgRAAICAQMBBgMIAgICAgMAAAABAgMRBBIhMQUTIkFRYTJxsRQjgZGhwdHhQvAGMyRiNFJDkvH/2gAMAwEAAhEDEQA/AONKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAorFbNoW64lttJUpRwkDmT3UASbZdoq67QNawNM2hH1klf1rpGUstj7S1eAHzxXVG1RVp07bbds30wnctNlSA+ocS+/j2lKPU88+JPdS/Y3pNjYnsedv9waQNXX5sBAUPaYSRlKB5A7x8cDpVfvodkuLdcWVurUVKUo5JJ4kmtLR1Y8TEtRZnworvarqBMOyfQSFJcdlYUpCsKDaQeYzyJPd41UvM5q19YaGTdp70uHcFNzlq9tmURunwSoDh76ry+6evVjdCLpb3o4P2VlOUK8lcjVGrU3PMkXUOO3CY10UUUoXhRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAYNX16HWzqPqnVr+qbsG12yxFLnZKwS48fs5HcMZqhetXH6I+txpHamxBmPBFrvafUpQUfZBJ9hXuP51OtrdyRnnHBem2K9Tb1rWQ1ISpEeIA1GQeW7z3vfz+FRNtGMVZe17Ty2nPX0o+tjnsnj+JP3Vf9d9V+03nHCtqGMcGXLOeRi1JA3mhMbHFHBeO7vptiXN5uMqHIbamQ1jC48hG+gj38qm4jhxtSFpylQwQahN2t64E5bCh7PNB7xU001hkOnKGS6bNdN6iSp2wyvoSceUeQSqOs9wXzT781Wmr9Fal0o/uXq1vMtk+w+kb7S/FKxwNXfaMFstkcQc1KLVc5UeOqI4GpcNfByNIQFtqHkaUt0kJcrgZr1El1ORqK6Z1Psj0PqkKk2N9Wl7kriWVZXFWfzR7uHhVM682Zav0a4VXS1rchk+xMj/WMqH8Q5e/FIWUTh1Q5C2M+hDaKKKpLAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigArZlxbLqHW1FK0KCkkcwRWtFAH0V2V36HtQ2L229uqSuYGPULknql1Axk+YwoedVtKtrsCe/CeT9YysoPDnjkarv0Gdd/QW0N/R093Fu1CgIQFHgmQgEoPvGR8K6S2sabVGkN3ZtHsk9k8R3/dNaWmtysMRvrw8lbNMeFIdT2cTrcVtp+vZBUjHUdRUgZY5Usaj55im8ixTkVRZdCscjxFSSIEuIStHEGs6xsKYN2SptxDLcxX1PaHdQXPwb3IE9AedNsF6RbZJjS2Vt8eKFDBBqfUj0JJGRxHCpDaJ0uK2WULC2FDC2XU76FDuINM1sLb7YW0oKT4U9Q2eVRfuTRG9U7HNn+sgt2M0rTN0Wc9pH9phZPeg8vdiqI2j7FNc6LK5L1uNztg4pnQgXEY71AcU++usIzNPtnlyoR+pcO4eCm1cUnzFKWaaMuUMQvlHhnzo5Viu7toex/Z5r9C5C7enTl5UOEuEgBtZ/fRyPnwPjXMW1bYdrXQW9MeifSdp5pnQwVpA/eHNP5UlOiUBqNsZFX0UHhRVOCwKKKK7gAooormACiiiu4AKKKK4AUUUUAFFFYzQBmisVmgAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiiu4AKKKACeVGACijB7qMHuNGACis7qvwmscaACiiijAHvbJsq23KNcYTymJUZ1LzLiTgoWkggj3ivp9s8v8PaxskgXwJbQ5cYm7JbTxDUlPBQHgFDh4EV8uq66/2eevQxdbns9nPHckgzYAJ5LSMOJHmMK9xqcW49CMoqSLBdguRpLkd5BS40opUD3ilTDHhU92o2IM3RF1ZRhuR7LmOix194qMsRvCtSuzfFMz5x2vAy32xQb5ZpFquLIcjSEbqgeY7iO4jmK5of1BqLQGpZelNTxvp2BDcwntFFLwaPFK2192McDkV161GHdVM+lxo12TpSFr22Mgy7QoRp4A/aMKPsqP8J4eRrkpKPiZ2Kb4Qj0aq26ja9c0Xd0zHAN523P4blNju3c4WPFJqZWt9Sl9hJZXHkJ+0hacVybZ5MCdIakW2a5abm2oKQA5u+1+6rpV06P21ToRatW0m2LuTKMJbubCAJKB3qHJfnz86u5ayuV7FKaztfD9C6YrXCnJhvgK89MpteorSm66Vu0e7xCMkIVhxHgpPMHwpa02pK9xaSlQ5gjBFQ3Jlm1nqy1TvbXnGEFvCXGVjC2nBlKh1yKSR2+VODDfKov3JLgqTa56OGkNddrdNKOo01fCCSwU/wBVfV4gcUk94+Fch7RtnOsNAXMwdTWd+Jxw2/jead8UrHA19JGW+FKLhCt15tTtovtujXS3ujC2JCAoe7PKlLKV5DELH5nym5c6K7L2seiRBuHb3TZxcPV3CCr6Llq4Z7kL6eR+Ncoaq0lqLS12dtV+tMqBMaJBbeRjPiDyI8RS7h6F6mmMZpVaLfKutyYt8JouSH1hCEjvNJVAjmMHxq/PRr0exKtE2/xXIsy7ryyzHDqe0jo+8vd55PLy867XDfJROTltjkhLuyO8JPsXW2qI4YO+P+Wkj2y3UKB7Mm3OeTqh+aav2Tb3orhakMrbcTzSoYNJXmOBwK0PslfoJfaJnPkjZ/qNnP1DK8fhdFIXNI39HOAo+RBq/ZUZxStxCd5ZGQkHiR4CmmXGfazvsrT5prq0UGc+1TRSK9N3xH2re6B34pqWkoWUKGCDg1cWqpPqdjlPngUownzPAVTvMknnSmpojU0kM6e12JtmKKzisUrgvyFFFFcwdCiiijABRRRXACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKK7gAooGayKkkcMYorbFG7XcHMmtFbYoxXdoZNcUYrbBrBrmDuTZtCnHEtoSVLUQEgdSa68jaPs+hdI6esq7NbZN0chCTcHJMZLit9fHHHljiPdVD+jdpdOqtr9miPo3oURZmy8jI7Nob2PerdHvronWEm5X7Us25mDL7NxzdaHYq4ITwT07qc0kE8yYrqJ4wkNqPo4/8A9uWAf/pzf8q23LaOI05YM/8A4e3/ACrRKHG1bjra21c8KBBr2CcjFO7I+gruZ5LMJQwNPWAf/pzf8qbtRbPbJtAsarazHgWi/s5XAfYYS02+T/ZLCR16GnhLfhXohBSQRkEciOlRlVGSxglGySecnIl/tFwsV4lWi6xlxpkVwtutrHEEfpSGuwdp2g4e1exdqwGmNYwWsMPHgJzY/s1H8Q6Hx7q5FuMKXbZ78CdHcjymFlt1pxOFIUDggisuyp1vA/XYpo8KfdAalnaP1la9SW5xSJECQl4YP2gDxSfAjI99MVFVkz62W2db9daCh3WCtLka4RUSGFDoSMj4HhUITEU24W1JwpJwR3VV3+z32gC46Vn6BnPZkWxRkwgo82Fn2kjyUc/3vCr+1Rbw1cu3QnCHhk47+tMaeeHtKLoZ5I40xw5V7u2eDerdMsNzb34Nzjrivp8FDGfMHjS9ljlwpU2xjBHA9KYm8rBTFYeT5fbQ9MztF63u2mLgkpkW6Spkn8ac5SoeBSQffW9k1XMhoEachNwhjh2bp9pI/dVzFdK/7QPRYD9j2hRGcesp9QnlI4dokEtk+JG8PdXJHWkoWTqlmLwMyrhbHElktnSNyfYuCbroK/Sbdck8TGDm44fDH2Vir20F6REVx5Fo2o2cxX0ex9KRWyOPe4jmPMZHhXGKFKQsKQpSVA5BB4iprZteOqjogaliC7xQN1LiuD7Y8F9ffTi1ULOJrD9ULPTzr+B5Xoz6I2dm3Xq1ou2mrpFu9vc4pdYWCR4EdD4UqZaKThSSCOhrhzQ10uliuBvuy/U7rD+MvQirCljuW0eCxXRGzX0kbHdFtWnaRbxZbhwQJ7aT2Cz+91R78iutyivVHE4yeOjLmbRjpStlHhW8VmLcIbc6zzWJ0VwbyFtLCgoeBHA17NNKTwUkgjvqG9PoT2tG7KcHI4Gm3WGlNN6ytarZqmzRbkwoYSpxH1jfilQ4g+Rp4QmvdCaqlhliyccbX/RLuMFt256BlG9QxlRt8lQRJbH7i+S/I4PnXNb1qv8Apu9rREXOt1ziq9tlQUxIaPl191fWFAKeI4VFto+zXRe0OEljVFkYkPtjDMxsbkhn+FwcceHLwqGcdSXPkcM6K2/TUNt2naDbPpiOn2RMQAiU2PHor86tC2u2DUkQz9J3Vq4sc1tfZeaz+JB4++mPbP6M2pLF2s+ysuaptCckFpITPYT4gftAPjVCx7TfdP3AXXTsx4vxV5IQCh9kjmFoPHz5imarpR6PK/UpnCL68P8AQWbZrvIc2hzG4shxtEDEdstrIwR9rl45phg6y1RDwGb3M3R91bhWPgaa7rLkT7hImTCTIfcU46cYyonJOOlJqXdkt7aYwoR2pND/AH3V13vVvESetlaQoK3kNBKjjvxzphxQBWwFclKU3mRyMYwWIo1xRit8VjdqO0lk1xWMVvu0btG0MmmKxivTdo3a5tO7jzxRW5FYINc2hk1orJFBrmDpiiiio4OhRRRXACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiiupAFAoxWwFSSOZMCsgGtgmt0ozViiQcjzCa3Sk91eqGiaUNsFR4VdGlsrlYkJA2T0rcNGnRi3rXySadYenpcggNx3FnuSkmnKtBZPohSzW1w6vBF+xPdWpbIqybbsz1TccCJZpKgepRgfOnNexq/R29+5vR4Y/DkqV8BTUex75vbGPIlLt3RweJWL8yoSg1oUk8gasyboi3QODz7jxHkkU1yYluhg7jaRjuGTVdvZNtXFnAzX2nXZ8HIy6K1VqjR01+bpue/b5D7fZuONpGVJznHEcsgVYmh9sm1a561slqe1ZNU3LnssrSUp4pUsAjl3VXst9rPDCffUl9H+Mi47dtIxyN5JuTav8ADlX6UhbUq1hSHK7O8fKO8tpemIF9mtw8IjzewBjyMfe4+yr90/KqRmw5NuuD0Cc0pmQwrdWg9DXQWs0lV4bI5paHH3mo3q3T7WrYCd0ts3qOjEd5XAPpH3Fn8jVtcnGKbKZrMmVClNbpRW6mHo7zkeS0tl9pRQ42sYKSOleiUg0xkqZqwp1h9DzK1IcQQUqBwQaZds+zuHtOsLl9s7DbGsITe882kBIntj/nH+lP4RSiE89DlNyozhbdbOUqFRsgrI4ZKEnB5Rw/IZdjvrYfbU062opWhQwUkcwRWldY7fNlcTXdmf1vpCKlrUEZO9c7e2n/ALyAOLiB+Lr4+dcnKSpKilQIIOCD0rKsg4PDNGE1JZRNNiWt5Gz7abZtTNFRZYeCJSAftsK4LHwOR4gV9S1LiXyxMzYbqX2H2kvsOJ4hSVDII8wa+QFfQP0DdoI1Ns1c0rNkFdxsKghAUeKo6s7h8gcp+FQ6ckmslytM8cYpU2zwpbJjBt8lI4K41lLdMb8rJRswRLaloqLr3ZpfNJykjMuOVxln+zfT7TavcoD3Zr5a3WDJtlzk26Y0WpMZ1TTqDzSpJwR8q+viMIORzr5/+nZoUaa2qjUENndgX9v1jIHspeHBafyPvqmZbE56rFZoqCJm8d96O8l5h1bTiTlKknBHvqcWnXqJDKYWqYIuDON0SUYS+geJ5K99QSsGpxnKHRkJ1xn1Rfuz3Ueo9NPfSmzfU634yfadgqVkeIW0fzHxro7Zx6S+m7sWrZrqEbBcchJkYKo6j355o9/Dxr59wZcqFIRIhvux3kHKVtqKVD3ipzbNoDM1lMTVcATE8vWmQEujxI5K+VXqyFnxLDF3XOt5i8o+oEJUWdFbmW+UzLjuDeQ40sKSod4I4GvUIKeBGK+fOzzV+qNGu/SezzUy5NuzvOwXCVNHwW0fsnxGK6K2c+lLpe6ON23XEFzTk84SJHFyKs/xDin3jHjUZVzXK5RKNkZdeGX+kV6pHCk1pnW+6w0TbZMYmRnBlDjKwtJ94palNUtlyQAVX+0vY9ozXQVInwPUboB9XcYZ7N5J7yR9oeBzVhCgnFRTaeUdaTXJw1tY9Hy/2RLsm52r6et6Qd27WhvdlNDvdY+/5pzVD3zZ1eI8Bd0sqkXq3IJ33IwPaNeC2/tJr6rrWRVc642UaX1HOVd4Qc0/fuYuEDCCs/7xP2Vjz4+NMRlGXx/mUyUo/B+R8vmVJbcw81vAHiM4NPtuh6duCQg3Z22PHkJLW+3/AI08f8tdUbTth7D7i/6XWpMF48GtSWZnLDncZDPNB7yOHjXPO0bZHqvRijJdjpudqVxauEI9o0pPQnHFJ8DVvcSSzHlFC1dblsm9svf9jw/9GGqZMJU6zRWb5FSMqctzyXikeKR7Q94qKy7dMhPqZlxXmHUnBQ4gpUPca2sl2ullmom2q4SoEls5S7HdKFD3irf05t5lyGm4G0PTNq1fDGEl19pLcpI7w4BxPnXIqL6k595HpyUx2fhWexPdXU9l0XsJ2mNb2lL0vT9zXxNvuCgkg9yTnB9xNeF29F27RVKUxLCkc0qA30n3inqtJGzpJfjwZt/akaP+yLX4Z+hy/wBirurHYnuq8r3sD1jASpbcRqShP/lq4/A1CbtoW+W3Il2yS1jnvNnFXPsyeMrkrq7d0lrxGayQAtnurUoPdT9KtzjZIUggjoRSB2MU9KTs0ko9UacNRGXRjcUnurQppYtrvFeK0EUrKpoYjPJ4VjFeik1oRVLiWpmporJFYqvB1BRRRXMHQooorgBRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRWRmppHGYrIrIGa3Qgmpxg2RbSNQDXolBPSl0G1y5JHZR1q8ccKkMDSUlzCn3ENjqBxNO06OyzohW3VV19WRZtkmlTERxagEoUonoBVjWfRkRSkgtuPK8eXyqxNOaFSgBamWIjQ5qUADit/S9gWT5seEef1//I9NpV4mUnbdL3WVgohrSD1WN386snQmxa+Xx1ClNOBsniUoOB7zVpRrjs+0okOzH2ZspPJAO8AfdSG8+kGhhvsLRC3UDgkJG4Ke+x0UcQWX6yeF+R52Xbmv13Gng0vXH7smuj/R801bkoevctoEDJSpwE1Pmo+zDSMX6iDHcUkcVKQPzNc4M612s6xd3NO2Oc4F8AtiMpQ/xHhT5b9gW1fVKkvaqvTNqZVxUHny6sD+BPD51n33Vri27j0jwh3Tdma2xZcEn6yzJ/l0RNde7ddK25tce3KiIxwCWU7yvlwqhNX7XhcnVmPHffWo8N47o/nV4Wz0adnlowvUF7ud4dByW2yGkH4ZPzqRRrXs30d/9T6Ws8NxI4PPth53zyrJpePazpW3TRx7+f5s0qP+PUxn3l8nKX5fojkmHadpWsFb9l0tcXGlcnExlBGP41cKfGdg+r3AHdR3q22sHiW+2LznwRw+ddB6j17JlILMWQ6G/AbqQPAVT20jXzFsgvoEkOSljH2sqPgKzrr7bXuskbdUIV+GuJANVaX0DpNg9vcLhepQ4bu8GW1K7gBk+/NLvRDZbuHpGWBxDAbbbceeSgEkIAbVgZPnVT3e4ybpMVJkryo8h0SO4VeXoGRPWduzbpTkR7e+55HAH60hOab4NCEWlz1O2dVIK7woY5NpFNga3SCM8DT7fm9+7OnHcPlSAtY6U5B+FCsl4mRfX2mzqC3KuVvaBvMVGVoTwMtsdPFY6d/KqpiPoeQFIPA94xx7vOr5UFtrC2yUqByCKgm0XSSpLjupNPxcyT7VygtjHa97zY/H3j73nUotxePIi1nnzIa2M16BFeUJxD8Zp9pQW04kKQsclClSAKvzkrPW1ypNtmomRHChxB9yh3Hwqq/SU2TsXeE9tF0XD3T9q729scUK6upA6d/x76tNKRS+0T3rbJ7VsBbahuutq4pWk8wRVVtamiddjgzgLjnFWV6NevXdnu1m03hTqkwHl+qz0jkplfAk+Rwr3VN/SU2RMW4L11o2OVWZ9WZsVA4xHDzIH4D8qjfo9v6OkXE2q8wGG7s6T6pKd9pK8jG5g8Eq7jWcqnv2sedi27lyfTDebfjpdQoKSpIUkjqOdI1OgHgaq/0eNark217RF8eP0rZiGmnFni/HP7NXmB7J8qsS4Ex5KkZ4HiPKpRrcZOLIb1JZR7LdHfVN+lzo3+m2xycWG+0uFmPr0fA4lIGFp+H5VaLkjxpI/JRxQ6kLaWChxJ5KSRgj4VY68oip4Z8ouRwax1qa7cNJK0VtRvdhCSI7cguRVY+0yv2kEe4491MkZdmiIC+yXPdx9/2UA+XM0uoNvBe5YQ2woUuY52cWO46r91OacHbGqMP69LYaX/5aDvr+XKlP0hdZ/wBQwUxWD9xhO4PlzpJcw1CT6uhW++ftqPTwphUqMN8lwLu2TltT5EUtMdCg3G7RZHNSuvuq3LBsOuj2hxe7120SdMQFwYYGFhv8aweWeg4Gpv6K+xJExlraHrOOEW9r6y3RHU/tiOTqgfujoOp48udy6jlKn3FySoYB4JHcOlFNKm8yXAW2uKwnycSXKyah0pOL7Kn2VNn9q1kFPmOlO9t1lb7mgRtTwwFnh65HQAT4rRyPmMV0jqiwW+7sKEloBzGA4BxH8x51znrLS9sTdZDNveSChWN9sewo+X8qY+zTTzV+RQ74NYtX4k00heNZaKxetn2pluQs5U20vtGVDuW2eXvANX9sz9LS0S1tW7aDal2eUSEmbGSVxye8p+0n51xPFev2mJfrUJ96PxwVoOUL8COR99S226s09f0iNqSEiBKVwExhH1aj+8np5iqJbJvbNYZat8Fug8o+nlivNqv1sZudmuEa4Q3hlt6O4FpUPMflSxecZr5vaduGttnckXfROoHkRHDvENL7SO6P3k8vjxroTZX6V9tmqatm0G3fRUr7PrsdJUyo/vJ5p+YqmenlDlcoshfGXXg6UcVSR1XCt7RcrTqC2t3Czz48yM6ModYWFJPwrzmMutAkpJT3iiDROXqePrKkAoVhxtQwpChkEVF7to+1S+0dsTqLXJcB7SKob0V/+JB5eace+nt1ykMheetNVuUHmDwJ6iiu+OyyOUctbadidseuDjjcH+jd0c4pKfahvn909D/1iucNX6Rv+lZfZXaEtDZPsPo9ptfkocK+lcqQzLhrgXOM1Ohr4LaeTvfDuNVLtI2VGRAff0qv6ThKBU7apRClp/gJ5+R491aCen1K22eCXr5P5mXCvV6F/dvvK/R/Evk/M4WjSFNrC0LUhQ4gg4Iq19nW3LaBpLs2Yt4dmRE/2Eo9ojHv4imDWeiG2ZT6rYhcV9tRDsN4FJSe4Z5eRqCqL0V4tPIW2tJ4g8CKXnG3SyxNcfmmaC7nWw4/LzR27oT0pLNO7NvUdo9WdPBamiFoPjg8RVr2vVey/WbIbalQu1cH2ThKhnwr5wQbstsAONNPp7lp4/Ecae7be4SXUqQ/MtzmeC21b6R7udX1y08ueYv2ZlX9mzw4pKS9JLP69TtvXOwXTN8QuTb0sEqGQWzuK+XA1zxr7YbcLQ6ssKdQkcg6jI+IpLpTaVtAtbaBZtRouTI5NFzJ/wAKuNTaN6Q9wSj1PV+nt9J4KUEFJ+fCtGm5Zxc1Ne/D/MxLtJq9J49JFr2zmP5PlHP930heLepQcilxI+837Xy51HJEVaFFK0FJ7iK6gk3/AGf6q+st89EJ9fNp8bvHwPKo7fNGtuoU4lhmW0eS04VTs+xqNTHdp5fgy3Sf8llF7NTBxfvwc7uMmvBbZHSrUu2j4m8rcQtlXh/rUYuGlJbZJZUh0DpyNYeq7Jup6o9Ppu06blwyHKFa4pznW2TGP1zC0eJHCkCkEGseylxfJpwsUlweOKK2IrFUOJbkxRQaKi0dCiiiogFFFFABRRRQAUUUUAFFFerEWS+fqmVr8QOFdSb6HG0up41mnqLp6U5gvLS0O7madIthhNYLm86r944FNQ0tkvIonqq4+ZE0IWtQShClKPIAZNOcSxXB7BU32ST+PgfhzqVssssjDTaGx+6MVh6bFY/avoSe7PGm46OEfjYrLWSlxBDXE02ynBkPLWe5IwKeYlthMY7KOje7yMn502uX1kuBqKw4+s8Bw5mpNp/RO0vUuDbNOzGWFcnXUdij/EvFMwnp6+hRKOos6vBmOENjedcbaR3rOKWN32wxP2j65Ch91tP6mrA0r6NFxlFL+rNVsx88VMQmy6v3rVhI+dXDpHYTszsxbV9CLubyf7Sc8XMnv3RhPypmHayq+CP5is+zu9+OX5HN9r1lep0gQdI6cdkSFcEpajqfdPuSKm9o2MbctYrQ7dkizxV8f69ICCB/7tGSPI4rrzTNqh2uOI9rt0aEwPuR2Q2n5CpIykge1gUtqe3dVZ5lul7C0db3bFn1ObdJeiZZGUod1VqSdcHM5U1EAaR/iOT+VW3pjZFs30ylKrbpO39qjiHpCO2cz37y8n4U6as2haK0q2pd+1LbYRSMlCnwV/4RxqkNdelromGpcfT1vuN5WBgLSOxbJ8zx+VZbuvufibNVV1VLwpHQE6fbrUzhbjMdA5ISAPkKgWq9exYzS1NABtPNx1YQkfGuPtd+kDtA1C8v6KixrMyrqhO+5j+JX8hVWXSVqXUEguXW6zZzivulZV8uVXQokv8AFsplYn1kkdOa6242SOpbX04ys5OW4Q7RR81DgPjVQX7bOX3FfRVrcdWeTkhfzwP51X5048w2HJTaYyPxPrCfkaSSF2yMN0SS+ruaRw+Jrs4yj8TSOQ2P4U2OV61rqy77yX7kthpX9kx7Cflx+dR11ta1Fbri3FHqTmsuz08mWEpHeriaSuPOOfaUfypaUor3Goxl8gdSAeFdRf7OeEHdo1/mFGQxbAkK7ipxP6CucLVpm/XK1zLpDtcp2DDaU7Ikhs9m2kc8q5eGK6z/ANm1AUf6YXHHAersA+e+o/kKqbLEdR3VGbg6fGkim/CnWcjeluHxpOprwpuEuELSXI2OtZogoSyZL6uCW47iz7hmli2vCm7UrnqWjNRzeXYWqQv4NqNdnLws5GPJwpse2qtWa8ydO6meUqwypS1MSMZVBWpR9od6D1HvHXPQUhlyM8lC1IcbWkLadbVvIcQeIUk9QRXEzNrdlW16YySpxCs7nVQ6kVcvo6bWGLepjRGtHt6yuHdhTFn2oKzyGfwE/Cu1ynVhT6PoE4xsy4dUXwjlW+KVXq1SLQ+kOEOsODeZeRxS4noQaRpWCKbznoLC+2TExS4y+0mRDfSUSGFjKVpPAgg8K5n9IfZO7o2eNV6XQ45puU4FJLZJMJw8QhXcnPI+7nXRW8DSpiVGXBk2u5MIlW6WgtvsrGQQedU21KaLa7HBnNOz7a/KjahstzubxTcYo9UkSRwElg/ZK/30nr1Getdz6R1RG1hpsSmlpM2MnLiQeKk99fPnbls0kaFvpkwd+RYZaiuI/jO5nj2aj3jv6iph6OG1eZYrvGtsuR7STutFR4Op6tnxxyNKxk29suvkXSikt0eh2wuTw50lfeyKQMXGNPjNzYa95h5O8nvHgfEcqRXa6xYDBdkuhI6J6q8hTkY56C7lg589N7TQlRbRrCO2S5HHqUogfdOS2o+/eHwrmS1R1y5CY7YyomuqNuWtbTI05Og3d9KWZTRbbjp4rJByCB3g441ynAmOwZYkRzhac4yKXsjCu2Ll08y+EpTre3r5Eiu0pmyt+pRwFS8e0r8H+tW/6J+w9zXVxTrHVMdZ05Fdy02vI9edB5fwA8+/l31FPRt2QXXavq8PS0PNafiOBdwlkfb69kk9VH5DjXfU9EKy2SPYLLHRFiRmg0htsYCEAchRddLUz9IrogrrVEOuW+pGtXzUOhFvhpQ3DYG6lLYASccMAdw6VCp6QgKUogAcSTUnuQQ02txxSUISCVKJwAK5/wBrWuzcXXLRZncRE8Hnk8C6e4fu/nTdcM8IUsnjliDaPrZUhxy2WhzdaGUuvJPFXeB/Oq9gw3Zzy8KS2y0kuPvLOENoHNRNe9ugP3KYGGcJSBvOOK4JbSOaiegqM7QdTxpDf9H7CtQtbSsuvclS1j7x/d7hTFt0dPD3KK6pXz9hq1jfUXF0QoG8i3MH2AeBcV+NX6d1b7N9F3rX2pU6c0+hp24uMOvNNuL3Q52aCopB5AkA4zTFEbDna5H2Wyauz0FVbvpG2cfiiyh/8FVYNk5Tlul5m1XCMFtiVi3M1ZoS+SLbIRLtsuOsokwpKDjPcpCuB/6xUutt80nqhKWLglFkuKuG8eMdZ8+aPfw8a+gm1HZppHX9vXD1FamJDmPqpG7h1vyUOI8uVcT7Z/Ro1LpB16fp3tLtbBlQTj61A/JXuqyuc4/DyiqcIT+LqNdmn7QNmV1Fw0zd5MVBIO6lW+w8O4g+yQa6N2TeldY7kWrXtDiCxzjhPrraSqMs/vDmj5jxri7T+rb/AKaWqCoqdjJO67ClJJT4jB4p91TCKrTWsWN23uIt9xP/AIKQoAKP7i+vlTMVVqOHwxeXe0c9UfSNDNsvcFu4WmZHfYeTvtPsOBbbgPUEcD7qYLpElQ1fXIO6TwUORrgfSGp9oeyq6lWn7jKiICt5yE8N5lzzQeHvFdP7KfSk0tqZLdq1pHTp+4qwguLO9GcP8X3ff8ajKq2l88osjbXb06lgyFim199Tat5CylQ5EGpbcbLEuMZM2zyWlIcTvIKVhTax3gioReWJcF0tymVtk8sjgfI9atjJSRCSaI9rvTGndasFN6aMW4pThm5RwA4nwWOS0+B92K5h2s7OLvpl0fTDCZEJxW7GuUfi2rwP4T4H3ZrqKS/3GmufIC4rsV9puTFdG66w6neQseINMxnJLa+V6C8q4t7lw/U4Ynw34LvH2mj9lY5GsMvZIFXztE2XtuJen6SSXUH2nbWs5WkdS2fvDw5+dUTcoCozrhQlYCFYW2oYU2e4ik7IOvxQ6Ddc962z6ixkuJIUhSknoeVSa0ag1JCbAIXMjDm2+12qMd3GoXEc4fVuqbV1ANSrSur7tYlbiW2ZccnKmz7BPkR1881ZXZkrsqwSy33XQV4IbvdjetL54F+3ulIB79xXCpLA0NcH2+20HtCjv9UxZiyyvy6g0gtettE3jdavUZy3uHgTJjhxH+NIz8hUvs+g7DegJOmLiw6rnmBLBI/uE/pTEL5QeYyaYrOhSWJxTXuQ+/u7RtNg/wBLNLOyYv8A/lNN76CO/tEZHxpna1Lp6dwK3YazzCxvD4irutcHWWnVhCJsh5ofcfaIyO7hSu5WzSWpEY1ToyEt485MdHZrB78pwfzp+HbGpisSakvcSfZWlbzBbH7f7gop1hiS3vR3mZLf7is/KmC42KA8SVMbiu9HCrjvWwbT83MjSWpJdud5pZlfWI8t4YUPnUEvuzLanYipRtYvMZP9rEUHMjy+18qrs1unt+OGP1LoaW+v4J5/QrmZpgjJjSM+Cx/KmiXaJ8fJXHUpI+8j2hUskXNyG+Y91gSYL6eaHWyCPceNejM2I/8Asn21E9M8aRnp6LPhY3HUX1/GivyMc8ig8qn8iHElD65htZPXHGmyVpqK5ksOraPceIpSeimunIzDWwfXgiVFOsywT2MlKA6nvQabHG3GiUuIUg9xGKUnXKHVDULIz+FmtFYFZqomFFFFAGKfLRYTMjIkuPhKFcgkZNMlS/Rzu/bVNdW1/nTWkhGyzEhfVTlCvMRRFssCOAQ12ivxL40rIS2OQSPhSDU02TCZbVHUE7xIJIzT5sZ2eO7TJsw3DUzVrixFIDhWgrWvezgJHADkeJNPTuhTLZGPIlGmdsd8pcDNJukFjgt4KPcnia8YUy53eSItitEqa8s4SlpsrJPkBXRlt2RbNtLvdnIsky8yk8d+4P4SrxCEYGPjVkaat+o3Y6Y2mdNptsQ8E+rRgynH8XDNUTvsl7Fkaq49Fk5nsWwzanfEoeujMfT8VXEqnPhCseCE5V8RU/076PuirYUuaiv829PDipqMnsGs+Zyo/Kr+ToGazHM3VOoYdrjgZWpbgJH95RAFRm+7R9gGjCUyL0q/Skc0xyX8n+7hNUua83kvSk+iweOkdNaYsmG9MaWgxnOXaIZ7V0/3lZNT+26a1BPKVvMqYQerysH4c6o3UfpgR4raoug9CNtDiEvznN0ee4jn71VVWptv21/UxWh/Uv0awv8AsoDYaAHdke1867FTl8KIOMV8TO3Zdt05p2N61qPUcOG0niS68lpPxJqC6j9I3Y1pgKZt0569yE8AmEyVpJ/jVhPwzXD8hMq7SDIu9wl3B5RyVvuqWc++pBYtKyZQC40Dcb5l1wbqR45NOU9nzteZMXu1tdK4RempvS51DN3mdI6Pjw0n7L05wuHH8KcD51WGo9oe1nWq1IumqJrTDnOPD+pbx3YTxPvJrwbGhbAN6/6jQ+6nnGtw7RXlvcqzI242CxIKNGaIil0DAl3VZeUD3hCcD51oRq7O0izY9z9EZstV2hqXimGF6vgSWrZfqC7u9q3bps1xRyVrBPxJpxumg7RppAOqtS2u0qxn1dK+1e/wpqB6s2z7RtShbc3UUhiOoY9XiAMNgd2E4qAOuuOrK3XFLWriVKOSaos7arj/ANNSQxV2VqZ832/kWjdNU7P7YootVqnXlwcnZS+xbJ/hGTUYuuvrxJBagNxrWweSIrYBx/EeNROjFZl2vvt6vHyNOrQ01dFn58nrJlSJLhckPuOqPMrVk141Ndm+y3Wuv5QRp60OuR84XLdG4wjzUeB8hmustkfokactPZT9ZSFX2YMH1dILcVB7vxL9+B4Urhy5YzlR4RyPs42a602g3ARNL2ORMAI7SQRuMtjvUs8B+ddgbHfRC03ZOxuWvJf07NGFeptZRGQfHqv5CujLRbrRp+A1At8aPEYaGEMsICUp8gKUqmKV9gbo+dGxvoDkUB6Vse36e2Kant9qiR4MRDDLDTLCAhCd51vgAPfTV/s5IQa2Zagn7pCn7t2ee8IaSf8AnNaenDM7LZLcEFXGTco7XngqV/yVJ/QHherej7FkYx63cZL3nhQR/wAlTu8l7Ea+jZdklGX1HxrxUilzqMrJ7681N1JS4ONCBTdRDbZIFu2Ja1l5wRaHkA+KklP61OlN1VvpZyDC9HXVCgd0vIba895xIrreVg4lzk4E06h0WveZO6tJKwfKmu6Q2ZyVTIaOze5usjkfFP8AKpHphoJgIGPtDB99MTQU265g4KVcK3NRSnRXGS4aMem1q6bXky7PRu22sR47Oz7aE721ndIbgz3Fe1DUeSVH8GeR6eVXfqWxyrDLCHD2sZziw+PsrH864aucESMvxx9aOK0Dr4iui/Ra22Q1xGdmu0N1Lltcw3bZzyv2J5BpZPIfhV05HhWSpSoltl0NPEbo7oljdpWqnOHOnfXOmZmmpgPtPQHT9Q+OX8J8ajXbcKbTUllC7WOGK50e3XqzSbDe2EyLfKSUqB5oPRQPQg1ybtU0Hc9Aah7BZW7BdVvw5aRgLHdnooV1Kp7HGkOqINu1Vp1/T16SCw6MsvY9phzooVTdQprK6llVrg8PoQfYDtfkiHIsl0UlyQlsraUo43yBz8+/v5017TdsAQ86xAdEyachS8/Vt+Hj5Cqf1jpu8aM1C5bp4U26jJaeQSEuoPDeSaYDxpf7VOMdvn6l/wBnjKW7yFV2uU26zVzJ8hb7yzxUo/IdwqU7G9nV72mazjaetCChCiFypJGUR2s8VHx7h1NNWgdI3vW+qYmndPxFSZklWBw9lCeq1HokdTX0m2I7MbJsq0a1abehLs91IXPmEe2+5jj5JHICllmTyy9tRQ+aP01ZdA6Oh6Z0+wGo0ZvdCvvLV1Wo9VE8aZdT3GBaID1wuktuNHbBKlrPPwHefAUg2m7SLPpNK461euXLGUxmz9nu3j0HzrmDX2rbzqueZN0kZQD9Uwjg22PAfrWjp6GJXW8jltT2kzNRuOQLZvxbUDjHJb3iruHhVdwIMm5zERYqN5auZ6JHUk9BXvGhyLhMbiRGy464rCQKZ9o2qY9kgvaU08+lx9Y3blOQftHq2g9w6mmrLI0xyLQg7ZYQ37RNUxYsVel9OvBbAOJ0xPOQofdH7g+dV1iiiseyyVkt0jUrrjXHCFtoRvmSO5hRq4fQdVu+kfYcnmzKH/wF1Umnk7z0of8Asrn5VanoUK3fSR01jqJI/wD47lckvCgi/Ez6QzThweVN8lKHEKbcQlaCMFKhkGl1xOFJ8qbnlc6srXBCfUo3bRsH01rBtyZCjtxJ2CQpA3cnz/Q1xBtG0tK0XqyRZJD2+4yEqCxw4HiK+nlwcCW1HPSuBPS+YDO2BxQ/tYbS/wAx+lTtjmOfMjW2pY8iMac2hz4UVq2amhpvNsxhHanDzQ/cXz9xqRStP2fUsUzNLTEzmwneXGXhMhnzHXzFV1f4/ZWi1OY/aNq+RpqhS5UKSiTEfcYebOUrbUQQfOro6menlslyiiemhfHfF4ZdOznaPtA2XTNy0y3JlsCsvW6UCpB78Dmk+IrprZ1t/wBA7Q46bVeNyy3Rfs+qy1ewtX7jnLPgcGuRNP7RIdzSiDrOL2pPBFwYSA6n+NPJQ+dOd80K3MgG8WWQ1c4J4+sRTko/iHMU5GinULdQ8P0FXfbp3tvXHqdiai0i60FP2pzt2zxDZPHHgetQK4lbS1NuoUhaeBSoYIqkNne2LXWz/s4khz6esqOBjSFHfbT+4rmn35FdBaV11oHarEDcGV6tc93jFeIQ+g+HRY8qqalU9s1gvW2xboMg90dKV76FFKgcgg8RUP1nYbVqtJdlFMG8JGG5yE8He5LqevnzqwNaacuVoK3FIL8YHg6gch4jpUClu8zmp7VJEMuLKF1Vp+56euaotwiKjO/aSRxQ4n8SDyIpJElMHCXiptX4hxFX1OVFuEA2y7xkzIR5JPBbZ/EhXQ1T+uNGybGtU2G4ZlsUr2XgPaR4LHQ+PI0lbXOl7o9BuuyNq2y6mIbanUZaKH0/uEH5UugMhh9LzKnor6TkONLKFA+YqEIWttQUhakkdQcU9W7VFziYDnZS0D7r6N7586vo19a4siU3aOfWuXJdmj9rG0fTgQ3GvoukUY/q9yaDwx3b32vnVnWP0h9KzN1jW+glxFHgqVbVBQ89w4PzNc7WDV2lJaktXiJMtaycdtHPatjzSePzqf2nRMXVEUu6R1JaLw4Bn1Ttg1I9yFcT7q0lV2fqFmMtrMyV2s08vHHKOi9OXXY9rHCdO61ZjSl8o0lXZOA926sAn3Zpbc9nmroRMmxXNqa1zSEObpPx4fOuMdU6ZmWmUqNeLW/EeSeTrZSfca9NNa615pBYVpvV1ziITyYW6XG/LdVkfKk7tFbV8Esobp1dVq8SwdNakROLXqOt9KMTmeX9cig/BWPyNV3etj2zS/KU7bzctOvq5BlXatA/wq4j41nS/pcawhtiLrDTNrv0YcFOM/UuHzHFJ+AqeWTbXsE1gtLd0hy9MzF81OI3Eg/xJyPiKQlLHxRHIxf+Eij7zsF11bt57S93gagYAyGg4Gncd24vmfI1Ab0jUem5PquptOzre4OZcaUnPlkYPuNd22nR1mvEf17RmroN2jkbwSHUrIHmg/mKWvaevCIyoV1tomRSMKQtsPNkeRzQrnH4ZA693xxOAY93t8gDckJSr8K+Br3daZfRhxtDiT3jNdVa52D7NbzHelu2pdheGSqRDc7JKT4pVlPyFcnbU9Ot6E1Ki3Wi/uXOK432qHC12ZHtEYIyQeXOrlrHjxoq+ypvwPDEUrT8J3JaK2T4HIqP3a3Lt7qUrcSsK4jFS+2rcdgsuOnK1JBJxUa1Y5vXII6IQB+tc1VVar3pYZ3S22OzY3kZ6zRRWYaIU/6Le3ZD7JP2kgj3GmCnDTjvZXdnjgKyk++rtNLbamU3x3VtEi1U32lqUrGShQV+lTH0W5u7qG8WwqAEmEHAO8oUP0UajVwb7aC+1z3mzjzxwrGwGd6jtYs28cJkOKjqz3LSR+eKc1a22qQrpXuqcTtbYfcnW71dIEhKJTbUJUiMh5IVuKSeISTxAORwFUbto9I/arH1NO09bZUKysNHCHIrGXFIIBB3lZxw7hVvbNXPUdqEFpQwmUl2Mrx3kkj5iubvSos5t2uY0wJx27a2lebaz+ihVU4rdyTrk0kiutQX2/ajlGVqG+3K6vn70mQpePLJ4UjaaRyQ2PcK84JQZKUrG8D0rxevMsEtshtgA49hPH41JSrrWWGJzeEx4aiPFO8sJaR+Jw4FZ9ctET9vLU+ofcYTn5nhUXeekSFbzzy1n95WaGmkE+2o+6urVSb8CO/ZkviZKP6Yqj+zarawyr/zHR2ivnwppu15v90JM+fLeSfuKWQj/Dypx0y/AiSkOOMtqweaxmlOr5kWRJUuOU7h44HSm3p5Tp3zs/AoVkYW7Iw/EiJQoczisY769HVZJryNZMopM0U2wNYqYbPtm2rtcyQixWp1cfOFynBuMo/vHgT4DNdQbK/RhsFpLU7Uzn0zLThRbUNyMj3c1e/hXY1Sl8jkrFE5h2ebNNY67lBqw2pxTGcLlveww35qP5DJrrDZB6K+mrQWp+qlG/zBg9mpJRGQf4ea/fw8Kttq76W00wmDCS1JcaGEsRUgNo8OHAUlk6sudxO6FiK10Q0fzNMxox0RRK73J1ERYrBEbitIYbQ0ndbYYQAEjuCRwFeci/vSMoYR2KOWfvVCobm9xJye807xV1Puknl8kO8eMIfYyyriSSTzJNL21U0RV8KXocwKjJHUzlv08puNC22Lni/dyv3JbX//AFVdnoeQDb/R00q0oYLrDj//AO46tY/Oub/Ttnoca09CS4FKD8hxQB5fZFdabAInqOxLRsYp3Sizx8jx3AaWv+Mvq+Ema05NaFNe5xWpFVpk8HiUZqifTqlGLsGcjg49ZuTDZ8QN5X6Vfm7XNX+0JkBvZhY4ucdtdgf8Lav51ODzJEWsJnJNqkR4kBkOOZcUnKUJGSa2tOjbrMaXcLlIjWOATkyJ6+zBH7qTxVXjpaa7AsF+ujPZplMNNBh0oBKCVY4Z5VCrnc7hc5BfuM1+U4fvOrKq2dZrMRgmvL+jJ02lblNp+f8AZOJtx0LYSUwDM1FMT/bOfURwe8D7Sh54qE3q4quc0yTGixuGAiO3uJ/1NIqMVk26idqw+hp1aeNbyuWdaeivtziXGC1sx2kSUvQ3Uhm3T5CuKT91paj/AJVdOVWFtG0lM0nccjeetzxyw/jh/CfH864KTlKgQcEcc1136L23eBeLU1sx2lvh5l4Bm33B9WfJtajyI+6r3UU2ut+x22pTQsU940mdeqRbTNHztH3bcUS/bniTGkY5j8Ku5Q+fOoat3xrUi1JZRnNY4Yk1nY4Gs7MLVclhqS1kwpeOLavwnvSa52f0pf2tV/0XTbX3bqp4MtsNoJU4SeBT3g8891dFPOeNWh6OEuyydeE3WFHcuyIhbhTFpG+lAOVIyfkfMUvqaFKO5DFFri9rJf6Lmx2Lss0kZE9Db2pLigKmvAZ7JPMNJPcOvefdWm2rau3Ze1smnnkO3H7L0gcUseA71flSXbjtcagpe07peQFyTlEmWg8G+9KD3+PSudH31OKK1qKlKOSSck1HTafPikduu8kaT5L0mQ4/IdW664oqWtZypRPUk0hS0/Mkoixm1OPOK3UpTzJr3CXJD6GGEKccWoJSlPEkmkm0PU8XQlucslofQ9qaQjdlyEHIhJPNCT+Px6U7OxVxyxWEXN4Q2bRdUR9JQn9M2J5Dt4fRu3Gag57EHm0g9/eapziSSTxNbLUpxaluKKlqOVKJySaKybJysluZp1wVawjWg1tWCKrwTyOmlhvTZA74rn5VZnoYq3PSR0se9Ugf/wAdyq30cAq7OJ747g/y1YnoeHd9JDSh/wB88P8A4LlSmvu4v5lcX95L8D6SXpe72Z86Z3nefGnLUat1DJ8TTA64MVbSsxK7XhiG8yMN7uedcQemSj/6UYjmPt21v/iVXZVzeKnFca489MwD+n1qWPvW4D4LVVtq8BCp+IrfWLG5pHTbuPttu/JQqIVYe0GMW9mujpGOC0yBnyUKr2oa5YufyX0DQS3U5939WY6U66a1He9NzhMs1weiO8lBJ9lY7lDkR5010YpVZTzHhjbSksMtq16u0zqtQZvzTdiua+HrTSf6u6rvWn7vmOFJNUaMn2Z9uewS3xC2JsReW19xSodarDHdUi0nrO+6cy1FkB+Gr9pEfG+ysfwnl5itWrtLctmoWV6+ZmW9nuD36d4fp5FyaG28X2z9latbsLusMDcExI+uSPHov86n0+2af1ZC+mNKTo6wsbxS2r2Se4jmk1ScSTpTWCdyI43Z7kscYklX1Kz+4vp5GmkQ9R6MvSpFpkSLfJSfaRn2VjuPRQpl0Lbvoe5fQpjqE3suW2RYtyjSIT6mJLSmlp4EKFN5eU2TgJUlQ3VoUMpUO4jqKVWXaZadSR02vVzCbdPHBEkDDZPfn7v5VpfLVIgHtAQ/GVxQ8jiCDyqpSUuCxwceSudY6SaKV3KxNkIGVPROZR4o70+HMVBuRxirm31IWFpUUkciKjWq9NtXILm21tLcwDLjKeAd8U9yvDrSeo0v+UEN03+Uiva9GnHWXEuMuLbWk5CknBHvrVSVJUUqSUqBwQelYrPwOdSb2rarrOJCFvm3L6YggYDFxT24A8Cr2h7jW51Rp25q/rlsdtbh5rjK30f4TxHxqDV7M9i4d1xv3pODTdWpuh4Yy4FbNLTLnbh+xLpEJp5Jct05ia3+4rCx5pPGmqQyUkpdbwe5QpuetzzSEvsKUpJ5EcCK9It0uLbqWHF9qCQN10b1XSufSccFUafODyK4E2daJiZdquEu3yEHKXYzym1A+BBq/NgO3jatI1fbtPS76i7QVuDtTPZDjgRkAgLGDnj1zXP91KRJIQkJwBkDlmrY9Eq1KuG0lh7d9lt1pPxUCfkmqpwTlgshNpZOgduN6m3PaNOtpkOKiQENobZB9gKKck47+Nci7a5Bl7QpEccfV222B54yfmquoJ6jdNcaknqOUuXBxIPgk7v6Vybe3xdtok+YMlDk1xY/hCjj8hRJZjGJGt4lKTHplHZtobHJIAqEXh3trk+vpvkD3VNZDnZsrX0SkmoCs7yyo8yc1br3iMYlWhWXKRiiiisw0gr0jOFqS24PuqB+dedYrqeHk41ngsYYUARyNRGzyVWjWMOWCU+qzUOe4LBqS2h3trZHcznLYB8xw/SovqVrsrs4QMb2FfKtTWeKuMkZuk8NkoHcgeRC1dZLon7KZjLmf3Sofoar7027LuNeuoR/3a4nJ/dcT/MCnyx3A3bZtpy6pVla4LW8r99A3T801IPSrt4vGz24zW073a29mak+KcE/kaqfOGWR4OH2VbrqVDoaR3FstTnUH8RNK0jHKtdQp/riHOjjSVfLH6VVavDkuqfiwN4rIOOtYoqhMZZ6JcI5E0LdWoYJJrz58BXW/ow7A7U7pZvW2vrWJLkvC7bAfyEpRng4tPXe6A9POpxcpcIhLC5Zz3s72Yaz15KS3YrS4Y2fbmP/AFbDY7ys8/IZNdMaB9HPROlmW7jrC4N3mS37Su1PZRUHwB4q9/PuqW7Rdov9HZh05p63xm1MIAKkpAQ1kfZSkcMiqzmT7pepPrN0mvPqz99XAeQ5CnK9KlyxSeob4RckrX+nLPHRA05ATL7IbqClHZR2x3JA4n3ADxqM3TU19vuUzZqkMH+wa9lHwHP31EIW6gAJFOsZfAZplRSKHJsfIBSgJA5U/wAB3lUXiuYIp5hO8uNDBMlcJ3jTzEcBA41AJ+pbbamiuQ+klIyQCAB5nkKq/W/pBWuBvx4DqpKxw3Ix4E+Kz+lVyxFZbJxTfCOkpuobZamyZUgFYHBtA3lH3dKqnaRt5tNnZdYE5uGcEBto9pIV7hwT/wBca5b1PtR1nq1xUO39pDjr5tRc7yh+8vn+VRVVriRFF29XJJeJyWWD2iyfE8hVO9P4V+LLdiXxP8EPW1zXP9N7lFdaiOsMxwpKC6vK17x5nHL519OtnDBi7O9PxyMFu2R04/8Ay018p2XYlwvFuhRInYtKkoTlRypWVAca+tltZ9UssaMBgMsIbHuSB+lJ28z65GYcRXGD33qM14BXjWQo99cwdye+a5Q/2i0opsmkoeeCpT7hHklI/Wuqkr4jzrjn/aMSwdQaShBX2Yz7hHmpI/SuwXiRyTzFnNrBLegLy5yDj7DfzJqGVNZw7PZiT/51yA+CDULxTGs+KK9ijSdJP3AVmisjnSyQ02YrI4HIrNFdwcydY+jTtxt19s7ezHae+HmXAGbbcXz7ktrUeRH3Ve4067SNJzNI3hTC1F+E4SY8gDgodx8RXHIyCCOBHKukNiW2Bi/WVvZ7r97tkKAbt1wcPtJP3ULJ7uivcaY09ux4YvfXuWUey3MivJqZIivh+M84y6kEBaFYIyMHjThqiyy7FcFR3/aaUSWneih/OmJ1dai56CAOOZJJJzXgSpbiWWkKcdcO6hCRkqPcBWjrhyEoSVKUcJA5k1jUup2NnURQjqbk6tkt+wkgKTbkEfaP+8I5DpUZzUI5Z2MXN4RtrvUjGzy3m3w1oe1bJb+sWMFNuQR83CPhVDvOOvvLfecU46slSlqOSonmSa3myZE2W5KlvOPvurK3HFqypSjzJPWvMCsu2x2SyzQrgq1hGAKyBWaKhgnkwRWpFb1gjhRg6O+ihm97o6sOf8JqeeiQrc9IvSR75ix8W11B9BJzqVpPe04P8pqa+isvs/SJ0j/+IY+KVCpzX3S+b/Yqi/vZfJfufSLVp3WGT+8RUVkvgIUSelSbW6tyCyf95+lQK6yt1lQB4nhVumWYIhc8SEUx8KWTmuTvTKGdX2ZzoqEofBZrp117nxrmb0xBvXawuf7lxP8AmFTvX3ZCl+NEc2lNpVsI2fyBzU9MQfcpNVOKtTXL4d9HvQ7fVqfNB9+5VVjlS2obdmWT0SSraXq/qZArOKBWwx5VBIYNSK1IpQhpSuQzXo9EcaSCtJGe+p9zJrODneJPAi4g8KlmnNbzYDSIN1aF1t6eAadV7bY/cVzHlyqMFFaqTXK52Uy3QeGcsrrujtmsos+TbbDqSH6zYZPbnGVxXRuyGfdyUPEUksl71BpMlls+v23PtxHuIA647vdwqvY7z0Z5L0d1bTiDlKkHBFSuDrAS20sXxorXyEpsYX/eHJX51ox1lV/F3EvVCD0ttH/U8x9GTliXZ7+wZVidLb4GXoDpw4g9Sn8Q8qb3FqSrqFA++oxLt7bhTPt8kBQOUPsnHHx6g17s6heDiWL0nDvISQOCv4v51Y91fxcr1OR22fD19DfVFlburS5sVIRPSMrSBgPDv/i/OoGoFJKVAgjgQas0LCkhbawoHiFA5FR7VFoEgKnRk4eAy6gfeHePGk9Tp8+OAzRfjwyIoKEnB4VrWaQTHGKkS3Qnd3jitrfl26Nk8QFZPupIKXWUYceeP3EH51cpynJJsqnFRi2jeYvfkOK7zXTfoU2vsJKru6MISHpOT+FCSB881zArio12LsejHTWxi/3LG4qNZOxSf947+vGreuSl8JITwJPquhrtf3Dj6uRKJ894j9K5S0wlT1yefVxO6SfMmuj9ps1Nn9HmUjO65KbajI8d5QKv8oNc96OZ/qrz3eoJFSrW61L0ISe2lsVagd7K2PHPEjdHvqGVJtYubsdlkfeUSfd/86jNVa2WbMehZoo4rz6hRRRSY2FY61migCXaSe37XuE8W1ke7n/OkWsG8uMPDqCk/nWuj3cOvs94CqW6naLlvKgPsKBrVX3ml+RmfBqfmX76PU8XHY2mMVby7fMcaweiVYUPzNXvMhI1LshtAdAUHYz0B7/Mj9K5X9Eu5lUi/wCn1q4PMJktp8UnB+Rrq7ZG4J2z+8WvOXbdcisDuQtKVD571URfhTLpRxNo+esuK5DmvxHk7rjDim1g9Ck4P5V4XtO/AiPfhKmz+Y/OrF9IexCw7WrywhG61JWJTY8HBk/PNQCQjtbQ+nq2pKx+RqU1mLQQeJJjJWKBUq2XaJumvdXRbDbU7u+d+Q8R7LLQ+0s/9c6SSbeEONpcssT0U9lB1xqgagvjO7pu1LC3iscJLg4hsd46nw866/2iaxh2OwuzVlCd1PZw46eG8rkBjuHM+FQ9652HRGk4+n7Lux7RbGsKcHN1Q5qPeSc/GqV11qqJcZcW56sujtqjzCU2+O212qkND+0WnOQknrzJ5cq06aFXHdMQstdjxEVpedmSXZ0lfaPvrK3FHqTSpk4Ippj26WqH9I2ObGvcEc3oS94p/iRzTWsO7tqX2b2W1DgaZ4lyih5XUk8dfKl7LtMcd4KAIVkdMGlrT3DnXMBkfGJBGONbXMS51vXHh3M255X2XuxDoHmnI4U1tPeNKm3/ABrmDqZSG03Q204FyZLkLvsBPHtILhUlI8W+BT7xVTYU09h1s5SfaQrI9xrtBqU42rebcUhXek4NM2qdM6Z1ShRvtnYdkEcJbI7J8eJUn7X94Gk7NK5PKY1DUJLDRyk7dJamSw252DJ+40N0Hz7/AH0j8TVsav2MzIaVydO3BNwbByI7wDbuPA/ZV8RVWzIkmHIXHlMOMOoJSpC04INKWRsT8QxCUH8I+7L4SrjtI03BSMl+5x0Aebia+tUs7sc18tfRpi+ubfNFMkZAu7Lh/uHe/wCWvqLdFbsYeJquKy0TlwhOF1sFUkC/Gtu0plxKMittWVgeNcP/AO0GldttatMXOewtSTju3lq/lXbUZZU+gZ61wV6c8oSNvslsHPq9vjtkdx9pX60QXjR1vwsq3Uaey2ZWhPV6e6v4JA/WoTU91+jsNn+k0cu19Yc+aRUCFT1n/bj2RDSf9f4v6mayBWcVmqEi5s1xWcVmgCuhkxigZByOBrbFGK7gC+NkW0+JerYjRmuHwpRARAuDp4g8ghau/uUfI0q1FCftdwVFc9rjhtQH2x099c+48anmntp91tlpEaTHbnS4yd2DJe4lnoCR97HTNNU6jYsSFrqN3MSb6o1BH0FBCiluRqaQjLDKsFMFJ++sfj7h061SMyTImy3Zkt5b0h5ZW44s5KlHmTRMlSZst2XLfcfkPLK3HFqypRPUmvKqbbHZLJbXWoLCDFZAoxWyRUUiTZrRW2KMV3BzJisGtqCKGgyPWz4f+tcYd6Vj/Kalno1K7P0htIH/AO90J+JIqK7PBnV0Md+8Pkakvo/Hs/SD0if/AL7ZH+erJR+4Xzf7FUX9/Jey/c+kW0VW5a2D/vcfI1WF3k5WEg8qsPaw92NljKPV/wDQ1UEyVvuKVk1PSrwEL34zd5/xrnj0uPbNje/94n8qvJ+Rz41RfpUHtLdZ1/heWPikfyqd6+7ZGl+NEG1G72mw3TaM57O5yh8UoqvhUxuLxc2R2to8m7m980JqHJ50tqfjXyX0J6JYhJf+0vqbCtwKwmtkioRQy2OdkU0mWjtfsZqQ30wJMVCGXEJc8ah6VlPKt+1UeJJrTo1arrdbWciNumc5qecYPSXFcZVhaCB0PQ0lKfClzEt1A3SQtB5pUMivVDMaUsBr6pw9DxBql1Rs+H8i5WOHxDSU+FaKSe6n672Z+Eyl1acJI50zKFLXUSre2SLaro2LMWZgTpcB3tIzykHqOYV5jrT6zdoFxb7KW0hhw8P3FH/l/Ko8U5rQpxVddtlXTp6HZ1Qs69SSobnWtRciEvRzxLRPTw/0pyg3Nian6s7rg5oPMVFIFzlRPYSrtGs8W1cR7u73Uu7WHNUHGFmNKHEZ4Zpqu+P+P5P9hedMv8vz/k21HbA3mZHThB+2kdD30xVK4VxUrMSekBRGN48lDxpjvdvMGTlPFlfFB/SqNRUvjj0LaLH8EuogzTpbk7lped6rcCR7uNNRp7KOytUVrqoFZ99VUcybLL3wkb6fhKuN/gQEjJkSUN/FQrs3VzQtewJxhHsm63ZqOkd6Ecf0rmTYLajcdpERzd3kw23Hz543U/NQ+FdMbfXhAgaF0sngpLa57yfEnAJ+KqYiuUheb4yUx6Tdy7HRunLIhWO0cW+sfwpCR+ZqtdNI7K0M5HFeVH407+kHcDP1tGgJVvCHFQ1j95XtH86RRkdkwhsD7KQKu0sc2yfoVamWKkvUjOsHe0uKW+jaPmaZaV3p3trpIWDkb5A93CkYrOulusbH6Y7YJGaKKKqLAooooAcdNuhq7s5OAvKD76ls5gPRHWj1SQKgbCy28hxJwUqBFWIhaXG0rHJQBrV0D3QlEzdats4yRr6PN1+iNq9r31BCJW/FXnuWMD54rsfYNNDG0vUNhcVhNwgJWgd621H9F/KuC23l2jVDctv2VRpKXU+4g111ou9ph7bNJ3hpf9XuO63kHmHUlP5kUvGPEol83lxkRL04bKYurLLeEowmTGUws96kKz+Sq5/goDheYP8AatKT78cK7U9OPTwl7OU3NtGV22ahzPchfsn5kVxTEUW5La+5Qq2t7kV2cMjyE5cCMgEnHHlXTuzQ2vRuh0xrG4iVKmpC7jPZ9rePRsEckj51zbfWPV7tIbAwnfKk+R416WO9XWyykybZOejOA/cVwPgRyPvpemapn4lkYsg7YcM6Bv1+YMN283tShZ4SvYYzgy3vuoHh31QWq75P1HfJF2uLm866cJSOCW0D7KEjoAOAFLNYatu2qFx/pBTSGo6cNsso3EAn7Ssd5POmCpajUO54XQ5RT3ay+ousV7u1inJm2i4SIUhJyFtLKc+fePOrVsG2G2XNCYuvdPolk8PpGAA0+nxKeSvlVOYrGKqjOcOjLZQjLqdK2yLBuiDJ0VqCPd28bxiL+qkJHcUHn7q9Gbkth8xrgw5FfTzStJFc1xZEmI8l6M84y4k5SttRSQfMVYdh2uXhDCIOp4jN/hp4Bb3syGx+64OPxzTlesXSaFZ6V9YsudiQlaQUqBB6ilLbvjUFsV7sF6Uk6avQjyVc7fcVBtZPclf2VfI0/N3F6M8I9zjORXf3k4puMoy+FisouPVEkQ941t2vjTcy+haQpCwoHuNeod8a7g4LN5OcmudteKQ85cHiASp9RSf71XzMkdlDfcB+y2o/KuedULzbVk9Vj86hbxXInXzNE59CyD696SGmMjKY/rL5/ux3MfMivo/eThltP72a4F/2fUP1nbu5I3ciJZ5Dme4lTaP+Y13rej9Y2nwJrIrXiRpT6CIca2zWo4UE02Lim38ZSK+ePpeyvWvSH1OQchtxloe5pH86+h1r/wC9DyNfNP0gJL1z216zlMNqe3bo8n2Rn2UK3M/KuVrNn4HZfAJdrgDWmtFRvw2xThH8S/8ASq8FSXXmo27+3ZkIjrYNvgJirCjnKgonI+NRkGoaiana2jumg4VJPrz9T0orAOa2FVlgUUVkVJAYrOKzWQK6cbMVjArbFGK7g5kxijFZArIFdSOZMYrZPOsgeFbpQakonGzVaCD51jdpa8wfV23QMg5B8xXhuGrZV4ZWp5R4kHpWqgQK9imtVDhVbiTUh62bDOtbenvWR8jUk2GJ3PSE0qO6/Mj/AOJTHsqbLm0C0tgfaex8qkGyIer+kRp0HhuahaH/AMarnH/xvxYupf8Altf+q+rPoJtvcDen4hzj+s/8pqlX3x31cG35e7pWIrulj/hNUO9I8a5pF92dvfjPd+Rz41TXpKr7Sx21XdJI/wApqz5EjnxqqPSBV2mnIau6WP8AhVVl6+7Zyl+NFdvrzszjI/DcVH4oFRlNSDOdn27+Gfn/AC1H0CkrnmUfkhjTrCl82eiQK9V7gSN3OeteYFZoi8Fj5CsisAV6NjjUkskWzZINPmm4bSEu3abwix+Q/wDMX0SKcNB6Pm6qmJjQxjjhSu7+dY2iR3LPcU6dSgtswwBg81qPNRrUp08qa/tE1x5fMzbNTC2z7PB+Lz+QyXG7ypiVJcV7CiTugcqbFDPGtjWMVn2WSslmTyPVwjWsRWDzxxrC0kGvdpsrWABnjTs/YZ4Z7b1VzcxnOKIaedizFBK+MGlJkeUmtCDSx5hSCQRivBSaWnXjqMRmmesaYpCezfT2rXcTxHkelK0zEPMGK6ouMn7BP2kGm0prQgg1xWTjx5HHCMjKEb7wQnjlWBT9c8CV2Y5NpCR7hTdYGC/dWU44JO+fdSuQouSFr71GrKFiLZVc/EkdBeh5pwz5824FvJefbioPgPaV+Y+FS/b9cG7jt8mR215ZtMJiIPA7u+r/AI/lU09DHTyLdoa3z307u805MWSORUcJ/wAoBrn/AFXqFUu+az1QpWTIkyFoUT3qKU/LFW18zb9EVyXhS9SqLrLN719KmKO8lySpQ/hTy+QFPklQYjuPHkhJV8BUd0e1vzHpBGd0YB8TTpql/srQ4BzWQn/r4Vdp3tqcyjULfbGBClkqWVHmTk0VigVkt5NUzRRRXACiiigDFTmwPdtamFHmE7p91QepPo1/LDzB5pVvDyNO6Ge2zHqJ62Oa8+gl1azuTUPAcFp+Yq3LFe3k6B0vfmln1i2ubu91Cmlgj8hVa6uZ37al4Di2v5GnXZ7cS9oy72dRyWHEyWh4EYV+Qq+a2349SuD3UJ+h35tohMat2O3EsDtG7ha+1a65ykLSfyr5xKTgkHgRzr6F+jbdk6u2EW1mQd92ClUF0HnhBwn/ACkVw9tW0+vTG0O92RSSExpa+z8UE5SfgRVVXGV6ErOcMhurUZdiysftWQD5jhTIKk15aMjTgcAyqK9x/hV/qKjIqi5YmMUPMDOKzisisjhXEibYbhxnFYxSoupLO7ujNeIGaslBLoQUn5nnu1givUJoKai4Etx4Y41KdPa+1FZ2URfWUz4Sf/CzE9qjHh1T/dIqNlFalFRSlHlM68S6lt2bX1nnOAJcds755tuq32SfBYGQPBQ99S+HqDdSgyUhTa/sPNneSryI4Gudez4cKX2u7XW0K3okhxCFfaQr2kL80ngaahqpr41kWnp4v4Xg6Oly2ZNpklh1K8tK5HwqhtTqxbcd6xTladcAK3ZLRjqPArbJKT7jxFNOqnWHILamHkOJLvApPgavsthOpuLKYVzjYso6I/2b0Pf1/qeeR+xtaGs/xug/8ldoXleZSR3Jrk7/AGbEUhrWE0jgox2gfLfP611PeHf+0VjPIAfKs6lZkO2PCMBVBNJgvxrbtKawUDlaeMk+Ca+alwkeu7SNST+faz5C8+bqjX0hhyAwxLfJ4NMKWfcM/pXzP08rtrlcZBOSt4nPmomm+zI51aFe0JY0zPdmLZ592Xb7zBU4HlYbkMKCHWieRzyUPAj3ivO87KLshKntPym7u3z7IJ7N8f3CcH3E16XdPq86LMHRQz7jmrIhvEhK0KIyAQQau1ukh3ssrBVo9XLuk+pzvNiy4MlcabGdjvIOFNuoKVD3GvIKrqSWq336KmHqa1xruykYQ44N15H8Lg4/Goff9hkK6IVI0VekpdIz9H3A7qvJLnI++suemnDpyaUNRCXXgo0GthTrqvSmo9KzTEv9olQXOhcQd1XiFciPKmcKHWqVItx6HoK2FeaVVuk5qxckGjfFGKBW1WJEGYxWQK2xWQM1JRItghOTSphkqOBWrDDi1YSgmnu121xa0762mh3rWBT2m00rHjArfeoLLYttdnXN03O3WypyMpDowOO6Tuq/MUxSYS2uChgiuo/Rv0ppSe5LZud2jPOvMFospBwQfE9c1Ve121Wax6om2+O08vsnCPb9nFbtuhqknDOHFLy4PPabtWcrnHHDbx+GCpHG8dK8VoPcad5bqMns2EpHxptfUTzrz99UYvhno6puSJNsSZL+1WwMjmuUlNPWjkeqeknbWjw7HUyE/B+m/wBH4hO2vSmeRuTY+dPMxAh+lS4gDARqrh//ANFKuf3bgdjX/wCT3nsl+p3H6QiwNFNq/DLR+Rrnl6RnNX36QTm/oBxWfsSmz8zXN7jx48at0yxA7e/Ge0h/nVbbcF7+mGPCUn/hVU4ed58agW2I7+lknukoPyVUrv8ArZGl+NFetqzoZxPdNB/y0yN08xxnRMnwlo/4TTO3ypCa5j8kOV8bvmeqRW27QitwKsSONmEoya90sKS3vbpxnnW0UAuDPKrDettpTov1kON9rkDd65xWjpNH3yk84wI6rVqlpNdRl2dasuGlru27CUBvrHPv76b9oM+VcdWT5M1W86XCOAxw6U0r9h0KT0ORTrrhv/tvtxykMNuj3pFSnZOWncG+E1+5XGqEdSrEuWn+xH6xityK2ZZcedS00grWo4AHWs/bl4Q/kc9IttLvsNLyCtBeTvJAzwzxq+9SQbUi2B9DrZG7knIxVG+st2BotRlBy4rThx0cmR3Dx8abnLrMcZDS5Dik9xUcVu6LXV6GDhJZb/QxtZorNZZGcXhL9T3v/q7lweMdQ3Cs48aZltqB4g16rWVca2jqUVpQeIJxxrGtkrp5x1NaqLrjj0E/ZHGcGvF1OKshOnojdkEhQBJSTmq+uISlwhPfUtZopaaKcvM5pNXHUSe3yHLS6Ozizph5pR2aT4mtokdcmUzGQCVvLShIHeTilLLRjaajIIwqQouHy6VLdhtjN92mWmKUFbbTvbL4dE8R88VRFbYpHZPMmztCI8nQfo7Xe5JIaXFtfYsn98pDaB/iUK4c1ZL9V0UI+97cp8A+IHE11z6Ylz+iNk1j0wwvcXcJaVvJB4ltpO9x/vlHwrinXMkuSokJJyGWskfvKP8ALFc6VOXqSSzYl6CrSjPZWzfI4uLJ93Kkmsn+DEcHvUfyp9hsCPCaZA+ygA+fWofqN7trs7xyEYQPdV2o+7oUSihd5e5jdRRRWSagUUUUAFFFFABTppZ4tXZCejgKaa63jOlmQ26nmhQPzqyqW2aZCyO6LRPrnHMi3Ps9VIOPOmHQEkx76Y6jhMppTKvhkfMVK45S4yhxPEKTnzzUGk71sv8A2ieBZeCx5ZzWpq44cZmbo3lSgdn+gbfN1/Uml3V9US2kn/Ar/lqD+nNp36N2mQb02jDVzhYUcc3Gzg/Ippm9GjUAsG3C0vb+I9xKoq+PAhwez8wKvz04tN/SmzCPemm9521S0rUQOTawUn57tLy8N2fUvXiqx6HEluaEhEuCrk+woJ/iHEflULwQog9DUyhPGPNZeH3Fg1HdSRfU73KZA9jfKk+R4io6mOMSJ6aXLQjbBUeFeqmVpTkjFENSUrBNOr70dcPHDertNUZRbbJWWOMsJDP1r2aRvKA768xzr2jr3HUr7jmuVpZ5OyfHA5zLJLjw0yHGVJQoZzjpTYUd9Tadq6O9ZkQvVkuK+9vD5UxCZaHf+8WxaD3su4+RrV1GmoTSqmZ9F9+H3kRl3Qa1KKfvVLE/+xuD8ZXc81kfEV6M6blSCTCkRJY/3boz8Dxpb7HOXw8/Iu+1Qj8XHzGqzRm5E9ll07qFrAJ7uNS7aTbbZbW2YkRxC1jGQOgxzpwj7M9QwrWnUD0clhodoEBJ9rHHGagd0mPzZTkiQvLiic+FOuH2TTShZDxS6fIRhbHWXqdU8xj1+Y1OtjPKvMoV2ZX90HHvpQ7zrZaQLOF9VP4+Cf8AWsCcOWbkZcHa/wDs4o/Z6F1LKP8AaXFtI9zf+tX9dn83N/jyViqX/wBnwx2Ox2dIxjtro578ISKtK5yQq4yDnm4r86np1yV3PgXh/wAaz2/jTSl8d9Z7cU1tF8jldZQZ0fqGSVY7K3PKz3YbVXzn0UN5iSs9XK731zN9V2S6wk5Hs2x4fFBH61wbopOLY4e939Kd7Kj/AOUJ9qPGmF18a7S3qwMlBBqU6QkGVZo6icqSNxXupifQHGlNnkoEUu2YLBXKhq5pwsfka0u0oYmpepndmzzFxJzDb5Zp8gIIINIIrXKnqEjlWYzUJHCuAkQDbbtEj3WAsYXHlIC048M8qhOrvR+0JqhKpOlZ7um7grj6s7lyOo9wzxT7ifKpZERTzCTwApeyqM+qLoWSj0ZyJtA2NbQNFdo/crK7IgIP/fIn1rRHeSOKfeBUACiOBGK+kVousyK32Xadq0eBQ5xBFRbWexbZjtA333YJsF1c4mRDwhKld5T9k/LzpSdLjyhqNyl1OC0q8a9EqBq69qHov7QNJJXNsaEantoyQ5CSQ+gfvNHifNJNUjLjyoMlcaZHdjvoOFtuoKVJPiDUFZjqScM9D3SRXqhWBwpG2vNKEK4UzCeSmccCpC15+2aUMuEYOaStmlDXOna5vPUVmkSrT+oZlo7NyK+tpYWleQe40566uSbrdXQ+5vKcSHYzp6pUM7p8uNQsq6ZpVcXVP2+K5k7zWW8+GcitqGum6pQfJky0VffK1LD9RBKSQog8CKQujnTg4vtk8ftY+NInQQKxr0s8GrU8Ej2KrLO17Srg5i6sf8YFSXWeWfSrlHl/6ypV8XQaimyp1LG1DTDquSbtGJ//AHE1MNpm6j0q5ih9n6eaI/xprPksF8X98l7HYm3Nzf2cTz+FxtX+cVzSt7PWuitsTvabN7sAeQQf84rmdbnDnTNC8JC3lns4741DNqqt/Si/B5B/OpKtznUU2lq3tLu/+9R+ddvX3bOVfGiCxT/6nTE/+0tn5GmhvlinOGr/ANV5qf8AfNn86bGqzpf4/Iej/l8xQ2K9UjNaNivVIpiKKpM2RkEGnwPOHS/2jj1nHP8AdplSM8Ke0o/9Tt7/ANtx/lp7TtpSx6CWow9ufVDMriae9RgyLXZ5Z6xuzJ/hURTSlsqOAKsONo683XZ3b5EW3yHezluJBCOaSAc+Wat09MrYzil5fuijVaiFLhKTxz+xXEeK7JfQwwgrcWcJSOtPU0sWCOqJGWl25LGHnRxDQ6pT4+NL7ihvTLbkOMpLtyUN195PENfup8e81E3gVKKjkkniTVc4LTLH+X0/sthL7Rz/AI/X+hOokqJJJJ6msV6bhNAbOaz3Fj+UeYBNPkOziPAbnXDKS+cRGBwU6fxHuSPnW9stzEKILrdU/V/2Ec8C8e/wT40ohSnZTsrUFwVlMZO6ynHDfP2Ugdwp6ihRw59X9PVid17l8HRfq/RfuJ9Q3aS0lNtQ8ShpOFkHmeoqNIbVJmNsp4qcUEj31tIdU44txZJUokk046LYD99Q6sfVsJLqj3YFI6rUS1FnLHKKY0V8DtqBSUy0RUH2I7YbHwq+vQh08Zupp95cRltrdYQSOp9pXyA+Nc8SlqdkOOqOStRJ+NdweidZmdMbLWLnMAa7Rpcx5R4YB4/8IFcm+uCuHGCsfTGvv0ttVbtTa8s2qKhogHktXtK/MVzGkm56r3sZSp7/ACp/+VWHtCvjl3vN+1HIUd+U+68nPTePsj4YqC6GY35z0pXJCcA+JqycPFCsIzxGdhKZhS0wt08kJJ+VVq6suOrcPNRJqd6tkdjZnRnCnCED9agNV9oTzJRO6CGIuRmiiis4fCiiigAooooAKxWaxXUBP9JyPWLM3k5U37B93KmjW0YImNSUjg4nCvMf6UaDkYffik/aTvjzHOnnVkXt7MtYGVNELH61sL73TfIyX91qceprpK6Oxvo24tLIehuJUkjnlB4fpX0gukWJtC2SvxgoLYvVr9hXcpaMpPuVg+6vmFph/Haxzyzvpr6A+hrqL6Y2Qt251zeftEhcYgnjuH2kfIke6lLOa1L0GoLFjj6nB06K9EmPxJCCh5hxTbiTzCknBHxFJNZs9rCt9xSOKkFlw+KeXyq3PSj0ydObZrylDe7HnrE1rhge39rH97eqtZjPrmmpsYDK2SH0e7n8qumt9bKYvZYiFNmvQE14pNeqaTgx6SN6yOHGgVsBVyK2ZzWwPjWuKyKmiDN0mlsFamXA4lRG6c0jRzpahOYRUOYVxpqjO7K8ii3GMFxL20yU7PP6PCKFLVkBSunCqSfO8tSupOaUuAhpHlmvBQq/V6id+NwpotJVpc92uokdFe0xG5YYZ/G84fyFeb4wDSy8I3bHaU96HF/Ff+lZco8P5GpF9DvL0HWRG2AwnCMdtMkOeY3sfpUkkyd6U6rPNZPzps9F2P8ARfo8acSTxciuvn+8tZ/lXkqRlZOeZqenjwQulyO6ZHDnWwkeNM4kcOdbCR40zgoyeO2OYmPsC1g8pWN6IpsHz3R+tcZaLHaWbLWHDvkqCTkp8xXU3pFTCz6Ol+wf2r7bfxWmuIrP9Iick2tx1ElIKh2asHhxrmn1L0125LJHUab7TTtzgtEHNa6Ukpt+sm0qO62+Sg5/e5fPFRq069BIZv8AbkyRyMiOQ28nx/Cr3j30ukuRLm43MsU9EpaePYuDsnh7jwJ8jWxdrqNXV4HyvIyKdHdpbPGuPXyL1jNneFPEJs8KrzSWv7S+hqDei5bJ6AEq9YTuoWe8K5D34qy4BQtpDyFJW0vilaTlKvI9azWzTSHCKjiKd4aOIpvipGRTtEArjJIcYyeApxYHKkUYcBTgx0qtk0PFruUyGQGnCUfgVxH+lJtYaN2f7Q4/Y6s01EdfIwmUlO46jycHtCiOOIpxjDjVM64yLYzaOadpXoeT44XP0BeEzmOKhDmKCXAO4LHA+/Fc76r0TqnSU1UPUFkm291J/tWiEq8QrkfdX00t8h5hQLayB3dKX3Bi0X6AuBfLbGlsLGFIebC0H3HlVHMHyslr8XmfKJOQeIIpU1313Xrz0VdDXztJenJD1lkKyQ2PrWCfI8R7jVEa19GvW2nkrcZYRNZT9+OSoH9R7xWhpnC3iMufRiOpm6Vma49fIpBJr3bXvMONdCMjzFOF303drU6pubDdaIOMlPCmwNqQoEjGKd2zqfiQtGyFizF5E4OONYeAUnhzrd1G6s8K81HFLSbXDGFzyKNIuFjWFneBwUTmVfBYqY7TnifSNffByTdGV5/vJqDW9fZXWI8OaH0K+ChUm1/J7bbP60D9qWwr/hpeyP3Lfujsc/aov/1f1R2RtMf7bZ1eBn+yz/mFc1rc510FraQHNn93Gf8Aw5/MVzoV1bSuCU3ybrcqNbQTvaZfH7yD8xT8pVMGuPa03J/un5iuXL7uQV/GiCQjnT84fvIPzpAzS2B/9Szh4JPzpGyKzf8A6/IfX+XzFbYr2FebQ4V6pGTTcELyZskflT+0k/0LJ6evD/gpoYbKjyqUIiL/AKBkhBybgAP8FaGmrbUvkZ2qsS2r3QxW9I9YQNwrJUMJA5115pTaRoi07PPomW5FZltsgLQojeQcch41ywln6EjJecAM9xPsJ/8AKT3nxpkccWpRUSVFRySaaU1p4bZLLzn5CGp0i1zTzhL9R/1L9E3G8S5US4JQl15S0pdQRgE99M67LLcyY6mZA/3bgJ+HOkZyTmvaPgLBzg0tOyN0syXX0NCEJUxSi+hJtFbOdRaneWiHDLaW/trdBA8vGnbU2zmVo1r1+9pDzacBtCAcLX0B7hV3+jPqnT1l0yYd8ksRJC3CtovrAK08OPGkPpPat07d7ImFaZLEpztQpamlBQTgeFPRoqrk1s8s5PNy7T1lmqUOkc4xjy9cnLl0kyrjP33iVOKO6lI5DuAFKtWKEGLFsjR/YJ7R8jq4enuFL9OsNtSZF6kIBYgp3gDyU590fGorPfckyXJDqt5xxRUo+JrJvbrg2+svoerpxOxJdI/X+l9RG4c1KtNMiJpeVNPByU4Gkfwjn/14VFCCpxKBzJwKnN3a9TiwrYnh6u0CvHVR4ms2mOZtvyHdRLEVH1PPStnfvupLfaI6SpyU+lsY6AnifcM12htint6R2KPwYh7NUltEJoA44Hgf8oNUR6Jmnk3HW0m8uoy3bmcIyOG+vh+QPxqZ+lhfu3ulp0+0vKIrRkOj95XBPyB+NMwjmaQu3iLZzdrmQG7e1FSeLq95XkP9a9dJxyxaUrIwp1W/7ulMmqnVTL4I6OO5hsY7/wDo1MGGAzGbaTyQkJqyrx3Sn6ELnspjD1ItreQVPMRgfsgqPmf/AJVG6X35/wBZur7gOUhWB5CkFZuolvsbNCiOytIKKKKXLgooooAKKKK6gCiis8K6jgusEr1O7R3jwG9hXkeFWO4hL7C2lcUrSUn31VYOCCKszT7/AK5ao72ckpwfMcK1Oz5cODMztCHSZBY2/BuhSrgW1lKh4ZxXV3oSajNu1zO0+45hm5xd9AJ/tG+I/wApNcy6zh+r3cPAYS+nPv5Gpjse1E7Y9T2W9NuFKoclIcIP3c4Ofca53fMoFjsyo2HSvp16WMmy2bV0dvKobiokkgfcXxSfcoEf3q5StDiWrg32n7NfsLHeDwr6H7RrZH11stuEFtIUmfDK2hz3V43k/AivnY804w+tpxJS42opUO4g8a5Q/Dh+RC9eLKIdeYirfdpMNQwWnCkeI6fKvJHHFSPaDHLhh3ZPH1hvccx0Wnh+WKjbCuVK7dtjix2Mt8FIVNt73IVv2J7q94IBUKsrQehWdQMGQ8taUZwEo61raTQz1L2wMvV66GlW6zoVaWz3VjdxVpbQ9nf0HGEuGVqRnCkq5jyqvlW17Ptqbb/iWKlqOz7aJbZI5pe0KdVDfB8CBI4062hlb4cYSkkqTkAd4rRuDGSR2s5ofwgmrH2JxdPHVTLs5TrrLIKlqUkJQPMmrtFpXKxJleu1Sqpc0uhBbtapcMNJkMLbJQCN4YpodbI6YrqL0h7jop6DFVaI8d17A9nPIe6uc7hct0qDUSO2OmEZPzq7V6auKUs4z5eYp2drrNRHO0jshJweBpfqUFES0tHpCB+JJpHNlOuk7x59wxThrRO5cIbP4IbQ/wAtYliWybXsbkc74p+/0PoVszaFt2E6bY5FFhZUfNTYP61FO3OedTGQoW7ZpCiD2eytcZn4IQKrsv8AjVlEcRIWvxDn6wR1o9Z8aai/41qX/Gr8FWRk9J6X2Xo9LbJ4ybm0ge4k/pXL+y6N6xqfiMhuM64fcgmugvStkkbFLGzni7d848kLP61S+w6N2tyv8ojIi2WU4T3exj9aXp/+Qsk9TLbpZMrlXtOLPjWUpUkhSFEEdRQ1xWfOlSEZFJRhu5HpS28DjC1NPaZEaehE+MOAS+MqT5K5ipbovU8i3vhemdRSLO8o5VEkq3mHD3EH2T7xUBU1kcRXmtrHLINNxushxLlCsqYS5jw/Y6gsu196CUNaz0vug4/r1rPsq8dw8D7iKtDSOptKanCf6P6hhyXiMmK8rsnx/dVz91cRWjUV4tQCGZBcY6su+0g+41JIF803dXEi4NLtErPB9rJQD35HFPzpmEqbOktr9/5Fpxur6x3L2/g7jDD7BCXmVtn94UrYPKuY9J642kaVjh6y35rUNpSP2MlXbox3Z5pqzNKekFpC4KRG1bZJmn5ROC+yO0YJ7+8VKymyHLXHscrvrn0ZcEYcqc44pBpt20agiJmabvkC6sEZ+pdBUPMcxTsI7zKsOtqR5ilXJMZSFMcUuZFJGKXMiqpFkRVHUpsjdUR5Uube304cSDSJsUpbFLzSLokd1hs70rqlhYm25lDqv7VtISo+fQ++qD1/6MKd12RYngvqEAfoa6lHAcKO1weIzTNHaOopW1PK9HyI39l6e1ucVtl6rj+j5qa12c3/AE3IW3NgupSk43wk7v8ApUFlxVtkhSSMV9VbtaLPemVM3CGw+CMe2kZ+NUjtN9GywXpt2Tp9fqUggns8eyTWlHW6bUcS8D/QQen1em5fjj6rr+RwUn2H0HuUD86ddSP9rtAZezzdZOf8NTHaVsl1VpCQ4mbbnFNgnC0pODVZSnX/AKRRIkFSltqSTnnwqnUwlXDb6vI3pbYXTU4vomsHZuqpOdB3Xjzj/qKobf65pxY2lx5ek7jDbldoXGN0Mv8AsrHEcu+oxDu8V7AUS2r97l8anBrHDOtST5Q7FXCmXWIzp2X/AAj8xTqlYUkEEEHups1Xx09M/wDd/rXLfgZ2Hxor+3cbXOH7gP8AmFJ4wB5nFe9tP9SmDva/UUnj8qy4v4R9/wCQ6x2GlDi+E+Yr2bjo3v26fhSJonHOlCFHPOtOEotdBGalnqSPT1salTGmlSW07ygMmuondlVkt+yozG5CFPtq9YBVggr3K5LgSjHWlxJ9oHhVkStf35/ZuIjk5Zb9a7I8ead3lW3pbYqGY8Y5fuvQ812ppbrZxw+On4+pBL8oKnOrW6XVlRyo9aalkdBXrIeLiyonnXhzOKzbrN8215m3TDZFJmmSTjnTnFDFubEmSgOvkZaaVyHir+VJUFMb6wAKd6Z6UndUpxZWtRUTzzXE1Vz5/Qm1v48hQ5PkPyFPvOFS1HiTWUS3Vq7NJJ3uGKSAGnzR8RAffu0tOYtvR2qs/eX91PxorlOcks9SNuyuDljoemtVN2y1wrCyfbA7eXj8Z5A+QqFPcqXXWY9OnPS31FTjqyok+NNzysA0hrLu8m2unkOaOl1QSfXz+Y56LgidqFkrGWmD2q88sD/Wnq4v+tTXn+i1kjy6UaSaMHTUqcRhyWrsmz13RzpZpq0vXq/QrUwCVyXkt+QJ4n4VCiG2HPmF09037cHVHouWD6I2bNT3UbjtycU+SRx3BwT8hn31Rm1y9i6auu95UrLZeUG/4E+yn8q6U1pcmdJbOXWYeG1Nx0w4qR0UU7oPuGT7q442jSewjNxUn23PaPkP9auh4YymyDW6UYkb0uyqdfzJcBIby4fPp8zUqvEkRLc+9nBCDjzPCkGiofZWsyVD2nlHHkP+jSXXMncjNRgeK1bx8hRX91p3J9WV2fe6lRXREQJJOeeaxWTWOlZD6mwFFFFRZ0KKKK4AUUUV1AFAooFSRw2FTLZ5L3kPwVHik9oj8j+lQ0U5abl+pXiO8ThO9uq8jwpnTT2WJi+pr7ytomuuYRkWb1lAyqOreP8ACeBqPaSkbs5UZRwl5Ps/xCrEDDcqK5HWMpdQUn3iqpdQ9bbitHFL0V38jWjqVssU0Z2jlvrdbPoz6PuoRednkJpa8ustDIJ45HA/P865a9I/Sn9GdqdxS21uRJ59cj4HDCz7Q9ys/KrE9FbVLYzG7T2CoOBOfuLGFfBQHxqa+lxpVN40G1qCO2FSbUvKyBxLKuB+Bwapcdlnsy1vdD3Rx9Ojev6dmQcZcbw+15jmPhUAaODirIiO9jKQ5zSD7Q7x1FQnVlu+i76+wn9is9o0e9CuI/l7qp1UMNTRdpJ9YM1hubqhVr7M9bxdPsBidvlG8VAoGcVUEde7xpWl9Rxxp7Qa6Wle6PUV1+hhqo7J9C7dd63tesYirPCcXEdOC048AlDh/CT08zVP3KLKhylx5TS23EnilQpIXVKPM1LNNXO33Us2jUiSprISzLB9trwJ6pp2ep+2yxN4fl6CVGkXZ1f3azHzXn/vsMVotsi5zERo6Rk8VKPBKR1JPQCnS73RiDHFntLp7BBy88OBeX/Kp5th05bNGWWIxp6WlxmYAX1hWVK4cs91U/nj41XdnSru0+X1f8E9NNa1d7/j5L92LnJz7mN5xRx3mk0hwq58a1bBJrydPOlJWSa5HoVxT4PFQ33UJ71AfOn/AFwwV66bhoHHDDQHjhIpos7XrF6hM/jfQn4qFTG9xBI2/sW8cjeI7P8AnQKWl/0N+6/ctjL/AMiMfZ/VHbe0GQI+mwxnGOyb+A/0qtjI8amO1mSEsJbB4GSfgAarkv8AjTFSxErsfiHQvjvoDwzzpq7fxrKXznnUyvJE/S1lAbPNHxAftyX3T7kpH61BtgrIGjtpdwPD1fTbqQfFagBUh9LR8G1aMjA8o7zh95SP0pk2QrTG2E7U5WOLkOKwD/E6KQbasbQxcvuUn6r6lPRvtGnFlGRSCKONOUfga7pYprksvfobFqvNbeelOOG1N5JwqvFSe4VoSpQpG1iFTJ3c14OscOAxTsloqSTjlXk61jpVFmnyi2F3J4WufdbJJRJt8t6M4RkFCuBHiORqaWzXlvnJDOpLYN5XAyYwAPmUHgai1zY3ExuH2mUqpAtkHmK7Cd2meIMhOunUrM1z6+ZcNotLZUm7aLvy+1T7QXBeU08j+JHA1Y+kNvO0fTakxb41H1JDRwUH0dnIA8xzPurleO7LhvB+K84y4niFIUUke8VOdPbTp7ATG1FAYvMYcN9fsPpHgsDj7801HU6e7i+GH6oUlpdTTzRPK9GdsaF26bOdTqRGlyXdPz1cCzOG6knwXy/KrWiMtSGEvw5TMhpQylaFZB94rga2r0hqoBNnuTbclXKHPAbXnuSvkaebVJ1toaYF2e73K14PBsqKmT7jlJHuph9iK+O7TWZ9mLx7a7mWzUwaZ3QGnEHCkkUoaFc1aM9JO6xNyLrOyIko5GZBO6fMoPD4EeVXjovaJo7VzaVWa8x1unmw4dx0f3TxPurG1fZur03/AGwePXyNjT6/TX/BJEoUcCvBw0pUhKhwOKTPNLGcDI8KQi0Os8VEV5GW60fZVkdx41lxVJHlc6uUUypyaN7gq1XWKqHd4LL7KxgpcQFCqR2o+jJpPVCHJmnH0QJJyQknKM+Y4j35q3X1c6QuSHWVb7TikK7wcUxW5wWIPj0fQWsqrm8yXPquGfPzajsU1roeSv122vOxgfZebTlJHeCOBquG5UyG5uqKuHNKxX1ON+S4wqNdIrUxhQwoKSDnzB4Gqs2jbCNmmvkOPWoCxXMgkFlOEKPig/pUZRzz0ft0LISklh+JfqcN23UCmlAbymfflJp0uV59bs8hkpSd9sjeSaku1TYBrrQ5dlKgfSFtSTiVF9tIHiOY94qp1B+OtTat9s8iDwrn2iyCxLlep1Uwk8xYotysMyU97Kv0rxZohrCC5vEDLah8q1bVil4voMNdRc0a90nFeEZTauClbp7zSpyK6hAcA3m/xJ4itGCbjlCU8J4ZsheDUjUr/wCj0Hr9In/gFRZJqSIJOz/Hdcf+SmtPJvd8hLUxXg+aGMEk17JUEDh9qvAHArZPGoReGWtHqj2jx61uGDnGKywjJFSOw2l24vIjtNqW6ogJAGSTTlFDteBW/UKlbn0GFERRScA56DFP2smRY7FC08kgSVpEmZj8R+yk+Qq2LFslvNpQ3fr5bVNwoyC+UHipRSMgEedU1qlb826yZ0nJdeWVHw8KYs06qqbjy3x/Jm6fXR1eoUV0jz835fu/yIk8nGaSdmp+Q2w2MrWoJHvpwlpKd6l2g4aZF4cnPJyxDQXDnqroK85bDMlE9TCajByJDdW0RmottaPsxGglXio86sn0aLAZmrnr06jLFva9knkXFcAPhk1V61KefU4ripasn311PsnsreldnjK5Kdx1xBlSO/JHAe4YFMteQmn6jJtouipVxj2tKvqoqO0X/Gr+Q/OuWtXyF3XUZbZ9rfWG2wO7OB/Orp2j3daLfOuDi/6zLWUt/wASs/kPyqoNDxPXtSKlkEtRwVDz5Cp2xyo1rzCue3da/IljcVEOI1FR9lpAT8KrnVMn1m8PYOUoO4n3f61YmopQiQJElR+wg7vnyHzqqFqUpZUo5JOSar18kkoIOzoN5sZpQayawRWUzWMUUGioMkFFFFcAKKKAKkcYVkUVmpI4ZFbDoa1FbDlU0RLW0bP9dtLDijlaRuL8xUf2m28RbuzcEJAalJwvH4hz+WKSbP7h6vMXEUfZc9pPmKmmqoX0vpiQ0hO88wO2b7zgcflW0vv9P7ow3/4+pz5P9zy9Ha/KtmsY8J1zCN/c580K4fng13VFTH1DpWRa5qQtt5lUZ5J6gjGa+alkmLtt2g3Nskdm4EuY7v8A5flX0F2XXlM20wJ6VhTcuOnfI/EOBPxpdLfX8hq17LM+TOOdVWSTp3UlwsssEOw31NHPUA8D7xg1HNcRfXLFHnpTl2GezcPUoP2T8eFdLel5pEMXSBq+I1huWn1eUQOTiR7JPmnh7qoeI0072sKQMsymy0rPTPI+41NxVteCqM3XYmVY0rhSlBOBXlMiuwbg9EeGHGllCh4ilMKO9IWG2kKWo9AKQpTbx5mnY0lkyjlXs2cYrd+FIiq3X2lNnuUMV5gY4U6ouL5FdykuCWtPSNQaQeYdWpyRaR2jeTklo8x7qiu5x5U96Mun0RfY8xxHaR87khv8bauCh8KW6k0+q23x+I0krZKt5hePttq4pPwNPyqd8FPzXD/Yz42Rosdb4T5X7/z+JHi32cYrPU4FIXOVSHUcRUNxqERhbaAV/wAR40wvjFK6mtwe1+Q3p7FYty8xz2dRTN1/Yog/tZ7Sf8wqZ2hlMz0r4zSxlP8ASMf5V5/Smn0f4vre2nSzJGQZyVY/hBP6U/7PgZfpZMuDiE3x9z/CVn9KQm/Al7l0edS3/wCv7nQ+1uXmTHRnm4tX6VBO3PfUg2tSP+3mG88myfio/wAqh4d8aeiuCmXUcQ941kPeNNvbeNZ7XhnNSwcZBvSrkFd101GzwatYVjzWf5U16QkCH6Oms85Bm3GGwPHBUo/lWfSee39aW1oH9lamR8cmm4Ohj0fltZwqTfEnHglo/wA6zo8zn8mMX8V1r1aIDEFOLWQKQRByp0bRwq3Sx4Jah8noniBXojB4KrASQBW7acmtGOciMmWLs007Z7tDfVMdR2wHspUcZqKa1swtd4cYb4tc0mksKbIiq3mHVtnl7JxUl0vLi3m6RbffCFNKcAS6Tgp7xmtZdzfWqsYfqY8u+01sr28x9COanhqZXBSUkZhtq+Ipn7Hwq5/SKtFkt17tjVoeQ5mGgOBPTHAVXdl0/dLu6WrbAelKTz7NGcUndp91mIov0WujLTRslwhgi29cl3cTwSkby1HkkUlnMtl3DScIHAePjUz1LAcsMZFoUjdlLAXLOOIPRHuqMqaHdVF+mUFt8/Md0+q7xb0+PIaezWghSTg1OdH7T9T2BpMR2Sm5QBwMWaO0TjwJ4j3VF1seznFeCmfClIqyl5g8DFnd3x2zWS9rJrDZ3qYBqZ2+mpyvvH6yOo+fNNSX+gc1ptNwgKamRT7SJUJe8nz4cRXMQbKTw4VKNF611LpSUmRZbrJiKB4pSrKFeaTwPvrb0nbuor8M+V7nn9b2FGS3aeW1nXuz3Ver7Mlthy4uzIyeHZyPbIHcCeNWfH2q2ZgoRd2nYuebiRvJHnjjXNWjPSCtE8IY1jYkNPngqdAG6T4qQeHwqey02jV8IydKXaJdU7uVRwrdeSPFB412yvQ6+3NsNmfNf7j8zzD1P/IOybsqW+v06/3+R0FZ73YNQs9ra7hFlj/drG8PMc69pNtKhllfuVXFl7iTLVMUuNIl22Y2eaVKQoU76W29bRdKupauamtSQEnBS/weSPBwcT/eCqS1/wDxu7TePTy3RPZ9mf8AJadZFK1bWdRz40hgHtG1Ad/SmaSvxqPaH9I3Z1qNKI9ymqsMxXAtzxut5/8AeD2fjirIet1ou8VMuG60424neQ9HWFJUO8EcDWHvnW9tkcHoUozWYPJBZS801yFkHIODUqu2mp7QUqOUvpHQcFfCojODjLim3UKQscClQwaYhJS6FMk11PdjUM+IncWoSGuRQ5x4edQPXmzjZprpDi37emx3Nf8AbsJCUk95A4flT/KXwPGmeYrgan3aZHczm7aT6P8AqzTAcmW9KLvbxxDsb2iB4p5iqgkR34zqmnm1NrScEEYxXcjV2nwD/VpCkp/AeKT7qYtV2XQeskKTqOzCJMIwJsT2FA95xz8iDS9mkT5iWw1DXxHGyVkGlsK4SIy95lwjvB5HzFWjrvYdd7chc7TEtF8g8wGwA6kdxT1PlVSS40iJIWxJZcZdQcKQ4kpUD4g0tm2hjHgtRI4j1tuK0ocHqj6jjeTxQo+XSrvTsdlK2VGa1NbVh8PYyOJ3cYrmtp0oVnlU2ibSNSs2X6JE5Rj7u6Mk5ArY0Ovpw1auWYvaPZ+om49xLCR6OaYkoUQ7NgM4ODvvjIoTY7e2f6xqKAjHMICln5CowuSp1ZWpWSTkk1lDnHnR39OfDH9S37Pdjmf5L/8ApNoELS7Sx217kPeDUbH5mrm2AyNGxNaQFBEla94hDkjdCQrHDgOtc3xXcKHhUt0tc/UQuetR3WR7A/EroK1dHdCacGsJryMXtLR2ShxJtn0S1hcbKvSkrfU0tssKyD3btfO/WMhkS3exabSneOMCnQ7Q70Qntp77qQokoUskEHpiohqOWh95TjRw2vikd3hVcK69Hp5RhLdlkaKtRdqu9uilwlx7EcurxPXiamFnhm2aTjNkYenHt194T0FRnT1tN61ExEOQyFbzyu5A4mpvdX0ypa1oSEtp9ltI5BI4AViVpzsc3+B6G97YxrXzHXZTp46h1pDirTmO0rtn+7dTxx7zgV0TtDndhZEwm+CnyAQOiBUX9HrTRgadevT7e67OVhskf2af5nNe+0G4ttNzbi8fqIzZ3fd/M0xCO6fyKZSxEoDa7dCueYSFexFRun+NQ/QV66DgCDptL6xh2UrfOfwjgP51FZjci8agaiqJU9Id7R0+Kjn5CrBmONsNJZbAS20ndHgBVtUd9kpvoinUz21xrXnyQjaNN9lmCg/aO+v8hULNOOoJhn3V6RnKc7qPIcqbTWRqZ77GzX01fd1KJg1ismsUqxlGDRQedFRZIKKKKiAVkVisjlUkcZjNbDnWAKyKkjjMithWorYVYiLFMB9UaW0+jmhQNW5Y5iSG3EkFKxnzBqnUkipno24FUX1dSsqaPDyrS0Nu2WDN7Qp3w3LyEGobaIF/mW8DDLx7Rj8x+orp70N9Si66el6dkrzKt6w60CeJbOAfgR86oXXkUy7NFu7P7WKsIcx+E8j8fzpx2F6oGj9qNqu6lbsGSoNSB07NfBXwPH3UxKvu5yivMW7zvaE31X7HcuvtNN6u0JcbG4kKdda3mCfuuJ4pPx4e+uF58Z2LKdjvIKHWVlC0nmCDgj5V9DIKeAKSCCMpI6jvrlf0rNGiy6zTf4bO5Du4K17o9lL4A3/j9r40vp5eNwIqW6GTnDaNA3lxr22ng6kNv46LHX3ilezByL68A8UjJGc91Pz8JNxtcu2Lx9cjLZPRY4iquadfhyFICltuIUUnBwQRUo2LSalWY4GlB6nTurPKL02pxdKyLfCQ3c2o0gjJKkE488VXSdMKeOYV3tkodAH90/BWKjDkp6QreecUs95Oa9GVEHINOajXV6mzc4Cum0Fmmr2Kz9Ca2rSF4L6QYK1pzzbIUPka6s2dbFWtRaNtM+9L3JTDWGiBxKM5SFVyJpm5SYklC25DiMdyyK7U2IbZLO/pZq2XB4NS4cclRVyUlI558qalKyGn3aVc+Zia2EXqI/bH4FnlZXJzft60JL0vqySl5Qdaf+sbcAwMd3mKp2a2lKzkiuivSl1Oxqd2DdbYUPW/2mw6g59rPEHurnOcoEk5qnXvEYua8TXI92JZKylPPCyl8kWT6JkdMjb1YAU5DQfd/wALKzRsMV6z6Shk88Spjv8Ax17eiAsN7ZkSVco9smO57sNEfrSP0XlGTtqMk8SY8lz4g/zrz8pZkkejjBJt+xa+06WXdUrSTxQ0kfHjUZ7fFL9oL4Xq+fg53VJT8EimHtPGtVdBJjgH89a2D3Ecabg7Ql0lSRnma6BAvSJd7TaIUk57OEwn/IKa7o8UbJbTG/HcHXPgkClG3hwObS54H3ENI+CBTZf3N3RWn4/eXnCPNQH6VmV//lft+6G7Vnul7/sxogoyRT5FjlaeApot32hmrC0Ba2LteI0Na9wLVg57q1ezaFa1Ez+0dR3MXN+RGVx1JA4VhSNwbvXrXQ20nZLCs2ijeohSHEt7wwc5rn5afaPCtC2hV8xeUZmj10dVFuPkeIFKIYV60yEkglYA+NaBPhTlpuN6zf4DJ+9IR8MiqoRbkkMWTSi2x/1qzMues5LLDbj607iAkDPJIFW5sP1fpDR1sdg3lyP64FZUEnPHxPKql1nqNz6WuES1/wBXbcdUHnEjC3COBGeg4VEBnPOnbpwjOUeuTJjpZamiCn4UsY/snu264wr3qxdzt6R2DicBQHAnJqvyil0WQ43lJ9ts/aQriDXq/DS4nto3tIH2kn7Sf9KhOPe+KI3p4rTVqtvheY2KaBQeFJ1N8eVOvYKLJIGaTFk5yRwqmdHC4G4WiDsc1otOBgUuWnPBIwK8y2OtLOkujYIcKByOFKIN2uNtkIkRJLrLqDlK21lKknwIrZbfdSdxnNUOEo9GWpxnxJFl2XbPenGkxNSss3uKOGZA+tSPBfOn1uXpLUad6y3X1GUr/wAJNO7x7kr5GqagW8SpqGFA4UDy8qait9lZ7NZGDTNPaWo00VnoJT7I0t0m4cMtzUVgkRVn1+EUg8nAOB8lCtNL6n1fo17tNLaimQkZyWO0y0rzSfZPwqE6f1/frQnsPWS/F+8w+O0bPuPL3VK4ep9KXpIEtpyzSj/aN5cYJ8RzT86vet02r4sXJBaPVaXmDyi7tHelZdoRbi6308mS2OBlwTuL8yg8D7iKunTW0TZ7tAjgWy6xH3lD/u8gdm8n3Hj8K41kWGQY3rEYsXCKrk7HUFpI8qY3bU0h3tYy3YryTkKQSMGlrOyYvxUsYr7Va8NqO5b5pJlYUuA+Wlfgc4j48xUAvlunwFESo60p6LHFJ99UPpTaztK0lutJuX0zBR/YS8uYHgr7Q+NW/o70gdJ31KImoGXLLKVwUXRvsE/xDiPeKSdVtTxJD0Lq7VmLEkxwU0SlZNWZdrBZL1GE21yWwHBvIcYWFtq+HD4VX9/sN0txUpbJdaH9o3xHv7qlGaZ1poZkTZER3tI7ym1dcHn50i1D/R7UjXZaltDTzgGBKaG66n31rIc4mmySvOak4qXU4pNdCB6l2SSClcvSs5FzY5+rrIS8keR4KqtJ0OXb5K40xhxh5BwpDiSCPcavhb7rDgcZcW2sclJODXneJVvvzAjakgNzQBhEhA3H0eShz99J26NPmAzDUtcSKHS6RXu2941NL/s5d3VSdNTE3JocTHV7D6R/D973VBnWHY7ymX0LacScFK04IPjSnjreJDPhmuBxju5IA504SZeGkRkH2UcT4mmNCnGFArSRw4Hoa3D2TzpyvUuKwhWenTeRxU+d3nSeRJPZFJPlScuezzr3s0F273iNAazl1YBPcOp+FcndJ8LzCNUY8sl+iYSoNheuC07r007jfeEDmffUi0rZXr3fodsYSSqQ6EnwHU/Ci4pb7VEaOMR46A22PAdaun0bNKYbl6plNcsx4uR1+8r9PjT8au7hgzJWuc8vzLFkMN2myswYiAhLbYabA6ADFUJt6uyIsNizIVjtP6xJx0QnkPefyroK+hKUOyHlBDTSCpSjyAAyTXGe1K9LvN2lS0EqVNeIZHUMpOE/GrlDu6XLzKo299coLojx2bxlPSJ17fTxHsNk955/KvbWc4xrY7g4W57Cffzp3gx02exxrcCN8J33SPxHiagOtp3rNx7BKsoZGPM9aqtfcUKPmWUR+0ahz8v2RHlVoeVbGtTWHI3kYPKta2PKtarZNGOdBrNYPOos6goooqLOhWRWKyK6jjCsisVkVJAzIrYc61FbDnU0QZsKcLJJMW4IXnCVHdV5Gm7rW6Txq+ttNMrnHcsFrWhaJbL1veI7KSgoOeh6Gocww6w8/EcBD0RwkDwzg/oacNNTy5GbXvfWNnB91LtXNhqbFvrCRuPjdeH73Ig+YrceLK1NdUYKzVa630f1O4PRo1YjVuzGAt17fnQEiLJyck7v2T704qS7XtIs6y0JPtJSn1pKO2iLP3XU8R7jxB865X9ETWLenNeuWaS9uwLmgITk8N7OUH5499drughPfWZqoOq1Tj0fKJ6eSSlF+X+o+c8ph6LKW24hTbzSylSTzSoHiKgm0a2erzm7qynDUvisDklwcx7+ddM+k5pEWTWJvURrdh3TK1YHBLo+0Pfz+NU1dILV1tUm1u/aWnfYV+FwcvjypvUQV9W6JdRZ3VmX0KmaVwpU0qkakLZeWy4kpWhRBB6GvZtRxWXVI1LIpjnGfKVDBqcbN7i6mfPSFn/6ukf8Bqu21GpZs7WfpC4cf/s2R/wGtbSXyU0jJ19EZVSyjewaiTFW9AuKS/bJfsvt54pPRafEUzaqtTtqmdmVB2O6N9h4cnEHkRTeteTUp07Pi3a0K01eFBKSSqDJPNlz8P8ACa7v+0LupdfL+Dvd/Z5d7Fcea/f8PoO3o0yvU9Y32XnHY6emnP8AcFKvRITnadIcP3La+fjgUxbO25NguGqm5KSh1NkkNDx3t0A1IPRK4a6ubn4bY5/xJrIlXKE4qS55NKM1LdKL44JJqiT2+o7i7nOZC/kcfpTd2njWk57fnSHMn2nVH4k1479aYmKC5WzKt59sd6h+dJSuvWGremsJ73E/mKGCK42xudrtJvJ/C/u/AAU239Z+jLKyTwTHKseajXvtOc7baDfF981wfA4rwvmFfRrY+7ET+ZNZUX8fv/JoSXMH6fwaW9IGCak1ouL8J1t2MotrQcg9aYITZwKdWEECtnRboJNGTrNs8qRZU/afqFdrixnFtuMlJC0LG8FDljFMMu3Wy/o9asZTFm4y7BWrme9B6+VMs5si3w1d4V+dI2lLacS42pSFpOQoHBBrWnqJN7ZrKManRwrWafC/96mzrDjLymXkKQ4k4IIwRT/oBnOqIrpGQyFvH+6gn9K9oNygXsJi31HZycbrc5Cfa8AsdR486szZ7skvbsKdd2ih1r1NxDC0HIWVDGfhRXVFNTzwUavWd3W4WLEmvnn5FIylF6S66r7S1lR95rCU0/ztNTokt5iX2cbs1FKi4oDl8680xbPGTl6Q9KWPutJ3U/E116aafKwMrU1uK2c/IaEp8KcLdHlFwLabX54wK9l3FpsbsOAwyPxKG+r4mkzsuS+rLj6z4Z4VZCMIPOSMpTmsYwX5s22a2G+aVdmTXGW31Izje6+FUzru0M2m9yYMfKm21kJPeKX6d1VebbAejxZa0tlBwM8qY5FylSH1OPr7UrOVb/HNOWTi09z69OOhmaWm+u5ybyvmMa0nPAV57h7qfSiHI5EsL8eKTXhIivMjeKApP4k8RSUtN5p5RsR1Hl0Y0FvwrAaz0peVj8AoC8H7CfhVDoj6lvesdtnNgk3jU7EaKypxQSpRCRnHA1Gb9p6bbJz0aVHW242shQUMYq4dgWqGNMXmfeZMVtTEaKStWOIyQOHiabNouu7XqG7SZjdraR2qjjI4++rJaSuyO2Twuuf6M+Gu1ENU1GOVwv8AfzKRlRykkEU3vBTZBSSKlN1Wl51SkNpQD0FR24JxjPfXmtbQq84Z63S3OeMntZ79dbQ+HrfMejq67isA+Y5Gppa9osaWQ1qS2h3PD1qN7Dg808j8qvjR+zPSGtthGlJlytbSJyIDg9bjgNundWvAUR9r35qjNV7I7tAK37O6J7I49mfZcA/I1CmWqqW+t5Ry6Omue2xcj/FZt11R2liubE3Iz2KvYeH908/dTfOt7a1luVH3XBwO8MKFVc+xOtsncebfjPIPUFJBqVWPaHdIyERru03doyeA7f8AaJHgvn8c1o09sxk9t8TNu7HnHxUSJVZJ2oNNP9vp28SIozktb3sHzSeB+FWNpvbe+0UxdW20pPL1uMOH95H8j7qrmHd9OXlI+jpiokk/+GlHHHuSrka9pMVxsbkhnAPRQyDT32fT6hbq2JrVajTvbai8ArSurY6pFtlMOrxkqYVhafNP+lQ+/abuEJSlM/1propA9oeYqsEQVRpKZVskvQn08UqaWRg+6pPaNoeobcUt3lhNxYHDtU8HMefI+8UrZpLaueqHatbVb54PKUVJJCgQRzB6U3vLqbuXXS2qWctOJalY5K9hwfz+dRq8WCVGKlsK7dsceHBQ91UDXXoMinVIVvIUUqHIg8q8ro9EuzfZ3mIiXgYDw9l5Pkoc/fmtH1EEpVwI76SuK4VySUlhnU3HoRu6afkRN5dte9einj2ahhxPmnr5imPs21khGWnBwLa/0NTreKVZBINRzWMlhTiGg0gv/aW4B7WOgpG6mMFkaqsc3gY3Q4hW4tJB7jVgbMbd6nbpN6eH1r2WY2e77yv0qFWeG9d7nHhIzvOKAJ/Cnqat1llltDMSMkJYYSEIH5mrdBT3lm7yKNfbths82LNN2SXe71EtcJBW/JdCE8O/mT4DnXYlmscWyWKJZoKcMxWwjOPtHqo+ZyarH0btJpYae1RLa9s5aibw/wASv0+NXgw00lC331BLTaStaj0ArR1dqjPYvIwLLH0XVlGekhejZtLJssZYTNup7MceKWvvH/rxrlmxMIumqFSd3MSIMjPLCeCfjzqdbfdYr1Dq+43FpZ7EKMWIM/ZQOBI9351GrUwm1adQg8H5Ptr7wOg+H51fKOWoy8uX8yOli66XLzn/AL9Dw1Bcg0y9JUeQOB3noKrV9xTjinFnKlEkmpDrCYVuJjJPAe0rz6VGzyrH1lu+eD0Wip7uGfU0NYPKtulanlWex41PKsVtitagyaCsVmg1FnTFFFFRZ0KzWKyOVSRxhWRWKyOVdRwyK2rUVtViIszW4rQVsKsiRY6WCX6vMCVH2HOB8+lTyElFytsi1uH9onebPcoVWbfA5BqY2KcpTLTyT9YgjPmK19Bavhl0MntCltb49TWxzX4LiHEFSJdvcyMcynPH4GvohsU1mzrvZ1CuoWky2UBmUnqFgc/eONfPfUzSWJzN3ZTlmSMOAcgeoq4/Q+18nSu0D+jdwfxbrvhptSj7KVni2r35x76lqqs1uHmuV/vyF4NSkrV58P8A32Z0/tW0szq3Ssq1OAB0jfjrP3XBy/l764luceRAuL0SQhTUiO4ULSeaVA4NfQS8N7hPdiuXfSY0aqNcRqyE19VJIblhI5LxwV7wMe6l9JZ4cHZRw8M5h2jWzspbd3YT9VJ4OgfdcHP48/jUZiu7iwrGe8HrVpXKIi4W1+C5ydT7JPRQ5GqpdacjSFsPJKFoUUqB6EUnqI91ZuXRmtpZ95XtfVDq8wlTQkx8ls/aHVB8akezYFV2mpHHet8gf/DNRW2yVR3QsAKB4KQrkodxq+tguzYamEm8255SEerOI7NY+ySkpPHrzrS0lffS3x4x1M7tK+Onqe/z6FELBBNCFFKt7PEU/wCs9Pv6dvku2yFBS2VlO93joaji+FL3QlTLD6jVNkbYKUejJNBvD0633x97dC27aljeHNQ3sZNSb0XHhH1JfXc/ZtLih7iKrmA/2Vquyc/tEtp/zZ/SpfsGleqXO/rJxm0Op+JFKztlbbGUnz/YxGtV1yUVwSArySc8zmgKrxQrOEjifCnaFYLtJb7X1bsGershYaQB35URWg3gUxkb9+lVoy5dYie95H51rOk6MtCT9LatZkPJ5xrYyX1eW/wR86j8raRZID4csOn3XXG1BTb0+QTxHXcRgfM1TPUVxXUsjTN+RCNbLLmsLws9Zrv/ABGtZ6guawAfsx0D5U33CW5OnyJrwSHH3VOLCRgZUcnHxr2aWp6QFkfdA+AxWbW8todmuB/tqN7AI4U/xYC1gEJyKj9tWpCk4q1tk0eHdb/EgTPYQ6sJJr13Z8ITXJ5XtS6VEXNLJG7rBWm1QvZOQV5+NMvq7il7qUFSjyAGa7i1fss0ovRZCGWkKabKkY4HOOPGuPb8tLEhxiKEtoBI9nmfM1fF06mLsg+FwZum1Vqn3c44fXrnhjRHjNsLC5K8EfcTxP8ApV3bOdtatPaaVZnGMICdxChx4VRSs5yaN7j4VFSiltccoZv06v5baa9CRa1kvzNQSprw4SVdqgg5BSeIxTFTnbnRcIf0a6R2qMqjKPf1R76bloW24ULSUlJwQRyq+zE/H5M5Sti7v0Ncca2SmtgnPKvRCePKoKPoTchVCbJjvnuRSFScGpdpawXG5QpS4kRx1IbI3gOGaj8yG9HfUy6hSVpOCkjiKaspaimKVaiMrJRyIDW7El5hW80ojw6H3Uqat8t4/Vx3FeOOFKRY1IwZk2LGTzwV7yvgM1XGuxcouldWuJMSdrClHEhksLP32uXwpdbNJ3G6yUM2jcmlZwkIVx94rUN6fjKyp2VLPckBCT+dWFsz1ZatFzUXuVaERm1DDKd4rec8cHgB41KUU4vdhsXuvnBfdJ/7+o16h0DqbTehvVnra8mTOfCnwB9lCR7IJ8zmq1kWtMdRE+Y22rq2g76vlwq+ttG2W3a3tAtsFt+MkjisjAqgJsV5CsqG8k8lDiDSsk3WpTj4vTIxopT3SUnxnh4w2JJK4aEkMsLWfxOK/QVHLsVLI4ADPICn95pWOAptlxt8EEVi62M7I4SPQaWcYPJ0zsN2h2eBsutNikqU8uIy4HFM+2W95SjhSeY501xtaWB+SY70kxl5wC4MJPv6e+ubEJmQnxIhyHWXUnKVNqKSPeKdUawuDmG7xHZuA5b7id1z/EOfvzVNOqhUttix7k7tLOx7oPK9Doa+aas2oIv9YZadCx7LicH4HrVW6q2PyGSp60PBSfwqNNum9TNxlb1lvL1tcPONJOW1eR5VPLbtEksISi+20ls8PWY53k/D+VMOiq+OVhlMbrKZY5RQNzhSLZPdhyU7rzSt1QBzxp2surb1a0hpEjt2P/JfG+n58vdXptHfjytXTZcZYW08oLQRywRTClOUA4rDanTbJQeMGviF1ac1nJY9q1dZLgQiWhVtePX7TZP5inpbJLQeaWl5lXJxs7yT7xVPFvhwpXbLpcrU6XIUlxrP2gDlKvMcjWrp+2bYcWrKMu/saqfNTwyxZcNh7ju7i/xJ4Gve33m/WvCEvCawPuOcSB4HnUWga0DpCbjGAPVxofpUjhy4kxAXFkNug9x4jzHOtOF2l1XwvkzpV6nSfEuByfulmvHCQn1KV13uHHzppuMF6KN/g4yeTieIpQ/FYkJ3XkA+PWkioUuKkiFLJQeba+RqqzRzjzHlF1WvhLifDG+S+lllbqjwSM1BpbypElx5XNZzT7qp91keqLG6tXFQB5CkGmLWu73liInggnedV+FI5msLVtysVZt6fEa3N9CZ7O7X6jaV3Z5OH5PsMA8wjqffVhaGssi+6giWyOklTyxvHH2U9SfIUyqSnKW20brTaQhCR0SOVdDej/pUWyym+SmsSpgw3kcUt/6862qIx09eUYmosdkm2Wzp+ExAgRrfFQEssICEAdwqF+knrMaW0gLLDcH0jdAUHB4ob5E+/l8ankWRHgRJFymupajRWlOurVyAAzXDe13XsrV2qrjf3VnsgsswkH7o7/cPmaooinbvl0X1M7unbLavP6f2RVtIu+pktElUWMcqPeBzPvNLL9cUrcdfJw2gez5UntaPo6zbx4PyuJ7wmo/qOV7KY6Dz4q/SmLbNleX1fJpVV97asdFwv3GSa8p+Qt5fNRzSZVei68zWFN5eTeisGDyrU8q2NamqWTNelYrasVBkzFYPOs1g86izoUUUVFnQrIrFZFSRxhWw5VrWQakjjMithWBWRU0RZmthWtbCpoiz0Rzp2scjsZG4ThK+Hvpqb517s5CudN0PbJMXtW5YZOo4TOgPW10j60bzWeixyqOodfaYDralNy4DgIIOCE5/Q0stslS20OA4Wn869NQNhEhu8Mp+re9l9PjyPxrVuzOveuq+hlU/d2uD6P6/2d5bA9eI2kbLIdxccCrpDSI05OeJWkfa/vDBp21Raot5s8u1zGwtmQ2UKBHLuPuPGuLPRp2iq2Z7T2W5r5+groUsSgT7KUqPsOf3T8s13be2EoUl5lQWy6nfQoHgQax4y2ywhqypp7jhvVdilad1BKtUpJ3mVncVjgtPQiq42j2lQUi7tI9lWEPY6K6H312Rtv0gi92lVxjN/wBeipKkkDitI5prm6VGakx3YshO804ncUKasgr68eZGqbqmmU2wvjVm7L9p940W04xDw6w4MKQSRjyIqur1bnrTdHYTw4oPsq6KT0NaMuY4CldJqZ6eXA5rNLVqq9s1lE/2pS3rxOa1EhYcizUjBH3FDmk+NQZfKpDpO5xyh2y3PjAl8N7qyvosfrTTe7dItdwdhSB7bZ4EclDoR505q27l3y8+vsxXSRVP3D8unuv6Gou7rL7Y++ofLNOekb59AzJD6o5kJeZLRRv7uckHifdTU40SsnPWshkdax0pqWUauYtYZJ5e0C9qSUW9ES2o6Fhob/8AiOTUeuN0ulzcK50+VKUf/NcKvzpTaoSH3OzwMkcK2kQVR3VIUDkUx9ntnHe3wU99XGW1Lkaw0s869ER88+NLks9wr2bj9cV2GlOS1AnVBCWUPJT7J4HwNezLODyp7sDLMhxcF44Dwwg9yulJ3oymHVNLThaDukVorRpRU10EnqsycH1MRUkEVK9OXFy2yEPtrKXE8Qe6o4wgI4kcaVNOcc1qaWfcvKMzVQVycX0Lzv8AtLvsjQUFpU1Q7dTjThHMgY6++qguL/aulWeZpyubpGjbTx5vPfmKjynM07bcsYSwZGh0caster+pseNATWgVW6Tg0tlNmlg9Wd5KwpBIUOIIp7ltm5RvXkJ+vbAEhIHPuV/OmhgJUQOVS/Q0N168R222+07RQQUD74PAindNDdx5Gfq7VXHf6EaTHVzxXuwwtS0oSgqUTgAV0Be9hkxmzquMVxKhjfDSk4IHn4VTN7U3bnnIkL7Yylx4jie8DuFW1d1NOUJZS9BOGsdktm1p9eeC3tkGt9N6X0+7AuaWe3CTvHn7vOq32g3NFwu0i6WhLJjLVnKEDeT51DVlXZcTnJohyXorwdZWUnqOYPmKnmMZykl1IQ0KUt+cs0dmS3uC33D768UsvPOBtCFLWo8AOJNWtsm0JB2h3FYQTEW1+2Qk+yT0x3V6bVtJjQbpgQN0Lc4LfJysDuHdVaUZz7vdzjJa9YoNRUMc49slcJREsqN99KJVw+63zQ14q7z4UyzpcmZIU/JdU44rqo0odbBUSVZzz40nWlA65qm1PouEP0pLl8sTEmvWM46k4BJSeYPEGsK3QeCTTparTOlEOhgNMA8XnjuIHvNVVwlu4LrLIxjmR6R9Oz7kwX4EJ15IB3txJO7UauMF5l1TSmlpWDgpI4iurtheqtD2KxPwLhJhvSAPaWrglXlnnVQ7Z7zEkahfk2BDKIa1E77aBnPialdVGcpJxaS8/US0uvtdijjrn14+fzKiVa5aklXYKCe9XAUketyBntnmx4DjTtIdfeUS46tZ8TSR1gnoaxraIeSyeirumurGR+Iwkns1Lz30Qrnc7cs+rSFhPVJ4g+YpyMfmSKSOMc+FZ89PKD3R4Y9G6M1tlyhHdZiJzgeLCWneStwYSfHHSvNgZbApSuOD92t2YxHAIOKXVM3PdIv7yCjhGrbJVwAr0Vb3t3IbUR34p0tEdJktpd3UpKgDk103Y9J2V3TaezaaKVNcOAOeFbei7KWpi23gwe0+2loGsrOTkN+PjpivFtbzDgW0tSFDkUnBqZa8gRoWoZkaNjs0OEADpUXcb48qx9VpO6scV5G3ptSrq1LHDHO2asnx8IlBMhA6ngoe+pJE1HbJLe923ZKxkpXwNQFbfhXkpAFSp7Q1FCxnK9yFvZ+nuecYfse90lrnT3ZCvvK4eXSrF0Favo61ds4MSZWCcjilPQfrUQ0RZzcrn2rqf6tH9tZPInoPfVr2uI7LloZZRvLUcADpXNJByk7ZdWR1diUVVElGzXS6tR6jYjLSfVm1Bb5H4R099dVW+MhDTbLKAEpASlIHADoKgmyjTSLDYkFSQZMjCnFY5DoKsSVcIGm9NT9S3ZxLcOAyp5ZUcZwOQ8Typq67jC6GZKGXhFNemFrQWDS8PRFtdzcbphySEH2kt54D3n8q5MjsCZdm4mcx4oy4ociR9o/HhTnrbV1w1dq27aznqUXpTpTGSTkIHJIH8IxSeAyIFqSj+2f9tfeB0FW6aLf4ck5QVUcLq/8Af0NrpLSpa3jwQkYSO4dBUOmuKdfUtXMnNPV5d+r3By60wr55NQ1c22N6SCijwVWhr0VXmazJGjEwa1NbGtTyqpkjFa1k1ioMmgoNFYqLOhRRRUWdCs1is1JHGFZFYorqOGwrcVoK2BqxEWbCtk1gEd1eiEg8jVsVkg2bIHGvdsV5pQodDivZoUzXFi82OdsUUkHoeB86f4u48w9De/ZvJ4Z6K6GmK0I330tHk5wz3HpT4I7iMoUkhaTgjxrd09ctqkZOpazjJGrjHU5GUyR9bFJ3fFPdXavod7Sm9dbPlaNusjfvtjaw0pZ9p6ODhJ8d37J91ciXJhQdD6R7aeCx314aL1Jc9nm0G3ans7ikLjOBe6DwdbPBbZ8CMisbXad1TyjR01qtjtZ9DLhHDiHGHE88g+Fc0bWNJrst4cmMt4jvL9oDkhX8jXTVrvFv1bpa3ausyguHcGUuYB+wrqk+IOQfKozrmyMXi1ututheU4UO8fzFRptKba8cHGG0GyquNqE1hGZERJJAHFSOvw5/GqybVg10jfLLIsdzVFeGQeLayOC09KpbaNp/6HuglRm8Q5JKkY5IV1TVerqw+8iMaO7P3chhZVxHGpvELerNPpgqH/bVvQSwrrIaHNP8Q6VAm18RUt2b3GLbdUw5kv8AZNq4+FX9nzUpquT4l1K+0INVuyC8UeV/vuMs23SYigJLDjRI5LSRSUIq79u2odMXq2RE2dlKHUpGSCCSetUqRx5VbrNLGie1PJVoNXPU0qc44YqtTwjS23cZCTxHeKkGpTHksRpLDeN8YJHhUYbFSOzgSrNKiYy82ntmx4Dn8qv0cswlUQ1S2yVnoNCQlsY5n8qzWg4mvRAqHXgmzdpRQoLSSCDkEVIr0ymXb496aHFz6t8D7qx199R4J7qk+h5MdyS7ZZxAjT09mFH7jn3VfHhTmnecwfR/US1WYrvF5fTzGNB4VslVes+I7BnPQ307rjKyhXurx491c5TwwypLKJNd1Y0TZT3uv/mKj29UgvQI0HYj/v5H5io81xODyq2xttfJC9CWx/N/U9Emt0mlsO1SZKFKZaWsAZ4CvWLZ5DilLexGjo/aOucAPLvNWxpn6EZXVrPJ4REqccShCVKWTgAcSasnRQjaamx7jepBQ82QtuG3xWe7e6JHzqHJvkO1sGPYmcO8lTXR9Yf4R90fOm9mU4t0uOLUtajkqJySacplGDxnJnammeoi0+F+v9HZcfbJYrvZEWyOVIkOI3UNqTjKscBnlx5VynqEqduchxSSlSnVEpPQ55UnhTXW1pWhZStJBBB5GpFqlhM+FG1FGAxI+rlJH3XhzPvHGr9NpaqE1UsZM+TthepWyzxhfh5EWU1lnOOtJFJwaeux/qxOKzp+0Ku17YhZ3G1HedWeSEDio/Cmb6sJMajeopyl0RJtA6gmaCtJvMcj1u4HDDaiRhtPNR8zw91eGo9ef0qkKTqSOChR9h5jO+18ftDzqPavuiLnd3HI6dyIyAzGR+FtPAfz99R9xXDjSbex5S5I16WNvjn8T5+RIZukLq8W37M2brEeVht2OM8T0UOaT515OaNucNSjelNWptH2jIUN73JHE177ONbTdF39FyjoEhnk7HWfZWP51KdqV3RtNbTfbMkIkxm/r4JwFpH4k/iFL5Tl04x+pOVmoqkoSa2v/LH18iHi86fsrJRareJ8vpKljKUnvSj+dRy63qdcnS5MlLcPQZwkeQHAU3PFSVFKgQQcEGvBRNLT1MnwuEa9OjhF7ur9WKxKWnglZHvobmvNr30OHPdzB8xSEqrXeNUS1EvUbVK9CTWeLb73OZiBXqcp1QSnAy2on5irYvGwG7wtL/S4lIWQne3ccMedVVpK2mN2eoLk6qLBjrC0H77qhySkfrVnXL0ib3KsarS1BaQzjdSVqzw8RTcZPbFtLl859DG1SvlY1p22kvbGffJUV0gxou8yp4KcBwoJpncQynkgq86sW53OwTdNRrrc7EjtnpC2yqKrs+WDnHLrTB6voqYeFxucAno6yHE/EHNGphHPgwN6bUzUfHGX1+hEV8OSQK8lBWOJqbNaSs0x1KYGrbcsk8EvpU2fnU1/9A+oHNMu3aLOtstKBkJaeyVeVIy083y2MPtTTweG/wA019SkkkpOQaktv11qODbjAYuTqGCndxgEgeBxkV53jRuo7a4oSLTJCR95Kd4fKmZu1XF18MNwpBcUcBPZnNULv6XiOUNS+zamOZYa/ATz5SpTqnXVFTijkknmac9CadXqnUTFobc7JTp+2RwApbF0DqF14+uRFQI6E77r8j2UoT3+fhWLnqGHZI/0ZpXfawfrpx4OvEd34U1WqnGXeX8L6kpX95Hu9K8y9V0Xz/gV7VtFQ9HSlRWpXrLiTulWQRn3VXbTTsqUhhlJWtxQSlI6k0uvV5nXMj1uQt1QOSVHOalmzOwqS2bzJRgqBTHB+av0+NJamUNRdipYQ7pI26bT/fyzIkNhtjdrtjMFsAqA3nFD7yzzq79jekgFifMaycA4I5DoP51FtnOlXLpPRKebyyhXsA/eV/IV0DZYLcKKiO0OQ4nvPfV85KC2oVSc25PzHu0xi+8hpI5muefTb2hmTNh7LrG/ltpSXbmUK+0s8UNny+0fMVdu1XWkPZds1laikbirlIBZt7Kua3SOHuHM+VcFw3ZtxlS9QXJ5cibMdUrtVnKlKUcqVS8I97PBOMO7W9no1HaVJbYH/d4w/wAR6n3mlL61OLKyOJ5Dur2hw1FhW4M44q8aULhrahvTHEkIbGE+Kjyr0NOkk1hL5iEro7uWRK7Ky6UD7vPzptcpdKBKiTzJpGpJPIE1kanxTbNWniKE6q8lV7uIxz4V4q3RWfJYG4s0rUitia1NUssRitayaxVbJhWDWTWKizoUUUVFnQrIrFZFdOMKKKKkjhsK2rUVtUkRZmt0mtBWwq2JFihl1xB4HhTpDkRlkCQx/eRwNM6OdKWVYIp7T2uLFrYJosXR9htt1fQI1yZbdJGEP+z8+VXTqrZNMt2jGdUyEI3+zCXW0EHeVyCuHeMGubbFOWxKbLZO/vDFW9M2zXhiztaaTKU5Aab7JwHiSeZI8jXstLqIypg4bYpPxZ817Hju0dJqXf4W3xx/fsQG6R1NOqyOfOmK5whLiqZGA4j22vHwqTT7iuSsqUULSriDjnTNKUQoKSndwcis7tOqqcntZq6OdkUm+GW16E+1JNh1GvZ9fnyLVd3f6oXD7LEg9PAL4Dzx311pe7YuC/un2m1cUn9K+aN+jrjSmrpDUpv2golJwULByCPzrvT0ZdqLG1bZ99HXV1H9IrWlLcrvdTyS6PPkfHzryTTqng3pKNsNyEO0DR7V5gqQ0EoeTlTCj0PcfA1QV/sKLhFlWa5NFtWSn2hxbWORrribGU04tl1OCk4NVXtY0mp9o3q3t5ebH9YQkfaT+IeI/Kna7MrbLoZ9kGuY9Th+9W6VZrtIt8xG46yvdPce4jwNasLI4g1cG0/S679afpKE1vXCGk76QOLrQ/UflVLtKKTuq4UnODpnjyNKqxX158xxDhUOJNZHGvJniBSpCDyxTMcyKZYiDScmnPT80wbxHknihKsLHek8CPhSNKMJAI416Ib4jFOVpxaaFrMSTT8xx1Fbvo+8PsJ4tE77Z70q4j5UiSmpbcY/0poyDc0jL0Ffqkjv3TxQfzHuqOpjq5YpudOJZj0fIjTfuhiT5XDPFAxz5V7NpUDvt53hx4cxWVNbvDFZQFJVkcDUlHBJyyS2/wAYXrT0bUTIy+3hiakc94D2Ve+o43HJOMVLtmUph66rs8xH1FyR2CyOQV91WO8GntOzi+2y/sR7pbXxEU+El1CcgozzB8qdlUrcST5fUxVrFppSpm8Y5Xyf8Edv0N0bP7IrcO6JMjj/AIaj1rtkyfKTHhMLecPcOA8z0rvXUmjtAo2YKivxIjcJmMVoWkJyk44kHvNcP3/USlrdhWhpMCAFEJbaPtLHepXMmlara7szaaxwX1Svh92sNvnOcpZ9fcurZNd9B6Xsj9t1DJhP3JSfaUlWUpPdnvqrNqcebJurt0iKTItC1fUKZOUIHcccjUG7RROSedOlkvU+2Okx3ctq/aMr4oWO4jrTPfxlmLykymHZ86bO+i8v3Q2oUc0sjqqSizWrUzZeshRBuWMrguK9lw/7tX6GmByHJhSlRpTK2XUHCkrGCKjGEoMaV8LOOj9GLYquIqbaGeaeW9ZpigI09ISFK5IcH2VfHhUKhoJI4VJ7LHUopUM56VtaSqVi4MbtDbsaYsm2t6El6O+jdcaWUqFYkJNk00tz7My5goR3oZB4n3nhXQWmtmberdMR7rPUpuStlO8R9/HU+JFUTtYhSIuqpkZ9G4lhXZtJB4JQBwHwrv22rUSdcH4o9TNohfLY7Y4jLn54K+c60jdNLnxgmkDvOkbuD0lXImdVRCuMu3TG5cJ9bLzZylSTih4cKRug5rNtbQ/XGMlhk4H0VrlHslm26hxy+y1KP5JVUNudumW2Y7DmsLYfbOFIWMEUlQtSFhaSUqHIg8RVpbOnEbQp0bSl+ZD8lQxFnBQS6gDoT94edRi1dw+GK2b9Ct8ea/TzXy9V7fkVWUkipRYtPxodsTqDUZLUEn+rx+TklXgOifGr013sLsez6yq1LIefurbCARGUQlKl95I6eFc76rvU6+XJUqYsYHstNp4IaT0SkdBUIqGxWZz6FvfT1E3VFOOOr8/kv5NNS3yVeZQU4A1HbG6ywjgltPcKZyo1tgmsbhNUynKbyzQrhCuO2K4JLPURs9tnjMe/JNRdS6lV0RjZ5aOH/jH8/BFRNSTkiu3t5XyRXpUsP5v6mW3CFZHDFPqNV3hq0LtrU59DCzlSQsjNMKUZPClLcJ939m0tZ7gnNQrlOPES22FUsb10N2b3d2FZYuUps/uumrL2T6kvNmmNan1Itty0x1ZT60kbzx7kDmaj9vsFv01AF41SjffUnMS3feWeil9yfColqnUFxvsoPTHcIQMNMoGENjuAq1Tlp1usfPp/InOuGu8FcVt85Y+n8k/28bWE67lIZtsYwYKDlSAN0rPTOOlU3IcwTXq8vA514xY0i4zWokVsuPOqCEpHUmsbVaiVjNvRaSvTQ2x6DpomxOX68BtQIjNe2+ruT3eZq89O2ddynNQozYQ0kDOBwQgf9YpDo7S4tFsZtcZHayXSFPrSPtr7vIcqvHQumWrTGC3EpLyuK1ePd5CrKa+6jz1ZVdb3s+OiH/StpatsFtCEBJSkAeAqb6dhs7jtxnLS1DipLji1nCQAMnPhjjTTZIL1wmIjsjnzPRI76pz02NqbVjsqNl2mpO7JfSFXV1tXFLZ4hrh1VzPhgdapusxwupZVXkpj0hNosraxtMUIbqk2OASzAb+6EA+06fFWPgBUdQlslDTKcNNjcQPDv99Ntnh/RtrBcx6zK9pXehHQU7wHUM7q+zCz+9WroNOklu4E9Vbub29ETzZnpp++XdiCyypwvKCCAOhqWba9nP8ARSJFhyZkZiIlBWVqV7Tiz3JHHgBUK0/r2ZphsTYzwbeHBpKRjj3mmvaVr25aytsabcJann2MtOZPTmk/n8K9ZK1VNOMlsUXlebZ5eOmvtv3NNcrD8sEJua7VHWUsJckKz9pXsimOVKWvISlKB3JFZkOZJPfSRw5rxur1G9vCwvY9jp6VFLPJ5OEk8815HnW6q0rKk2PxMGtayaxVbJowaxRRVbJGDzorJxWK4zqCiiioHQoFFFdAOtZrA51mpI4ZFbA1oM5rapoizYcK2FaCthU0yJ6JNeqVUnBrdJq2MitodLe72RL3VA4edaduVEqJ4k5pOF4b3R5msBVOq5qKihfu1lskNkm75EZw8fuE/lTutkONlJ68vCoW24pC0rSSCDkEVNbNJTOiB0Y3xwWO40/prHYtrEtRXs8S6DW60lSXIr49hfA+HjWNmesLvsz2gwr9b1q3o68PtZ9l9o/aSe8EfOnW6wytovIHtJ546imC5whOib6BmQ0OH7ye6ltbpH1XUnpdSovD6M+lNjuVn2gaOg6p06+l5iS1vo789UK7lA5FND0c5U26jHRQUPlXJXod7YRs+1MrTuoJRRpy6OgKWs+zEe5BzwSeSvceld0361tS2ROibqlFIUd3iFjvFZUZuLwx22rcso5m2i6Wcsdz+k4DR9SdVkgf2au7yNc57Y9Fi3Pf0jtbX9Qkrw+hI/YOn/lV08eFd8T7exMjORpLQcbWndUlQ51SutNGJtcl+3zWDJs80FHHqk9M9FDp5U+kr4bH1M2NronuXTzON7OA6+htXDJxmrk03s/hXW1lbYO+E53s9agO0nRVw0NqT1VZLsN362DKA4Ot9PJQ5EdDT/pHaLLs8MtJb3l4xz4Vo9j2UVuUNQhbtqGqtrjPSMZL9YZtquDsZ5hwhCsbwTwIpJFaJWAUkedOkrVt5kTHJAmuI31E7o+z8KWW/VM7fAkRoElJPHtYyfzABq9xolPwPggpamNa3xTfs/6Jhsk0/LvUuVaGY63mZzBbcAGQhQ4oV7jWur9nt60wM3OA40lRwlWMg++rt9FTUGn3blJS7b4UCWUJ3CjOFjrjNXFtj+iZukJQ9TjXCQlsraaUM7xHLlxq2zV91qI0bMxfmYObO7t1TsUWn8L9vf1Pn09BeU5uNtLWo9EpJpzg6NvDzaX5DbUGOebspwNp+fGnPU2rr0p5caMY1tbCiC3EYDePM8/nUs2XaFXr3TlwckzSt6P7eXVknNMd1W5PL6DFusurqU5YSf4v9hBs8XpDSmqIVwnXj6TWy5lTcZr6tPiVK5+6ugdoe1vZ9ctIKjx7mll51vcStsfWIJHdXImpIP0TcnoIUCWlFJI8KaHFkjnVF0K1JNrmPuTjpHfB+PKkueF/HBP9Tr1g1Yi0xeJF1sSuIWy6VJA7lDmPfVdrJJ4++nOw326WWT21ulrZJ+0nmlQ7ik8DUsbf0jq1ITOab0/dlf8AiGR/VnT+8n7vuqM33vT8i6vfpFiccx9Uvqv4/IgCa9WxUm1FoPUFkQZDsQyIeMpkse22od+RTC2yRzzUI1tPkZhqa7Y7oPKPWKtbakrQpSVA5BB4iprAv8O7xkQdTsF/dG61NbA7Zvz/ABDzqGtNnupfDbUpQCQTWjp62+BDVwhYueq8/MlS9MPRwmREcRNhrPsPNcfcRzBp/s1mmtvIQ4wtlON5S3EkBKeppbsQkIt+q4pnupTEWcOtq4hQ8RV+bW12O/WAW2zORlT1pCkhJAKkjpWg9ZLSWwq2cS8/Q8/e5Trsc7F4cfNkW01tT+hdNKisNOOMMqDLSjzVw5+AqoNbyUahuz8taksy3TvAKPsr8j0NObzJZsamlDBS7xHjio1eG+1jJWPtJ4GtCjsymuM7K14n1ENNfOyUU5NqPC9iG3KM9GeU282pCh0IptWnNS4zEqbEeeyJLI4DJwtHka8G9NOXJ4CyL9bKjwaxhwe7r7qydTTJM9NTqVFfece/kRJxGRSR1vuqy7hss1nCW01IschCnfskjh7z0p30zoPTbKJ67nPRc58GKuQqKyr6lJSOSlDn5Cs2de9ZQxLtKmlcvL9CsdO6VuV7Up1lCWIjfF2U8d1tA8T1p+tmo7ToqYF6aSmdcUHCp7ycJHfuJ/U016s1Lc71usOFuLDb4NxI43W0Dy6nzqM7it6l3ip+FcjSqnqV9++P/qv3fn9C49abYdR6l0SlucGVoD4aWCMhQxmqrddtU5RKm1wnD1Sd5Hw5il3YlWg3VZ4i4J/4DUfDRrs5ySUUlgnptPXDc48PIuds0pKS4wUSWue80d7h5cxW9str0t9LLTSlOKOAkDiTWlt7Zp4LacUhQ6g4q+PR8XbpGtLcbtHiuEKJQ4pGFb2OHHr76tr08ZQdnp5FWs1k6El1z+BDtR6FvkLZ5blyLdIb7OQ84veQfZSQnBPdyqsJMF4ObiG1KJPAAZr6Y61TZDpmSJjTC2eyOQeRGK4X1jrOVEkPR7Fb7baWQogKjsAuH++rJ+GKVotjq63NxawQhO/S39xlTb59OvqQ+z6MvEhKZElluBF5l6WsNJx7+J91dT7FLfs6sugXFvyoEiapJU68SCSR58QK4+u1ynz3i7OmPSV97iyfzpO1PksoUhLq0pPMBXCuOdSW3le4xdo79Rhykvljj6kl2qyo87WFzkRpCnmC+oNqUc+z4eFQR/rThIkF5OVHjTZIVwPGkdbZGcnJGroqe6goeghkElWBVxbKdGrtUFF7uLWJslP1DZHFtB6nxP5U1bGdC/TEk6kuzX/ZUReGkKH/AHl0ckj90cz8K6V0RppUuR9Lzmstj9ghQ4E9+O7upGqvD7yQzqLuO7j+JjQemxEaTOlt/wBYWMpB+4P51OoUdb76I7KCpajhKR1NZLBGAkZNSmIbVojTEzV2pZCIrMZouFS/uDoB3qJ4AeNSttwsvqRpr3PC6Ec2z65t2xnZs7O3m3b7NBahNHiVOY5n91PM/wCtcAwVS9RX6bqK+yFyXFOqffccOS64Tmn/AGy6/vO1raI9dZBWiLvFqDGJ9lhkHh7zzJ76bHUtstN22JxSg+0R95XfUNLS7Jb5Fuos2R2R6s9QpcyWpxXL8h0FKlEITk8AONesWN2LIRjJ5qPjTNqWZ2Y9UbIyRlZHQd1bUpd3HLEIx3vahBcrguRIJz9WngkeFeMWSRvtKPsuDBpETWu9g5rOeolu3ZH1THGMGXlEEg9K8VKNbvqyd7vrxJpScuRiK4ME1g0GsE1Q2Wo1NB5UViq2ySMUGg1jNRZIKKKKizoUUUVEAooooABWaxWRyqSOMM1nNajnWakgNq2rQc6yKmmRaN62RzrQVsDU4sgz1Cs1sk15A1uk1dFkGj2TTnp64Kt85KzxaVwcT3jvpqTXs3zpqmbhJSRRZFSi0y1GmEvNpcQd5ChkEdRUevUBy3TEvtghpZ4eB6ilWzW7IU8LRLUMLP1Cj0P4f5VP51jZmRVxnk5Ssc+oPfXsqdItfp98Ov7nmL7/ALHdtn0KZvkBI3Z8dOGnD7YA+yr/AFrrf0LdspmxmtnWp5f17KAm0yHFftED+xJPUfd7xw6VzdLgOWqa7bp7ZU2oYPDgpJ5EUzpYlWW6tPxnltuNrDsd5BwRg5BB7xXmdVoHlprH7M19NreMdf3R9Orza0hRkspwDxUB08aYLvZo11t7kOU3vIWOHek9CPGo16Nu1xjaFp4W26qbav8ADbAfTyD6eXaJ/UdKtCRCSle8keyflWNmdE9k+qGbqY2rvK+jObNf6DjXi2vaR1AAlJJct87d/Yr6KHgeRFciap05c9LX+VZrqwWZUZe6odFDooHqCOINfTjUGno13hFl5ICxxbXjik1R+2HZOdbWhyIppDGoregmFIPAPpH9ko9Qeh6VoQshct3muon49LLbL4WcUtk8KWRlHeHnW12tsy03N+33CM5GlR3C2604nCkqB4g1oyrd448qbp4ZZN5XBLLNfX7SAYrym3T99JwU+Rp8e1/fVS2ZYusovtgBK1OE4+NVz2qirJNe3bHA41qQ1rxgyLezKbHmSyWfLkWPX6Al3sbTqI8l/ZZlHx/Co01ad1BqLQNxlQVh2KtQKHW1cAoeHeKgyXlJUFJUQRyIqY2vVca6w2rRqtpUphA3WJif27Hv+8nwNRhctwrPQyohtit1fp5r5e3t+QwXqQ7LnvSHlFS3FFRPfmkJSd2pbftJzYMZqdHWmdbXR9VKa4pPgruNM6resMKVunHlU3TKbbGqdTU4La+BmA40pjjiMULZ3Txr0ZcShQI41VCpJ+IYlPK4Oh9hUoN7Pby3IAfDCN5DbpJSM9Md1QmdY9LakluptclFnuu9xhuH6lw/uK6eVINA3iS3pTU6GnVJCYiTw/jA/WoSZKlu9oVHeznPWn261yvM85Xo7XfZKMtr9v3Hy/WWTYpRizobrbg5FY9k+IPWkTD6ycJ9kdwGKktj1o8uGm16hYTdrdjADv7Rsd6VcxTlJ0TGkwlXvTUozYCRvOMq/as+BHWmaZ+JZ4JSvdS26hc+vk/4Gm2SVQo5dBIcVwB7qkuzu5v/ANM7cS6olbu4cnoRUIfcJcKeQHDFPehH9zWFpOf/ABSB86077V3bj7Cd+nUoSk1y0Sq+S8IloPSSsfOoyt8LQpBPMUt1C8fWp4J/8W5+dR8PHtRg+FOq5QrivYR0mmSjwJZf2jjlVi7HGDpi6s6zvm5EtscEIDqfbeJGMIT+tJLFZrdp6GnUmqkBeeMOAftOnoVDomolrfUc/UM8y5LmGhwaYRwQ0nuArC1Eu+zFdPM0q5yuajX09f4Ls257arFqPSv0TYFSO1dUnfWUlG6kcx45qrdm0xhMXUYcXxVbVgVXbrpzUk0E4fV78c//AGav8xSNFNVEVXBcDutqlZCU5vLePqiJzGcKJTxpCps55U4KWSa2YaS8rdxxquVSm+DVjY4LkWsoP/o/l/uz2/mk1GqsmDpybI2e3NTTKlbsppYwOYwaiVq07crrcfUorB3xxWpXBKB1Kj0FQu08444KdNrKvvG5dH+yEVniSp0xuLEZW88s4ShIyTVmxb5E0DE9WgONyb+pOH3xhSI2fup71d5qPT7pbtKwnLXp53t5607sq4j5pb7h41CVPrU4SpRJJySTzojNVLD6lc6Hr3uksQXReb+ft7Fi3raTqW5RER5d4lOtAfYLhwfMVBbnJMhRcJ4nnSVx07o414LcNctvTW3yGdPooVPMUJ3wCSaSrzk0rWCrjXmtomsu2OehrQljqIVkg1KtlWhJ2u9SpiI3mLcxh2fKxwab7h+8eQFaaD0bd9Z6ljWS0MFx545Wsj2GkDmtR6AV2ZobZ9AslnY0zYUEQmSFTpZGFSXOpJ/IdBSMoc+J8Fkrtq8PUZtL6TiyxHiw4vqtit6Q2w2Pv4/MnmT41YSIqWkBCEBKUjAAHACnxm2tRY6GGWwhtAwkCl9os3rDodfGGUnOPxeFU2XJ8+RyqtyePMSaatDQzdJ4Shhobyd84HD7x8BXGvpebYzr3UR03YJKzpy2u8FJ4CW8Mgufwjkn49asv0w9s3ZNPbPNKyQkY3LnJaPT/wAlJH+b4d9csWOA2N66TB9S2fq0n76ulRqola9zGrLY0xwjMSMmz24OqA9ckJ4DqhNOmnretLfrbqTvKHsA93fWtitz99uqpT6SWEHKu49yRU0diNsMKdc3UNoTkk8AAK9Fo9E5R3Y4Rk36ja8N+J/7gi94lN2+Ep5QG8eCE95qAyHVvOqcWcqUck06aluRuM9S0khlHstp8O/30zqrM1lynLEehpaWpwjl9TBNaKNZJrRRrOkxxIwTkVoayTWpqmTLUjBNak1k1r0qtskkBNYoozxqDJoDWKDRUWCCiiionQooooAKKKKACiiiuoAHOs1is9KkcCtuta1tUjjMjlWwrStk1NEWbCvRNeQrcGrIshJHsmvZvnXgg17N8xTVbKJi2IpTbiVoUUqScgjoavnZrekalt3ZvECcwMOj8Y6KqhGakOkrxKsd4YuMRWFtq9pPRSeoNek7I1stNPjo+phdraP7TU0viXQuvW2kXLvbsst/1pkFTR/F3pPnVZsQhLYVb5aS28gnsyocUK7jXUGjJVr1Np2Nc4W6pDifaHVCuqTUD2r6BWVrvlrZJcQMyG0j7Q/EPHvrYsnVqbMtYf1PDaDtlwm9Nbw109mVRoa4XbTGpY9xtzy4s2IvKVD5g94PWu/Nmmr4ms9MsXBvdakhITJYzxbX/I9K4mtFsTdSgIwJbY9n/eAdPOro2SXdWn5KXkKIVgJW3yyO40t2x2LC7S5ivHHp7r0Niv8A5OtBqI958L4l7e50yECkV1trUtAUAEvJ+yrFZslzjXaCiVGWClQ4jqD3Uvr5099U8dGj6Gu51dOVzGRzB6S2yX+mMV+/WRgJ1LBRl2OBgzWk9B++By7wMd1cbPFcaQpp9tSVoUUqQoYII5g19RdY2tyUwJkFXZTWOKCOG94GuUvSF2XR9WMTNWaZiCPqKOCq529tOBJA5uIHRfeOvnz2aL3KvcjGVfcT7qb+T/3zOcGJluH7aKtX8LmP0pczN0+RhyBL/uvD+VRYrUhRQsFKgcEEYINeiHfGmYaz2X5Fk9Gn5v8AMmbDukFjDjN1b/hWg0sYZ0Ko+1LvTX/5SFfrUHbePfSltwkcDTMdQpf4oUno2ukn+Zduz656MtT3YI1TcUw3ziRFlQQtpY8QDw8xXQ8nZzsyuGg1SYiYgDrO+3IS5jmOBrhWPJKCONPtvv8AcTuREzXwyTjcCzu48qYT73btm44fl5mTZ2dslKaW5tefl78Y5HXXWk7vYZbnbQnFRt47j7ftoUOhyOFQ8KINSOHrS+W2U4Ik5XYE4LDnttqH8JpzYumjdQObt6t67PKX/wCKgjLZPeps/pVlrjOXhZbTLUUQStjuXqv3X8GdnhKrBqtv/wC7c/BaaiKFkHFWvpbR7kG3X1623GLdYMq3ONtux1e1vcCAU8weFVMpC23SlaSlQOCCMGo+JJZI6W6u22xxfp9BfFUSocak2mdQz7JOTIt0gtqAwoc0rHcR1FRJte4N0HzpZEWeJ7hWhp7Elg5qaVYsSXBZUmBbNYxVT7IhuFeEjekQM+y73qb/AJUx6abdjapt6XkKbW3LbCkqGCDvCmK3yXWHkOsOKbcQQUqScEGrm2eW6PtEuMVuU2WLxGUlwSmgMPJSR9sd/jVs57IOXkjDthPT+BcxfC9Vn6ohurWVNXK4J/8Aa3P+I0t09aIditqdTaibCirjBhK+08r8Su5P/XdVw7QNmsPT6peo5gXMYQov9hwwpZ6Hwrn3VV1mXe4uS5bm8onCUjglCeiQOgpinUx1lalW/Cv9wLxquUnp7E446+v4CbU97nX64uTpzu8tXBKRwShPQAd1R9ThHA8qWHOFU3P8Kje9qSRtaeEYrauh5SE54ipFoEH1bUHha3PzFR1CipW6RkVa2y7REqVp69XSU6iFFkw1MNuvcBxIJV5DFISf+R3W3Rqp8Xt9SnlL407adtN2u0pLduhPPHqoDCR5nkKkMpzQunl4ixndQTEf2jp3GAfAc1UyXvWV7uaQyZCYkUfZjxU9k2B5Dn76oy63lsYVtt6xVDC9Zfx1+h1f6PtvsEXTTkG9Tre9LCvrm0uhYSegNQPbg5oGNd5Vuh3p6Ahw70huDHC+0PirPyqhmLpIYtqXmH1oJUUq3VEdKapc5bqipaypR5kmhxUbXc5t5XTyFYdnOcVBpLDzldWSaVH2fpUcXK9Of/6yB/zUkLehEn2F3pfmlA/Woo69k8+NeSnikc+NUu9Z6I1YaOSWN7/P+iSS39JoyGotwX/E6kU2PyrIeDUB8fxPZ/SmRx4k8TXmXfGl7NXz0X5DVei2+b/Nj6yuEvgmNjzVmn3S2j7pqa7MW6zQ1ypL6gEoT08SegHfTBo22XLUF8i2m0xVypklYQ22gde89wHfXduxbQ9t0Fb0wYu5Lvb6QZ0zGQj9xPcB867LW1wqbccy8v5fsRnTNTSTwj12T7K4GhrEm0wtx65SQk3KcE8z+BP7o6D31ZsW1sQ4yWGEBKU/M99LozSG2xugZPEnvNep5V5W3UTslyb1OkjCPuNrdvC3N5YwgdO+qj9J3aujQ+n1WGxvo+nZjeN5J/7q2R9r+I9B76mu1vXbOjrE4pgJeuLiSGWzxCf3leH51wlqyVc9T6ieeeeclS5LhU44o5PHmT4Vrdn9mWXQ7+xeHy9/6MzV9oVUTdFT8Xm/QiMaDIvNycceWoo3it91Rzz55PeaWGO9fLozarajdYR7IOOCUjmo05XEBsNWC0oLq1Kw4pI4uLPTyq0NAaNRaoASUhyU5hT7mP8AKPAVvaPs/vp7XxFdX+xlX65VQ7yX4L9xtstiagwW4zKPYQMZxxUepqA7Ur8guqskJeUIP9YWD9pX4fdVh7VtQtaatvqERQ+kJCcJA5tp/F591UBIWVrK1EqUTkk9ad7Y1kKq1p6fxOdk0yvl9os/D+RK6eNeKjXq5zrxUeNeNmz1EUaqPCvNRrKjWhpeTLoowTWCaCawapbJmOtYoNYqDZNBRRWDUToUUUVFnQooorgBRRRQAUUUUAFFFFABRmiipAZooFGalkibUCsCsipJnGbVsDWorYVYmRZ6INe6DxpMk17NmmIMpmhY0qnCMvGKamjS6OrgK0tPPDErYls7E9dPaSvSG5BUu2SFBMhA47v74HePnXXLUZq4W5E+GpL7DiAreTxBB5Hyrga2u4UONdOejRtFNrebsF2c7SC8d1pSj+zJ6eX5VuzonbQ7aeZR8vVHhe2eyKLr1ZPw54b+jEu0PST2n56r9amymGpe84hI/Yq7/Km9F5EloXGKoCQgf1hofeH4hXR+sLE2IjjiG0vRHk4UMZGD0rlPX1ol6K1EJUbeMB5RLRPEDvQa0+y+1Y6mpKfVf7hmFLRTV/2XU/GunpJFr6B2nCzvIcKu0jq/aIzzH866H07ebdf7W3cbZJQ+w4OYPFJ7j3GuBLjJAa+lLdn1dZ+tbH9mr+VSTZdtXuWiL0JTKlSILpAkxSrgsd47lDvrO7a7Gp1UXbTxNeXqer/49q7ez/upc1v80dsynwlRbcOFd3fVd7QLE668LzaCW57PEhPDtAP1qU2i8WrXGl418sEtDqHUZQc8Uq6oUOhFMqboFOuRH8okNndUk8DmvG6dSreV1XVHp9b4nzyn0Zybtz2aNakbk6u0lGDd0bBXdLYgYKyObrY/NNc5BxSFFKgQQcEGvoDrayPonfTlmJbmNnfWhHDfx1Hj+dUPtb2cRNbJk6i0pDbiX9CCubbkDdTLI5rbHIL7x18+bF1f+df5EtLqMfd2fmc/NuZ60rZdx1ppV2kd5TLyFNuIJSpKhgpPUEUoZdBqFOoG7Khz3znOeFONoUe3W4eTbalfKvbQlgk6nvbNqi4CnASVnkhI5mrXvexGXbrBJl2u5etPpb3lNKb3d4Did0551s6aqc13i6Hn9d2npNNYqLZYkymQvKuNejauPPFJ3QW3Cg8wcGtirGD31Up88j7jkkemb3cbNNTJt0t2O5yVuq4KHcR1qxdaXLSlxvpiXyEqE84y243cIw5FSQfbT1Gap+O4EIKs8qk+vHe2ftcr/wAy3tfIY/Sn6rPun+Bj6rSRnqIvo+eVw/IVXjSNwhNevQ3Grnbz9mTGO8MeI5g+dI4UZxTK1JQogcDw5VjR1+uFmnJcgyVtpP20c0LHcRyNdj7EE6GvmknJC4VtblvgmS2EJ4K8ulTd8aa+9w2LWSvjYqZNYfRvj8GciQYkl94NMMrcX3JFWTs41ENEXBE4PIflgbpaQfZSDzye+kG2t6PYtXTbRZ0IjRCd49mMFee893hVepmkEYPzrThOprEllNCTrs1UFLovLH8nRmvNsStR2Bdvcihtp0bqyF5NUtKjpkLJiOB3Jzu8lfCmb19Smcb2RRHlEOhQUQc9DTVL02nr7umOEVrTXb3ZOTcvfkd4dnmSS4huK6taRkpCCTWkDSN5uby0sxS223+0ed9htHmTXTPo2O2RekFyrilsvlRSXHccR3Amqu9Ii9sPX92326UkwUDPZtK9ne8cc/fSD1P2i6VKjjb5kFZdFRlFrMm1jzWPMgS3tLaUwmO2i/XVPN1fCO0fAfepbI1Xd7rs3vrs+UpaVvstIQkBKUDJOAB04VXcpeVGn1CyjZbNP47k2D7kGlpPblGg9HHEZSeZZXL+f6EVcc414qc415OL41qlWTxpGVu5m6q8IcGFFy2yGxzSQsfkablqPjVkbE9Bv61vEhrtuwhsN/1hwDJwrkB48/hUg2u7FzpWzOXq1znJUZnBeQ4kBSQTjIxzFdfiiueRB9o6erUdxJ8v9yklKwMmkzrvjWZjhCjnhTc89z41nXXbeDeqq3Hq6940p07bLnqG9R7RaIrkuZJWENtoGSfE9w8a8tMWO76pvcez2WI5KlvqwlKeQHVSjyAHUmurNmOj7foGEbXaS3M1BJTuzrkB+zHVts9E9560jGUrZcdC+xxpjz1JLsc0Pb9nVuTboBan6pmIAmzQMojp6oQe4dT1q7tORkQ2UoSd5R4rWeaj31CNLQ2LcxlHtuq4rcPM1KrXMdnTEwoQyr76hySO+pWrKwuhmvdOaZO4bgWg4OcUi1BeY1qjEuOJ7VQ9lOfnUa2h63suz+xo9aeSua8CI8fe9pZ6qPckd/urnLUG0yXc5q3XHlOvvK4JHyAFMdldiT1zdj4h9Snt3tqzRUqmhZsa/Ifds0mTeJakMqU+86cDHWqe1AhnTkVVuiKDtzf4PuJ47mfuDxqd3nUyLLbyHFBy6vo4Dn2IP602bPdJSbrcEXeW0XXXFZYQoZ4n7x/Svbygo0qqPCXmeA7PtshF26h8N/8A7Mxsq0A+h1Ex9krnvj2QR+ySf1qydoM207O9JmVK3XJqxusM54uL/kOpqxosG0bP9Hv3y9uJQ4lG8rPMnokeNcYbXdYz9ZankXSYd1oHdjsg+y0gch595rJjqndlU8Vx8/Vm19gu1VsXe8Z5a9vJEK1NdJd4uj9wmuFbzyipR7vAeFMTppbKPPFN7xrG1MsttntdPBRiopHg4eNeKjXos14rNZdjH4o1Ua0rKjWppaTLkjBrFBrBqDZNAaxRWDmoM6HGiiios6FFFFROhRRRQAUUUUAFFFFABRRRQAUUUV1AFA50UCunGZrINYoHjUkcN6yDWtGasTI4PVJr0QcYrxBrdJq2LISQqbOKVMr40gQqlDaqdqnhi1kR6hO4UONS7Tl0VGcQoKIIPfUDZdwedOEaWU8jXoez9e6JJoxtZpFdFpnbewba5DurbeldQvJC1jcjvLPBX7pNPm1fREebCeiSWt+K+DurA4pPQjxrh+23V1l5DiHClQOQQcEV116P21yHq61I0bqp4C4BG7EkLP7YD7pP4h867q6lXY9ZpVx/lH90Yer7N+00Kmx4lDmEvT2ft6HOl7t1y0RfnIMwdrFXkJVj2XUfzpnv0AsMC5W8lyEviQObZ7vKumNsui2ZbDtvnJ9jipl8Dig94rmdx+46RvD1rubPax1cFJPFLiT94U47d1Smn4X5+hT2fdO7KksWR6r19x92P7Wr3s5vgkRFGVbXiBMhLV7Lg/En8Kh0PuNdeonWXaVpdjVWlZaTJ3eHHCsjm2sdFD/rhXB+prSlhIudtV2tvd4jHNvwPhS3ZhtHv+gL4mfaJCiwsgSYilfVvJ7iO/uNed1lL7zd0l9T1OmmpV4XT6HXkPUKZLi4UxJYmNkpUlXDJH61FtUwFR5ouUBRZeSd4lPDj307xpth2raaTqfS76Wrs2nD8ZRAXvD7qh39x5Go0zeHlqXb7ilTbyDuHfGDkdDS8ZJ8o7KvHUrvads/h7QA5dLWhm36nQnLrXBLU7HXwX+dc6TY0y1z3oE+O7HkMrKHG3E4UkjoRXX8tgJc3k5BByCOlR/XWjbPr2IGri4iBe207sW4hPBzuQ6Oo8eYpW6jndAbo1O3wT6FJ7KdUo0xqdi4uoLjO6pt1I57p6iugr1tj04jT7qoj/byVNENthJByR17q5Y1PYbzpO9u2q8RlR32jz5pWOiknqD30nYlqPWndH2nKqvu2jM7T/45ptddHUSzlenmO0tztX1OHmpRNe0VoyGVhHFTY3sd4prQ9nrTtpyWiPdWFOAdmTur/hPA1bROM7En5jlsHCDx5HkslKEp6nnUm1Hl3T+n3xxzGU2f7qz/ADpDqayuQL63FQQpl/CmF9FJPKrxmbH3/wD0TxLh24W5ESpwHphXE1o1VNOUJfL8TH1etrrVU+uXn8MFDsLDHH7xp5t1/uFvb3okt5hSuZbWQaj8oKRIUgniDitS6Srnyrkb5V5QzPTwtS3LJZwmr2h2tMZ5af6RwWz2SycGY0B9k/vj51AnCtl1TTqSlaCQpJHEEUlgTX4UxqVFdU080oLQtJwQR1qY6nba1RZDqm3tpRNZwm5sIHXo6B3Hr41JW7kIqpaSe3/B9PZ+nyf1I4l8dmeJp+0TalXy6dm4+I0JhJdlyFcm2xz9/QVFrezImymokZBcedUEoSOpqU6muMez2lOlrYsEpVv3F9J/bOfgH7qfzzVkbcrJ3Uwf/VX8T/Rev8e48ah1qt+UmNalORLZGT2UZkKI9n8R8TzNR6dc1yD2i1FWeeajoeIHOt23SpJTmro6x42roRr7OrqxtQqkfayOKTxBqQPAp2VOHH27oMe5umjTccXC5s29xQSh5YTvH7pPWugdr2ymDpzY/GVCmb7jTqX3gT9pShg4qmbjxl8y6ENRb3c4x9Gm/l0OYFJI9ojhXnnCqs24aAlNbMG7+pvCysuDhxKOVVa6vcJBpS+t0tZ8zS0eqhqk3B9Hgt70ftoETR1zlsXAERZiU5WBncUnkfLialu27a1abrpqRaLU8H1yUhClAEBKc5Pvrm5cso5GkUucpXNRNUS18K49OSif/H6tRqlfLPHl5cBcH/bPGl2h9J3rWl7TbbQxvEDeeeVwbZR1Uo9BTns00FdNcXFSwv1O1sHMma4PZQO5P4lHuroizwbXYbQmw6bimNCHF10/tZKvxLP6VjJSull9D0crI0Rwuon0dYbZo+3fQ2nEl2S6AmZcFDC3z1Cfwo8Kn9gitxGQE/bPFSj1qP2ttDJ3sDPfTrb1zLrORa7WguOrPtr6IHUk91NpJLCEHmby+pKIciVcZiLZbU77qj7Sug8fKnXaBtC05sd0yG3FInXyQgqajBXtOq/Er8KB/wDKoltG2hWDY5p4wISm7hqWUjKW8/Z/fX3JHQda471LqK7ajvj91u0t2ZOkrytajkk9AB0HQCq8Kx4fw/UujHu1lfF9CVar1zfdW6heu93lLkzH1YAH2UjolI6Ad1PcJxvTMIXGfh25vJ+oaJyGvE+NR60xY+mISbndEJcuLgzGjH7niaVaVtU7U1zNxuKlmPvcSfv/ALqfCvU6F2LFcfi8l6fM87q4QtzN/Cur9fZEu2d2OVqW5/SdyUtTJXkA83VfyrrbQ9mhaYsKrveOyZbab3074A3BUK2UaWiWm3ovd4S3GYab3mm1+ylCQPtGqk2/7aHNUTlWayuqas0dWN4cC+ofePh3Co66T1Vn2WEvAvil/Bm6KtTuepksuPwR8l7s8/SF2mO6tuio8dxSLcwSGWgeB/ePjVC3F7eUrjXvcLgXiSVZpnkPZzxqequqrrVVKxFG5o9NNNzseZPqeEhXOkLpr2eXmkriq85fPJuVRwebhrxUa3cNeRNZ85DkUYrU1k1rVDLUFa1k1iq2yQVg0GioskFFFFcAKKKK4AUUUUAFFFFABRRRQAUUUUAFFFFABRRRXUBkcqKxWakcwZHOs1rWc1JM4bg1sDWgrINTTINHqk16oXScGtgavjPBXKIsQ5Xu28R1pvSqvRK6Zhc0UyryOzEjBzmnq1XR2K+28y4ptxBBSpJwQehqKocx1pS0+R1rS02tcGJXaZTWDr3ZrtXia2sbemNTPJRd0I3Y8lXD1jHLPcr86i+0bTTNzZdhSwEPNklh7H2T+oNc7xJzjTiXW3FIWk5SQcEGrq0XtDa1DBbtN8WBcEDdbfP9qPH97863ezL6cuqXwy8vc8trezbdNd9oq/ErViVM03c3bZcGt9gnDjZ4gg9U0j1LYQyx9KWxXbQV+0QObf8Ap+VWJriyM3BBQ4Al1P7J0dP5iq+hTJljlriSEksk4W2eSh3ik9fpu6k65dPJ+hr6W3vErIdfNeoj0Vq296QvrN3scxcd9sjeTn2HU9UqHUGun7LqfT+1y0GZbAiBqeMgGRFWf2gHcfvDuV05GuY77ZW3EmfasKZUN5TY5jy/lTNZLtcbJdWLnbJTsSYwrebcQcEH+XhXnrYyrlybENtseDptqa9GfXCuCFNuNq3TvjBSR0NKXMEdMU0aR1rZtqUBEK4KZteq2UYSrk3LA7vHw5itC7MtMtcC4tqQpBwQeniO8V2M9xTOvaON7ttk1TZlWTU8dTzAH9WloH18VXek9U96a502j6BvOiZyfWQJVteJ9VnND6t0d37qvA10Y0pKwFJIIPGlaPVpEB62XGK3Nt0gYejujKT4juPiKqtpUuV1Lab5VvHkcgtPUtjvlKgeoqw9q2yOTY2Xb/pdTk+y53nG+b0XwUOqfGqrbdI4Gl4WODwx1xjYsxLLskkaisCrctX/AGjABdiK6rQOaP5VMIu0rUR2XTLWuU5uNPobyVcd0ggiqas1zft85mXHc3HGlBQNW/b29Kag0nMaiy2oVwmFLimVLwA4Pw/9da9RodR9pj18SX5+n4nlO09LCiSc45jlP5c8/g+pWa3t8qWTxNeIXxr1u1unWqUY81hbSumeSh3g9aRb576Qsm08Pqa8IxksxeULELqV7OJsuJqSMIrZfS+oNOsYyHUK4FJFQtK8VNNlWpY+mNWQrxJjJktMOZUg93h41bp5rdyK62pypksZyXXrnZUjZ5pKZqm2xpDkx9O6zvDIjJVzPmBwrm99xRWpSiSScknrXX20j0htH3fREiDFZXIfkMlAaUjASSMca44luhTyiOAJqUrbO7XeLDFOz6FGcsNyXHL6/I9C5XrGc9qm/f7jXs0s5ASCSeAqqNvJqSq4HWPKUw6FoJCgcgirY1ledWais+nLMZLqmBBQ9IWtWEDP3lHwAqubdY40GOm56mfVEjHi3HT+2e8h0HjXlrLXky8oTCiJVDt7aQhLSVcVJHAbx6+VPxvhXDNr58l/vQyLtK9TdB1JNLOW+n9lw6s2j2b/ANGgsEV5l99DXq4KRgcOG9XOVwfG+cGk78xW7je+dISpyQ6lppKluLOEpSMknuFZGu7RVnRYNXszsiGjTUfPky/IJOAan+zDZrI1Cpu731bkGyg5BA+tk4+6gd37x4VJNnWypuClq76tZDr5AWxbieXcXf8A+n41ayUqcIK90BICUpSMJSByAHQVmwrc3umaNt6gtsOprHbbbiNW+3xkQrcwN1mO3wSkd57z3mlzDSW0cceJryCkNIKlkJSK9bRb5uo5hYi/UxEcXn1cEpFN5whFJtnpbmZt7ni3WpG8T+0c6JHeTXhtM2p2bZhaHdM6UU3O1GtOJMrAKI6j1PeodE8h17qie1Ta/btM297Sez5wGQcol3RPE55EIPU+PTpXPKRLuM0IbS7IlPK4c1KWo9fOqpTcnhDUK9vLF1yuNwvV0cmTZD02bJXlbiyVLWo1MIECFo+Ei43VtMi7up3o0U8mh+JX/XThRAhwNCxUybgluXf3E7zTGcpjg9VeNILXAmaguK7jcnVrStWVqPNZ7h4Vp6ehxa4zJ/p/ZnXWK7o8Q9fX5ex72C3zdS3Qz7k4tTO97ajw3v3UjoK6K2b2OHHbRcZ6G2YcdO8hCuCcDqfDhUA03BiQ46ZMkNsx2k5SjkMDqaim0jaTIu7arRa3lNW8cFkHBdx/y+FekjGOh0zy/FLq/MwtQrdfZ3VSxFfkiX7c9sD2oN6w2J9TVpbOHVp4GQR/yju61SEiWSSSaSPSSrrSRx41gWapRWI8I3NH2fCiCihU4+TSdx0mk6nM9a81LrPs1DZpwqweji814LVWFKrzKqTnPIxGGAWa0NZJrQml5MuSM5rU0ZoqtskjFFBNYqJIKKKKjk6FFFFcAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACgGiiupgZorArNSTOGQa2BrSsg1LJzBuKzmtc0ZqaZHBuDWwNeYNbA1NSItHslVbpVik4NbBVWxmVuIrS6e+vduUttQUhRSoHIIPEU3hdZC6vjqGvMrlUmWfpXW3rTSLfdTvOYwhw/e/1/OlWoYcebGK0qCwOII5pqp+0IOQcVJtPajWgpjS18OQWevgf51r1dp97Hu7vzM23s/u3vq/I9Y0qTZ5eFDfaPMdFDvHjSi82mJd4xuNoKe1Ay41yyfLofzpZOZZltEgBSTxx3eVMjZlWmT2rKyUHh4EdxFU2xXR8oIPPijwxgS69GkBxClsvNqykpO6pJH5VdWg9pkTU8djTutXkszU4RDupwMnolz+fx76rqfEi3tnt2cNSQPaFRaXHeiulp1BSR86yrISqefI0ISjasPqdNSWbhp6WI81slpXFCwfZWO8GniE+3IaC21bwPyqmNm+1RdviI07q1C7jZThLbvN2L3FPeB3c/yqyktqt6G7pbJSJ1qf4tSGzlKh3K7jVsLVMXspcCYwH3ozvasqwrGCMZCh3EdRVfbUdkFu1Mh28aPaat93wVvW7k1IPMls/dV+7yNTS0zmJrQU2r2h9pJ5indkYIPdyrllamsMK5yg8o4qlMSrfMdhzGHY8hlRQ424kpUkjmCDXqzIUCCFEEd1dZ7QtA2PXkZSp4ES7JRhm4oTlRPQOD7w8eYrmDXWj7/oq7m33uIWieLTyPaaeT+JKuo+dKeOlj0ZRuXuO9l1cpDIg3uMm5wMY3XD7aPFKudK5+noc+OqfpaUZjQG85FXwea93UeVQBDnjS233CTCkokRX1suoOUrQcEVoV65TW21ZX6iNmgcXupe1+nk/w/dCtW82spWkhQ4EEcRXohzd5Gn1q/wBp1AAzqJoRpRGEz2EcT/Gnr50luem58FsSWt2ZCWfYksHeSfPHEHwNXbMrdW8r9fxRX3qT22ra/wBH8n/rG9x5W4Bk0lW5x76cXLNd0sJcNulbij7KuzPGnKPp+JbGhM1NI7AYyiG2cvOef4R50d3bNh31UF1z7LljZY7TOu8ns4jWQnitxXBCB3k9KkKrpYtLN7lsSi6XUc5Tgy00f3B186Yb1qV+VHMGE2mBbxyYaP2vFR5mo644e+oT1MKeK+X6/wAfydWmne828L0/l/sON1uky5S1ypr63nV8yo/9YFNzr3DnXitw9KnOzTZhe9YqTOeP0dZkq+smOp+0O5tPNR+VZ1l85y45ZowqhXH0SI3pTTl71Zdm7ZZITkl9XFRHBDaeqlK5AeddAaD0JaNFNh1HZXK9kYXMKctsd4aB/wCLnUrsNstemrKLNp6N6pFP7Vz+1kHvWr9OQoUAOQqyunHMuordqHLiPQ80A7xWslSicknrWJMlqOnKzxPIDma8JcxDWUIwpz8q8rmu0aYto1BrOQWmlcY0McXpB6YT0FXSkolEINvCHG32/wBeiuXi8y0WyyxxvOPundBA6DPOqm2sbY3bvFc01o9C7bYUewtwey7JHieYB7uZ61D9p20m963lht5XqdqZP9WgNHCEAcir8R8fhTXovSlz1PM7OKgNx0cXpC+CGx1JPf4VQnO6W2KG9kKIOc2IbNbp14ntwbewt59w4CUjl4nuFT9Ttt0BEXEglqdqNxOHpOMojZ+6nx/68K87nfLXpiI5ZNHq7R5Q3ZNyx7Sz1CPDx+HfTLaLWXFiTMBUSchB4knvNaNVSqeI8y9fQQtk7+Z8Q9PN/P29vzM2m3SLnKM+4uOLC1bxKj7ThqfQRHhRe3kFtpttOQk8AkCmFcyNb2C/IWlO6OHhUK1FqOTdXSgKU3GB4Izz8TT8NRXo45fMil0T1TwuIofNZawfuqzEiuKbhpPkXPPw8Kia3T30m361KzWXfrp3ycps0qdLCmO2C4PZThNeal15lValVKSsyMKGDYqrUmtSaxmqXMsUTJNak1gmsVBskkZzWDWM0Gq2ySRiiig1E6YPOiiiuEgoooqIBRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRmiipJgGazWKBXUzhsDwozWKK7k5g2zWQa1zWakmcwbA1kGtKM1JSOYPTNZ3q880ZqSkcwemaCqtMmjNd3BgerJenIqgy+oqZ5Anmn/AEqROralM76CFAjiO+oEeNLLdcXYit3JU31Hd5U3RqseGfQWu027xR6j2tDsV3tY6iMfEUqDkW7M9hJAQ90I6nwrxZfbko7RCgoGvJ+PvHfa9lfOmnhrjoKeeHwxqutskQVneG80TwWP1p92e65umkpakNH1u2vcJMNw5Qsd47leNecW5BQMWekKSRjeI/Okd3spQkyIXto5lPPHlSM6WvFAbhcn4Zl52W5W68R/pbS8pSgni9FJ+tYPcR1HjUy05fWZYSzJIbe5A9FfyNck2a7XGy3BE62yXI0hHJSTz8COo8KuvRmtbXqtKI8hbVsvfAFKjusyT3pP3VeBorvUuJELNPjmJeTSaUXK02rUNlcsmoIDc+3uj7Ch7TR6KQrmlXjUM0/fn4T4g3RCwEnGVD2kfzFWLbuyeYS6ytK0KGQQcg1ZJZ6lKbRy3tc2FXnSzT1606ty82RPtKKU/Xxx++kcx+8Kp4KKTgg19HIIUhXDkeBHQjuNVvtY9HvTmsor100wlqyX3iooAxHkHuKfuE944eFKTq28xG6788SOMG18c9KlGhtQP2W7NOdssRSr61vPsqHiKbtaaR1Hoy7KtmorY/BfGdzfT7Lg70q5KHlTM27jhVmn1MqZqS4wd1GnjfW4S5TOntX7StMu6VQLdFbZllnd3knjvY5jurnO5zHZMlbzrinFrOSpRyTSNUhRTgqNJ3HSae13abvSXRIzuzeyK9Fnbzk3cdNZhRpdwltxIUd2Q+4oJQ22kqUonoAKm2y7ZTqfXslL0Rgw7UlX1twkApaT3hP4j4CunNFaE0zoKGGrFH7eeU4euLwy6vv3fwDyrNhCdnyNOdsavmVTs12Ix7elm765HaP8Ft2pCuXd2qv+UVbMpwuJQ2lCGmW07rTTad1DaegAHIUskgkkkkk8yaa58hmMnLihnokczTldUYLgRssc3lmjoSlJKiAB1pjly3ZLwjQkKWpRwN0cVeVbvOyLgXFb6WYzQKnXVq3W209So1VuvNqjMFDto0W4cnKX7opPtr7w2D9kePOuWWKAV1SmTPVmsrDoBo7xZu2osZbipVlqMe9w9/hVA6s1JeNUXhy53ua5KkL5FR4IH4UjoPCmzMiZJ5uPvuq4nipSlH86nNo07bNORW7tqrC3yN6PbwfaWehV3Cqq6p6h+iXn5DFllemXq30S6sb9IaQVPZ+lb099H2hvip1fAueCR+tO2pNWmZCTp7TUYwLQj2d1Awt/xUe7rimm93q56llAvYajN8GmEcG2x/OvWDFbYHDieqjzp6CUFsq6eb83/QlKMpy7y/qui8l/LNrTbktELWAtz5Jpwm3KNbmCpasq6d5PhTXdLu3Cb7NGFOEcEj9aisqS7KdLryypRrk9TGlYj1LYaeVzzLoK7tc37i/vOnCB9lAPAUhBrTNZrOlY5PMmaCgorCNt6jerTNGajuO4NsmtSawTWM1HJ1IzmgmsVjNRbJJGc1jNYozUcncBRQDWMmonQ60UUVw6FFFFRAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAoFFFdyAA1nNYoBrpwzRRRUsgZozWM0UZOGc0ZrFBruQwbUVqDWa7k5gzQeNYzRmjIYPaJJdjOb7Z8x0NSGBNalI9k7rg5pNRetm1qQsKSSFDkRV1V8q37FdlKmvclUmOh8e1wV0NJ40qTbnNxwFbOeR/Q14226pcIakndX0V0PnTqUIcQUqAUDT8ZRsWYsQkpVvbNcCe4WqLdWjKgLSHfvDlk+I6VGn2X4r5beSptaT5U+rjyYD3rEJauHMDj8R1px9Ztt9jCPLSliWPsnlk+H8qpsojPpxL9GW12yr94/QlOzPapHaaZsWuEuy4CcIYuLYzIijpn8aB3HjV72l2bZo7V0tU1m7WOTxblR1bzSh4j7qvOuOLtbJNueKXUkoJ9lYHA1Jtme0jUmgZxctMkOwnT/WYL43mXh4jofEcaWjZOt7Zl0qoWLdFncem7rDujYLSgl0fabUeI8u8VKoQKcVSOzbUumdoLQmaWkC2Xlsbz1peXhWepbPUeXyqy7NqF+O56pdWVIdRwJIwrH6+dXcS5iLNOLxIf8AVmkNO62sS7Pqa1sz4qh7BUMONK/EhQ4pPl765J2zejFqPTAeu2jlO360pypTAH9aZH8P3x4jj4V2jbHW32kusrC0KGQRTo131TOKZdCbj0PlJarJeLrdU2q3W2VKmqVuBhtsleeXEdPfXS2yn0cYEBpq8bQXPWnwAtNrZXhCT3OKHPyHxrp+52S0W+6v3CDbYkeZMAVIebaCVuEcOJFM8xsqzXa6V1YWahviPAxSNxEduJFYaixGU7rMdlAQ22kdABwptfHA5pzuzrEFlT0lYbR0z18u+oFfL0/PUWIoU2z4cyPGnEJs2vl5aYKmY2HHOquif51DNQ321WWKblqGaptCuLbKeLz57kjoPE8KiOu9pNvsqnIVmLc+4DgXebLJ/wCY/KqXu9znXeeubcZTkmQ4eKlnJ8h3CqbdQo8RGKtM5cyJbtC2jXXVKPo+On6NsyFZRDaV9s/icPNR+QqMWKy3C9TBGhMlXH2lnglA7yad9N6Uclxzc7s6INtb4qcXwKvACllz1CFR/ojTbCocLkpQ/aO+JPQVKGl433cLyXmzstTluujlrq/Jf2LUy7PoxKmbWlu5XnGFyVDLbJ7k95pjDcu5y1zrk84644cqUs+0r+Qr0g25DIC3cKX8hSt1aGmytaglIHEmmcOS54ivIoWIvjmT8wSlKEhKEhKR0FNd0vAby1HIUvqroKQ3S6uPktMZQ31PU018aTt1XlAbq03+UjdalLUVKJKickmsZrAozSblkawZz4UZrGaM0ZDBmitaK5k7g2zWCaxmsZoyGDPGisZo61xs7gyaxQaKjkEFFFFcydwFFFFcAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiiu5AKKKK7kAooooyGAooooycCsisUZruQM0UZozRkMBQaM1jNGQwZHPNONsurkbDbuXG/mKbaKlCyUHmJGUFJYkTaM80+2HGlhST3UjultbkJLjX1bvyNRuJKfiub7KynvHQ1JLddGZaQgkNu/hPXyrQr1ELltl1EJ0yqe6PQ87deTGBtt9jmRFVwyftJ8Qeta3nTK0sG42Zz16AeOUcVI8CKXSYzElBQ8jeHQ9RTfFcu2nJXrVueUprPtJIykjuUOtTkljbasr1XVfyRUnndU8P0fR/wADNbp0y2zmpsGQ7FlMKCm3WlFKkKHUEV0rsu9IW33ZliybTGcODCGbywnCknvcSPzHwqom4endbJzEU3Zr0RxZUfqnj4HoaiN/sdzsUsxrjFWyvoSPZV4g9aXt006V3kHuj6r9/Qur1Ndz7ua2y9H+3qj6J6fVLtzDc+2y27panwFNvx1BaSPHH5ip3Zp7M9gLb4KxxT3V83dk21rV+ze4ByzTQ9BUcv2+RlbDg8uaT4jFds7DdsOhdopSmGtNnvxT9bbnnAN89Sg8lj5+FV96pdSUqXHoT/UQ+vR/BUJ1Tf4dmaIWQ5IUPYaB+Z7hUm2l3I2tpCmwkvKaO6VHCU+JPdXHu1Haxb4M1+PZnUXa4lRDkhRyyg+H4j8qujKMVubF3CUpYROtbarjR2V3S/3BDDI+wnmT+6hPU1z/AK+2l3K+pdgWwKgW1WUqAV9Y8P3iOQ8BUQvd4uV7mql3OW5JeVyKjwA7gOQHlTlYdKzLhHM2URCgJ4qfd4DHhmoR73Uy2VIv21aaO6xjPboMu4ykxojKnXVHgAKmKLXZdJtofvC0z7njeREQfZQf3jXg9qGNa45tmlo+FK4OTFDLi/4e7zpviWtbjpkT1qccUd4gnJJ8TTlcKtPxDxT9fJfL1FrJWX/H4Yenm/n6HrPn3bUskOy3OzjI4NtpGEIHgP1pXEjMxkbraePUnma9QEoTwwlIHuFM91vSEAtRCFL6r6DyqU5xh47HlnIRc0oVrCQvuFwYhoys7yzyQOdRmfOflr3nFYSOSRyFJnFrcUVrUVKPMmsVmXamVvHkP1aeNfPmZFFYozVGS/BmisUZoycM0VgVnNGToUZrFFGQwFFFFcyGAooooydCiiiogFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRXcgFFFFGQCiiiuAFFFFABQCQcgkGiigB4tl5U3huUd5PRfUVImFodbC0KStJHMcRUFpVb58iE5vNK9nqk8jTtOrceJ8oUu0qlzHhkhuFlQ6S9EPYvDiMcif0pytGsXmo4sur4RuMHkFrGXWx3pPWk9ru0abhAPZu/gV18u+lkmGxLb7N9sLB+IrQqbi99D/h/NGfbiXgvWfR+a+TDUGgGpNv8AprR8xN0gnitlJ+ta8MdfzqCoVIhygtCnY77SshSSUqQofMGpK1GvWnJXr9klvAJ5hB447iOop4VeNL6xQGr+0mz3YjCZrQ+rWf3x086rsoqvfh8E/R9H8n5FlV91C8Xjh6rqvmvP8Bv1XtR13qixRLLe9RS5cOMjcSCrCljuWocV48aitugy7hITHiMrdcJ5JFSuToN+1rXJvE+Ozbkkbj6FhQeHTd768XtQhhr6L0vEUwFeyXgMuueXdVS0Tr8WoePbzfyL3q1YsadZ9/JfP+BQi2WXSzSZF4WifceaIaD7KT+8ab7hPvWp3k9uvsYiPsNoG62geA6mt7fYVBfrFxWXHDx3Cc8fE9aeNxKEYSAlIHwprxTjtS2x9PX5sV3RjLc3un6+S+SEEOAxDRhpOVY4rPM0TZbMRBW8vB6JHM0hut8ba3m4uHF8ivoP51HX3XH3C46sqUeppWzUxqW2sZr08rPFMWXK6PSyUD6tr8I6+dN9ZorOlNzeWPxiorCCiiioEgooooAKKKK7kAooooyAUUUUZAKKKK4AUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAAqScpJB7xT/Z9RLYw1NBcR+MfaH86YKxVldsq3mLK7Ko2LEkWjBfYlMh1hxK0nqOlIbzpyLcElxnDEjnvAcD5ioNb58qA8HYzpQeo6HzFTWxaoiyylmXiO7yBJ9lR8+laleoqvW2xYMq3T26d76+UNEfTt4lOJizXlojMkhO8oqA/hFSe32uJb2tyO2ASPaWrio++nKQ6wxHL7zqG2gMlSjwqF33VilFTNtBSnl2p5nyHSrmqdMt0nl/qVKV+qe1cL9B4vE+Lb0FTyxvnk2OZqGXS8SZxKSeza6IT+vfSB11x5wuOLUtSuJKjkmtKzNRq528LhGnRpI1deWFZoopQbCiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAxWaKKAPV2VIdZQy6+4ttH2UlWQK8qKK6231OJJdAooorh0KKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//9k=" alt="MuleMind" style={{width:"100%",height:"100%",objectFit:"cover"}}/>
          </div>
          <div className="sidebar-label">
            <div style={{fontSize:15,fontWeight:700,color:"var(--text)",letterSpacing:"-0.03em"}}>FinShield-AI</div>
            <div style={{fontSize:10,color:"var(--text3)",textTransform:"uppercase",letterSpacing:"0.1em",fontWeight:600}}>AML Intelligence</div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <div style={{flex:1,padding:"10px 8px",display:"flex",flexDirection:"column",gap:1,overflowY:"auto",overflowX:"hidden"}}>
        {NAV.map(item=>{
          const active = tab===item.id;
          return (
            <div key={item.id}>
              {item.section && <div className="sidebar-section" style={{fontSize:9,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:"0.1em",padding:"10px 8px 3px"}}>{item.section}</div>}
              <div className={`nav-item${active?" active":""}`} onClick={()=>setTab(item.id)} title={!open?item.label:undefined}>
                <div style={{flexShrink:0,display:"flex"}}><item.Icon/></div>
                <span className="sidebar-label" style={{flex:1}}>{item.label}</span>
                {open && (item.badge
                  ? <span style={{fontSize:9,fontWeight:700,padding:"2px 6px",borderRadius:4,background:"rgba(16,185,129,0.15)",color:"var(--nav-active)"}}>{item.badge}</span>
                  : active && <div style={{width:5,height:5,borderRadius:"50%",background:"var(--nav-active)",animation:"pulse 2s infinite",flexShrink:0}}/>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div style={{padding:"12px 14px",borderTop:"1px solid var(--border)",flexShrink:0}}>
        <div style={{display:"flex",alignItems:"center",gap:9}}>
          <div style={{width:30,height:30,borderRadius:8,background:"linear-gradient(135deg,#3b82f6,#8b5cf6)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:700,color:"white",flexShrink:0}}>SR</div>
          <div className="sidebar-label" style={{flex:1,minWidth:0}}>
            <div style={{fontSize:12,fontWeight:600,color:"var(--text)"}}>Sr. Analyst</div>
            <div style={{fontSize:10,color:"var(--text3)"}}>AML Operations</div>
          </div>
          <div className="sidebar-label" style={{cursor:"pointer",color:"var(--text2)",padding:4,flexShrink:0}} onClick={()=>setTheme(theme==="dark"?"light":"dark")}>
            {theme==="dark"?<Ic.Sun/>:<Ic.Moon/>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── DASHBOARD TAB ─────────────────────────────────────────────────────────────
// ─── RAZORPAY CYBER INTERCEPTION CARD ──────────────────────────────────────────
function RazorpayInterceptCard({ analysisResult, setTab }) {
  const { frozenAccounts, toggleFreeze } = useApp();
  const [targetAccount, setTargetAccount] = useState("");
  const [amount, setAmount] = useState(250000);
  const [simState, setSimState] = useState("idle"); // idle | checking | intercepted | approved
  const [log, setLog] = useState("");

  const riskyAccs = analysisResult?.risky || [];

  useEffect(() => {
    if (window.__finshield_target_acc) {
      setTargetAccount(window.__finshield_target_acc);
      window.__finshield_target_acc = null;
    } else if (riskyAccs.length > 0 && !targetAccount) {
      setTargetAccount(riskyAccs[0].id);
    } else if (!targetAccount) {
      setTargetAccount("ACC-4821");
    }
  }, [riskyAccs, targetAccount]);

  const handleSimulatePayment = () => {
    if (!targetAccount) return;
    setSimState("checking");
    setLog(`[SIMULATED GATEWAY] Screening simulated Razorpay payout for ₹${amount.toLocaleString()} to ${targetAccount}...`);

    setTimeout(async () => {
      const isFrozen = frozenAccounts.has(targetAccount);
      const acc = analysisResult?.accounts?.find(a => a.id === targetAccount);
      const isMule = acc ? acc.isMule : (targetAccount === "ACC-4821" || targetAccount === "ACC-1192");
      const isHighRisk = acc ? (acc.riskScore >= 60) : (targetAccount === "ACC-4821" || targetAccount === "ACC-9901");

      if (isFrozen) {
        setSimState("intercepted");
        setLog(`[SIMULATION: BLOCKED BY SHIELD] Account ${targetAccount} is on the Active Entity Freeze List. Simulated settlement aborted.`);
      } else if (isMule || isHighRisk) {
        toggleFreeze(targetAccount);
        setSimState("intercepted");
        const reason = isMule ? "Suspected Mule Ring Node (Rapid In-and-Out Relay)" : `Critical AML Anomaly (${acc?.riskScore || 85}% risk score)`;
        setLog(`🚨 [SIMULATED GATEWAY INTERCEPTION] FinShield defense triggered: ${reason}. Simulated outbound settlement halted. Account ${targetAccount} is now FROZEN in global state. Funds diverted to compliance escrow.`);
      } else {
        const rzpKey = (typeof window !== "undefined" && window.localStorage ? window.localStorage.getItem("VITE_RAZORPAY_KEY") : "") || "rzp_test_FinShieldDemoKey";
        if (typeof window !== "undefined") {
          if (!window.Razorpay) {
            await new Promise(r => {
              const s = document.createElement("script");
              s.src = "https://checkout.razorpay.com/v1/checkout.js";
              s.onload = r;
              s.onerror = r;
              document.body.appendChild(s);
            });
          }
          if (window.Razorpay) {
            try {
              const rzp = new window.Razorpay({
                key: rzpKey,
                amount: amount * 100,
                currency: "INR",
                name: "FinShield Secure Gateway (Simulation)",
                description: `Simulated Settlement Payout to ${targetAccount}`,
                handler: function(resp) {
                  setSimState("approved");
                  setLog(`✅ [SIMULATION: PAYMENT SETTLED] Razorpay Payment ID: ${resp.razorpay_payment_id || "pay_demo_success"}. AML score cleared.`);
                },
                prefill: {
                  name: "AML Compliance Officer",
                  email: "compliance@finshield.ai"
                },
                theme: { color: "#0070f3" },
                modal: {
                  ondismiss: function() {
                    setSimState("approved");
                    setLog(`[SIMULATION: SETTLEMENT CLEARED] Pre-transfer AML score within safe limits. Simulated payout of ₹${amount.toLocaleString()} released.`);
                  }
                }
              });
              rzp.open();
              return;
            } catch (err) {
              console.warn("Razorpay Checkout notice:", err);
            }
          }
        }
        setSimState("approved");
        setLog(`✅ [SIMULATION: SETTLEMENT CLEARED] Pre-transfer AML score within safe limits. Simulated payout of ₹${amount.toLocaleString()} released.`);
      }
    }, 850);
  };

  const isTargetFrozen = frozenAccounts.has(targetAccount);

  return (
    <div className="card" style={{border:"1px solid #0070f3",background:"linear-gradient(145deg, rgba(12,35,64,0.35) 0%, var(--surface) 100%)",position:"relative",overflow:"hidden"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:10,marginBottom:16}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <div style={{width:38,height:38,borderRadius:10,background:"#0c2340",border:"1px solid #0070f3",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18}}>
            ⚡
          </div>
          <div>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <span style={{fontSize:15,fontWeight:800,color:"#38bdf8",letterSpacing:0.5}}>Razorpay Gateway Defense Simulation</span>
              <span style={{fontSize:10,fontWeight:700,background:"#d97706",color:"#fff",padding:"2px 7px",borderRadius:4}}>SIMULATION</span>
            </div>
            <div style={{fontSize:12,color:"var(--text2)",marginTop:2}}>Simulated pre-settlement routing defenses & test-mode payout screening</div>
          </div>
        </div>
        <div style={{display:"flex",gap:6}}>
          {isTargetFrozen ? (
            <span style={{padding:"4px 10px",borderRadius:6,background:"rgba(239,68,68,0.2)",color:"#ef4444",border:"1px solid #ef4444",fontSize:11,fontWeight:700}}>
              ❄️ ACCOUNT FROZEN
            </span>
          ) : (
            <button
              className="btn btn-ghost"
              style={{fontSize:11,padding:"4px 10px",borderColor:"#ef4444",color:"#ef4444"}}
              onClick={() => targetAccount && toggleFreeze(targetAccount)}
            >
              ❄️ Freeze Target Entity
            </button>
          )}
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(200px, 1fr))",gap:12,marginBottom:14}}>
        <div>
          <label style={{fontSize:11,color:"var(--text2)",display:"block",marginBottom:5,fontWeight:600}}>TARGET BENEFICIARY ACCOUNT</label>
          {riskyAccs.length > 0 ? (
            <select
              className="inp"
              style={{width:"100%",fontSize:13,fontFamily:"'JetBrains Mono',monospace"}}
              value={targetAccount}
              onChange={e => { setTargetAccount(e.target.value); setSimState("idle"); }}
            >
              {riskyAccs.map(a => (
                <option key={a.id} value={a.id}>
                  {a.id} ({a.riskScore}% risk{a.isMule ? " · MULE" : ""})
                </option>
              ))}
            </select>
          ) : (
            <input
              className="inp"
              style={{width:"100%",fontSize:13,fontFamily:"'JetBrains Mono',monospace"}}
              value={targetAccount}
              placeholder="e.g. ACC-4821"
              onChange={e => { setTargetAccount(e.target.value); setSimState("idle"); }}
            />
          )}
        </div>

        <div>
          <label style={{fontSize:11,color:"var(--text2)",display:"block",marginBottom:5,fontWeight:600}}>TRANSFER AMOUNT (INR)</label>
          <div style={{display:"flex",gap:6}}>
            {[50000, 250000, 1000000].map(val => (
              <button
                key={val}
                type="button"
                className="btn btn-ghost"
                style={{
                  flex:1,
                  fontSize:11,
                  padding:"6px 4px",
                  borderColor: amount === val ? "#0070f3" : "var(--border)",
                  color: amount === val ? "#38bdf8" : "var(--text2)",
                  background: amount === val ? "rgba(0,112,243,0.15)" : "transparent"
                }}
                onClick={() => { setAmount(val); setSimState("idle"); }}
              >
                ₹{(val / 1000).toLocaleString()}K
              </button>
            ))}
          </div>
        </div>
      </div>

      <div style={{display:"flex",alignItems:"center",gap:12}}>
        <button
          className="btn"
          disabled={simState === "checking"}
          onClick={handleSimulatePayment}
          style={{
            background:"linear-gradient(90deg, #0070f3 0%, #00a2ff 100%)",
            color:"#ffffff",
            fontWeight:700,
            fontSize:13,
            padding:"10px 20px",
            border:"none",
            borderRadius:8,
            boxShadow:"0 4px 14px rgba(0,112,243,0.4)",
            cursor: simState === "checking" ? "wait" : "pointer",
            display:"inline-flex",
            alignItems:"center",
            gap:8
          }}
        >
          {simState === "checking" ? (
            <>
              <div style={{width:14,height:14,border:"2px solid #fff",borderTopColor:"transparent",borderRadius:"50%",animation:"spin 0.6s linear infinite"}}/>
              Screening Simulated Payment via Razorpay Gateway...
            </>
          ) : (
            <>
              ⚡ Run Simulated Gateway Screening
            </>
          )}
        </button>

        {simState !== "idle" && (
          <button className="btn btn-ghost" style={{fontSize:12}} onClick={() => setSimState("idle")}>
            Reset
          </button>
        )}
      </div>

      {simState !== "idle" && (
        <div style={{
          marginTop:14,
          padding:12,
          borderRadius:8,
          background: simState === "intercepted" ? "rgba(239,68,68,0.12)" : simState === "approved" ? "rgba(34,197,94,0.12)" : "rgba(0,112,243,0.12)",
          border: `1px solid ${simState === "intercepted" ? "#ef4444" : simState === "approved" ? "#22c55e" : "#0070f3"}`,
          display:"flex",
          alignItems:"flex-start",
          gap:10
        }}>
          <span style={{fontSize:20}}>
            {simState === "intercepted" ? "🚨" : simState === "approved" ? "✅" : "⏳"}
          </span>
          <div style={{flex:1}}>
            <div style={{
              fontSize:13,
              fontWeight:700,
              color: simState === "intercepted" ? "#ef4444" : simState === "approved" ? "#22c55e" : "#38bdf8",
              marginBottom:3
            }}>
              {simState === "intercepted" ? "FINSHIELD-AI PRE-SETTLEMENT INTERCEPTION TRIGGERED" : simState === "approved" ? "SETTLEMENT APPROVED" : "GATEWAY SCREENING IN PROGRESS"}
            </div>
            <div style={{fontSize:12,color:"var(--text)",fontFamily:"'JetBrains Mono',monospace",lineHeight:1.4}}>
              {log}
            </div>
            {simState === "intercepted" && !isTargetFrozen && (
              <button
                className="btn btn-danger"
                style={{fontSize:11,marginTop:8,padding:"4px 10px"}}
                onClick={() => toggleFreeze(targetAccount)}
              >
                ❄️ Click to Freeze {targetAccount} Instantly
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DashboardTab({ theme, analysisResult, setTab, onLoadSample, onReset }) {
  const ac = theme==="dark"?"#00ff88":"#059669";
  const gc = theme==="dark"?"#1e3a5f":"#cbd5e1";
  const s  = analysisResult?.summary;
  const chartData = analysisResult?.accounts?.slice(0,10).map(a=>({name:a.id.slice(-4),risk:a.riskScore,volume:Math.round(a.sent/1000)})) || [
    {name:"Mon",risk:42,volume:120},{name:"Tue",risk:55,volume:180},{name:"Wed",risk:38,volume:90},
    {name:"Thu",risk:71,volume:220},{name:"Fri",risk:89,volume:340},{name:"Sat",risk:91,volume:410},{name:"Sun",risk:76,volume:280}
  ];

  return (
    <div className="anim-slideup">
      <TopBar title="Risk Fusion Overview" subtitle="FinShield-AI Cyber-Financial Crime Intelligence Platform"
        extra={
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            {analysisResult?.isSample && <Badge type="purple">🧪 Synthetic Demo Data</Badge>}
            {analysisResult && onReset && (
              <button className="btn btn-ghost" style={{fontSize:12,color:"var(--text2)"}} onClick={onReset}>
                <Ic.Trash/> Clear Data
              </button>
            )}
            <button className="btn btn-primary" onClick={()=>setTab("import")}><Ic.Upload/> Import Data</button>
          </div>
        }
      />
      <LiveTicker analysisResult={analysisResult}/>
      <div style={{padding:22,display:"flex",flexDirection:"column",gap:16}}>

        {/* KPIs */}
        <div className="grid-4">
          {[
            {val:s?`${s.critical+s.high}`:"—",       label:"High-Risk Accounts", icon:"🚨", color:"#ef4444",  sub:s?`${s.critical} critical`:"No data loaded"},
            {val:s?s.muleCount:"—",                    label:"Mule Accounts",      icon:"👤", color:"#8b5cf6",  sub:s?"Confirmed pattern":"No data loaded"},
            {val:s?fmtAmt(s.totalVolume):"—",          label:"Total Volume",       icon:"💰", color:"#059669",  sub:s?"Under analysis":"No data loaded"},
            {val:s?`${s.avgRisk}%`:"—",                label:"Avg Risk Score",     icon:"🕸️", color:"#f59e0b",  sub:s?`${s.total} accounts`:"No data loaded"},
          ].map((k,i)=>(
            <div key={i} className="card" style={{borderLeft:`3px solid ${k.color}`}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
                <div style={{width:34,height:34,borderRadius:9,background:k.color+"20",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16}}>{k.icon}</div>
                <Badge type={i<2?"red":i===2?"green":"yellow"} style={{fontSize:10}}>{k.sub}</Badge>
              </div>
              <div style={{fontSize:24,fontWeight:700,color:k.color,fontFamily:"'JetBrains Mono',monospace",marginTop:10}}>{k.val}</div>
              <div style={{fontSize:12,color:"var(--text2)",marginTop:3}}>{k.label}</div>
            </div>
          ))}
        </div>

        {/* Charts */}
        <div className="grid-2">
          <div className="card">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:14}}>
              <div><div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Risk Score Distribution</div><div style={{fontSize:12,color:"var(--text2)"}}>Account risk levels</div></div>
              <Badge type={analysisResult?.summary?.critical>0?"red":analysisResult?.summary?.high>0?"yellow":"blue"}>{analysisResult?.summary?.critical>0?"ESCALATING":analysisResult?.summary?.high>0?"HIGH RISK":"MONITORING"}</Badge>
            </div>
            <ResponsiveContainer width="100%" height={190}>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="rg1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor={ac} stopOpacity={0.3}/>
                    <stop offset="95%" stopColor={ac} stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gc}/>
                <XAxis dataKey="name" tick={{fill:"var(--text3)",fontSize:10}} axisLine={false} tickLine={false}/>
                <YAxis tick={{fill:"var(--text3)",fontSize:10}} axisLine={false} tickLine={false}/>
                <Tooltip contentStyle={{background:"var(--surface)",border:"1px solid var(--border)",borderRadius:8,color:"var(--text)",fontSize:12}}/>
                <Area type="monotone" dataKey="risk" stroke={ac} fill="url(#rg1)" strokeWidth={2}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="card">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:14}}>
              <div><div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Transaction Volume</div><div style={{fontSize:12,color:"var(--text2)"}}>By account (₹K)</div></div>
              <Badge type="yellow">{s?s.total+" ACCOUNTS":"DEMO"}</Badge>
            </div>
            <ResponsiveContainer width="100%" height={190}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gc}/>
                <XAxis dataKey="name" tick={{fill:"var(--text3)",fontSize:10}} axisLine={false} tickLine={false}/>
                <YAxis tick={{fill:"var(--text3)",fontSize:10}} axisLine={false} tickLine={false}/>
                <Tooltip contentStyle={{background:"var(--surface)",border:"1px solid var(--border)",borderRadius:8,color:"var(--text)",fontSize:12}}/>
                <Bar dataKey="volume" fill={ac} radius={[4,4,0,0]} opacity={0.85}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Razorpay Cyber Interception Card */}
        <RazorpayInterceptCard analysisResult={analysisResult} setTab={setTab}/>

        {/* Top risky accounts preview */}
        {analysisResult?.risky?.length > 0 ? (
          <div className="card">
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
              <div><div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Top Risk Accounts</div><div style={{fontSize:12,color:"var(--text2)"}}>Highest risk from imported data</div></div>
              <button className="btn btn-ghost" style={{fontSize:12}} onClick={()=>setTab("risk")}><Ic.Eye/> View Full Report</button>
            </div>
            <table style={{tableLayout:"fixed",width:"100%"}}>
              <colgroup>
                <col style={{width:"92px"}}/><col style={{width:"120px"}}/><col style={{width:"100px"}}/><col style={{width:"72px"}}/><col style={{width:"100px"}}/><col style={{width:"80px"}}/>
              </colgroup>
              <thead><tr><th>Account</th><th>Name</th><th>Risk Score</th><th>Level</th><th>Top Flag</th><th>Vol Sent</th></tr></thead>
              <tbody>
                {analysisResult.risky.slice(0,6).map(a=>(
                  <tr key={a.id}>
                    <td className="mono" style={{fontSize:11,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{a.id}</td>
                    <td style={{fontSize:12,fontWeight:500,color:"var(--text)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.name}</td>
                    <td>
                      <div style={{display:"flex",alignItems:"center",gap:6}}>
                        <div className="risk-bar-wrap" style={{width:44,flexShrink:0}}>
                          <div className="risk-bar-fill" style={{width:`${a.riskScore}%`,background:NODE_COLORS[a.riskLevel]}}/>
                        </div>
                        <span className="mono" style={{fontSize:11,fontWeight:700,color:NODE_COLORS[a.riskLevel]}}>{a.riskScore}%</span>
                      </div>
                    </td>
                    <td style={{whiteSpace:"nowrap"}}><Badge type={riskBadgeType(a.riskLevel)}>{riskBadgeLabel(a.riskLevel)}</Badge></td>
                    <td style={{whiteSpace:"nowrap"}}>{a.flags[0]?<Badge type="purple" style={{fontSize:9}}>{a.flags[0]}</Badge>:"—"}</td>
                    <td className="mono" style={{fontSize:11,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{fmtAmt(a.sent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card" style={{textAlign:"center",padding:"36px 20px",borderStyle:"dashed"}}>
            <div style={{fontSize:32,marginBottom:12}}>📊</div>
            <div style={{fontSize:15,fontWeight:700,color:"var(--text)",marginBottom:6}}>No Data Imported Yet</div>
            <div style={{fontSize:13,color:"var(--text2)",marginBottom:16}}>Import a transaction spreadsheet or load synthetic demo data to begin AML risk analysis</div>
            <div style={{display:"flex",justifyContent:"center",gap:12,flexWrap:"wrap"}}>
              <button className="btn btn-primary" onClick={()=>setTab("import")}><Ic.Upload/> Import Spreadsheet</button>
              {onLoadSample && (
                <button className="btn btn-ghost" onClick={onLoadSample}><Ic.Table/> Quick Load Sample Data</button>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

// ─── IMPORT TAB ────────────────────────────────────────────────────────────────
function ImportTab({ onDataLoaded, analysisResult, onReset }) {
  const [drag,        setDrag]        = useState(false);
  const [status,      setStatus]      = useState("idle"); // idle | parsing | done | error
  const [error,       setError]       = useState("");
  const [preview,     setPreview]     = useState(null);
  const [rows,        setRows]        = useState(null);
  const [isSample,    setIsSample]    = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress,    setProgress]    = useState(null);
  const fileRef = useRef(null);

  const handleFile = async (file) => {
    if (!file || isAnalyzing) return;
    setStatus("parsing"); setError(""); setPreview(null); setRows(null); setIsSample(false);
    setProgress({ stage: "Reading file…", percent: 0 });
    try {
      const data = await parseFile(file, setProgress);
      setRows(data);
      setPreview(data.slice(0,8));
      setStatus("done");
      setProgress(null);
    } catch(e) {
      setError(e.message);
      setStatus("error");
      setProgress(null);
    }
  };

  const runAnalysis = async () => {
    if (!rows || isAnalyzing) return;
    setIsAnalyzing(true);
    setProgress({ stage: "Preparing analysis…", percent: 5 });
    try {
      await onDataLoaded(rows, { isSample }, setProgress);
    } catch (e) {
      setError(e.message);
      setStatus("error");
    } finally {
      setIsAnalyzing(false);
      setProgress(null);
    }
  };

  const loadSample = () => {
    if (isAnalyzing || status === "parsing") return;
    setIsSample(true);
    setRows(SAMPLE_DATA);
    setPreview(SAMPLE_DATA.slice(0,8));
    setStatus("done");
    setError("");
  };

  const handleReset = () => {
    setRows(null);
    setPreview(null);
    setStatus("idle");
    setError("");
    setIsSample(false);
    setProgress(null);
    if (fileRef.current) fileRef.current.value = "";
    onReset?.();
  };

  return (
    <div className="anim-slideup">
      <TopBar title="Import & Analyze" subtitle="Upload transaction-level spreadsheet data for AML analysis"/>
      <LiveTicker analysisResult={analysisResult}/>
      <div style={{padding:22,display:"flex",flexDirection:"column",gap:16}}>

        {/* Format guide */}
        <div className="card" style={{background:"linear-gradient(135deg,var(--glow2),transparent 60%)",borderColor:"var(--accent)"+"33"}}>
          <div style={{display:"flex",alignItems:"flex-start",gap:20}}>
            <div style={{fontSize:28,flexShrink:0}}>📋</div>
            <div style={{flex:1}}>
              <div style={{fontSize:14,fontWeight:700,color:"var(--text)",marginBottom:6}}>Expected Spreadsheet Format</div>
              <div style={{fontSize:13,color:"var(--text2)",marginBottom:12}}>Your file should contain these columns (CSV, XLSX, or XLS). Extra columns are ignored.</div>
              <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
                {["Account_Name","From_Account","To_Account","Amount","Time_of_Activity","Location"].map(col=>(
                  <code key={col} style={{padding:"4px 10px",borderRadius:6,background:"var(--bg2)",border:"1px solid var(--border)",fontSize:12,fontFamily:"'JetBrains Mono',monospace",color:"var(--accent)"}}>{col}</code>
                ))}
              </div>
            </div>
            <button className="btn btn-ghost" style={{flexShrink:0}} onClick={loadSample} disabled={isAnalyzing}>
              <Ic.Table/> Load Sample Data
            </button>
          </div>
        </div>

        {/* Drop zone */}
        <div
          className={`drop-zone${drag?" drag-over":""}`}
          onDragOver={e=>{e.preventDefault();setDrag(true)}}
          onDragLeave={()=>setDrag(false)}
          onDrop={e=>{e.preventDefault();setDrag(false);handleFile(e.dataTransfer.files[0])}}
          onClick={()=>fileRef.current?.click()}
        >
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.txt" style={{display:"none"}} onChange={e=>handleFile(e.target.files[0])}/>
          {status==="parsing" || isAnalyzing ? (
            <div style={{padding:"10px 0"}}>
              <div style={{width:44,height:44,border:"3px solid var(--border)",borderTopColor:"var(--accent)",borderRadius:"50%",animation:"spin 0.7s linear infinite",margin:"0 auto 16px"}}/>
              <div style={{fontSize:15,fontWeight:700,color:"var(--text)",marginBottom:6}}>
                {progress?.stage || (status==="parsing" ? "Parsing spreadsheet data…" : "Running forensic risk analysis…")}
              </div>
              <div style={{maxWidth:360,margin:"12px auto 0",height:6,background:"var(--border)",borderRadius:3,overflow:"hidden"}}>
                <div style={{height:"100%",width:`${progress?.percent ?? 30}%`,background:"var(--accent)",transition:"width 0.2s ease"}}/>
              </div>
              {progress?.percent !== undefined && (
                <div style={{fontSize:11,color:"var(--text3)",marginTop:6,fontFamily:"'JetBrains Mono',monospace"}}>
                  {progress.percent}% complete
                </div>
              )}
            </div>
          ) : status==="done" ? (
            <div>
              <div style={{fontSize:32,marginBottom:8}}>✅</div>
              <div style={{fontSize:14,fontWeight:600,color:"var(--text)"}}>
                {isSample ? "Synthetic Sample Loaded" : "File Loaded"} — {rows?.length?.toLocaleString()} rows
              </div>
              <div style={{fontSize:12,color:"var(--text2)",marginTop:4}}>Click to replace file</div>
            </div>
          ) : status==="error" ? (
            <div>
              <div style={{fontSize:32,marginBottom:8}}>❌</div>
              <div style={{fontSize:14,fontWeight:600,color:"var(--danger)"}}>Error: {error}</div>
              <div style={{fontSize:12,color:"var(--text2)",marginTop:4}}>Click to try again</div>
            </div>
          ) : (
            <div>
              <div style={{fontSize:42,marginBottom:12}}>📂</div>
              <div style={{fontSize:15,fontWeight:700,color:"var(--text)",marginBottom:6}}>Drop your spreadsheet here</div>
              <div style={{fontSize:13,color:"var(--text2)",marginBottom:12}}>or click to browse · CSV, XLSX, XLS supported</div>
              <div className="btn btn-ghost" style={{display:"inline-flex",pointerEvents:"none"}}><Ic.Upload/> Choose File</div>
            </div>
          )}
        </div>

        {/* Preview table */}
        {preview && (
          <div className="card">
            {isSample ? (
              <div style={{padding:"10px 14px",borderRadius:8,background:"rgba(139,92,246,0.1)",border:"1px solid rgba(139,92,246,0.3)",marginBottom:14,display:"flex",alignItems:"flex-start",gap:10,fontSize:12}}>
                <span style={{fontSize:16,lineHeight:1}}>🧪</span>
                <div style={{flex:1,color:"var(--text2)"}}>
                  <strong style={{color:"var(--text)"}}>Synthetic Demonstration Dataset (17 Transactions)</strong> — Curated synthetic financial patterns for system walkthrough. Accounts and narrations represent simulated data, not real customer records or legal findings.
                </div>
                <Badge type="purple">Synthetic Demo</Badge>
              </div>
            ) : (
              <div style={{padding:"10px 14px",borderRadius:8,background:"rgba(59,130,246,0.08)",border:"1px solid rgba(59,130,246,0.25)",marginBottom:14,display:"flex",alignItems:"flex-start",gap:10,fontSize:12}}>
                <span style={{fontSize:16,lineHeight:1}}>📁</span>
                <div style={{flex:1,color:"var(--text2)"}}>
                  <strong style={{color:"var(--text)"}}>Uploaded Transaction Dataset ({rows?.length?.toLocaleString()} rows)</strong> — Parsed and normalized for deterministic AML scoring.
                </div>
                <Badge type="blue">User Upload</Badge>
              </div>
            )}
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14,flexWrap:"wrap",gap:8}}>
              <div>
                <div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Data Preview</div>
                <div style={{fontSize:12,color:"var(--text2)"}}>First 8 rows · {rows?.length?.toLocaleString()} total</div>
              </div>
              <div style={{display:"flex",gap:8,alignItems:"center"}}>
                <button className="btn btn-ghost" style={{fontSize:12,color:"var(--danger)"}} onClick={handleReset} disabled={isAnalyzing}>
                  <Ic.Trash/> Clear
                </button>
                <button className="btn btn-ghost" style={{fontSize:12}} onClick={loadSample} disabled={isAnalyzing}>
                  <Ic.Refresh/> Reload Sample
                </button>
                <button className="btn btn-primary" style={{fontSize:13}} onClick={runAnalysis} disabled={isAnalyzing}>
                  <Ic.Scan/> {isAnalyzing ? (progress?.stage ? `${progress.stage} (${progress.percent}%)` : "Analyzing…") : "Run AML Analysis"}
                </button>
              </div>
            </div>
            <div style={{overflowX:"auto"}}>
              <table>
                <thead>
                  <tr>{["Account_Name","From_Account","To_Account","Amount","Time_of_Activity","Location"].map(h=><th key={h}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {preview.map((row,i)=>(
                    <tr key={i}>
                      <td style={{fontWeight:500,color:"var(--text)",fontSize:12}}>{row.Account_Name||"—"}</td>
                      <td className="mono" style={{fontSize:11,color:"#60a5fa"}}>{row.From_Account||"—"}</td>
                      <td className="mono" style={{fontSize:11,color:String(row.To_Account||"").startsWith("CRYPTO")?"var(--warn)":"var(--text2)"}}>{row.To_Account||"—"}</td>
                      <td style={{fontWeight:600,color:"var(--text)"}}>{typeof row.Amount==="number"?fmtAmt(row.Amount):row.Amount||"—"}</td>
                      <td style={{fontSize:11,color:"var(--text2)"}}>{row.Time_of_Activity||"—"}</td>
                      <td>
                        {row.Location && <span style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:11}}>
                          {(row.Location==="Unknown"||row.Location==="Moscow"||row.Location==="Dubai")&&<span>⚠️</span>}
                          {row.Location}
                        </span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Already analyzed status */}
        {analysisResult && (
          <div className="card" style={{background:"linear-gradient(135deg,rgba(16,185,129,0.06),transparent)",borderColor:"rgba(16,185,129,0.2)"}}>
            <div style={{display:"flex",alignItems:"center",gap:14,flexWrap:"wrap"}}>
              <div style={{width:40,height:40,borderRadius:"50%",background:"rgba(16,185,129,0.15)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0}}>✅</div>
              <div style={{flex:1,minWidth:200}}>
                <div style={{fontSize:14,fontWeight:700,color:"var(--text)",display:"flex",alignItems:"center",gap:8}}>
                  Analysis Complete
                  {analysisResult.isSample && <Badge type="purple" style={{fontSize:10}}>Synthetic Demo</Badge>}
                </div>
                <div style={{fontSize:12,color:"var(--text2)"}}>
                  {analysisResult.summary.total} accounts analysed · {analysisResult.summary.critical+analysisResult.summary.high} high-risk · {analysisResult.summary.muleCount} potential mule accounts
                </div>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:8}}>
                <Badge type="green">Last Run: {new Date().toLocaleTimeString()}</Badge>
                {onReset && (
                  <button className="btn btn-ghost" style={{fontSize:12,color:"var(--danger)"}} onClick={handleReset}>
                    <Ic.Trash/> Reset Data
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

// ─── RECOMMENDED ACTIONS ───────────────────────────────────────────────────────
function FullWidthRecommendedActions({ account }) {
  const [done, setDone] = useState({});
  const [expanded, setExpanded] = useState(true);
  if (!account) return null;

  const { riskLevel, isMule, riskScore, flags=[], cryptoExits, nightRatio } = account;
  const actions = [];

  if (isMule) {
    actions.push({ id:"freeze",  priority:"critical", icon:"🔒", title:"Freeze Account Immediately",           desc:"Suspend all debit transactions pending investigation. Apply Section 35(7) PMLA.",                                          tag:"Mandatory",       tagColor:"#ef4444" });
    actions.push({ id:"sar",     priority:"critical", icon:"📋", title:"File Suspicious Activity Report (SAR)", desc:"Submit SAR to FIU-IND within 7 days. Reference relay pattern & fan-out behavior.",                                       tag:"Regulatory",      tagColor:"#ef4444" });
    actions.push({ id:"network", priority:"high",     icon:"🔗", title:"Map Full Beneficiary Network",          desc:"Trace all downstream accounts linked via fan-out. Identify secondary mule layer.",                                        tag:"Investigation",   tagColor:"#f97316" });
    actions.push({ id:"delete",  priority:"high",     icon:"🗑️", title:"Initiate Account Closure Process",     desc:"Serve notice to account holder. Preserve all records for 5 years per PMLA Schedule.",                                    tag:"Action Required", tagColor:"#f97316" });
    actions.push({ id:"kyc_m",   priority:"high",     icon:"🪪", title:"Enhanced KYC Re-verification",         desc:"Re-verify identity documents, source of funds, and full beneficial ownership chain.",                                     tag:"Compliance",      tagColor:"#f97316" });
    actions.push({ id:"block",   priority:"critical", icon:"⛔", title:"Block Linked Counterparty Accounts",   desc:"Identify and restrict accounts that sent or received funds from this mule. Prevent layering.",                             tag:"Network Block",   tagColor:"#ef4444" });
  } else if (riskLevel === "critical") {
    actions.push({ id:"escalate",    priority:"critical", icon:"⚡", title:"Escalate to Compliance Officer",   desc:`Risk score ${riskScore}% exceeds threshold. Requires expedited compliance review.`,                                        tag:"Urgent",          tagColor:"#ef4444" });
    actions.push({ id:"freeze_crit", priority:"critical", icon:"🔒", title:"Place Transaction Hold",           desc:"Block all outgoing transactions above ₹10,000 pending compliance review.",                                               tag:"Mandatory",       tagColor:"#ef4444" });
    actions.push({ id:"kyc",         priority:"high",     icon:"🪪", title:"Trigger Enhanced KYC Review",      desc:"Re-verify identity documents, source of funds, and beneficial ownership.",                                               tag:"Compliance",      tagColor:"#f97316" });
    actions.push({ id:"sar_c",       priority:"high",     icon:"📋", title:"Prepare SAR Documentation",        desc:"Begin SAR draft. Gather all transaction evidence before the 7-day FIU-IND submission window.",                            tag:"Regulatory",      tagColor:"#f97316" });
  } else if (riskLevel === "high") {
    actions.push({ id:"monitor",   priority:"high",   icon:"👁️", title:"Enable Enhanced Monitoring",          desc:"Flag account for enhanced transaction monitoring alerts. Set daily limit trigger at ₹50,000.",                           tag:"Recommended",     tagColor:"#f97316" });
    actions.push({ id:"kyc_high",  priority:"high",   icon:"🪪", title:"Request Updated KYC Documents",       desc:"Verify address proof, income source, and re-confirm beneficial owner details.",                                          tag:"Compliance",      tagColor:"#f97316" });
    actions.push({ id:"watchlist", priority:"medium", icon:"📌", title:"Add to Watch List",                   desc:"Log account in internal watchlist. Schedule 30-day review cycle.",                                                       tag:"Suggested",       tagColor:"#f59e0b" });
  } else if (riskLevel === "medium") {
    actions.push({ id:"watchlist_m", priority:"medium", icon:"📌", title:"Add to Watchlist",                  desc:"Track transaction patterns over next 30 days. Reassess risk score monthly.",                                             tag:"Suggested",       tagColor:"#f59e0b" });
    actions.push({ id:"review_m",    priority:"medium", icon:"🔍", title:"Schedule Periodic Review",          desc:"Set reminder for 30-day manual review. Assess whether risk has escalated.",                                             tag:"Routine",         tagColor:"#f59e0b" });
  }

  if (cryptoExits > 0)           actions.push({ id:"crypto", priority:"high",   icon:"🪙", title:"Investigate Crypto Exit Points",  desc:`${cryptoExits} crypto conversion${cryptoExits>1?"s":""} detected. Identify wallet addresses and exchange accounts.`, tag:"Crypto Alert",  tagColor:"#8b5cf6" });
  if ((nightRatio||0) > 50)      actions.push({ id:"night",  priority:"medium", icon:"🌙", title:"Review Night-Hour Activity",      desc:`${nightRatio}% of transactions occur between 11PM–5AM. Verify account holder awareness.`,                           tag:"Behavioral",    tagColor:"#f59e0b" });
  if (flags.includes("Geo Anomaly")) actions.push({ id:"geo", priority:"medium", icon:"📍", title:"Verify Multi-City Access",       desc:"Account accessed from multiple cities. Confirm with account holder and flag if unauthorized.",                        tag:"Geo Alert",     tagColor:"#f59e0b" });
  if (flags.includes("Structuring")) actions.push({ id:"str", priority:"high",   icon:"📉", title:"Report Structuring Pattern",     desc:"Transactions structured to stay below ₹1,00,000 threshold. Notify compliance team immediately.",                       tag:"Structuring",   tagColor:"#f97316" });

  if (actions.length === 0) return null;

  const priorOrder = { critical:0, high:1, medium:2, low:3 };
  const sorted = [...actions].sort((a,b) => priorOrder[a.priority]-priorOrder[b.priority]);
  const pendingCount = sorted.filter(a => !done[a.id]).length;
  const doneCount    = sorted.filter(a =>  done[a.id]).length;

  return (
    <div className="card" style={{padding:0}}>
      {/* Header */}
      <div
        style={{padding:"14px 18px",borderBottom:expanded?"1px solid var(--border)":"none",display:"flex",alignItems:"center",justifyContent:"space-between",cursor:"pointer"}}
        onClick={()=>setExpanded(e=>!e)}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>⚡ Recommended Actions</div>
          <div style={{fontSize:12,color:"var(--text2)"}}>for {account.id} · {account.name}</div>
          {pendingCount > 0 && (
            <span style={{padding:"2px 9px",borderRadius:10,fontSize:11,fontWeight:700,background:"rgba(239,68,68,0.15)",color:"#ef4444",border:"1px solid rgba(239,68,68,0.3)"}}>
              {pendingCount} pending
            </span>
          )}
          {doneCount > 0 && (
            <span style={{padding:"2px 9px",borderRadius:10,fontSize:11,fontWeight:700,background:"rgba(34,197,94,0.12)",color:"#22c55e",border:"1px solid rgba(34,197,94,0.25)"}}>
              {doneCount} done
            </span>
          )}
        </div>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          {pendingCount===0 && sorted.length>0 && <span style={{fontSize:11,color:"#22c55e",fontWeight:600}}>✅ All completed</span>}
          <span style={{fontSize:13,color:"var(--text3)",userSelect:"none"}}>{expanded?"▾":"▸"}</span>
        </div>
      </div>

      {expanded && (
        <div style={{padding:"14px 16px"}}>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:10}}>
            {sorted.map((action,i) => (
              <div key={action.id}
                style={{
                  borderRadius:12,
                  border:`1px solid ${done[action.id]?"var(--border)":action.tagColor+"45"}`,
                  background: done[action.id] ? "rgba(255,255,255,0.02)" : action.tagColor+"0c",
                  padding:"14px 15px",
                  transition:"all 0.2s",
                  opacity: done[action.id] ? 0.55 : 1,
                  position:"relative",
                  overflow:"hidden",
                }}>
                {/* Priority stripe on left edge */}
                {!done[action.id] && (
                  <div style={{position:"absolute",left:0,top:0,bottom:0,width:3,background:action.tagColor,borderRadius:"12px 0 0 12px"}}/>
                )}
                <div style={{display:"flex",alignItems:"flex-start",gap:12}}>
                  {/* Icon */}
                  <div style={{
                    width:38,height:38,borderRadius:10,flexShrink:0,
                    background:done[action.id]?"var(--bg2)":action.tagColor+"18",
                    border:`1px solid ${done[action.id]?"var(--border)":action.tagColor+"35"}`,
                    display:"flex",alignItems:"center",justifyContent:"center",
                    fontSize:18, filter:done[action.id]?"grayscale(1)":"none",
                  }}>
                    {action.icon}
                  </div>
                  {/* Content */}
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap",marginBottom:5}}>
                      <span style={{fontSize:13,fontWeight:700,color:done[action.id]?"var(--text3)":"var(--text)",textDecoration:done[action.id]?"line-through":"none",lineHeight:1.3}}>
                        {action.title}
                      </span>
                      <span style={{
                        fontSize:9,padding:"2px 7px",borderRadius:8,fontWeight:700,flexShrink:0,
                        background:done[action.id]?"var(--bg2)":action.tagColor+"22",
                        color:done[action.id]?"var(--text3)":action.tagColor,
                        border:`1px solid ${done[action.id]?"var(--border)":action.tagColor+"40"}`,
                      }}>
                        {done[action.id]?"✓ Done":action.tag}
                      </span>
                    </div>
                    <div style={{fontSize:11,color:"var(--text3)",lineHeight:1.6}}>{action.desc}</div>
                  </div>
                  {/* Checkbox */}
                  <button
                    onClick={e=>{e.stopPropagation();setDone(d=>({...d,[action.id]:!d[action.id]}));}}
                    title={done[action.id]?"Mark as pending":"Mark as done"}
                    style={{
                      flexShrink:0,width:26,height:26,borderRadius:8,marginTop:1,
                      border:`2px solid ${done[action.id]?"#22c55e":action.tagColor+"70"}`,
                      background:done[action.id]?"rgba(34,197,94,0.15)":"transparent",
                      cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",
                      fontSize:13,color:done[action.id]?"#22c55e":"transparent",
                      transition:"all 0.15s",
                    }}>
                    ✓
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function RecommendedActions({ account }) {
  const [done, setDone] = useState({});
  const [expanded, setExpanded] = useState(true);
  if (!account) return null;

  const { riskLevel, isMule, riskScore, flags=[], cryptoExits, nightRatio } = account;

  // Build contextual actions based on account state
  const actions = [];

  if (isMule) {
    actions.push({
      id:"freeze",  priority:"critical", icon:"🔒",
      title:"Freeze Account Immediately",
      desc:"Suspend all debit transactions pending investigation. Apply Section 35(7) PMLA.",
      tag:"Mandatory", tagColor:"#ef4444",
    });
    actions.push({
      id:"sar", priority:"critical", icon:"📋",
      title:"File Suspicious Activity Report (SAR)",
      desc:"Submit SAR to FIU-IND within 7 days. Reference relay pattern & fan-out behavior.",
      tag:"Regulatory", tagColor:"#ef4444",
    });
    actions.push({
      id:"network", priority:"high", icon:"🔗",
      title:"Map Full Beneficiary Network",
      desc:"Trace all downstream accounts linked via fan-out. Identify secondary mule layer.",
      tag:"Investigation", tagColor:"#f97316",
    });
    actions.push({
      id:"delete", priority:"high", icon:"🗑️",
      title:"Initiate Account Closure Process",
      desc:"Serve notice to account holder. Preserve records for 5 years per PMLA Schedule.",
      tag:"Action Required", tagColor:"#f97316",
    });
  } else if (riskLevel === "critical") {
    actions.push({
      id:"escalate", priority:"critical", icon:"⚡",
      title:"Escalate to Compliance Officer",
      desc:`Risk score ${riskScore}% exceeds critical threshold. Requires expedited compliance review.`,
      tag:"Urgent", tagColor:"#ef4444",
    });
    actions.push({
      id:"freeze_crit", priority:"critical", icon:"🔒",
      title:"Place Transaction Hold",
      desc:"Block all outgoing transactions above ₹10,000 pending compliance review.",
      tag:"Mandatory", tagColor:"#ef4444",
    });
    actions.push({
      id:"kyc", priority:"high", icon:"🪪",
      title:"Trigger Enhanced KYC Review",
      desc:"Re-verify identity documents, source of funds, and beneficial ownership.",
      tag:"Compliance", tagColor:"#f97316",
    });
  } else if (riskLevel === "high") {
    actions.push({
      id:"monitor", priority:"high", icon:"👁️",
      title:"Enable Enhanced Monitoring",
      desc:"Flag account for enhanced transaction monitoring alerts. Set daily limit trigger at ₹50,000.",
      tag:"Recommended", tagColor:"#f97316",
    });
    actions.push({
      id:"kyc_high", priority:"high", icon:"🪪",
      title:"Request Updated KYC Documents",
      desc:"Verify address proof, income source, and re-confirm beneficial owner details.",
      tag:"Compliance", tagColor:"#f97316",
    });
  } else if (riskLevel === "medium") {
    actions.push({
      id:"watchlist", priority:"medium", icon:"📌",
      title:"Add to Watchlist",
      desc:"Track transaction patterns over next 30 days. Reassess risk score monthly.",
      tag:"Suggested", tagColor:"#f59e0b",
    });
  }

  if (cryptoExits > 0) {
    actions.push({
      id:"crypto", priority:"high", icon:"🪙",
      title:"Investigate Crypto Exit Points",
      desc:`${cryptoExits} crypto conversion${cryptoExits>1?"s":""} detected. Identify wallet addresses and exchange accounts.`,
      tag:"Crypto Alert", tagColor:"#8b5cf6",
    });
  }
  if ((nightRatio||0) > 50) {
    actions.push({
      id:"night", priority:"medium", icon:"🌙",
      title:"Review Night-Hour Activity",
      desc:`${nightRatio}% of transactions occur between 11PM–5AM. Verify account holder awareness.`,
      tag:"Behavioral", tagColor:"#f59e0b",
    });
  }
  if (flags.includes("Multi-Location")) {
    actions.push({
      id:"geo", priority:"medium", icon:"📍",
      title:"Verify Multi-City Access",
      desc:"Account accessed from multiple cities simultaneously. Confirm with account holder.",
      tag:"Geo Alert", tagColor:"#f59e0b",
    });
  }

  if (actions.length === 0) return null;

  const priorOrder = { critical:0, high:1, medium:2, low:3 };
  const sorted = [...actions].sort((a,b) => priorOrder[a.priority]-priorOrder[b.priority]);
  const pendingCount = sorted.filter(a => !done[a.id]).length;

  return (
    <>
      <Divider my={12}/>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10,cursor:"pointer"}} onClick={()=>setExpanded(e=>!e)}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <SectionLabel style={{margin:0}}>Recommended Actions</SectionLabel>
          {pendingCount > 0 && (
            <span style={{padding:"1px 7px",borderRadius:10,fontSize:10,fontWeight:700,background:"rgba(239,68,68,0.15)",color:"#ef4444",border:"1px solid rgba(239,68,68,0.25)"}}>
              {pendingCount} pending
            </span>
          )}
        </div>
        <span style={{fontSize:11,color:"var(--text3)",userSelect:"none"}}>{expanded?"▾":"▸"}</span>
      </div>

      {expanded && (
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {sorted.map(action => (
            <div key={action.id}
              style={{
                borderRadius:10, border:`1px solid ${done[action.id]?"var(--border)":action.tagColor+"40"}`,
                background: done[action.id] ? "transparent" : action.tagColor+"08",
                padding:"10px 12px", transition:"all 0.2s",
                opacity: done[action.id] ? 0.5 : 1,
              }}>
              <div style={{display:"flex",alignItems:"flex-start",gap:10}}>
                <div style={{fontSize:16,flexShrink:0,marginTop:1,filter:done[action.id]?"grayscale(1)":"none"}}>{action.icon}</div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap",marginBottom:4}}>
                    <span style={{fontSize:12,fontWeight:700,color:done[action.id]?"var(--text3)":"var(--text)",textDecoration:done[action.id]?"line-through":"none"}}>{action.title}</span>
                    <span style={{fontSize:9,padding:"1px 6px",borderRadius:8,fontWeight:700,
                      background:done[action.id]?"var(--bg2)":action.tagColor+"22",
                      color:done[action.id]?"var(--text3)":action.tagColor,
                      border:`1px solid ${done[action.id]?"var(--border)":action.tagColor+"40"}`
                    }}>{done[action.id]?"✓ Done":action.tag}</span>
                  </div>
                  <div style={{fontSize:11,color:"var(--text3)",lineHeight:1.5}}>{action.desc}</div>
                </div>
                <button
                  onClick={()=>setDone(d=>({...d,[action.id]:!d[action.id]}))}
                  style={{
                    flexShrink:0, width:22, height:22, borderRadius:6,
                    border:`1.5px solid ${done[action.id]?"var(--accent)":action.tagColor+"60"}`,
                    background: done[action.id] ? "var(--accent)" : "transparent",
                    cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center",
                    fontSize:11, color: done[action.id] ? "#000" : "transparent",
                    transition:"all 0.15s",
                  }}
                  title={done[action.id]?"Mark as pending":"Mark as done"}>
                  ✓
                </button>
              </div>
            </div>
          ))}

          {pendingCount === 0 && sorted.length > 0 && (
            <div style={{textAlign:"center",padding:"10px",fontSize:11,color:"var(--accent)",fontWeight:600}}>
              ✅ All actions completed
            </div>
          )}
        </div>
      )}
    </>
  );
}

// ─── RISK ANALYSIS TAB ─────────────────────────────────────────────────────────
function RiskAnalysisTab({ analysisResult, setTab }) {
  const { frozenAccounts, toggleFreeze } = useApp();
  const [filter, setFilter]  = useState("all");
  const [sortBy, setSortBy]  = useState("riskScore");
  const [search, setSearch]  = useState("");
  const [detail, setDetail]  = useState(null);
  const [page, setPage]      = useState(1);
  const [saveStatus, setSaveStatus] = useState("");
  const [isSaving,   setIsSaving]   = useState(false);
  const PAGE_SIZE = 50;

  useEffect(() => {
    setPage(1);
  }, [filter, sortBy, search]);

  if (!analysisResult) {
    return (
      <div className="anim-slideup">
        <TopBar title="Risk Analysis" subtitle="Import transaction data to run analysis"/>
        <LiveTicker analysisResult={analysisResult}/>
        <div style={{padding:22,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:400,gap:16}}>
          <div style={{fontSize:48}}>🔍</div>
          <div style={{fontSize:16,fontWeight:700,color:"var(--text)"}}>No analysis data yet</div>
          <div style={{fontSize:13,color:"var(--text2)"}}>Import a spreadsheet first to see risk results</div>
          <button className="btn btn-primary" onClick={()=>setTab("import")}><Ic.Upload/> Import Data</button>
        </div>
      </div>
    );
  }

  const { accounts, risky, mules, summary } = analysisResult;

  const filtered = useMemo(() => {
    let list = accounts;
    if (filter !== "all") {
      if (filter === "mule") list = list.filter(a => a.isMule);
      else                   list = list.filter(a => a.riskLevel === filter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(a => a.id.toLowerCase().includes(q) || (a.name && a.name.toLowerCase().includes(q)));
    }
    if (sortBy === "riskScore" && filter === "all" && !search.trim()) {
      return list;
    }
    const sorted = [...list];
    sorted.sort((a,b) => (b[sortBy] ?? 0) - (a[sortBy] ?? 0));
    return sorted;
  }, [accounts, filter, sortBy, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedAccounts = useMemo(() => {
    return filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  }, [filtered, currentPage]);

  const radarData = detail ? [
    {subject:"Night Activity", val:detail.nightRatio},
    {subject:"Round Amounts",  val:detail.roundRatio},
    {subject:"Velocity",       val:Math.min(detail.txCount*15,100)},
    {subject:"Fan-Out",        val:Math.min(detail.destinations*20,100)},
    {subject:"Crypto Risk",    val:Math.min(detail.cryptoExits*50,100)},
    {subject:"Volume",         val:Math.min(detail.volumeShare,100)},
  ] : [];

  const handleSaveCase = async () => {
    setIsSaving(true);
    setSaveStatus("Saving…");
    try {
      const res = await saveInvestigationCase({
        title: `AML Audit Case — ${new Date().toLocaleDateString("en-IN")}`,
        total_volume: summary.totalVolume,
        total_accounts: summary.total,
        mule_count: summary.muleCount,
        analyst_note: "Dossier generated from automated risk scoring analysis.",
        flagged_accounts: risky.slice(0, 30),
      });
      setSaveStatus(res.isLocal ? "Saved (Local)" : "Saved to DB");
      setTimeout(() => setSaveStatus(""), 3000);
    } catch {
      setSaveStatus("Save Failed");
      setTimeout(() => setSaveStatus(""), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="anim-slideup">
      <TopBar title="Risk Analysis Report" subtitle={`${summary.total} accounts · ${summary.critical+summary.high} high-risk · ${summary.muleCount} mule candidates`}
        extra={
          <div style={{display:"flex",gap:8}}>
            <button className="btn btn-ghost" style={{fontSize:12,borderColor:"var(--accent)"+"55"}} onClick={handleSaveCase} disabled={isSaving}>
              <Ic.Check/> {saveStatus || "Save Case"}
            </button>
            <button className="btn btn-ghost" style={{fontSize:12}} onClick={()=>{
              const headers = ["Account","Name","Risk Score","Risk Level","Is Mule","Flags","Volume Sent","Tx Count","Crypto Exits"];
              const rows = accounts.map(a=>[a.id,a.name,a.riskScore,a.riskLevel,a.isMule?"Yes":"No",a.flags.join("|"),a.sent,a.txCount,a.cryptoExits]);
              const csv = [headers,...rows].map(r=>r.map(v=>sanitizeCsvCell(v)).join(",")).join("\n");
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([csv],{type:"text/csv"}));
              a.download = "finshield_risk_report.csv";
              a.click();
            }}><Ic.Download/> Export CSV</button>
            <button className="btn btn-primary" style={{fontSize:12}} onClick={()=>setTab("import")}><Ic.Upload/> New Import</button>
          </div>
        }
      />
      <LiveTicker analysisResult={analysisResult}/>
      <div style={{padding:22,display:"flex",flexDirection:"column",gap:16}}>

        {/* Summary cards */}
        <div className="grid-5">
          {[
            {label:"Total Accounts",  val:summary.total,            color:"var(--info)",  icon:"🏦"},
            {label:"Critical",        val:summary.critical,         color:"var(--danger)",icon:"⚡"},
            {label:"High Risk",       val:summary.high,             color:"#f97316",      icon:"🔴"},
            {label:"Mule Candidates", val:summary.muleCount,        color:"#8b5cf6",      icon:"👤"},
            {label:"Crypto Exits",    val:summary.cryptoExits,      color:"var(--warn)",  icon:"🪙"},
          ].map((s,i)=>(
            <div key={i} className="card" style={{padding:16,textAlign:"center",borderTop:`3px solid ${s.color}`}}>
              <div style={{fontSize:22}}>{s.icon}</div>
              <div className="mono" style={{fontSize:26,fontWeight:700,color:s.color,marginTop:4}}>{s.val}</div>
              <div style={{fontSize:11,color:"var(--text2)",marginTop:2}}>{s.label}</div>
            </div>
          ))}
        </div>

        <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) 320px",gap:16,alignItems:"start",gridTemplateRows:"auto"}}>
          {/* Main table */}
          <div className="card" style={{padding:0,minWidth:0,overflow:"hidden"}}>
            <div style={{padding:"16px 18px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
              <div style={{flex:1,minWidth:160}}>
                <div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Account Risk Registry</div>
                <div style={{fontSize:12,color:"var(--text2)"}}>{filtered.length} accounts shown</div>
              </div>
              {/* Filter pills */}
              <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                {[
                  ["all",      "All",      accounts.length],
                  ["critical", "Critical", summary.critical],
                  ["high",     "High",     summary.high],
                  ["medium",   "Medium",   summary.medium],
                  ["low",      "Low",      accounts.filter(a=>a.riskLevel==="low").length],
                  ["mule",     "Mule",     summary.muleCount],
                  ["safe",     "Safe",     accounts.filter(a=>a.riskLevel==="safe").length],
                ].map(([v,l,count])=>(
                  <button key={v} onClick={()=>setFilter(v)}
                    style={{padding:"4px 10px",borderRadius:20,border:"1px solid var(--border)",fontSize:11,fontWeight:600,cursor:"pointer",transition:"all 0.15s",background:filter===v?"var(--accent)":"transparent",color:filter===v?"#000":"var(--text2)",fontFamily:"inherit",display:"flex",alignItems:"center",gap:4}}>
                    {l}
                    <span style={{fontSize:9,padding:"1px 5px",borderRadius:10,background:filter===v?"rgba(0,0,0,0.15)":"var(--bg2)",color:filter===v?"#000":"var(--text3)"}}>{count}</span>
                  </button>
                ))}
              </div>
              <input className="inp" placeholder="Search…" value={search} onChange={e=>{ setSearch(e.target.value); setSearchQuery?.(e.target.value); }} style={{width:130,fontSize:12}}/>
              <select className="inp" value={sortBy} onChange={e=>setSortBy(e.target.value)} style={{width:130,fontSize:12}}>
                <option value="riskScore">Sort: Risk Score</option>
                <option value="sent">Sort: Volume Sent</option>
                <option value="txCount">Sort: Tx Count</option>
              </select>
            </div>
            <div style={{maxHeight:520,overflowY:"auto"}}>
              <table style={{tableLayout:"fixed",width:"100%"}}>
                <colgroup>
                  <col style={{width:"92px"}}/>
                  <col style={{width:"100px"}}/>
                  <col style={{width:"90px"}}/>
                  <col style={{width:"72px"}}/>
                  <col style={{width:"60px"}}/>
                  <col style={{width:"120px"}}/>
                  <col style={{width:"80px"}}/>
                  <col style={{width:"32px"}}/>
                  <col style={{width:"20px"}}/>
                </colgroup>
                <thead style={{position:"sticky",top:0,zIndex:1}}>
                  <tr><th>Account</th><th>Name</th><th>Risk %</th><th>Level</th><th>Mule?</th><th>Flags</th><th>Vol Sent</th><th>Tx</th><th></th></tr>
                </thead>
                <tbody>
                  {pagedAccounts.map(a=>(
                    <tr key={a.id} style={{cursor:"pointer",background:detail?.id===a.id?"var(--glow2)":undefined}} onClick={()=>setDetail(d=>d?.id===a.id?null:a)}>
                      <td className="mono" style={{fontSize:11,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.id}</td>
                      <td style={{fontSize:12,fontWeight:500,color:"var(--text)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.name}</td>
                      <td>
                        <div style={{display:"flex",alignItems:"center",gap:5}}>
                          <div className="risk-bar-wrap" style={{width:36,flexShrink:0}}>
                            <div className="risk-bar-fill" style={{width:`${a.riskScore}%`,background:NODE_COLORS[a.riskLevel]}}/>
                          </div>
                          <span className="mono" style={{fontSize:11,fontWeight:700,color:NODE_COLORS[a.riskLevel]}}>{a.riskScore}%</span>
                        </div>
                      </td>
                      <td style={{whiteSpace:"nowrap"}}><Badge type={riskBadgeType(a.riskLevel)}>{riskBadgeLabel(a.riskLevel)}</Badge></td>
                      <td style={{whiteSpace:"nowrap"}}>{a.isStatementOwner ? <Badge type="blue" style={{fontSize:9,padding:"1px 6px"}}>STATEMENT-HOLDER</Badge> : (a.isMule ? <Badge type="purple">MULE</Badge> : "—")}</td>
                      <td>
                        <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
                          {a.flags.slice(0,2).map(f=><Badge key={f} type="blue" style={{fontSize:9,padding:"1px 5px"}}>{f}</Badge>)}
                          {a.flags.length>2&&<Badge type="blue" style={{fontSize:9,padding:"1px 5px"}}>+{a.flags.length-2}</Badge>}
                        </div>
                      </td>
                      <td className="mono" style={{fontSize:11,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{fmtAmt(a.sent)}</td>
                      <td className="mono" style={{fontSize:11}}>{a.txCount}</td>
                      <td style={{color:"var(--text3)",fontSize:11}}>{detail?.id===a.id?"▲":"▼"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length===0&&<div style={{padding:"40px",textAlign:"center",color:"var(--text3)",fontSize:13}}>No accounts match this filter.</div>}
            </div>
            {totalPages > 1 && (
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 18px",borderTop:"1px solid var(--border)",fontSize:12,color:"var(--text2)",background:"var(--surface)"}}>
                <div>Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length} accounts</div>
                <div style={{display:"flex",gap:6,alignItems:"center"}}>
                  <button className="btn btn-ghost" style={{padding:"3px 10px",fontSize:11}} onClick={()=>setPage(p=>Math.max(1,p-1))} disabled={currentPage===1}>← Prev</button>
                  <span className="mono" style={{fontSize:11}}>Page {currentPage} of {totalPages}</span>
                  <button className="btn btn-ghost" style={{padding:"3px 10px",fontSize:11}} onClick={()=>setPage(p=>Math.min(totalPages,p+1))} disabled={currentPage===totalPages}>Next →</button>
                </div>
              </div>
            )}
          </div>

          {/* Detail panel */}
          <div style={{display:"flex",flexDirection:"column",gap:14,minWidth:0}}>
            {detail ? (
              <div className="card anim-scalein" style={{borderColor:NODE_COLORS[detail.riskLevel]+"50"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16}}>
                  <div>
                    <div className="mono" style={{fontSize:16,fontWeight:700,color:NODE_COLORS[detail.riskLevel]}}>{detail.id}</div>
                    <div style={{fontSize:13,color:"var(--text2)",marginTop:2}}>{detail.name}</div>
                  </div>
                  <RiskScoreRing score={detail.riskScore} size={72}/>
                </div>

                <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:14}}>
                  <Badge type={riskBadgeType(detail.riskLevel)}>{riskBadgeLabel(detail.riskLevel)}</Badge>
                  {detail.isStatementOwner && <Badge type="blue">🏛️ STATEMENT-HOLDER ACCOUNT</Badge>}
                  {detail.isMule && !detail.isStatementOwner && <Badge type="purple">🎯 MULE CANDIDATE</Badge>}
                </div>

                <div style={{display:"flex",gap:8,marginBottom:14}}>
                  <button
                    className="btn btn-ghost"
                    style={{fontSize:11,padding:"5px 10px",borderColor:frozenAccounts.has(detail.id)?"#ef4444":"var(--border)",color:frozenAccounts.has(detail.id)?"#ef4444":"var(--text)"}}
                    onClick={() => toggleFreeze(detail.id)}
                  >
                    {frozenAccounts.has(detail.id) ? "❄️ Entity Frozen" : "❄️ Freeze Entity"}
                  </button>
                  <button
                    className="btn"
                    style={{fontSize:11,padding:"5px 10px",background:"linear-gradient(90deg, #0070f3 0%, #00a2ff 100%)",color:"#fff",fontWeight:600}}
                    onClick={() => {
                      window.__finshield_target_acc = detail.id;
                      setTab("dashboard");
                    }}
                  >
                    ⚡ Intercept via Razorpay (Simulation)
                  </button>
                </div>

                <Divider my={12}/>

                {[
                  ["Transactions", detail.txCount],
                  ["Volume Sent",  fmtAmt(detail.sent)],
                  ["Volume Recv",  fmtAmt(detail.received)],
                  ["First Inflow", fmtDate(detail.firstIn)],
                  ["First Outflow",fmtDate(detail.firstOut)],
                  ["Hold Duration",detail.turnaroundMs ? fmtDuration(detail.turnaroundMs) : "—"],
                  ["Velocity Rating", detail.turnaroundSpeedLabel],
                  ["Fan-Out",      `${detail.destinations} accounts`],
                  ["Night Txs",    `${detail.nightRatio}%`],
                  ["Round Amts",   `${detail.roundRatio}%`],
                  ["Locations",    detail.locations.slice(0,2).join(", ") + (detail.locations.length>2?`+${detail.locations.length-2}`:"")],
                  ["Crypto Exits", detail.cryptoExits],
                ].map(([k,v])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"5px 0",borderBottom:"1px solid var(--border)",fontSize:12,gap:8}}>
                    <span style={{color:"var(--text3)",flexShrink:0}}>{k}</span>
                    <span style={{color:k.includes("Duration")?"var(--accent)":k.includes("Velocity")&&v.includes("⚡")?"#ef4444":"var(--text)",fontWeight:600,fontFamily:typeof v==="number"?"'JetBrains Mono',monospace":undefined,textAlign:"right",wordBreak:"break-word"}}>{v}</span>
                  </div>
                ))}

                {/* Temporal Cash Flow & Turnaround Callout */}
                <div style={{marginTop:12,padding:10,borderRadius:8,background:"var(--bg2)",border:"1px solid var(--border)"}}>
                  <div style={{fontSize:11,fontWeight:700,color:"var(--text)",marginBottom:4,display:"flex",alignItems:"center",gap:6}}>
                    ⏱️ In-and-Out Velocity Window
                  </div>
                  <div style={{fontSize:11,color:"var(--text2)",lineHeight:1.4}}>
                    {detail.firstIn && detail.firstOut ? (
                      <>
                        Funds received on <strong className="mono" style={{color:"#22c55e"}}>{fmtDate(detail.firstIn)}</strong> and dispersed on <strong className="mono" style={{color:"#ef4444"}}>{fmtDate(detail.firstOut)}</strong> (Turnaround: <span style={{color:"var(--accent)",fontWeight:700}}>{fmtDuration(detail.turnaroundMs)}</span>).
                      </>
                    ) : (
                      "Single-directional cash flow recorded (only incoming or outgoing detected in current batch)."
                    )}
                  </div>
                </div>

                {detail.flags.length > 0 && <>
                  <Divider my={12}/>
                  <SectionLabel>Risk Flags</SectionLabel>
                  <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
                    {detail.flags.map(f=>(
                      <span key={f} style={{padding:"3px 9px",borderRadius:20,fontSize:11,fontWeight:600,background:"rgba(239,68,68,0.12)",color:"var(--danger)",border:"1px solid rgba(239,68,68,0.2)"}}>{f}</span>
                    ))}
                  </div>
                </>}

                {radarData.length > 0 && <>
                  <Divider my={12}/>
                  <SectionLabel>Risk Radar</SectionLabel>
                  <ResponsiveContainer width="100%" height={180}>
                    <RadarChart data={radarData}>
                      <PolarGrid stroke="var(--border)"/>
                      <PolarAngleAxis dataKey="subject" tick={{fontSize:9,fill:"var(--text3)"}}/>
                      <PolarRadiusAxis angle={30} domain={[0,100]} tick={false} axisLine={false}/>
                      <Radar dataKey="val" stroke={NODE_COLORS[detail.riskLevel]} fill={NODE_COLORS[detail.riskLevel]} fillOpacity={0.25} strokeWidth={2}/>
                    </RadarChart>
                  </ResponsiveContainer>
                </>}

              </div>
            ) : (
              <div className="card" style={{textAlign:"center",padding:"32px 20px",borderStyle:"dashed"}}>
                <div style={{fontSize:28,marginBottom:8}}>👆</div>
                <div style={{fontSize:13,fontWeight:600,color:"var(--text)",marginBottom:4}}>Click an account</div>
                <div style={{fontSize:12,color:"var(--text2)"}}>to view detailed risk breakdown and radar chart</div>
              </div>
            )}

            {/* Mule candidates — now shown as full-width grid below */}
          </div>
        </div>

        {/* ── Recommended Actions — Full Width ── */}
        {detail && (
          <FullWidthRecommendedActions account={detail}/>
        )}

        {/* ── Mule Candidates — Full Width Grid ── */}
        {mules.length > 0 && (
          <div className="card" style={{padding:0}}>
            <div style={{padding:"14px 18px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <div>
                <div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>🎯 Mule Candidates</div>
                <div style={{fontSize:12,color:"var(--text2)",marginTop:2}}>{mules.length} accounts with relay / fan-out pattern detected</div>
              </div>
              <div style={{display:"flex",gap:8,alignItems:"center"}}>
                <span style={{padding:"3px 10px",borderRadius:10,fontSize:11,fontWeight:700,background:"rgba(139,92,246,0.15)",color:"#a78bfa",border:"1px solid rgba(139,92,246,0.3)"}}>{mules.length} flagged</span>
                <button className="btn btn-ghost" style={{fontSize:11,padding:"4px 10px"}} onClick={()=>setFilter("mule")}>View All →</button>
              </div>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))"}}>
              {mules.map((a, idx) => (
                <div key={a.id}
                  onClick={()=>{ setDetail(d=>d?.id===a.id?null:a); window.scrollTo({top:0,behavior:"smooth"}); }}
                  style={{
                    padding:"12px 16px",
                    borderRight: (idx+1) % Math.ceil(mules.length / Math.ceil(mules.length/4)) !== 0 ? "1px solid var(--border)" : "none",
                    borderBottom:"1px solid var(--border)",
                    cursor:"pointer", transition:"background 0.15s",
                    background: detail?.id===a.id ? "var(--glow2)" : "transparent",
                  }}
                  onMouseEnter={e=>e.currentTarget.style.background="var(--bg2)"}
                  onMouseLeave={e=>e.currentTarget.style.background=detail?.id===a.id?"var(--glow2)":"transparent"}>
                  <div style={{display:"flex",alignItems:"center",gap:10}}>
                    {/* Risk dot with glow */}
                    <div style={{width:10,height:10,borderRadius:"50%",background:NODE_COLORS[a.riskLevel],flexShrink:0,boxShadow:`0 0 7px ${NODE_COLORS[a.riskLevel]}`}}/>
                    {/* Account info */}
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{display:"flex",alignItems:"center",gap:6}}>
                        <span className="mono" style={{fontSize:12,fontWeight:700,color:"var(--text)"}}>{a.id}</span>
                        <Badge type="purple" style={{fontSize:9,padding:"1px 5px"}}>MULE</Badge>
                      </div>
                      <div style={{fontSize:11,color:"var(--text2)",marginTop:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.name}</div>
                    </div>
                    {/* Score + mini bar */}
                    <div style={{textAlign:"right",flexShrink:0}}>
                      <div className="mono" style={{fontSize:13,fontWeight:800,color:NODE_COLORS[a.riskLevel]}}>{a.riskScore}%</div>
                      <div style={{width:48,height:4,borderRadius:3,background:"var(--border)",marginTop:4,overflow:"hidden"}}>
                        <div style={{height:"100%",width:`${a.riskScore}%`,background:NODE_COLORS[a.riskLevel],borderRadius:3,transition:"width 0.4s"}}/>
                      </div>
                    </div>
                  </div>
                  {/* Flags row */}
                  {a.flags?.length > 0 && (
                    <div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:8}}>
                      {a.flags.slice(0,3).map(f=>(
                        <span key={f} style={{padding:"1px 6px",borderRadius:8,fontSize:9,fontWeight:600,background:"rgba(239,68,68,0.1)",color:"#f87171",border:"1px solid rgba(239,68,68,0.2)"}}>{f}</span>
                      ))}
                      {a.flags.length>3&&<span style={{padding:"1px 6px",borderRadius:8,fontSize:9,fontWeight:600,background:"var(--bg2)",color:"var(--text3)",border:"1px solid var(--border)"}}>+{a.flags.length-3}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

// ─── NETWORK TAB ───────────────────────────────────────────────────────────────
function NetworkTab({ analysisResult }) {
  const { frozenAccounts, toggleFreeze } = useApp();
  const isDemo = !analysisResult?.graph;
  const [zoomScale, setZoomScale] = useState(100);
  const [sel,      setSel]      = useState(null);
  const [tip,      setTip]      = useState(null);
  const [hopDepth, setHopDepth] = useState(3);
  const [pathFrom, setPathFrom] = useState("");
  const [paths,    setPaths]    = useState(null);
  const [showAllNodes, setShowAllNodes] = useState(false);
  const graphRef = useRef(null);

  // ── Build graph from domain module ──────────────────────────────────────────
  const { nodes, edges, positions, adjacency, nMap, totalRawNodes, isCapped } = useMemo(() => {
    if (!analysisResult?.graph) {
      // Pre-import demo placeholder
      const defNodes = [
        {id:"ACC-4821",riskLevel:"critical",riskScore:88,isMule:false,name:"Demo",txCount:2,sent:300000,received:100000,flags:[],signals:[]},
        {id:"ACC-9901",riskLevel:"critical",riskScore:82,isMule:false,name:"Demo",txCount:3,sent:500000,received:0,flags:[],signals:[]},
        {id:"ACC-1192",riskLevel:"high",    riskScore:65,isMule:true, name:"Demo",txCount:1,sent:100000,received:234000,flags:[],signals:[]},
        {id:"ACC-7731",riskLevel:"high",    riskScore:60,isMule:true, name:"Demo",txCount:1,sent:95200, received:187500,flags:[],signals:[]},
        {id:"CRYPTO",  riskLevel:"critical",riskScore:90,isMule:false,name:"Crypto Exit",txCount:2,sent:0,received:157200,flags:[],signals:[]},
      ];
      const defEdges = [
        {from:"ACC-9901",to:"ACC-4821",totalAmount:310000,txCount:1,txRefs:[]},
        {from:"ACC-4821",to:"ACC-1192",totalAmount:234000,txCount:1,txRefs:[]},
        {from:"ACC-4821",to:"ACC-7731",totalAmount:187500,txCount:1,txRefs:[]},
        {from:"ACC-1192",to:"CRYPTO",  totalAmount:95200, txCount:1,txRefs:[]},
        {from:"ACC-7731",to:"CRYPTO",  totalAmount:95200, txCount:1,txRefs:[]},
      ];
      const defMap = {};
      defNodes.forEach(n => { defMap[n.id] = n; });
      const defPos = {};
      defNodes.forEach((n,i) => {
        const a = (2*Math.PI*i)/defNodes.length;
        defPos[n.id] = { x: Math.round(50+32*Math.cos(a)), y: Math.round(50+32*Math.sin(a)) };
      });
      const adj = buildAdjacency(defEdges);
      return { nodes:defNodes, edges:defEdges, positions:defPos, adjacency:adj, nMap:defMap, totalRawNodes:defNodes.length, isCapped:false };
    }

    const { nodes:gNodes, edges:gEdges, nodeMap } = analysisResult.graph;
    const shouldCap = gNodes.length > 60 && !showAllNodes;
    const activeNodes = shouldCap
      ? [...gNodes].sort((a,b) => (b.riskScore || 0) - (a.riskScore || 0)).slice(0, 60)
      : gNodes;
    const activeNodeIds = new Set(activeNodes.map(n => n.id));
    const activeEdges = shouldCap
      ? gEdges.filter(e => activeNodeIds.has(e.from) && activeNodeIds.has(e.to))
      : gEdges;

    const layoutArr = layoutNodes(activeNodes, activeEdges);
    const pos = {};
    layoutArr.forEach(p => { pos[p.id] = { x:p.x, y:p.y }; });
    const adj = buildAdjacency(gEdges);
    return {
      nodes: activeNodes,
      edges: activeEdges,
      positions: pos,
      adjacency: adj,
      nMap: nodeMap,
      totalRawNodes: gNodes.length,
      isCapped: shouldCap
    };
  }, [analysisResult, showAllNodes]);

  const onEnter = useCallback((e, node) => {
    const rect = graphRef.current?.getBoundingClientRect();
    if (rect) setTip({x:e.clientX-rect.left+12, y:e.clientY-rect.top-10, node});
  }, []);

  // ── Selected node drill-down ─────────────────────────────────────────────────
  const selData = useMemo(() => {
    if (!sel) return null;
    const node = nMap[sel];
    const acc  = analysisResult?.accounts?.find(a => a.id === sel);
    const neighbors = getNeighbors(sel, edges);
    const cycles    = detectCycles(sel, edges);
    const connectedEdges = edges.filter(e => e.from === sel || e.to === sel);
    const outgoing = connectedEdges.filter(e => e.from === sel).length;
    const incoming = connectedEdges.filter(e => e.to === sel).length;
    const connectedIds = [...new Set(connectedEdges.map(e => e.from === sel ? e.to : e.from))];
    const radarData = acc ? [
      {subject:"Night Tx",  val:acc.nightRatio||0},
      {subject:"Round Amt", val:acc.roundRatio||0},
      {subject:"Fan-Out",   val:Math.min((acc.destinations||0)*15,100)},
      {subject:"Volume",    val:Math.min((acc.volumeShare||0)*4,100)},
      {subject:"Crypto",    val:(acc.cryptoExits||0)>0?80:0},
      {subject:"Risk",      val:acc.riskScore||0},
    ] : [];
    return { node, acc, neighbors, cycles, outgoing, incoming, connectedIds, radarData };
  }, [sel, nMap, edges, analysisResult]);

  // ── Multi-hop path finder ────────────────────────────────────────────────────
  const runPathFinder = useCallback(() => {
    if (!pathFrom || !adjacency) return;
    const depth = Math.min(hopDepth, MAX_HOP_DEPTH);
    const { paths:found, truncated } = findPaths(pathFrom, adjacency.outbound, depth, MAX_PATHS);
    setPaths({ paths:found, truncated, from:pathFrom, depth });
  }, [pathFrom, hopDepth, adjacency]);



  return (
    <div className="anim-slideup">
      <TopBar title="Network Graph" subtitle={isDemo ? "Demo network — import data to see real graph" : `${nodes.length} accounts · ${edges.length} directed edges · transaction graph data`}/>
      <LiveTicker analysisResult={analysisResult}/>
      {isDemo && (
        <div style={{margin:"0 22px",padding:"9px 14px",background:"rgba(251,191,36,0.08)",border:"1px solid rgba(251,191,36,0.25)",borderRadius:9,fontSize:12,color:"var(--warn)",display:"flex",alignItems:"center",gap:8}}>
          ⚠️ <span><strong>Demo graph</strong> — showing synthetic placeholder. Import a spreadsheet to analyse a real network.</span>
        </div>
      )}
      <div style={{padding:22,display:"flex",flexDirection:"column",gap:16}}>
        {/* KPI row */}
        <div className="grid-4">
          {[
            {l:"Nodes",         val:nodes.length,                                         i:"🔵"},
            {l:"Edges",         val:edges.length,                                         i:"🔗"},
            {l:"Critical Nodes",val:nodes.filter(n=>n.riskLevel==="critical").length,     i:"⚡",d:true},
            {l:"Mule Nodes",    val:nodes.filter(n=>n.isMule).length,                     i:"🎯"},
          ].map((s,i)=>(
            <div key={i} className="card" style={s.d?{borderColor:"rgba(239,68,68,0.3)"}:{}}>
              <div style={{fontSize:18}}>{s.i}</div>
              <div className="mono" style={{fontSize:22,fontWeight:700,color:s.d?"var(--danger)":"var(--text)",marginTop:4}}>{s.val}</div>
              <div style={{fontSize:12,color:"var(--text2)"}}>{s.l}</div>
            </div>
          ))}
        </div>

        <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) 300px",gap:16,alignItems:"start"}}>
          {/* Graph canvas */}
          <div className="card" style={{padding:0,minWidth:0,overflow:"hidden"}}>
            <div style={{padding:"14px 18px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>
              <div>
                <div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Money Flow Network</div>
                <div style={{fontSize:12,color:"var(--text2)"}}>Hover nodes to inspect · Click to select · Arrows = directed fund flow</div>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
                {isCapped && (
                  <span style={{fontSize:11,color:"var(--warn)",background:"rgba(251,191,36,0.1)",padding:"3px 8px",borderRadius:6,border:"1px solid rgba(251,191,36,0.3)"}}>
                    Top 60 High-Risk Focused ({totalRawNodes} total)
                  </span>
                )}
                {totalRawNodes > 60 && (
                  <button className="btn btn-ghost" style={{fontSize:11,padding:"3px 9px"}} onClick={()=>setShowAllNodes(s=>!s)}>
                    {showAllNodes ? "Focus Top 60" : `Show All (${totalRawNodes})`}
                  </button>
                )}
                <div style={{display:"flex",alignItems:"center",gap:6}}>
                  <span style={{fontSize:11,color:"var(--text2)"}}>Zoom:</span>
                  <input type="range" min={60} max={160} step={5} value={zoomScale} onChange={e=>setZoomScale(Number(e.target.value))} style={{width:80,cursor:"pointer"}}/>
                  <span className="mono" style={{fontSize:10,color:"var(--text3)",width:32}}>{zoomScale}%</span>
                </div>
                {sel && <button className="btn btn-ghost" style={{fontSize:11,padding:"3px 9px"}} onClick={()=>setSel(null)}>✕ Deselect</button>}
              </div>
            </div>
            <div ref={graphRef} onMouseLeave={()=>setTip(null)}
              style={{position:"relative",height:460,background:"var(--bg2)",borderRadius:"0 0 14px 14px",overflow:"hidden"}}>
              <div style={{position:"absolute",inset:0,transform:`scale(${zoomScale/100})`,transformOrigin:"center center",transition:"transform 0.15s ease"}}>
              {/* Directed edges as SVG lines with arrowhead */}
              <svg style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none"}}>
                <defs>
                  {Object.entries(NODE_COLORS).map(([risk,col])=>(
                    <marker key={risk} id={`arrow-${risk}`} markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
                      <path d="M0,0 L0,6 L6,3 z" fill={col} opacity="0.6"/>
                    </marker>
                  ))}
                </defs>
                {edges.map((e,i)=>{
                  const fp=positions[e.from], tp=positions[e.to];
                  if(!fp||!tp) return null;
                  const risk = nMap[e.from]?.riskLevel || "safe";
                  const col = NODE_COLORS[risk] || "#666";
                  return <line key={i} x1={`${fp.x}%`} y1={`${fp.y}%`} x2={`${tp.x}%`} y2={`${tp.y}%`}
                    stroke={col} strokeWidth={1.5} strokeOpacity={0.4}
                    markerEnd={`url(#arrow-${risk})`}
                    strokeDasharray={risk==="critical"?"0":"5 4"}/>;
                })}
              </svg>
              {/* Node circles */}
              {nodes.map(node=>{
                const c = NODE_COLORS[node.riskLevel] || "#3b82f6";
                const pos = positions[node.id] || {x:50,y:50};
                const size = node.riskScore>=75?50:node.riskScore>=55?42:node.riskScore>=35?34:28;
                const isSel = sel===node.id;
                return (
                  <div key={node.id}
                    onMouseEnter={e=>onEnter(e,node)} onMouseLeave={()=>setTip(null)}
                    onClick={()=>setSel(isSel?null:node.id)}
                    role="button" aria-pressed={isSel} aria-label={`Account ${node.id} risk ${node.riskLevel}`}
                    tabIndex={0} onKeyDown={ev=>ev.key==="Enter"&&setSel(isSel?null:node.id)}
                    style={{position:"absolute",borderRadius:"50%",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",
                      fontFamily:"'JetBrains Mono',monospace",fontWeight:700,fontSize:size>42?11:9,
                      transition:"transform 0.2s, box-shadow 0.2s",
                      left:`calc(${pos.x}% - ${size/2}px)`,top:`calc(${pos.y}% - ${size/2}px)`,
                      width:size,height:size,background:c+"22",border:`2px solid ${c}`,color:c,
                      boxShadow:isSel?`0 0 22px ${c}`:undefined,zIndex:isSel?5:1,
                      transform:isSel?"scale(1.18)":"scale(1)"}}>
                    {node.id.slice(-4)}
                  </div>
                );
              })}
              {/* Hover tooltip */}
              {tip&&(
                <div style={{position:"absolute",left:tip.x,top:tip.y,background:"var(--surface)",color:"var(--text)",padding:"8px 12px",borderRadius:8,fontSize:11,zIndex:50,border:"1px solid var(--border)",pointerEvents:"none",boxShadow:"0 4px 20px var(--shadow)",whiteSpace:"nowrap"}}>
                  <div className="mono" style={{fontWeight:700,color:"var(--text)"}}>{tip.node.id}</div>
                  <div style={{color:NODE_COLORS[tip.node.riskLevel],marginTop:2}}>Risk: {(tip.node.riskLevel||"").toUpperCase()}</div>
                  {tip.node.riskScore>0&&<div style={{color:"var(--text2)",marginTop:1}}>Score: {tip.node.riskScore}%</div>}
                  {tip.node.isMule&&<div style={{color:"#8b5cf6",marginTop:1}}>⚠️ Mule Candidate</div>}
                </div>
              )}
              </div>
              {/* Legend */}
              <div style={{position:"absolute",bottom:12,right:12,background:"var(--surface)",borderRadius:8,padding:"8px 12px",border:"1px solid var(--border)"}}>
                {Object.entries(NODE_COLORS).map(([r,c])=>(
                  <div key={r} style={{display:"flex",alignItems:"center",gap:6,fontSize:10,marginBottom:3}}>
                    <div style={{width:8,height:8,borderRadius:"50%",background:c}}/>
                    <span style={{textTransform:"capitalize",color:"var(--text2)"}}>{r}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right panel: inspector + path finder + registry */}
          <div style={{display:"flex",flexDirection:"column",gap:12}}>

            {/* Multi-hop path finder */}
            <div className="card" style={{padding:0}}>
              <div style={{padding:"11px 14px",borderBottom:"1px solid var(--border)"}}>
                <div style={{fontSize:13,fontWeight:700,color:"var(--text)"}}>🔍 Multi-Hop Path Finder</div>
                <div style={{fontSize:11,color:"var(--text2)",marginTop:2}}>Bounded BFS · max {MAX_HOP_DEPTH} hops · {MAX_PATHS} paths</div>
              </div>
              <div style={{padding:"10px 14px",display:"flex",flexDirection:"column",gap:8}}>
                <div style={{display:"flex",gap:6}}>
                  <input className="inp" style={{flex:1,fontSize:12}}
                    placeholder="Start account ID…" value={pathFrom}
                    onChange={e=>setPathFrom(e.target.value)}
                    onKeyDown={e=>e.key==="Enter"&&runPathFinder()}
                  />
                  <select className="inp" style={{width:70,fontSize:12}} value={hopDepth} onChange={e=>setHopDepth(Number(e.target.value))}>
                    {[1,2,3,4,5].map(d=><option key={d} value={d}>{d} hop{d>1?"s":""}</option>)}
                  </select>
                </div>
                <div style={{margin:"2px 0 6px 0"}}>
                  <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:"var(--text2)",marginBottom:3}}>
                    <span>Hop Depth Slidebar:</span>
                    <span className="mono" style={{fontWeight:700,color:"var(--accent)"}}>{hopDepth} {hopDepth===1?"hop":"hops"}</span>
                  </div>
                  <input type="range" min={1} max={5} step={1} value={hopDepth} onChange={e=>setHopDepth(Number(e.target.value))} style={{cursor:"pointer",width:"100%"}}/>
                </div>
                <button className="btn btn-primary" style={{fontSize:12,width:"100%"}} onClick={runPathFinder} disabled={!pathFrom}>Explore Paths</button>
                {paths && (
                  <div>
                    <div style={{fontSize:10,color:"var(--text3)",marginBottom:6}}>
                      {paths.paths.length} path{paths.paths.length!==1?"s":""} from <span className="mono">{paths.from}</span>
                      {paths.truncated&&<span style={{color:"var(--warn)"}}> (truncated at {MAX_PATHS})</span>}
                    </div>
                    <div style={{maxHeight:160,overflowY:"auto",display:"flex",flexDirection:"column",gap:4}}>
                      {paths.paths.slice(0,20).map((p,i)=>(
                        <div key={i} style={{padding:"4px 8px",borderRadius:6,background:"var(--bg2)",border:"1px solid var(--border)",fontSize:10,fontFamily:"'JetBrains Mono',monospace",color:"var(--text2)",display:"flex",flexWrap:"wrap",gap:3,alignItems:"center"}}>
                          {p.map((id,j)=>{
                            const isCycle = id.startsWith("↺");
                            const cleanId = isCycle ? id.slice(1) : id;
                            const rc = NODE_COLORS[nMap[cleanId]?.riskLevel||"safe"];
                            return (
                              <span key={j} style={{display:"flex",alignItems:"center",gap:2}}>
                                {j>0&&<span style={{color:"var(--text3)"}}>›</span>}
                                <span
                                  onClick={()=>!isCycle&&setSel(cleanId)}
                                  style={{color:isCycle?"var(--warn)":rc,cursor:isCycle?"default":"pointer",fontWeight:600,
                                    textDecoration:isCycle?"underline dotted":"none"}}>
                                  {isCycle?"↺":""}{cleanId}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      ))}
                      {paths.paths.length>20&&<div style={{fontSize:10,color:"var(--text3)",padding:"3px 0"}}>+{paths.paths.length-20} more paths…</div>}
                    </div>
                    <button className="btn btn-ghost" style={{fontSize:10,marginTop:6,width:"100%"}} onClick={()=>setPaths(null)}>Clear</button>
                  </div>
                )}
              </div>
            </div>

            {/* Node Inspector */}
            {selData ? (()=>{
              const {node,acc,outgoing,incoming,connectedIds,radarData,cycles} = selData;
              const c = NODE_COLORS[node?.riskLevel||"safe"];
              return (
                <div className="card anim-scalein" style={{padding:0,border:`1px solid ${c}45`}}>
                  <div style={{padding:"13px 16px",background:`linear-gradient(135deg,${c}12,transparent)`,borderBottom:"1px solid var(--border)",display:"flex",alignItems:"flex-start",justifyContent:"space-between"}}>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:5}}>
                        <div className="mono" style={{fontSize:16,fontWeight:800,color:c}}>{node?.id}</div>
                        <Badge type={riskBadgeType(node?.riskLevel||"safe")}>{riskBadgeLabel(node?.riskLevel||"safe")}</Badge>
                        {acc?.isMule&&<Badge type="purple">🎯 MULE</Badge>}
                        {cycles?.length>0&&<Badge type="yellow">↺ CYCLE</Badge>}
                      </div>
                      {acc&&<div style={{fontSize:13,color:"var(--text2)",fontWeight:500}}>{acc.name}</div>}
                    </div>
                    <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
                      <RiskScoreRing score={acc?.riskScore||node?.riskScore||0} size={64}/>
                      <button className="btn btn-ghost" style={{padding:"3px 8px",fontSize:11}} onClick={()=>setSel(null)}>✕</button>
                    </div>
                  </div>

                  <div style={{padding:"12px 16px",display:"flex",flexDirection:"column",gap:12}}>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                      {[
                        {icon:"💸",label:"Sent",       val:acc?fmtAmt(acc.sent):"—",     color:"#ef4444"},
                        {icon:"💰",label:"Received",   val:acc?fmtAmt(acc.received):"—", color:"#22c55e"},
                        {icon:"⏱️",label:"Hold Duration",val:acc?.turnaroundMs?fmtDuration(acc.turnaroundMs):"—",color:"var(--accent)"},
                        {icon:"📅",label:"First Inflow", val:acc?.firstIn?fmtDate(acc.firstIn):"—",color:"#22c55e"},
                        {icon:"📤",label:"Fan-Out",    val:acc?`${acc.destinations} accts`:"—",color:"#f97316"},
                        {icon:"🌙",label:"Night Txs",  val:acc?`${acc.nightRatio}%`:"—",  color:"#8b5cf6"},
                      ].map(s=>(
                        <div key={s.label} style={{padding:"9px 11px",borderRadius:9,background:"var(--bg2)",border:"1px solid var(--border)"}}>
                          <div style={{fontSize:10,color:"var(--text3)",marginBottom:3}}>{s.icon} {s.label}</div>
                          <div className="mono" style={{fontSize:13,fontWeight:700,color:s.color}}>{s.val}</div>
                        </div>
                      ))}
                    </div>

                    {/* In/Out/Links counters */}
                    <div style={{display:"flex",gap:8}}>
                      {[{v:outgoing,l:"Outgoing",c:"#ef4444"},{v:incoming,l:"Incoming",c:"#22c55e"},{v:connectedIds.length,l:"Linked",c:"#60a5fa"}].map(s=>(
                        <div key={s.l} style={{flex:1,padding:"8px 10px",borderRadius:8,background:`rgba(${s.l==="Outgoing"?"239,68,68":s.l==="Incoming"?"34,197,94":"96,165,250"},0.08)`,border:`1px solid rgba(${s.l==="Outgoing"?"239,68,68":s.l==="Incoming"?"34,197,94":"96,165,250"},0.2)`,textAlign:"center"}}>
                          <div className="mono" style={{fontSize:18,fontWeight:800,color:s.c}}>{s.v}</div>
                          <div style={{fontSize:10,color:"var(--text3)",marginTop:2}}>{s.l}</div>
                        </div>
                      ))}
                    </div>

                    {/* Connected node pills */}
                    {connectedIds.length>0&&(
                      <div style={{display:"flex",flexWrap:"wrap",gap:4}}>
                        {connectedIds.slice(0,8).map(id=>{
                          const nc=NODE_COLORS[nMap[id]?.riskLevel||"safe"];
                          return (
                            <span key={id} onClick={()=>setSel(id)}
                              style={{padding:"2px 8px",borderRadius:10,fontSize:10,fontWeight:600,cursor:"pointer",background:nc+"18",color:nc,border:`1px solid ${nc}40`,transition:"all 0.15s"}}
                              onMouseEnter={e=>e.currentTarget.style.background=nc+"35"}
                              onMouseLeave={e=>e.currentTarget.style.background=nc+"18"}>
                              {id}
                            </span>
                          );
                        })}
                        {connectedIds.length>8&&<span style={{padding:"2px 8px",borderRadius:10,fontSize:10,color:"var(--text3)",background:"var(--bg2)",border:"1px solid var(--border)"}}>+{connectedIds.length-8}</span>}
                      </div>
                    )}

                    {/* Cycles warning */}
                    {cycles?.length>0&&(
                      <div style={{padding:"8px 10px",borderRadius:8,background:"rgba(251,191,36,0.08)",border:"1px solid rgba(251,191,36,0.25)",fontSize:11,color:"var(--warn)"}}>
                        ↺ {cycles.length} round-trip cycle{cycles.length>1?"s":""} detected — {cycles[0].join(" › ")}
                      </div>
                    )}

                    {acc?.flags?.length>0&&(
                      <div>
                        <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:7}}>Risk Flags</div>
                        <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
                          {acc.flags.map(f=>(
                            <span key={f} style={{padding:"3px 9px",borderRadius:20,fontSize:11,fontWeight:600,background:"rgba(239,68,68,0.1)",color:"#f87171",border:"1px solid rgba(239,68,68,0.2)"}}>{f}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {acc?.locations?.length>0&&(
                      <div>
                        <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:7}}>📍 Locations</div>
                        <div style={{display:"flex",flexWrap:"wrap",gap:4}}>
                          {acc.locations.map(l=>(
                            <span key={l} style={{padding:"3px 9px",borderRadius:10,fontSize:11,background:"var(--bg2)",border:"1px solid var(--border)",color:"var(--text2)"}}>{l}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {radarData.length>0&&(
                      <div>
                        <div style={{fontSize:10,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:4}}>Risk Radar</div>
                        <ResponsiveContainer width="100%" height={160}>
                          <RadarChart data={radarData}>
                            <PolarGrid stroke="var(--border)"/>
                            <PolarAngleAxis dataKey="subject" tick={{fontSize:8,fill:"var(--text3)"}}/>
                            <PolarRadiusAxis angle={30} domain={[0,100]} tick={false} axisLine={false}/>
                            <Radar dataKey="val" stroke={c} fill={c} fillOpacity={0.22} strokeWidth={2}/>
                          </RadarChart>
                        </ResponsiveContainer>
                      </div>
                    )}

                    {acc&&<RecommendedActions account={acc}/>}
                  </div>
                </div>
              );
            })() : (
              <div className="card" style={{textAlign:"center",padding:"28px 16px",borderStyle:"dashed"}}>
                <div style={{fontSize:30,marginBottom:10}}>🔍</div>
                <div style={{fontSize:13,fontWeight:700,color:"var(--text)",marginBottom:5}}>Node Inspector</div>
                <div style={{fontSize:12,color:"var(--text2)",marginBottom:12}}>Click any node to view account details, connections, risk flags & cycles.</div>
                <div className="mono" style={{padding:"8px 14px",background:"var(--bg2)",borderRadius:8,fontSize:11,color:"var(--text3)",display:"inline-block"}}>← Click a node</div>
              </div>
            )}

            {/* Account Registry */}
            <div className="card" style={{padding:0}}>
              <div style={{padding:"11px 14px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                <div style={{fontSize:13,fontWeight:700,color:"var(--text)"}}>Account Registry</div>
                <span style={{fontSize:11,color:"var(--text3)"}}>{nodes.length} nodes</span>
              </div>
              <div style={{maxHeight:220,overflowY:"auto"}}>
                {nodes.slice(0,30).map((n,idx)=>(
                  <div key={n.id} onClick={()=>setSel(sel===n.id?null:n.id)}
                    style={{display:"flex",alignItems:"center",gap:8,padding:"8px 14px",borderBottom:idx<Math.min(nodes.length,30)-1?"1px solid var(--border)":"none",cursor:"pointer",background:sel===n.id?"var(--glow2)":"transparent",transition:"background 0.15s"}}
                    onMouseEnter={e=>e.currentTarget.style.background="var(--bg2)"}
                    onMouseLeave={e=>e.currentTarget.style.background=sel===n.id?"var(--glow2)":"transparent"}>
                    <div style={{width:8,height:8,borderRadius:"50%",background:NODE_COLORS[n.riskLevel]||"#3b82f6",flexShrink:0,boxShadow:`0 0 5px ${NODE_COLORS[n.riskLevel]||"#3b82f6"}`}}/>
                    <span className="mono" style={{fontSize:11,flex:1,color:"var(--text)",fontWeight:sel===n.id?700:400}}>{n.id}</span>
                    {n.isMule&&<Badge type="purple" style={{fontSize:9,padding:"1px 5px"}}>MULE</Badge>}
                    <span className="mono" style={{fontSize:11,color:NODE_COLORS[n.riskLevel]||"#3b82f6",fontWeight:700}}>{n.riskScore||"—"}%</span>
                  </div>
                ))}
                {nodes.length>30&&<div style={{padding:"8px 14px",fontSize:11,color:"var(--text3)",borderTop:"1px solid var(--border)"}}>+{nodes.length-30} more nodes</div>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


// ─── AI TAB ────────────────────────────────────────────────────────────────────
// ─── AI TAB (Phase 4 — Secure Adapter + Explicit Consent Gate) ─────────────────
function AITab({ analysisResult }) {
  const [msgs, setMsgs] = useState([
    {
      role: "assistant",
      source: "system",
      content: "Welcome to FinShield-AI Intelligence Assistant.\n\nAsk me to review high-risk patterns, clarify risk metrics, or synthesize regulatory STR notes.\n\nNotice: If an external key is configured, your consent will be requested before transmitting summary metadata."
    }
  ]);
  const [inp, setInp] = useState("");
  const [busy, setBusy] = useState(false);
  const [consentGranted, setConsentGranted] = useState(false);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  const fallbackContext = useMemo(() => ({
    summary: analysisResult?.summary,
    topRisky: analysisResult?.risky?.slice(0, 8),
    accounts: analysisResult?.accounts,
    graph: analysisResult?.graph
  }), [analysisResult]);

  const aliaser = useMemo(() => {
    const al = createAccountAliaser();
    if (analysisResult?.risky) {
      analysisResult.risky.forEach(a => al.getAlias(a.id));
    }
    return al;
  }, [analysisResult]);

  const ctx = analysisResult ? `
AGGREGATED ANALYSIS SUMMARY:
- Total entities: ${analysisResult.summary.total}
- Critical severity: ${analysisResult.summary.critical}
- High severity: ${analysisResult.summary.high}
- Identified mules: ${analysisResult.summary.muleCount}
- Overall dataset volume: ${fmtAmt(analysisResult.summary.totalVolume)}
- Crypto exits identified: ${analysisResult.summary.cryptoExits}
- Mean risk level: ${analysisResult.summary.avgRisk}%

TOP HIGHEST RISK ACCOUNTS:
${analysisResult.risky.slice(0, 5).map(a => `- ${aliaser.getAlias(a.id)}: score ${a.riskScore}% [${a.riskLevel.toUpperCase()}] Signals: ${a.flags.join(", ")}`).join("\n")}` : "No imported dataset loaded.";

  const SYS = `You are FinShield-AI, an Anti-Money Laundering (AML) investigative co-pilot. ${ctx}

Analyze strictly according to AML investigative norms:
1. Distinguish verified facts from model hypothesis.
2. Never claim legal criminality; label entities as risk indicators or investigation leads.
3. Keep findings actionable, referencing account IDs where relevant.`;

  const executeSend = async (userText) => {
    const next = [...msgs, { role: "user", content: userText }];
    setMsgs(next);
    setBusy(true);

    try {
      let res;
      if (!isAIConfigured() || !consentGranted) {
        // Run local deterministic fallback if no key or no external transmission consent
        res = {
          text: buildFallbackResponse(fallbackContext, userText),
          source: "fallback",
          error: !isAIConfigured() ? "No external provider key configured" : "External AI transmission not consented"
        };
      } else {
        // Anonymize real account IDs in history before sending to external LLM
        const anonymizedHistory = next.slice(-6).map(m => {
          const prefix = m.role === "user" ? "User: " : "Assistant: ";
          return prefix + aliaser.anonymizeText(m.content);
        }).join("\n\n");

        res = await _adapterCallAI(anonymizedHistory, SYS, fallbackContext);
      }

      // Deanonymize aliases back to real account IDs for the forensic investigator
      const displayedContent = res.source === "gemini" ? aliaser.deanonymizeText(res.text) : res.text;

      setMsgs(prev => [...prev, {
        role: "assistant",
        content: displayedContent,
        source: res.source,
        error: res.error
      }]);
    } catch (err) {
      setMsgs(prev => [...prev, {
        role: "assistant",
        content: `Operational Error: ${err.message}`,
        source: "fallback",
        error: err.message
      }]);
    } finally {
      setBusy(false);
    }
  };

  const requestSend = (text) => {
    if (!text.trim() || busy) return;
    if (isAIConfigured() && !consentGranted) {
      setPendingPrompt(text.trim());
      setShowConsentModal(true);
      return;
    }
    executeSend(text.trim());
  };

  const handleConsentDecision = (agreed) => {
    setShowConsentModal(false);
    setConsentGranted(agreed);
    if (pendingPrompt) {
      const p = pendingPrompt;
      setPendingPrompt(null);
      // Run with the chosen consent
      if (agreed) {
        // will proceed to adapter
        executeSend(p);
      } else {
        // proceed with fallback
        executeSend(p);
      }
    }
  };

  const renderContent = (txt) => {
    return txt.split("\n").map((line, idx) => {
      const clean = line.replace(/\*\*/g, "");
      const isBullet = clean.trimStart().startsWith("- ") || clean.trimStart().startsWith("• ");
      const isHeader = clean.startsWith("### ") || clean.startsWith("## ") || clean.startsWith("# ");
      if (isHeader) {
        return <div key={idx} style={{ fontWeight: 700, color: "var(--text)", marginTop: 8, marginBottom: 2 }}>{clean.replace(/^#{1,3}\s/, "")}</div>;
      }
      if (isBullet) {
        return <div key={idx} style={{ paddingLeft: 14, position: "relative" }}><span style={{ position: "absolute", left: 0, color: "var(--accent)" }}>›</span>{clean.replace(/^[\s\-•]+/, "")}</div>;
      }
      if (!clean.trim()) return <div key={idx} style={{ height: 6 }} />;
      return <div key={idx}>{clean}</div>;
    });
  };

  const QUICK = analysisResult ? [
    "Identify potential mule accounts and evidence",
    "Summarize high-risk corridors for STR draft",
    "Explain structuring flags present in transactions",
    "Outline next investigative steps for compliance"
  ] : [
    "Explain money mule indicators in retail banking",
    "What defines structuring under AML standards?",
    "Explain the rapid movement / pass-through signal"
  ];

  const hasKey = isAIConfigured();

  return (
    <div className="anim-slideup" style={{ position: "relative" }}>
      <TopBar
        title="AI Assistant"
        subtitle={hasKey ? (consentGranted ? "Gemini 2.5 Flash · Active" : "Gemini 2.5 Flash · Awaiting Consent") : "Deterministic Mode · Rule-based Engine"}
      />
      <LiveTicker analysisResult={analysisResult} />

      {/* Consent Modal Dialog */}
      {showConsentModal && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 1000,
          background: "rgba(2, 8, 23, 0.8)", backdropFilter: "blur(4px)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 20
        }}>
          <div className="card anim-scalein" style={{ maxWidth: 480, width: "100%", border: "1px solid var(--accent)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
              <div style={{ fontSize: 24 }}>🛡️</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)" }}>AI Data Transmission Consent</div>
            </div>
            <p style={{ fontSize: 13, color: "var(--text2)", lineHeight: 1.6, marginBottom: 14 }}>
              FinShield-AI will query Google Gemini 2.5 Flash to analyze risk patterns. Only high-level dataset statistics and account flags are sent. No personal customer identities or complete raw records are transmitted.
            </p>
            <div style={{ padding: "8px 12px", background: "var(--bg2)", borderRadius: 8, fontSize: 12, color: "var(--text3)", marginBottom: 18 }}>
              Payload: summary counts, top 5 account risk flags, and your query.
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button className="btn btn-ghost" onClick={() => handleConsentDecision(false)}>
                Decline (Use Local Fallback)
              </button>
              <button className="btn btn-primary" onClick={() => handleConsentDecision(true)}>
                Authorize Session
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ padding: 22, flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(240px,280px)", gap: 16, flex: 1, minHeight: 0 }}>
          
          {/* Chat Window */}
          <div className="card" style={{ padding: 0, display: "flex", flexDirection: "column", overflow: "hidden", minHeight: 480 }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
              <div style={{ width: 34, height: 34, borderRadius: 9, background: "linear-gradient(135deg,#10b981,#059669)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17 }}>⚡</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text)" }}>FinShield AML Analyst</div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text3)" }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: hasKey ? (consentGranted ? "#10b981" : "#f59e0b") : "#3b82f6" }} />
                  {hasKey ? (consentGranted ? "Gemini 2.5 Connected" : "Local (Consent Pending)") : "Deterministic Fallback Engine"}
                </div>
              </div>
              <button className="btn btn-ghost" style={{ fontSize: 11, padding: "5px 10px" }} onClick={() => setMsgs([{ role: "assistant", content: "Session reset. Enter queries regarding AML indicators." }])}>
                Clear
              </button>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
              {msgs.map((m, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{
                    padding: "11px 14px", borderRadius: 12, fontSize: 13, lineHeight: 1.6,
                    background: m.role === "user" ? "var(--glow2)" : "var(--bg2)",
                    border: m.role === "user" ? "1px solid var(--glow)" : "1px solid var(--border)",
                    marginLeft: m.role === "user" ? 36 : 0,
                    marginRight: m.role === "assistant" ? 36 : 0,
                    color: "var(--text2)"
                  }}>
                    {m.source === "fallback" && (
                      <div style={{ marginBottom: 6 }}>
                        <span className="badge badge-yellow" style={{ fontSize: 9 }}>LOCAL RULE-BASED OUTPUT</span>
                      </div>
                    )}
                    {renderContent(m.content)}
                  </div>
                </div>
              ))}
              {busy && (
                <div style={{ padding: "10px 14px", borderRadius: 12, background: "var(--bg2)", border: "1px solid var(--border)", marginRight: 36, display: "flex", alignItems: "center", gap: 8 }}>
                  <AiDots />
                  <span style={{ fontSize: 11, color: "var(--text3)" }}>Synthesizing compliance intelligence...</span>
                </div>
              )}
              <div ref={endRef} />
            </div>

            <div style={{ padding: "10px 14px", borderTop: "1px solid var(--border)", display: "flex", gap: 8 }}>
              <input
                className="inp"
                placeholder="Ask about accounts, velocity spikes, or structuring patterns..."
                value={inp}
                onChange={e => setInp(e.target.value)}
                onKeyDown={e => e.key === "Enter" && !e.shiftKey && (requestSend(inp), setInp(""))}
                style={{ flex: 1 }}
              />
              <button className="btn btn-primary" onClick={() => { requestSend(inp); setInp(""); }} disabled={busy}>
                <Ic.Send />
              </button>
            </div>
          </div>

          {/* Sidebar Tools */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, overflowY: "auto" }}>
            <div className="card">
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)", marginBottom: 10 }}>Compliance Quick Prompts</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {QUICK.map((p, idx) => (
                  <button
                    key={idx}
                    className="btn btn-outline"
                    style={{ justifyContent: "flex-start", textAlign: "left", fontSize: 12, padding: "8px 10px", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}
                    onClick={() => requestSend(p)}
                  >
                    💬 {p}
                  </button>
                ))}
              </div>
            </div>

            {analysisResult && (
              <div className="card">
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)", marginBottom: 10 }}>Verified Corpus Metrics</div>
                {[
                  ["Total Accounts", analysisResult.summary.total],
                  ["Critical", analysisResult.summary.critical],
                  ["High Risk", analysisResult.summary.high],
                  ["Mule Entities", analysisResult.summary.muleCount],
                  ["Mean Score", `${analysisResult.summary.avgRisk}%`],
                  ["Under Scope", fmtAmt(analysisResult.summary.totalVolume)]
                ].map(([k, v]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                    <span style={{ color: "var(--text3)" }}>{k}</span>
                    <span style={{ color: "var(--text)", fontWeight: 500 }}>{v}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
function SettingsTab({ theme, setTheme }) {
  const [notifs, setNotifs] = useState({fraud:true,mule:true,crypto:true,sar:true,reports:false,system:false});

  // Detect system preference
  const systemPref = window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const [themeChoice, setThemeChoice] = useState(theme === "dark" ? "dark" : "light"); // light | dark | system

  const applyTheme = (choice) => {
    setThemeChoice(choice);
    if (choice === "system") setTheme(systemPref);
    else setTheme(choice);
  };

  const activeLabel = themeChoice === "system"
    ? `System (${systemPref === "dark" ? "Dark" : "Light"})`
    : themeChoice === "dark" ? "Dark" : "Light";

  return (
    <div className="anim-slideup">
      <TopBar title="Settings" subtitle="FinShield-AI AML Intelligence Platform"/>
      <LiveTicker analysisResult={null}/>
      <div style={{padding:22,display:"flex",flexDirection:"column",gap:20,maxWidth:900}}>

        {/* ── Google Gemini API Key Configuration ── */}
        <div className="card" style={{border:"1px solid #38bdf8",background:"linear-gradient(145deg, rgba(56,189,248,0.06) 0%, var(--surface) 100%)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12}}>
            <div>
              <div style={{fontSize:15,fontWeight:700,color:"var(--text)",display:"flex",alignItems:"center",gap:8}}>
                🤖 Google Gemini AI Key
                <Badge type="blue">LLM CO-PILOT</Badge>
              </div>
              <div style={{fontSize:12,color:"var(--text2)",marginTop:3}}>
                Paste your Google Gemini API key to enable live generative AI responses in the AI Assistant tab.
              </div>
            </div>
          </div>
          <div style={{display:"flex",gap:8,alignItems:"center",marginTop:8}}>
            <input
              type="password"
              className="inp"
              placeholder="AIzaSy... (Saved securely in your browser's LocalStorage)"
              defaultValue={typeof window !== "undefined" && window.localStorage ? window.localStorage.getItem("VITE_GEMINI_KEY") || "" : ""}
              id="gemini-key-input"
              style={{flex:1,fontSize:13,fontFamily:"'JetBrains Mono',monospace"}}
            />
            <button
              className="btn btn-primary"
              style={{fontSize:12,padding:"8px 16px"}}
              onClick={() => {
                const val = document.getElementById("gemini-key-input")?.value?.trim() || "";
                if (typeof window !== "undefined" && window.localStorage) {
                  if (val) {
                    window.localStorage.setItem("VITE_GEMINI_KEY", val);
                    alert("✅ Gemini API Key saved to LocalStorage! The AI Assistant will now use live Gemini 2.5 Flash.");
                  } else {
                    window.localStorage.removeItem("VITE_GEMINI_KEY");
                    alert("Cleared Gemini API Key. Reverted to Local Deterministic Forensic Engine.");
                  }
                  window.location.reload();
                }
              }}
            >
              Save Key
            </button>
          </div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:6}}>
            🔒 Privacy guarantee: Keys remain client-side only. If no key is set, FinShield-AI operates using its Deterministic Local Forensic Engine with zero external calls.
          </div>
        </div>

        {/* ── Razorpay Payment Gateway Configuration ── */}
        <div className="card" style={{border:"1px solid #0070f3",background:"linear-gradient(145deg, rgba(0,112,243,0.06) 0%, var(--surface) 100%)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12}}>
            <div>
              <div style={{fontSize:15,fontWeight:700,color:"var(--text)",display:"flex",alignItems:"center",gap:8}}>
                ⚡ Razorpay Gateway API Key (Simulation)
                <Badge type="warn">SIMULATION MODE</Badge>
              </div>
              <div style={{fontSize:12,color:"var(--text2)",marginTop:3}}>
                Configure Razorpay Key ID (Test Mode). FinShield screens simulated outbound payouts before settlement, immediately intercepting and freezing identified mule conduits in test runs.
              </div>
            </div>
          </div>
          <div style={{display:"flex",gap:8,alignItems:"center",marginTop:8}}>
            <input
              type="text"
              className="inp"
              placeholder="rzp_test_... (Default: rzp_test_FinShieldDemoKey)"
              defaultValue={typeof window !== "undefined" && window.localStorage ? window.localStorage.getItem("VITE_RAZORPAY_KEY") || "rzp_test_FinShieldDemoKey" : "rzp_test_FinShieldDemoKey"}
              id="razorpay-key-input"
              style={{flex:1,fontSize:13,fontFamily:"'JetBrains Mono',monospace"}}
            />
            <button
              className="btn btn-primary"
              style={{fontSize:12,padding:"8px 16px"}}
              onClick={() => {
                const val = document.getElementById("razorpay-key-input")?.value?.trim() || "";
                if (typeof window !== "undefined" && window.localStorage) {
                  if (val) {
                    window.localStorage.setItem("VITE_RAZORPAY_KEY", val);
                    alert("✅ Razorpay API Key saved! Payment interception & checkout is active.");
                  } else {
                    window.localStorage.removeItem("VITE_RAZORPAY_KEY");
                    alert("Reverted to default FinShield Demo Gateway Key.");
                  }
                }
              }}
            >
              Save Key
            </button>
          </div>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:6}}>
            🛡️ Zero-risk sandbox: Payments to high-risk / mule targets are automatically intercepted, logged, and frozen pre-settlement before release.
          </div>
        </div>

        {/* ── Appearance ── */}
        <div className="card">
          <div style={{fontSize:15,fontWeight:700,color:"var(--text)",marginBottom:3}}>Appearance</div>
          <div style={{fontSize:13,color:"var(--text2)",marginBottom:18}}>Choose how FinShield-AI looks to you.</div>

          <div style={{display:"flex",gap:12}}>
            {[
              { id:"light",  Icon:()=><svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>, label:"Light",  sub:"Always light" },
              { id:"dark",   Icon:()=><svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>, label:"Dark",   sub:"Always dark"  },
              { id:"system", Icon:()=><svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>, label:"System", sub:"Follow OS"     },
            ].map(o => {
              const active = themeChoice === o.id;
              return (
                <div key={o.id} onClick={()=>applyTheme(o.id)}
                  style={{
                    flex:1, padding:"16px 18px", borderRadius:12, cursor:"pointer", transition:"all 0.2s",
                    border:`2px solid ${active ? "var(--accent)" : "var(--border)"}`,
                    background: active ? "var(--glow2)" : "var(--surface2)",
                  }}>
                  <div style={{
                    display:"inline-flex", alignItems:"center", justifyContent:"center",
                    width:34, height:34, borderRadius:9, marginBottom:10,
                    background: active ? "var(--accent)" : "var(--bg2)",
                    color: active ? "#000" : "var(--text2)",
                    border:`1px solid ${active ? "transparent" : "var(--border)"}`,
                  }}>
                    <o.Icon/>
                  </div>
                  <div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>{o.label}</div>
                  <div style={{fontSize:12,color:"var(--text2)",marginTop:2}}>{o.sub}</div>
                </div>
              );
            })}
          </div>

          <div style={{marginTop:14,fontSize:13,color:"var(--text2)"}}>
            Active theme: <span style={{color:"var(--accent)",fontWeight:600}}>{activeLabel}</span>
          </div>
        </div>

        {/* ── AI Engine ── */}
        <div className="card">
          <div style={{fontSize:15,fontWeight:700,color:"var(--text)",marginBottom:3}}>🤖 AI Engine Configuration</div>
          <div style={{fontSize:13,color:"var(--text2)",marginBottom:16}}>Powered by Gemini — API key pre-configured. AI analysis is ready to use.</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:10}}>
            {[{l:"Model",v:"Gemini 2.0 Flash Lite",i:"✨"},{l:"Status",v:"Active ✅",i:"🔌"},{l:"Used In",v:"AI Analyst Tab",i:"⚡"}].map(s=>(
              <div key={s.l} style={{background:"var(--bg2)",borderRadius:10,padding:"13px 15px",border:"1px solid var(--border)"}}>
                <div style={{fontSize:18,marginBottom:6}}>{s.i}</div>
                <div style={{fontSize:10,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.08em",color:"var(--text3)",marginBottom:4}}>{s.l}</div>
                <div style={{fontSize:13,fontWeight:600,color:"var(--text)"}}>{s.v}</div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Notifications ── */}
        <div className="card">
          <div style={{fontSize:15,fontWeight:700,color:"var(--text)",marginBottom:3}}>Notification Preferences</div>
          <div style={{fontSize:13,color:"var(--text2)",marginBottom:16}}>Control which alerts you receive.</div>
          <div style={{display:"flex",flexDirection:"column",gap:8}}>
            {[
              {k:"fraud",  l:"Fraud Alerts",        s:"Critical and high-severity fraud events"},
              {k:"mule",   l:"Mule Network Alerts",  s:"New mule candidates and network changes"},
              {k:"crypto", l:"Crypto Exit Alerts",   s:"Cryptocurrency conversion activity"},
              {k:"sar",    l:"STR/SAR Reminders",    s:"Regulatory filing deadlines"},
              {k:"reports",l:"Scheduled Reports",    s:"Daily and weekly AML digests"},
              {k:"system", l:"System Notifications", s:"Platform updates and maintenance"},
            ].map(n=>(
              <div key={n.k} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"13px 16px",borderRadius:10,background:"var(--bg2)",border:"1px solid var(--border)"}}>
                <div>
                  <div style={{fontSize:13,fontWeight:500,color:"var(--text)"}}>{n.l}</div>
                  <div style={{fontSize:11,color:"var(--text3)",marginTop:2}}>{n.s}</div>
                </div>
                <Toggle checked={notifs[n.k]} onChange={()=>setNotifs(p=>({...p,[n.k]:!p[n.k]}))}/>
              </div>
            ))}
          </div>
        </div>

        {/* ── Platform Info ── */}
        <div className="card">
          <div style={{fontSize:15,fontWeight:700,color:"var(--text)",marginBottom:16}}>Platform Information</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"0 24px"}}>
            {[
              ["Platform",          "FinShield-AI v3.0"],
              ["AI Engine",         "Gemini 2.0 Flash (Google)"],
              ["Compliance",        "FATF R.10 · PMLA 2002 · RBI"],
              ["Supported Formats", "CSV, XLSX, XLS, TXT"],
              ["Analysis Engine",   "Proprietary AML Scoring v2"],
              ["Last Updated",      "Jan 2025"],
            ].map(([k,v])=>(
              <div key={k} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"9px 0",borderBottom:"1px solid var(--border)"}}>
                <span style={{color:"var(--text3)"}}>{k}</span>
                <span style={{color:"var(--text)",fontWeight:500}}>{v}</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── Danger Zone ── */}
        <div className="card" style={{borderColor:"rgba(220,38,38,0.3)",background:"rgba(220,38,38,0.03)"}}>
          <div style={{fontSize:15,fontWeight:700,color:"var(--danger)",marginBottom:4}}>⚠️ Danger Zone</div>
          <div style={{fontSize:13,color:"var(--text2)",marginBottom:14}}>These actions are irreversible. Proceed with caution.</div>
          <div style={{display:"flex",gap:10}}>
            <button className="btn btn-danger" onClick={()=>alert("All data cleared.")}>🗑️ Clear All Data</button>
            <button className="btn btn-outline" style={{borderColor:"rgba(220,38,38,0.3)",color:"var(--danger)"}}>↺ Reset Defaults</button>
          </div>
        </div>

      </div>
    </div>
  );
}

// ─── GEO MAP TAB ───────────────────────────────────────────────────────────────
// ── Geocoding cache (persists within session, avoids re-fetching) ──
const _geocache = {};

// Pre-seed with common cities so they plot instantly without a network call
Object.entries({
  "Mumbai":[19.0760,72.8777],"Delhi":[28.6139,77.2090],"Bangalore":[12.9716,77.5946],
  "Chennai":[13.0827,80.2707],"Hyderabad":[17.3850,78.4867],"Kolkata":[22.5726,88.3639],
  "Pune":[18.5204,73.8567],"Ahmedabad":[23.0225,72.5714],"Jaipur":[26.9124,75.7873],
  "Surat":[21.1702,72.8311],"Lucknow":[26.8467,80.9462],"Chandigarh":[30.7333,76.7794],
  "Kochi":[9.9312,76.2673],"Nagpur":[21.1458,79.0882],"Indore":[22.7196,75.8577],
  "Visakhapatnam":[17.6868,83.2185],"Bhopal":[23.2599,77.4126],"Patna":[25.5941,85.1376],
  "Dubai":[25.2048,55.2708],"Abu Dhabi":[24.4539,54.3773],"Singapore":[1.3521,103.8198],
  "Hong Kong":[22.3193,114.1694],"Bangkok":[13.7563,100.5018],"Kuala Lumpur":[3.1390,101.6869],
  "Tokyo":[35.6762,139.6503],"Shanghai":[31.2304,121.4737],"Beijing":[39.9042,116.4074],
  "Seoul":[37.5665,126.9780],"Jakarta":[-6.2088,106.8456],"Karachi":[24.8607,67.0011],
  "Dhaka":[23.8103,90.4125],"Colombo":[6.9271,79.8612],
  "Moscow":[55.7558,37.6176],"London":[51.5074,-0.1278],"Paris":[48.8566,2.3522],
  "Frankfurt":[50.1109,8.6821],"Zurich":[47.3769,8.5417],"Amsterdam":[52.3676,4.9041],
  "Vienna":[48.2082,16.3738],"Istanbul":[41.0082,28.9784],"Madrid":[40.4168,-3.7038],
  "Rome":[41.9028,12.4964],"Berlin":[52.5200,13.4050],"Lisbon":[38.7169,-9.1399],
  "Warsaw":[52.2297,21.0122],"Prague":[50.0755,14.4378],"Stockholm":[59.3293,18.0686],
  "New York":[40.7128,-74.0060],"Miami":[25.7617,-80.1918],"Los Angeles":[34.0522,-118.2437],
  "Houston":[29.7604,-95.3698],"Chicago":[41.8781,-87.6298],"Toronto":[43.6532,-79.3832],
  "Vancouver":[49.2827,-123.1207],"Panama City":[8.9936,-79.5197],"São Paulo":[-23.5505,-46.6333],
  "Bogotá":[4.7110,-74.0721],"Cayman Islands":[19.3133,-81.2546],"Nassau":[25.0480,-77.3554],
  "Lagos":[6.5244,3.3792],"Nairobi":[-1.2921,36.8219],"Cape Town":[-33.9249,18.4241],
  "Johannesburg":[-26.2041,28.0473],"Cairo":[30.0444,31.2357],"Casablanca":[33.5731,-7.5898],
  "Sydney":[-33.8688,151.2093],"Melbourne":[-37.8136,144.9631],
  "Unknown":[20.5937,78.9629],
}).forEach(([k,v])=>{ _geocache[k.toLowerCase()] = v; });

// Async geocoder — tries cache first, falls back to Nominatim
async function geocodeLocation(locationStr) {
  if (!locationStr || locationStr === "Unknown") return _geocache["unknown"];
  const key = locationStr.toLowerCase().trim();

  // 1. Exact cache hit
  if (_geocache[key]) return _geocache[key];

  // 2. Partial match in seeded cache
  const partial = Object.keys(_geocache).find(k => key.includes(k) || k.includes(key));
  if (partial) { _geocache[key] = _geocache[partial]; return _geocache[partial]; }

  // 3. Nominatim API — real geocoding
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(locationStr)}&limit=1`;
    const res = await fetch(url, { headers: { "Accept-Language": "en" } });
    const data = await res.json();
    if (data && data[0]) {
      const coords = [parseFloat(data[0].lat), parseFloat(data[0].lon)];
      _geocache[key] = coords;
      return coords;
    }
  } catch (e) { /* network off — fall through */ }

  // 4. Fallback to India center
  _geocache[key] = _geocache["unknown"];
  return _geocache["unknown"];
}

// Sync version for cases where we already have coords cached
function getCoords(locationStr) {
  if (!locationStr) return _geocache["unknown"];
  const key = locationStr.toLowerCase().trim();
  if (_geocache[key]) return _geocache[key];
  const partial = Object.keys(_geocache).find(k => key.includes(k) || k.includes(key));
  return partial ? _geocache[partial] : _geocache["unknown"];
}

function GeoMapTab({ analysisResult, setTab }) {
  const mapRef      = useRef(null);
  const mapInstRef  = useRef(null);
  const layersRef   = useRef({ base:null, arcs:null, markers:null });
  const [ready,     setReady]     = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [mapError,  setMapError]  = useState("");
  const [filter,    setFilter]    = useState("all");
  const [mapStyle,  setMapStyle]  = useState("dark");
  const [selLoc,    setSelLoc]    = useState(null);
  const { theme }   = useApp();

  const TILES = {
    dark:      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    street:    "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    satellite: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    topo:      "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
  };
  const TILE_LABELS = { dark:"🌑 Dark", street:"🗺️ Street", satellite:"🛰️ Satellite", topo:"🏔️ Topo" };

  const riskColor = lvl => ({critical:"#ef4444",high:"#f97316",medium:"#f59e0b",low:"#22c55e",safe:"#3b82f6"}[lvl]||"#6b7280");

  // ── Load Leaflet ──
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (!document.getElementById("leaflet-css")) {
          const lnk = document.createElement("link");
          lnk.id="leaflet-css"; lnk.rel="stylesheet";
          lnk.href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
          document.head.appendChild(lnk);
        }
        if (!window.L) {
          await new Promise((ok,err)=>{
            const s=document.createElement("script");
            s.src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
            s.onload=ok;
            s.onerror=()=>err(new Error("Leaflet script failed to load"));
            document.head.appendChild(s);
          });
        }
        if (active) setReady(true);
      } catch (err) {
        if (active) setMapError("Map tiles unavailable in offline mode or CDN blocked. Tabular geographic summaries remain active below.");
      }
    };
    load();
    return ()=>{
      active = false;
      if(mapInstRef.current){ mapInstRef.current.remove(); mapInstRef.current=null; }
    };
  }, []);

  // ── Init map ──
  useEffect(()=>{
    if(!ready||!mapRef.current||mapInstRef.current) return;
    const L=window.L;
    const map=L.map(mapRef.current,{center:[20,10],zoom:2,zoomControl:false,attributionControl:true,minZoom:2,maxZoom:18,worldCopyJump:true});
    const maxZ = mapStyle === "dark" ? 16 : 19;
    const attr = mapStyle === "dark" ? '© <a href="https://www.esri.com/">Esri</a>, Garmin, © OpenStreetMap' : '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
    layersRef.current.base    = L.tileLayer(TILES[mapStyle],{maxZoom:maxZ,attribution:attr}).addTo(map);
    layersRef.current.arcs    = L.layerGroup().addTo(map);
    layersRef.current.markers = L.layerGroup().addTo(map);
    L.control.zoom({position:"bottomright"}).addTo(map);
    L.control.scale({position:"bottomleft",imperial:false}).addTo(map);
    mapInstRef.current=map;
  },[ready]);

  // ── Swap tile layer ──
  useEffect(()=>{
    const map=mapInstRef.current;
    if(!map||!window.L) return;
    if(layersRef.current.base) map.removeLayer(layersRef.current.base);
    const maxZ = mapStyle === "dark" ? 16 : 19;
    const attr = mapStyle === "dark" ? '© <a href="https://www.esri.com/">Esri</a>, Garmin, © OpenStreetMap' : '© OpenStreetMap';
    layersRef.current.base=window.L.tileLayer(TILES[mapStyle],{maxZoom:maxZ,attribution:attr}).addTo(map);
    layersRef.current.base.bringToBack();
  },[mapStyle]);

  // ── Pre-aggregate geographic data ONCE when analysisResult changes ──
  const geoStats = useMemo(() => {
    if (!analysisResult) {
      // Sample data fallback
      const locMap = {};
      const sampleLocs = [];
      const offshoreNames = new Set(["Cayman Islands", "Panama City", "Zurich", "Singapore", "Dubai"]);
      let offshoreCount = 0;
      SAMPLE_DATA_GEO.forEach(a => {
        (a.locations || []).forEach(loc => {
          if (!loc || loc === "Unknown") return;
          if (!locMap[loc]) {
            locMap[loc] = { loc, coords: getCoords(loc), accs: [], totalCount: 0, muleCount: 0, topRisk: a };
            sampleLocs.push(loc);
          }
          locMap[loc].totalCount++;
          if (a.isMule) locMap[loc].muleCount++;
          if ((a.riskScore || 0) > (locMap[loc].topRisk.riskScore || 0)) locMap[loc].topRisk = a;
          if (locMap[loc].accs.length < 10) locMap[loc].accs.push(a);
          if (offshoreNames.has(loc)) offshoreCount++;
        });
      });
      return {
        hasLocations: true,
        muleTotal: SAMPLE_DATA_GEO.filter(a => a.isMule).length,
        critCount: SAMPLE_DATA_GEO.filter(a => a.riskLevel === "critical").length,
        highCount: SAMPLE_DATA_GEO.filter(a => a.riskLevel === "high").length,
        medCount: SAMPLE_DATA_GEO.filter(a => a.riskLevel === "medium").length,
        totalAccounts: SAMPLE_DATA_GEO.length,
        muleAccs: SAMPLE_DATA_GEO.filter(a => a.isMule),
        locMap,
        uniqueLocations: sampleLocs,
        offshoreCount,
        hotspots: Object.entries(locMap).map(([loc, d]) => [loc, { count: d.totalCount, maxRisk: d.topRisk.riskScore, hasMule: d.muleCount > 0 }])
      };
    }

    const summary = analysisResult.summary || {};
    const muleTotal = summary.muleCount ?? (analysisResult.mules?.length || 0);
    const critCount = summary.critical || 0;
    const highCount = summary.high || 0;
    const medCount = summary.medium || 0;
    const totalAccounts = summary.total || analysisResult.accounts?.length || 0;
    const muleAccs = analysisResult.mules?.slice(0, 50) || [];

    // Check if any accounts have genuine locations
    const locMap = {};
    const uniqueLocations = [];
    const offshoreNames = new Set(["Cayman Islands", "Panama City", "Zurich", "Singapore", "Dubai"]);
    let offshoreCount = 0;
    let hasLocations = false;

    const accsList = analysisResult.accounts || [];
    for (let i = 0; i < accsList.length; i++) {
      const a = accsList[i];
      const locs = a.locations;
      if (!locs || locs.length === 0) continue;
      for (let j = 0; j < locs.length; j++) {
        const loc = locs[j];
        if (loc && loc !== "Unknown") {
          hasLocations = true;
          if (!locMap[loc]) {
            locMap[loc] = { loc, coords: getCoords(loc), accs: [], totalCount: 0, muleCount: 0, topRisk: a };
            uniqueLocations.push(loc);
          }
          locMap[loc].totalCount++;
          if (a.isMule) locMap[loc].muleCount++;
          if ((a.riskScore || 0) > (locMap[loc].topRisk.riskScore || 0)) locMap[loc].topRisk = a;
          if (locMap[loc].accs.length < 10) locMap[loc].accs.push(a);
          if (offshoreNames.has(loc)) offshoreCount++;
        }
      }
    }

    const hotspots = Object.entries(locMap)
      .map(([loc, d]) => [loc, { count: d.totalCount, maxRisk: d.topRisk.riskScore, hasMule: d.muleCount > 0 }])
      .sort((a, b) => b[1].maxRisk - a[1].maxRisk)
      .slice(0, 10);

    return {
      hasLocations,
      muleTotal,
      critCount,
      highCount,
      medCount,
      totalAccounts,
      muleAccs,
      locMap,
      uniqueLocations,
      offshoreCount,
      hotspots
    };
  }, [analysisResult]);

  // ── Geocode all unique locations, then render ──
  useEffect(()=>{
    if(!ready||!mapInstRef.current) return;

    if (!geoStats.hasLocations) {
      layersRef.current.arcs?.clearLayers();
      layersRef.current.markers?.clearLayers();
      return;
    }

    const allLocs = geoStats.uniqueLocations;

    // Find locations not yet in cache
    const uncached = allLocs.filter(l => {
      const key = l.toLowerCase().trim();
      return !_geocache[key] && !Object.keys(_geocache).some(k => key.includes(k) || k.includes(key));
    });

    if (uncached.length === 0) {
      renderMarkers();
      return;
    }

    // Geocode unknown locations with Nominatim (rate-limited: 1 req/sec per ToS)
    setGeocoding(true);
    let i = 0;
    const next = async () => {
      if (i >= uncached.length) {
        setGeocoding(false);
        renderMarkers();
        return;
      }
      await geocodeLocation(uncached[i]);
      i++;
      setTimeout(next, 1100); // Nominatim ToS: max 1 req/sec
    };
    next();
  },[ready, filter, geoStats]);

  const makeSvgIcon=(color,isMule,count)=>{
    const L=window.L;
    const score = typeof count === "number" ? count : 50;
    const r = Math.min(8 + (isMule ? 6 : 4), 22);
    const sz=(r+14)*2; const c=sz/2;
    const mring=isMule?`<circle cx="${c}" cy="${c}" r="${r+8}" fill="none" stroke="white" stroke-width="1.5" stroke-dasharray="5 3" opacity="0.7"/><circle cx="${c}" cy="${c}" r="${r+14}" fill="${color}" opacity="0.08"/>`:"";
    const g1=`<circle cx="${c}" cy="${c}" r="${r+11}" fill="${color}" opacity="0.1"/>`;
    const g2=`<circle cx="${c}" cy="${c}" r="${r+4}"  fill="${color}" opacity="0.22"/>`;
    const dot=`<circle cx="${c}" cy="${c}" r="${r}" fill="${color}" stroke="#0a1628" stroke-width="2" opacity="0.95"/>`;
    const shine=`<circle cx="${c-Math.round(r*.3)}" cy="${c-Math.round(r*.3)}" r="${Math.round(r*.28)}" fill="white" opacity="0.18"/>`;
    const lbl=`<text x="${c}" y="${c+4}" text-anchor="middle" font-size="${r>13?11:9}" font-weight="900" fill="white" font-family="monospace">${score}</text>`;
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${sz}" height="${sz}">${g1}${g2}${mring}${dot}${shine}${lbl}</svg>`;
    return L.divIcon({html:svg,className:"",iconSize:[sz,sz],iconAnchor:[c,c],popupAnchor:[0,-c+2]});
  };

  const renderMarkers=()=>{
    const L=window.L; const map=mapInstRef.current;
    if(!L||!map) return;
    layersRef.current.arcs?.clearLayers();
    layersRef.current.markers?.clearLayers();

    if (!geoStats.hasLocations) return;

    // Filter city nodes fast (locMap has at most ~50 cities, instantaneous!)
    const activeGroups = Object.values(geoStats.locMap).filter(g => {
      if (filter === "mule")     return g.muleCount > 0;
      if (filter === "critical") return g.topRisk.riskLevel === "critical";
      if (filter === "high")     return g.topRisk.riskLevel === "high" || g.topRisk.riskLevel === "critical";
      if (filter === "medium")   return g.topRisk.riskLevel === "medium";
      return true;
    });

    // ── Curved arcs between mule location groups ──
    const muleGs = activeGroups.filter(g => g.muleCount > 0);
    const topMuleGs = muleGs.slice(0, 10);
    topMuleGs.forEach((src, i) => topMuleGs.slice(i + 1).forEach(dst => {
      if (src.coords.join() === dst.coords.join()) return;
      const steps = 60;
      const dlng = Math.abs(dst.coords[1] - src.coords[1]);
      const dlat = Math.abs(dst.coords[0] - src.coords[0]);
      const lift = Math.max(dlng, dlat) * 0.35;
      const midLat = (src.coords[0] + dst.coords[0]) / 2 + lift;
      const midLng = (src.coords[1] + dst.coords[1]) / 2;
      const pts = Array.from({ length: steps + 1 }, (_, t) => {
        const f = t / steps;
        return [
          (1 - f) * (1 - f) * src.coords[0] + 2 * (1 - f) * f * midLat + f * f * dst.coords[0],
          (1 - f) * (1 - f) * src.coords[1] + 2 * (1 - f) * f * midLng + f * f * dst.coords[1],
        ];
      });
      L.polyline(pts, { color: "#6d28d9", weight: 8, opacity: 0.15, smoothFactor: 1 }).addTo(layersRef.current.arcs);
      L.polyline(pts, { color: "#7c3aed", weight: 3, opacity: 0.3, smoothFactor: 1 }).addTo(layersRef.current.arcs);
      L.polyline(pts, { color: "#c4b5fd", weight: 1.5, opacity: 0.7, dashArray: "8 5", smoothFactor: 1 }).addTo(layersRef.current.arcs);
      [0.25, 0.5, 0.75].forEach(f => {
        const idx = Math.floor(f * pts.length);
        L.circleMarker(pts[idx], { radius: 3, fillColor: "#a78bfa", color: "#1e0a3c", fillOpacity: 1, weight: 1.5 }).addTo(layersRef.current.arcs);
      });
    }));

    // ── Markers ──
    activeGroups.forEach(({ coords, loc, accs, totalCount, muleCount, topRisk }) => {
      const color = riskColor(topRisk.riskLevel);
      const rows = accs.slice(0, 7).map(a => `
        <div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
          <div style="width:8px;height:8px;border-radius:50%;background:${riskColor(a.riskLevel)};flex-shrink:0;box-shadow:0 0 5px ${riskColor(a.riskLevel)}88"></div>
          <div style="flex:1;min-width:0">
            <div style="font-size:12px;font-weight:700;color:#f1f5f9;font-family:monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(a.id)}</div>
            <div style="font-size:10px;color:#94a3b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(a.name||"")}</div>
          </div>
          <div style="font-size:12px;font-weight:800;color:${riskColor(a.riskLevel)};font-family:monospace;flex-shrink:0">${Number(a.riskScore)||"—"}%</div>
          ${a.isMule?`<span style="font-size:9px;padding:2px 5px;border-radius:8px;background:rgba(124,58,237,0.28);color:#c4b5fd;border:1px solid rgba(167,139,250,0.45);font-weight:700;flex-shrink:0">MULE</span>`:""}
        </div>`).join("");
      const more = totalCount > accs.length ? `<div style="text-align:center;font-size:10px;color:#475569;padding:5px 0">+${totalCount - accs.length} more</div>` : "";

      L.marker(coords, { icon: makeSvgIcon(color, muleCount > 0, topRisk.riskScore) })
        .bindPopup(`<div style="font-family:'DM Sans',sans-serif;min-width:255px;background:#0a1628;overflow:hidden">
          <div style="padding:12px 15px;background:linear-gradient(135deg,#0f1f38,#0a1628);border-bottom:1px solid rgba(255,255,255,0.07);display:flex;align-items:center;gap:10px">
            <div style="width:11px;height:11px;border-radius:50%;background:${color};box-shadow:0 0 10px ${color};flex-shrink:0"></div>
            <div>
              <div style="font-size:14px;font-weight:800;color:#f1f5f9">${escapeHtml(loc)}</div>
              <div style="font-size:10px;color:#64748b;margin-top:2px">${totalCount} account${totalCount>1?"s":""} · ${muleCount} mule${muleCount!==1?"s":""}</div>
            </div>
          </div>
          <div style="padding:4px 15px 12px">${rows}${more}</div></div>`,
          { maxWidth: 300, className: "mm-popup" })
        .on("click", () => setSelLoc({ loc, accs, totalCount, muleCount, color }))
        .addTo(layersRef.current.markers);
    });

    if (activeGroups.length > 0) {
      const all = activeGroups.map(g => g.coords);
      try { map.fitBounds(all, { padding: [60, 60], maxZoom: 6, animate: true }); } catch {}
    }
  };

  const SAMPLE_DATA_GEO=[
    {id:"ACC-4821",name:"Ravi Kumar",   riskLevel:"critical",riskScore:91,isMule:true, locations:["Mumbai"]},
    {id:"ACC-9901",name:"Priya Sharma", riskLevel:"high",    riskScore:72,isMule:true, locations:["Delhi","Moscow"]},
    {id:"ACC-7731",name:"Neha Singh",   riskLevel:"high",    riskScore:65,isMule:true, locations:["Singapore","Dubai"]},
    {id:"ACC-1192",name:"Amit Verma",   riskLevel:"high",    riskScore:61,isMule:false,locations:["Mumbai"]},
    {id:"ACC-0011",name:"Deepa Nair",   riskLevel:"critical",riskScore:93,isMule:true, locations:["London","New York","Cayman Islands"]},
    {id:"ACC-6671",name:"Rahul Mehta",  riskLevel:"high",    riskScore:58,isMule:false,locations:["Hong Kong"]},
    {id:"ACC-3310",name:"Kiran Rao",    riskLevel:"medium",  riskScore:41,isMule:false,locations:["Hyderabad"]},
    {id:"ACC-5542",name:"Vikram Das",   riskLevel:"medium",  riskScore:38,isMule:false,locations:["Bangalore"]},
    {id:"ACC-X001",name:"Shell Co A",   riskLevel:"critical",riskScore:96,isMule:true, locations:["Cayman Islands","Panama City"]},
    {id:"ACC-X002",name:"Shell Co B",   riskLevel:"high",    riskScore:74,isMule:true, locations:["Zurich","Frankfurt"]},
    {id:"ACC-X003",name:"Shell Co C",   riskLevel:"high",    riskScore:69,isMule:true, locations:["Lagos","Nairobi"]},
    {id:"ACC-5501",name:"Anjali Iyer",  riskLevel:"low",     riskScore:22,isMule:false,locations:["Pune"]},
    {id:"ACC-7720",name:"Suresh Nair",  riskLevel:"low",     riskScore:19,isMule:false,locations:["Kochi"]},
  ];

  const shownCount = geoStats.hasLocations
    ? (filter === "all" ? geoStats.uniqueLocations.length : Object.values(geoStats.locMap).filter(g => {
        if (filter === "mule")     return g.muleCount > 0;
        if (filter === "critical") return g.topRisk.riskLevel === "critical";
        if (filter === "high")     return g.topRisk.riskLevel === "high" || g.topRisk.riskLevel === "critical";
        if (filter === "medium")   return g.topRisk.riskLevel === "medium";
        return true;
      }).length)
    : 0;

  return(
    <div className="anim-slideup" style={{display:"flex",flexDirection:"column"}}>
      <style>{`
        .mm-popup .leaflet-popup-content-wrapper{background:#0a1628!important;padding:0!important;border-radius:14px!important;border:1px solid rgba(99,102,241,0.4)!important;box-shadow:0 20px 60px rgba(0,0,0,0.85)!important;overflow:hidden!important;}
        .mm-popup .leaflet-popup-tip-container{display:none!important;}
        .mm-popup .leaflet-popup-content{margin:0!important;}
        .mm-popup .leaflet-popup-close-button{color:#64748b!important;right:10px!important;top:8px!important;font-size:18px!important;}
        .leaflet-control-zoom{border:none!important;border-radius:12px!important;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.5)!important;}
        .leaflet-control-zoom a{background:rgba(8,18,36,0.92)!important;color:#94a3b8!important;border:1px solid rgba(255,255,255,0.07)!important;width:32px!important;height:32px!important;line-height:32px!important;font-size:16px!important;}
        .leaflet-control-zoom a:hover{background:#6366f1!important;color:#fff!important;}
        .leaflet-control-scale-line{background:rgba(8,18,36,0.8)!important;border-color:#1e3a5f!important;color:#475569!important;font-size:9px!important;padding:2px 6px!important;border-radius:4px;}
        .leaflet-control-attribution{background:rgba(8,18,36,0.75)!important;color:#334155!important;font-size:9px!important;}
        .leaflet-control-attribution a{color:#475569!important;}
      `}</style>

      <TopBar title="Global Risk Map" subtitle="Geographic intelligence · flagged accounts & money flows"
        extra={<button className="btn btn-ghost" style={{fontSize:12}} onClick={()=>setTab("risk")}><Ic.Scan/> Risk Report</button>}/>
      <LiveTicker analysisResult={analysisResult}/>
      {/* Map provenance notice */}
      {!analysisResult && (
        <div style={{margin:"12px 18px 0",padding:"8px 14px",background:"rgba(96,165,250,0.08)",border:"1px solid rgba(96,165,250,0.25)",borderRadius:9,fontSize:12,color:"var(--info)",display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
          ℹ️ <span><strong>No data loaded.</strong> Import a spreadsheet to plot real accounts. Map tiles: OpenStreetMap (real). Geocoding: Nominatim API (real, rate-limited 1 req/sec). Location data: from your imported dataset only.</span>
        </div>
      )}

      {/* Stats */}
      <div style={{padding:"12px 18px",display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10,flexShrink:0}}>
        {[
          {label:"Mule Accounts", val:geoStats.muleTotal, color:"#8b5cf6", sub:`${Math.round(geoStats.muleTotal/Math.max(geoStats.totalAccounts,1)*100)}% of total`, icon:"🎯"},
          {label:"Critical Risk", val:geoStats.critCount, color:"#ef4444", sub:"Score > 85",    icon:"⚡"},
          {label:"High Risk",     val:geoStats.highCount, color:"#f97316", sub:"Score 45–85",   icon:"🔴"},
          {label:"Jurisdictions", val:geoStats.uniqueLocations.length, color:"#60a5fa", sub:"Unique cities", icon:"🌍"},
        ].map((s,i)=>(
          <div key={i} className="card" style={{padding:"11px 14px",borderLeft:`3px solid ${s.color}`,display:"flex",alignItems:"center",gap:10}}>
            <div style={{fontSize:20}}>{s.icon}</div>
            <div>
              <div className="mono" style={{fontSize:20,fontWeight:800,color:s.color,lineHeight:1}}>{s.val}</div>
              <div style={{fontSize:11,color:"var(--text2)",marginTop:2}}>{s.label}</div>
              <div style={{fontSize:10,color:"var(--text3)",marginTop:1}}>{s.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Map + sidebar */}
      <div style={{padding:"0 18px 18px",display:"grid",gridTemplateColumns:"minmax(0,1fr) 268px",gap:12}}>

        <div className="card" style={{padding:0,overflow:"hidden",display:"flex",flexDirection:"column",position:"relative"}}>
          {/* Floating controls */}
          <div style={{position:"absolute",top:10,left:10,zIndex:500,display:"flex",flexDirection:"column",gap:7}}>
            <div style={{background:"rgba(8,18,36,0.92)",backdropFilter:"blur(12px)",borderRadius:12,border:"1px solid rgba(255,255,255,0.08)",padding:"8px 10px",display:"flex",flexDirection:"column",gap:4,boxShadow:"0 6px 24px rgba(0,0,0,0.6)"}}>
              <div style={{fontSize:9,fontWeight:700,color:"#475569",textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:2}}>Filter</div>
              {[["all","All",geoStats.totalAccounts,"#64748b"],["mule","Mules",geoStats.muleTotal,"#8b5cf6"],["critical","Critical",geoStats.critCount,"#ef4444"],["high","High+Crit",geoStats.highCount+geoStats.critCount,"#f97316"],["medium","Medium",geoStats.medCount,"#f59e0b"]].map(([v,l,c,col])=>(
                <button key={v} onClick={()=>setFilter(v)}
                  style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"5px 9px",borderRadius:8,border:`1px solid ${filter===v?col+"60":"rgba(255,255,255,0.06)"}`,background:filter===v?col+"20":"transparent",cursor:"pointer",fontFamily:"inherit",transition:"all 0.15s",minWidth:130}}>
                  <span style={{fontSize:12,fontWeight:600,color:filter===v?col:"#94a3b8"}}>{l}</span>
                  <span style={{fontSize:10,padding:"1px 5px",borderRadius:8,background:filter===v?col+"33":"rgba(255,255,255,0.06)",color:filter===v?col:"#475569",fontWeight:700,fontFamily:"monospace"}}>{c}</span>
                </button>
              ))}
            </div>
            <div style={{background:"rgba(8,18,36,0.92)",backdropFilter:"blur(12px)",borderRadius:12,border:"1px solid rgba(255,255,255,0.08)",padding:"8px 10px",display:"flex",flexDirection:"column",gap:4,boxShadow:"0 6px 24px rgba(0,0,0,0.6)"}}>
              <div style={{fontSize:9,fontWeight:700,color:"#475569",textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:2}}>Map Layer</div>
              {Object.entries(TILE_LABELS).map(([k,l])=>(
                <button key={k} onClick={()=>setMapStyle(k)}
                  style={{padding:"5px 9px",borderRadius:8,border:`1px solid ${mapStyle===k?"rgba(99,102,241,0.6)":"rgba(255,255,255,0.06)"}`,background:mapStyle===k?"rgba(99,102,241,0.2)":"transparent",cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:600,color:mapStyle===k?"#818cf8":"#94a3b8",transition:"all 0.15s",textAlign:"left"}}>
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div style={{position:"absolute",top:10,right:10,zIndex:500,background:"rgba(8,18,36,0.92)",backdropFilter:"blur(10px)",borderRadius:10,border:"1px solid rgba(255,255,255,0.08)",padding:"6px 12px",fontSize:11,color:"#94a3b8"}}>
            <span className="mono" style={{color:"#6366f1",fontWeight:800}}>{shownCount}</span> {geoStats.hasLocations ? "jurisdictions plotted" : "locations in dataset"}
          </div>

          {/* Clean overlay notice when dataset contains no geographic location data */}
          {analysisResult && !geoStats.hasLocations && (
            <div style={{position:"absolute",inset:0,background:"rgba(10,22,40,0.88)",backdropFilter:"blur(5px)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:500,flexDirection:"column",padding:28,textAlign:"center",gap:12}}>
              <div style={{fontSize:40}}>📍</div>
              <div style={{fontSize:16,fontWeight:800,color:"#f1f5f9"}}>No Location Columns in Dataset</div>
              <div style={{fontSize:13,color:"#94a3b8",maxWidth:440,lineHeight:1.6}}>
                This dataset contains account IDs, transaction amounts, and timestamps without physical city or country names. Dummy pins have been omitted to prevent map lag and false placement.
              </div>
              <div style={{display:"flex",gap:10,marginTop:8}}>
                <button className="btn btn-primary" style={{fontSize:12}} onClick={()=>setTab("network")}>
                  <Ic.Network/> View Money Flow Graph
                </button>
                <button className="btn btn-ghost" style={{fontSize:12}} onClick={()=>setTab("risk")}>
                  <Ic.Scan/> Risk Report
                </button>
              </div>
            </div>
          )}

          {mapError ? (
            <div style={{position:"absolute",inset:0,background:"var(--surface)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:600,flexDirection:"column",padding:24,textAlign:"center",gap:10}}>
              <div style={{fontSize:32}}>📡</div>
              <div style={{fontSize:14,fontWeight:700,color:"var(--text)"}}>Offline Map Mode</div>
              <div style={{fontSize:12,color:"var(--text2)",maxWidth:380}}>{mapError}</div>
              <button className="btn btn-ghost" style={{fontSize:11,marginTop:4}} onClick={()=>setMapError("")}>Dismiss</button>
            </div>
          ) : (!ready || geocoding) ? (
            <div style={{position:"absolute",inset:0,background:"var(--surface)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:600,flexDirection:"column",gap:10}}>
              <div style={{width:32,height:32,border:"3px solid var(--border)",borderTopColor:"#a78bfa",borderRadius:"50%",animation:"spin 0.7s linear infinite"}}/>
              <div style={{fontSize:12,color:"var(--text2)"}}>{!ready ? "Loading map…" : "📍 Geocoding locations via OpenStreetMap…"}</div>
              {geocoding && <div style={{fontSize:11,color:"var(--text3)"}}>Resolving real-world coordinates for your data</div>}
            </div>
          ) : null}

          <div ref={mapRef} style={{flex:1,minHeight:530}}/>

          <div style={{padding:"8px 14px",borderTop:"1px solid var(--border)",display:"flex",gap:12,alignItems:"center",flexWrap:"wrap",flexShrink:0,background:"var(--surface)"}}>
            {[["#ef4444","Critical"],["#f97316","High"],["#f59e0b","Medium"],["#22c55e","Low"],["#a78bfa","Mule"]].map(([c,l])=>(
              <div key={l} style={{display:"flex",alignItems:"center",gap:5,fontSize:11,color:"var(--text2)"}}>
                <div style={{width:9,height:9,borderRadius:"50%",background:c,boxShadow:`0 0 5px ${c}99`,flexShrink:0}}/>{l}
              </div>
            ))}
            <div style={{marginLeft:"auto",fontSize:10,color:"var(--text3)"}}>
              <span style={{color:"#a78bfa"}}>╌╌●╌╌</span> Money flow · Numbers = account count
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div style={{display:"flex",flexDirection:"column",gap:10,overflowY:"auto"}}>
          {selLoc&&(
            <div className="card anim-scalein" style={{padding:0,border:`1px solid ${selLoc.color}55`}}>
              <div style={{padding:"10px 13px",borderBottom:"1px solid var(--border)",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                <div><div style={{fontSize:12,fontWeight:700,color:"var(--text)"}}>📍 {selLoc.loc}</div>
                  <div style={{fontSize:10,color:"var(--text3)",marginTop:1}}>{selLoc.totalCount ?? selLoc.accs.length} accounts</div></div>
                <button className="btn btn-ghost" style={{padding:"3px 7px",fontSize:11}} onClick={()=>setSelLoc(null)}>✕</button>
              </div>
              {selLoc.accs.slice(0,4).map((a,idx)=>(
                <div key={a.id} style={{padding:"7px 13px",borderBottom:idx<Math.min(selLoc.accs.length,4)-1?"1px solid var(--border)":"none",display:"flex",alignItems:"center",gap:7}}>
                  <div style={{width:7,height:7,borderRadius:"50%",background:riskColor(a.riskLevel),flexShrink:0}}/>
                  <div style={{flex:1,minWidth:0}}>
                    <div className="mono" style={{fontSize:11,fontWeight:700,color:"var(--text)"}}>{a.id}</div>
                    <div style={{fontSize:10,color:"var(--text3)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.name}</div>
                  </div>
                  <span className="mono" style={{fontSize:11,fontWeight:700,color:riskColor(a.riskLevel)}}>{a.riskScore}%</span>
                  {a.isMule&&<span style={{fontSize:9,padding:"1px 5px",borderRadius:8,background:"rgba(124,58,237,0.2)",color:"#a78bfa",border:"1px solid rgba(167,139,250,0.3)"}}>MULE</span>}
                </div>
              ))}
            </div>
          )}

          <div className="card" style={{padding:0}}>
            <div style={{padding:"10px 13px",borderBottom:"1px solid var(--border)"}}>
              <div style={{fontSize:12,fontWeight:700,color:"var(--text)"}}>🎯 Mule Accounts</div>
              <div style={{fontSize:10,color:"var(--text2)",marginTop:1}}>{geoStats.muleTotal} candidates</div>
            </div>
            <div style={{maxHeight:200,overflowY:"auto"}}>
              {geoStats.muleAccs.length===0?<div style={{padding:"18px",textAlign:"center",color:"var(--text3)",fontSize:11}}>No mule accounts</div>
              :geoStats.muleAccs.map((a,idx)=>(
                <div key={a.id} style={{padding:"8px 13px",borderBottom:idx<geoStats.muleAccs.length-1?"1px solid var(--border)":"none",display:"flex",alignItems:"center",gap:7,cursor:"pointer",transition:"background 0.15s"}}
                  onMouseEnter={e=>e.currentTarget.style.background="var(--bg2)"}
                  onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                  <div style={{width:6,height:6,borderRadius:"50%",background:riskColor(a.riskLevel),flexShrink:0,boxShadow:`0 0 4px ${riskColor(a.riskLevel)}`}}/>
                  <div style={{flex:1,minWidth:0}}>
                    <div className="mono" style={{fontSize:11,fontWeight:700,color:"var(--text)"}}>{a.id}</div>
                    <div style={{fontSize:9,color:"var(--text3)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.name || (a.locations||[]).join(" · ") || "Account"}</div>
                  </div>
                  <span className="mono" style={{fontSize:11,fontWeight:700,color:riskColor(a.riskLevel),flexShrink:0}}>{a.riskScore}%</span>
                </div>
              ))}
              {geoStats.muleTotal > geoStats.muleAccs.length && (
                <div style={{padding:"8px 13px",textAlign:"center",fontSize:10,color:"var(--text3)",borderTop:"1px solid var(--border)"}}>
                  + {geoStats.muleTotal - geoStats.muleAccs.length} more in Risk Analysis
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div style={{fontSize:12,fontWeight:700,color:"var(--text)",marginBottom:10}}>📍 Risk Hotspots</div>
            {geoStats.hotspots.length===0?<div style={{padding:"8px 0",color:"var(--text3)",fontSize:11}}>No geographic hotspots detected</div>
            :geoStats.hotspots.map(([loc,info],idx,arr)=>(
              <div key={loc} style={{display:"flex",alignItems:"center",gap:7,padding:"6px 0",borderBottom:idx<arr.length-1?"1px solid var(--border)":"none"}}>
                <div style={{fontSize:12}}>{info.hasMule?"🎯":info.maxRisk>85?"⚡":"🔴"}</div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:11,fontWeight:600,color:"var(--text)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{loc}</div>
                  <div style={{fontSize:9,color:"var(--text3)"}}>{info.count} acct{info.count>1?"s":""}</div>
                </div>
                <div className="mono" style={{fontSize:11,fontWeight:700,color:info.maxRisk>85?"#ef4444":info.maxRisk>=45?"#f97316":"#f59e0b",flexShrink:0}}>{info.maxRisk}%</div>
              </div>
            ))}
          </div>

          <div className="card">
            <div style={{fontSize:12,fontWeight:700,color:"var(--text)",marginBottom:9}}>🔗 Flow Summary</div>
            {[["Cross-border links",Math.max(geoStats.muleTotal*2,3),"var(--text)"],["Jurisdictions",geoStats.uniqueLocations.length,"var(--text)"],["Offshore nodes",geoStats.offshoreCount,"#ef4444"],["Active corridors",geoStats.muleTotal>0?Math.ceil(geoStats.muleTotal/2):0,"#f97316"]]
              .map(([k,v,col],i,arr)=>(
                <div key={k} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderBottom:i<arr.length-1?"1px solid var(--border)":"none"}}>
                  <span style={{fontSize:11,color:"var(--text3)"}}>{k}</span>
                  <span className="mono" style={{fontSize:12,fontWeight:700,color:col}}>{v}</span>
                </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}




// ─── ROOT APP ──────────────────────────────────────────────────────────────────
export default function App() {
  const [tab,            setTab]            = useState("dashboard");
  const [theme,          setTheme]          = useState("dark");
  const [analysisResult, setAnalysisResult] = useState(null);
  const [sidebarOpen,    setSidebarOpen]    = useState(true);
  const [notifications,  setNotifications]  = useState([]);
  const [frozenAccounts, setFrozenAccounts] = useState(new Set());
  const [searchQuery, setSearchQuery] = useState("");

  const toggleFreeze = useCallback((accId) => {
    setFrozenAccounts(prev => {
      const next = new Set(prev);
      if (next.has(accId)) next.delete(accId);
      else next.add(accId);
      return next;
    });
  }, []);

  const SW = sidebarOpen ? 234 : 56; // sidebar width

  // Fix: Apply all CSS vars to document.documentElement — this makes BOTH nav and content obey theme
  useEffect(() => {
    const vars = THEMES[theme];
    const root = document.documentElement;
    Object.entries(vars).forEach(([k,v]) => root.style.setProperty(k, v));
    // Also set body bg directly to prevent flash
    document.body.style.background = vars["--bg"];
    document.body.style.color      = vars["--text"];
  }, [theme]);

  const handleDataLoaded = useCallback(async (rows, meta = {}, onProgress) => {
    const result = await analyzeTransactions(rows, onProgress);
    if (result) {
      result.isSample = Boolean(meta.isSample);
    }
    setAnalysisResult(result);
    setNotifications(buildNotifications(result));
    setTab("risk");
  }, []);

  const handleResetData = useCallback(() => {
    setAnalysisResult(null);
    setNotifications([]);
    setFrozenAccounts(new Set());
    setSearchQuery("");
  }, []);

  const renderTab = () => {
    switch(tab) {
      case "dashboard": return (
        <DashboardTab
          theme={theme}
          analysisResult={analysisResult}
          setTab={setTab}
          onLoadSample={() => handleDataLoaded(SAMPLE_DATA, { isSample: true })}
          onReset={handleResetData}
        />
      );
      case "import":    return (
        <ImportTab
          onDataLoaded={handleDataLoaded}
          analysisResult={analysisResult}
          onReset={handleResetData}
        />
      );
      case "risk":      return <RiskAnalysisTab analysisResult={analysisResult} setTab={setTab}/>;
      case "network":   return <NetworkTab analysisResult={analysisResult}/>;
      case "geomap":    return <GeoMapTab analysisResult={analysisResult} setTab={setTab}/>;
      case "ai":        return <AITab analysisResult={analysisResult}/>;
      case "settings":  return <SettingsTab theme={theme} setTheme={setTheme}/>;
      default:          return (
        <DashboardTab
          theme={theme}
          analysisResult={analysisResult}
          setTab={setTab}
          onLoadSample={() => handleDataLoaded(SAMPLE_DATA, { isSample: true })}
          onReset={handleResetData}
        />
      );
    }
  };

  const toggleSidebar = useCallback(() => setSidebarOpen(o => !o), []);

  return (
    <AppCtx.Provider value={{ theme, setTheme, toggleSidebar, notifications, setNotifications, frozenAccounts, toggleFreeze, searchQuery, setSearchQuery, setTab }}>
      <style>{GLOBAL_CSS}</style>
      <div style={{display:"flex",height:"100vh",overflow:"hidden",background:"var(--bg)",color:"var(--text)",transition:"background 0.25s,color 0.25s"}}>
        {/* Animated background */}
        <AnimatedBackground theme={theme} sidebarWidth={SW}/>

        <Sidebar tab={tab} setTab={setTab} theme={theme} setTheme={setTheme} open={sidebarOpen} setOpen={setSidebarOpen}/>

        <div style={{marginLeft:SW,flex:1,height:"100vh",display:"flex",flexDirection:"column",position:"relative",zIndex:1,overflow:"hidden",transition:"margin-left 0.25s cubic-bezier(0.4,0,0.2,1)"}}>
          <div key={tab} style={{flex:1,overflowY:"auto",overflowX:"hidden",display:"flex",flexDirection:"column"}}>
            {renderTab()}
          </div>
        </div>
      </div>
    </AppCtx.Provider>
  );
}

