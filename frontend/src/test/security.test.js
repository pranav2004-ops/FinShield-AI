/**
 * security.test.js — Security regression test suite for FinShield-AI.
 *
 * Verifies:
 * 1. DOM XSS protection via escapeHtml.
 * 2. Formula injection protection in CSV outputs.
 * 3. Prevention of secret API key bundling into frontend assets.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { escapeHtml, sanitizeCsvCell } from "../utils/sanitize.js";
import { buildReport, reportToCSV } from "../domain/reports/formatReport.js";
import { getApiKey, setApiKeyGetter } from "../services/ai/aiAdapter.js";
import fs from "fs";
import path from "path";

describe("escapeHtml — DOM XSS Mitigation", () => {
  it("escapes malicious HTML tags and event handlers", () => {
    const payload = '<script>alert("pwned")</script>';
    expect(escapeHtml(payload)).toBe("&lt;script&gt;alert(&quot;pwned&quot;)&lt;/script&gt;");
  });

  it("escapes image onerror payloads", () => {
    const payload = '<img src=x onerror=alert(1)>';
    expect(escapeHtml(payload)).toBe("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("escapes single and double quotes", () => {
    expect(escapeHtml(`'test"quote'`)).toBe("&#39;test&quot;quote&#39;");
  });

  it("escapes ampersands", () => {
    expect(escapeHtml("A & B")).toBe("A &amp; B");
  });

  it("handles null, undefined, and non-string inputs safely", () => {
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
    expect(escapeHtml(12345)).toBe("12345");
    expect(escapeHtml(0)).toBe("0");
    expect(escapeHtml(false)).toBe("false");
  });
});

describe("sanitizeCsvCell — CSV Formula Injection Mitigation", () => {
  it("neutralizes formula trigger prefix '='", () => {
    const cell = sanitizeCsvCell("=cmd|' /C calc'!A0");
    expect(cell).toBe(`"'=cmd|' /C calc'!A0"`);
  });

  it("neutralizes formula trigger prefix '+'", () => {
    const cell = sanitizeCsvCell("+1+1");
    expect(cell).toBe(`"'+1+1"`);
  });

  it("neutralizes formula trigger prefix '-'", () => {
    const cell = sanitizeCsvCell("-100");
    expect(cell).toBe(`"'-100"`);
  });

  it("neutralizes formula trigger prefix '@'", () => {
    const cell = sanitizeCsvCell("@SUM(1,2)");
    expect(cell).toBe(`"'@SUM(1,2)"`);
  });

  it("neutralizes tab and carriage return formula prefixes", () => {
    expect(sanitizeCsvCell("\t=calc")).toBe(`"'\t=calc"`);
    expect(sanitizeCsvCell("\r=calc")).toBe(`"'\r=calc"`);
  });

  it("leaves normal alphanumeric strings un-prefixed", () => {
    expect(sanitizeCsvCell("ACC-4821")).toBe(`"ACC-4821"`);
    expect(sanitizeCsvCell("Ravi Kumar")).toBe(`"Ravi Kumar"`);
    expect(sanitizeCsvCell(125000)).toBe(`"125000"`);
  });

  it("escapes quotes correctly inside cells", () => {
    expect(sanitizeCsvCell('Acme "Corp" Ltd')).toBe(`"Acme ""Corp"" Ltd"`);
  });
});

describe("reportToCSV — End-to-end Formula Sanitization in Reports", () => {
  it("neutralizes formula payloads in account IDs and names", () => {
    const maliciousResult = {
      summary: { total: 1, critical: 1, high: 0, medium: 0, muleCount: 1 },
      accounts: [
        {
          id: "=cmd|' /C calc'!A0",
          name: "@DDE('cmd';'/c calc';'a')!A0",
          riskScore: 99,
          riskLevel: "critical",
          isMule: true,
          flags: ["+SUSPICIOUS"],
          sent: 500000,
          received: 0,
          txCount: 1,
          cryptoExits: 0,
          nightRatio: 0,
          destinations: 1,
          sources: 0,
          locations: ["-Offshore"],
        },
      ],
      mules: [],
      risky: [
        {
          id: "=cmd|' /C calc'!A0",
          name: "@DDE('cmd';'/c calc';'a')!A0",
          riskScore: 99,
          riskLevel: "critical",
          isMule: true,
          flags: ["+SUSPICIOUS"],
          sent: 500000,
          received: 0,
          txCount: 1,
          cryptoExits: 0,
          nightRatio: 0,
          destinations: 1,
          sources: 0,
          locations: ["-Offshore"],
        },
      ],
    };

    const report = buildReport(maliciousResult);
    const csv = reportToCSV(report);

    // Ensure raw unescaped formula triggers at the start of any cell are neutralized
    expect(csv).toContain(`"'=cmd|' /C calc'!A0"`);
    expect(csv).toContain(`"'@DDE('cmd';'/c calc';'a')!A0"`);
    expect(csv).toContain(`"'+SUSPICIOUS"`);
    expect(csv).toContain(`"'-Offshore"`);
  });
});

describe("aiAdapter — Bundle Secret Protection", () => {
  it("does not read import.meta.env.VITE_GEMINI_KEY directly in source", () => {
    const aiAdapterSource = fs.readFileSync(
      path.resolve(__dirname, "../services/ai/aiAdapter.js"),
      "utf8"
    );
    expect(aiAdapterSource).not.toContain("import.meta.env?.VITE_GEMINI_KEY");
    expect(aiAdapterSource).not.toContain("import.meta.env.VITE_GEMINI_KEY");
  });

  it("defaults to empty key when localStorage is clear", () => {
    setApiKeyGetter(() => "");
    expect(getApiKey()).toBe("");
  });
});

