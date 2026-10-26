/**
 * formatReport.test.js — tests for report builder and exporters.
 */
import { describe, it, expect } from "vitest";
import { buildReport, reportToCSV, reportToJSON } from "../domain/reports/formatReport.js";

const MOCK_RESULT = {
  summary: {
    total: 5, critical: 1, high: 2, medium: 1, muleCount: 1,
    totalVolume: 1000000, cryptoExits: 1, nightTxs: 3, avgRisk: 62,
  },
  accounts: [
    { id:"A", name:"Alice", riskScore:88, riskLevel:"critical", isMule:false, flags:["Fan-Out","Night Activity"],
      sent:300000, received:100000, txCount:4, destinations:3, sources:1, cryptoExits:0, nightRatio:75, locations:["Mumbai","Delhi"],
      signals:[{signal:"nightActivitySignal",score:40,contribution:20,explanation:"75% night tx"}] },
    { id:"B", name:"Bob",   riskScore:65, riskLevel:"high",     isMule:true,  flags:["Relay Mule"],
      sent:100000, received:200000, txCount:2, destinations:2, sources:2, cryptoExits:1, nightRatio:50, locations:["Dubai"],
      signals:[{signal:"cryptoExitSignal",score:60,contribution:30,explanation:"Crypto exit detected"}] },
  ],
  mules: [
    { id:"B", name:"Bob", riskScore:65, riskLevel:"high", flags:["Relay Mule"], sent:100000, received:200000, txCount:2, locations:["Dubai"] },
  ],
  risky: [
    { id:"A", name:"Alice", riskScore:88, riskLevel:"critical", isMule:false, flags:["Fan-Out","Night Activity"],
      sent:300000, received:100000, txCount:4, destinations:3, sources:1, cryptoExits:0, nightRatio:75, locations:["Mumbai"],
      signals:[{signal:"nightActivitySignal",score:40,contribution:20,explanation:"75% night tx"}] },
    { id:"B", name:"Bob",   riskScore:65, riskLevel:"high",     isMule:true,  flags:["Relay Mule"],
      sent:100000, received:200000, txCount:2, destinations:2, sources:2, cryptoExits:1, nightRatio:50, locations:["Dubai"],
      signals:[{signal:"cryptoExitSignal",score:60,contribution:30,explanation:"Crypto exit detected"}] },
  ],
};

// ── buildReport ───────────────────────────────────────────────────────────────

describe("buildReport", () => {
  it("contains meta with tool name and timestamp", () => {
    const r = buildReport(MOCK_RESULT);
    expect(r.meta.tool).toBe("FinShield-AI AML Intelligence Platform");
    expect(r.meta.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });

  it("summary matches analysisResult.summary", () => {
    const r = buildReport(MOCK_RESULT);
    expect(r.summary.totalAccounts).toBe(5);
    expect(r.summary.critical).toBe(1);
    expect(r.summary.muleCount).toBe(1);
  });

  it("muleAccounts matches analysisResult.mules", () => {
    const r = buildReport(MOCK_RESULT);
    expect(r.muleAccounts.length).toBe(1);
    expect(r.muleAccounts[0].id).toBe("B");
  });

  it("highRiskAccounts contains up to 20 entries", () => {
    const r = buildReport(MOCK_RESULT);
    expect(r.highRiskAccounts.length).toBeLessThanOrEqual(20);
    expect(r.highRiskAccounts[0].id).toBe("A");
  });

  it("signalEvidence includes signal breakdown", () => {
    const r = buildReport(MOCK_RESULT);
    expect(r.signalEvidence.length).toBeGreaterThan(0);
    const sig = r.signalEvidence[0];
    expect(sig.signals[0].signal).toBeTruthy();
    expect(typeof sig.signals[0].contribution).toBe("number");
  });

  it("aiAnalysis defaults to source='none' with no options", () => {
    const r = buildReport(MOCK_RESULT);
    expect(r.aiAnalysis.source).toBe("none");
    expect(r.aiAnalysis.isFallback).toBe(true);
  });

  it("aiAnalysis reflects fallback source correctly", () => {
    const r = buildReport(MOCK_RESULT, { aiSummary: "test", aiSource: "fallback" });
    expect(r.aiAnalysis.source).toBe("fallback");
    expect(r.aiAnalysis.isFallback).toBe(true);
    expect(r.aiAnalysis.provenance).toContain("not AI-generated");
  });

  it("aiAnalysis marks gemini source as not fallback", () => {
    const r = buildReport(MOCK_RESULT, { aiSummary: "real ai text", aiSource: "gemini" });
    expect(r.aiAnalysis.isFallback).toBe(false);
    expect(r.aiAnalysis.provenance).toContain("model opinion");
  });

  it("includes caveats array", () => {
    const r = buildReport(MOCK_RESULT);
    expect(Array.isArray(r.caveats)).toBe(true);
    expect(r.caveats.length).toBeGreaterThan(0);
    expect(r.caveats.some(c => c.toLowerCase().includes("not proof"))).toBe(true);
  });

  it("includes analystNote in report", () => {
    const r = buildReport(MOCK_RESULT, { analystNote: "Analyst says: suspicious pattern" });
    expect(r.analystNote).toContain("suspicious pattern");
  });

  it("handles null analysisResult gracefully", () => {
    const r = buildReport(null);
    expect(r.summary.totalAccounts).toBe(0);
    expect(r.muleAccounts).toEqual([]);
    expect(r.highRiskAccounts).toEqual([]);
  });
});

// ── reportToCSV ───────────────────────────────────────────────────────────────

describe("reportToCSV", () => {
  it("produces CSV with header row", () => {
    const r = buildReport(MOCK_RESULT);
    const csv = reportToCSV(r);
    expect(csv).toContain("Account ID");
    expect(csv).toContain("Risk Score");
  });

  it("contains account data", () => {
    const r = buildReport(MOCK_RESULT);
    const csv = reportToCSV(r);
    expect(csv).toContain("Alice");
    expect(csv).toContain("88");
  });

  it("escapes quotes in account names", () => {
    const modResult = {
      ...MOCK_RESULT,
      risky: [{ ...MOCK_RESULT.risky[0], name: 'Say "Hello"', flags: [], signals: [], locations: [] }],
    };
    const r = buildReport(modResult);
    const csv = reportToCSV(r);
    expect(csv).toContain('Say ""Hello""');
  });

  it("produces valid CSV format (no unescaped commas in values)", () => {
    const r = buildReport(MOCK_RESULT);
    const csv = reportToCSV(r);
    const lines = csv.split("\n");
    lines.forEach(line => {
      // All values wrapped in quotes — count commas outside quotes
      const commasOutsideQuotes = line.replace(/"[^"]*"/g, "").split(",").length - 1;
      expect(commasOutsideQuotes).toBeLessThanOrEqual(13); // 14 cols = 13 commas
    });
  });
});

// ── reportToJSON ──────────────────────────────────────────────────────────────

describe("reportToJSON", () => {
  it("produces valid JSON", () => {
    const r = buildReport(MOCK_RESULT);
    expect(() => JSON.parse(reportToJSON(r))).not.toThrow();
  });

  it("JSON does not contain raw transaction row data", () => {
    const r = buildReport(MOCK_RESULT);
    const json = reportToJSON(r);
    // rawRows / normalizedRows must not leak
    expect(json).not.toContain("normalizedRows");
    expect(json).not.toContain("rawRows");
  });

  it("JSON contains caveats", () => {
    const r = buildReport(MOCK_RESULT);
    const parsed = JSON.parse(reportToJSON(r));
    expect(parsed.caveats.length).toBeGreaterThan(0);
  });
});

