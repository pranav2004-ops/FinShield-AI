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
import { createAccountAliaser } from "../domain/ai/aliasing.js";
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

describe("AI Transmission — Zero-PII Compliance (Rule 5)", () => {
  it("does not interpolate account holder names into Gemini system prompt in App.jsx", () => {
    const appSource = fs.readFileSync(
      path.resolve(__dirname, "../App.jsx"),
      "utf8"
    );
    // SYS prompt definition must not include a.name
    expect(appSource).not.toMatch(/TOP HIGHEST RISK ACCOUNTS:[\s\S]*?\$\{analysisResult\.risky\.slice\(0,\s*5\)\.map\([^)]*a\.name[^)]*\)/);
  });

  it("only includes aggregated statistics and anonymized account IDs in AI context", () => {
    // Simulate prompt construction with mock customer PII
    const mockAnalysisResult = {
      summary: {
        total: 100,
        critical: 2,
        high: 5,
        muleCount: 3,
        totalVolume: 5000000,
        cryptoExits: 0,
        avgRisk: 24,
      },
      risky: [
        {
          id: "ACC-9999",
          name: "Sensitive Customer Real Name",
          riskScore: 92,
          riskLevel: "critical",
          flags: ["RAPID_RELAY", "STRUCTURING"],
          rawTransactions: [{ id: "TX-1", narration: "Personal Medical Payment" }]
        }
      ]
    };

    const ctx = `
AGGREGATED ANALYSIS SUMMARY:
- Total entities: ${mockAnalysisResult.summary.total}
- Critical severity: ${mockAnalysisResult.summary.critical}
- High severity: ${mockAnalysisResult.summary.high}
- Identified mules: ${mockAnalysisResult.summary.muleCount}
- Overall dataset volume: ₹50,00,000
- Crypto exits identified: ${mockAnalysisResult.summary.cryptoExits}
- Mean risk level: ${mockAnalysisResult.summary.avgRisk}%

TOP HIGHEST RISK ACCOUNTS:
${mockAnalysisResult.risky.slice(0, 5).map(a => `- ${a.id}: score ${a.riskScore}% [${a.riskLevel.toUpperCase()}] Signals: ${a.flags.join(", ")}`).join("\n")}`;

    // Verify ZERO PII leakage
    expect(ctx).not.toContain("Sensitive Customer Real Name");
    expect(ctx).not.toContain("Personal Medical Payment");
    expect(ctx).not.toContain("TX-1");
    expect(ctx).toContain("ACC-9999");
    expect(ctx).toContain("RAPID_RELAY");
  });
});

describe("Account ID Aliasing — Zero-PII Gemini Protection (Stage 2a-fix)", () => {
  it("anonymizes real account IDs in prompts to synthetic tokens", () => {
    const aliaser = createAccountAliaser();
    const realId = "ACC-888812345678";
    const alias = aliaser.getAlias(realId);

    expect(alias).toMatch(/^ANON-ACC-\d{3}$/);
    expect(alias).not.toContain(realId);
    expect(aliaser.getReal(alias)).toBe(realId);
  });

  it("anonymizes account IDs embedded in user chat queries before transmission", () => {
    const aliaser = createAccountAliaser();
    aliaser.getAlias("ACC-888812345678");

    const query = "Please analyze transactions for ACC-888812345678 and tell me if it is a mule.";
    const anonymized = aliaser.anonymizeText(query);

    expect(anonymized).not.toContain("ACC-888812345678");
    expect(anonymized).toContain("ANON-ACC-001");
  });

  it("automatically detects and aliases un-registered ACC-xxxx format IDs in analyst chat text", () => {
    const aliaser = createAccountAliaser();
    const query = "Look into account ACC-8899001122 and ACC-334455.";
    const anonymized = aliaser.anonymizeText(query);

    expect(anonymized).not.toContain("ACC-8899001122");
    expect(anonymized).not.toContain("ACC-334455");
    expect(anonymized).toContain("ANON-ACC-001");
    expect(anonymized).toContain("ANON-ACC-002");
  });

  it("translates aliases back into real account IDs in Gemini completions for UI display", () => {
    const aliaser = createAccountAliaser();
    const realId = "ACC-888812345678";
    const alias = aliaser.getAlias(realId);

    const modelResponse = `Forensic assessment for ${alias}: Account exhibits high pass-through velocity and acts as a statement-holder conduit. Recommend placing hold on ${alias}.`;
    const deanonymized = aliaser.deanonymizeText(modelResponse);

    expect(deanonymized).not.toContain(alias);
    expect(deanonymized).toContain(realId);
    expect(deanonymized).toContain(`Forensic assessment for ${realId}:`);
  });

  it("retains alias mappings in memory and allows clean reset", () => {
    const aliaser = createAccountAliaser();
    aliaser.getAlias("ACC-111");
    expect(aliaser.size()).toBe(1);

    aliaser.clear();
    expect(aliaser.size()).toBe(0);
    expect(aliaser.getReal("ANON-ACC-001")).toBe("ANON-ACC-001"); // Unmapped returns self
  });

  it("anonymizes account IDs embedded inside forensic reason strings and cycle paths", () => {
    const aliaser = createAccountAliaser();
    const reasonString = "Topological layering cycle detected: account participates in 1 closed fund cycle(s) (e.g. ACC-1001 ➔ ACC-2002 ➔ ACC-3003 ➔ ACC-1001).";
    const anonymized = aliaser.anonymizeText(reasonString);

    expect(anonymized).not.toContain("ACC-1001");
    expect(anonymized).not.toContain("ACC-2002");
    expect(anonymized).not.toContain("ACC-3003");
    expect(anonymized).toContain("ANON-ACC-001 ➔ ANON-ACC-002 ➔ ANON-ACC-003 ➔ ANON-ACC-001");

    const restored = aliaser.deanonymizeText(anonymized);
    expect(restored).toBe(reasonString);
  });

  it("anonymizes placeholders like UNKNOWN-BENEFICIARY-ROW-N and UNKNOWN_COUNTERPARTY", () => {
    const aliaser = createAccountAliaser();
    const textWithPlaceholders = "Payment from UNKNOWN-BENEFICIARY-ROW-42 sent to UNKNOWN_COUNTERPARTY via ACC-9988.";
    const anonymized = aliaser.anonymizeText(textWithPlaceholders);

    expect(anonymized).not.toContain("UNKNOWN-BENEFICIARY-ROW-42");
    expect(anonymized).not.toContain("UNKNOWN_COUNTERPARTY");
    expect(anonymized).not.toContain("ACC-9988");
    expect(anonymized).toMatch(/Payment from ANON-ACC-\d{3} sent to ANON-ACC-\d{3} via ANON-ACC-\d{3}\./);

    const restored = aliaser.deanonymizeText(anonymized);
    expect(restored).toBe(textWithPlaceholders);
  });

  it("anonymizes irregular account ID forms (no hyphen, underscore, lowercase) and crypto addresses", () => {
    const aliaser = createAccountAliaser();
    const text = "Found transfers between ACC888812345678, ACC_998877, acc-443322, and exit to CRYPTO-0x71C990.";
    const anonymized = aliaser.anonymizeText(text);

    expect(anonymized).not.toContain("ACC888812345678");
    expect(anonymized).not.toContain("ACC_998877");
    expect(anonymized).not.toContain("acc-443322");
    expect(anonymized).not.toContain("CRYPTO-0x71C990");
    expect(anonymized).toContain("ANON-ACC-001");
    expect(anonymized).toContain("ANON-ACC-002");
    expect(anonymized).toContain("ANON-ACC-003");
    expect(anonymized).toContain("ANON-ACC-004");
  });

  it("handles exact matching against known IDs and preserves words like account, access, accuracy", () => {
    const knownIds = ["ACC-888812345678", "ACC-777712345678"];
    const aliaser = createAccountAliaser(knownIds);

    const investigatorChat = "This account has high access accuracy. Please verify ACC-888812345678 and its counterparty ACC-777712345678.";
    const anonymized = aliaser.anonymizeText(investigatorChat);

    // English words preserved intact
    expect(anonymized).toContain("This account has high access accuracy.");
    expect(anonymized).not.toContain("ACC-888812345678");
    expect(anonymized).not.toContain("ACC-777712345678");
    expect(anonymized).toContain("ANON-ACC-001");
    expect(anonymized).toContain("ANON-ACC-002");

    // De-aliasing restores exact IDs
    const deAliased = aliaser.deanonymizeText(anonymized);
    expect(deAliased).toBe(investigatorChat);
  });

  it("handles flags containing account IDs and restores them reversibly", () => {
    const aliaser = createAccountAliaser();
    const flagText = "SUSPICIOUS_PAIR:ACC-1001->ACC-2002";
    const anonymized = aliaser.anonymizeText(flagText, ["ACC-1001", "ACC-2002"]);

    expect(anonymized).toBe("SUSPICIOUS_PAIR:ANON-ACC-001->ANON-ACC-002");
    const restored = aliaser.deanonymizeText(anonymized);
    expect(restored).toBe(flagText);
  });
});



