/**
 * e2eFlow.test.js — End-to-end integration test of the AML pipeline.
 *
 * Exercises the entire pipeline:
 * Raw Import -> Normalization -> File Validation -> Deterministic Scoring -> Graph Construction -> Investigation Dossier Export
 */
import { describe, it, expect } from "vitest";
import { normalizeRows } from "../domain/transactions/normalize.js";
import { validateFileStructure, buildImportSummary } from "../domain/transactions/validate.js";
import { scoreAccount } from "../domain/risk/score.js";
import { buildGraph, layoutNodes } from "../domain/graph/buildGraph.js";
import { buildAdjacency, findPaths, getNeighbors, detectCycles } from "../domain/graph/paths.js";
import { buildReport, reportToCSV, reportToJSON } from "../domain/reports/formatReport.js";

describe("E2E AML Investigation Workflow", () => {
  it("processes synthetic bank batch, scores mules, generates graph, and exports report", () => {
    // 1. Raw CSV-like messy batch input (with extra whitespace, night transactions, and near-threshold amounts)
    const rawBatch = [
      { "From Account": "ACC-9901", "To Account": "ACC-4821", "Amount": " 95000 ", "Timestamp": "2025-01-15 02:30", "Location": "Mumbai" },
      { "From Account": "ACC-4821", "To Account": "ACC-1192", "Amount": 45000, "Timestamp": "2025-01-15 03:00", "Location": "Delhi" },
      { "From Account": "ACC-4821", "To Account": "ACC-7731", "Amount": 48000, "Timestamp": "2025-01-15 03:15", "Location": "Delhi" },
      { "From Account": "ACC-4821", "To Account": "CRYPTO-OUTLET-USDT", "Amount": 12000, "Timestamp": "2025-01-15 03:45", "Location": "Unknown" },
      { "From Account": "ACC-1192", "To Account": "ACC-9901", "Amount": 5000, "Timestamp": "2025-01-15 04:00", "Location": "Mumbai" }, // circular flow
      { "From Account": "ACC-8812", "To Account": "ACC-5542", "Amount": 1500, "Timestamp": "2025-01-15 14:00", "Location": "Bangalore" }
    ];

    // 2. Validate file structure
    const fileVal = validateFileStructure(rawBatch);
    expect(fileVal.valid).toBe(true);

    // 3. Normalize rows
    const norm = normalizeRows(rawBatch);
    expect(norm.accepted.length).toBe(6);
    expect(norm.rejected.length).toBe(0);

    const summary = buildImportSummary(norm, fileVal);
    expect(summary.acceptedRows).toBe(6);
    expect(summary.rejectedRows).toBe(0);

    // 4. Aggregate accounts and score
    const accs = {};
    const totalVolume = norm.accepted.reduce((sum, r) => sum + r.amount, 0);

    norm.accepted.forEach(r => {
      const init = id => {
        if (!accs[id]) accs[id] = {
          id, sent: 0, received: 0, txCount: 0,
          destinations: new Set(), sources: new Set(),
          amounts: [], hours: [], locations: new Set(),
          cryptoExits: 0
        };
      };
      init(r.fromAccount);
      init(r.toAccount);

      accs[r.fromAccount].sent += r.amount;
      accs[r.fromAccount].txCount += 1;
      accs[r.fromAccount].amounts.push(r.amount);
      accs[r.fromAccount].destinations.add(r.toAccount);
      accs[r.fromAccount].locations.add(r.location);
      if (r.toAccount.startsWith("CRYPTO")) accs[r.fromAccount].cryptoExits++;

      accs[r.toAccount].received += r.amount;
      accs[r.toAccount].sources.add(r.fromAccount);

      if (r.timestampValid && r.timestamp) {
        const h = new Date(r.timestamp).getHours();
        accs[r.fromAccount].hours.push(h);
      }
    });

    const scored = Object.values(accs).map(a => {
      const aggregate = {
        id: a.id,
        sent: a.sent,
        received: a.received,
        txCount: a.txCount,
        amounts: a.amounts,
        hours: a.hours,
        locations: [...a.locations],
        cryptoExits: a.cryptoExits,
        fanOut: a.destinations.size,
        fanIn: a.sources.size
      };
      const scoreData = scoreAccount(aggregate, totalVolume);
      return {
        ...aggregate,
        name: a.id,
        ...scoreData,
        isMule: a.destinations.size >= 2 && a.sources.size >= 1 && a.sent > 0 && a.received > 0
      };
    });

    // Verify relay account detection
    const relay = scored.find(a => a.id === "ACC-4821");
    expect(relay).toBeDefined();
    expect(relay.riskScore).toBeGreaterThan(45);
    expect(relay.isMule).toBe(true);

    // 5. Construct directed graph
    const { nodes, edges } = buildGraph(norm.accepted, scored);
    expect(nodes.length).toBe(Object.keys(accs).length);
    expect(edges.length).toBe(6);

    const layout = layoutNodes(nodes, edges);
    expect(layout.length).toBe(nodes.length);

    // 6. Explore multi-hop paths and detect circular money flow
    const adj = buildAdjacency(edges);
    const { paths } = findPaths("ACC-9901", adj.outbound, 4);
    expect(paths.length).toBeGreaterThan(0);

    // Cycle detection check (ACC-9901 -> ACC-4821 -> ACC-1192 -> ACC-9901)
    const hasCycle = paths.some(p => p.some(step => step.startsWith("↺")));
    expect(hasCycle).toBe(true);

    // 7. Generate exportable investigation report
    const mockAnalysisResult = {
      summary: {
        total: nodes.length,
        critical: scored.filter(s => s.riskLevel === "critical").length,
        high: scored.filter(s => s.riskLevel === "high").length,
        medium: scored.filter(s => s.riskLevel === "medium").length,
        muleCount: scored.filter(s => s.isMule).length,
        totalVolume,
        cryptoExits: 1,
        nightTxs: 5,
        avgRisk: 50
      },
      accounts: scored,
      mules: scored.filter(s => s.isMule),
      risky: scored.filter(s => s.riskScore >= 40)
    };

    const report = buildReport(mockAnalysisResult, {
      analystNote: "Flagged during night-hour sweep. Structuring and crypto exit confirmed.",
      aiSource: "fallback"
    });

    expect(report.summary.muleCount).toBe(1);
    expect(report.aiAnalysis.isFallback).toBe(true);
    expect(report.caveats.length).toBeGreaterThan(0);

    // 8. Test file exports
    const csvContent = reportToCSV(report);
    expect(csvContent).toContain("ACC-4821");
    expect(csvContent).toContain("Yes"); // Mule candidate

    const jsonContent = reportToJSON(report);
    const parsedJson = JSON.parse(jsonContent);
    expect(parsedJson.meta.tool).toBe("FinShield-AI AML Intelligence Platform");
    expect(parsedJson.analystNote).toContain("Structuring and crypto exit confirmed.");
  });
});
