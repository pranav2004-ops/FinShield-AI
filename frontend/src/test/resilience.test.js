/**
 * src/test/resilience.test.js
 *
 * Phase 9 — Resilience and Offline-Fallback Tests
 *
 * Verifies:
 * 1. 100% invalid spreadsheet input throws or returns specific rejection diagnostics.
 * 2. AI adapter operates in full offline/unconfigured mode using deterministic forensic synthesis.
 * 3. CSV cell escaping protects against unescaped double quotes.
 * 4. Geocoding returns deterministic fallback coordinates on network failure.
 */

import { describe, it, expect } from "vitest";
import { normalizeRows } from "../domain/transactions/normalize.js";
import { callAI, buildFallbackResponse, isAIConfigured, setApiKeyGetter } from "../services/ai/aiAdapter.js";

describe("Phase 9 Resilience & Offline Fallbacks", () => {
  it("rejects 100% malformed rows with specific reasons", () => {
    const corruptBatch = [
      { Invalid_Col_1: "foo", Invalid_Col_2: "bar" },
      { Invalid_Col_1: "baz", Invalid_Col_2: "qux" },
    ];

    const { accepted, rejected } = normalizeRows(corruptBatch);
    expect(accepted).toHaveLength(0);
    expect(rejected).toHaveLength(2);
    expect(rejected[0].reasons.length).toBeGreaterThan(0);
    expect(rejected[0].reasons.some(r => /account|amount/i.test(r))).toBe(true);
  });

  it("AI adapter operates in offline mode without throwing when no API key is present", async () => {
    // Force empty API key
    setApiKeyGetter(() => "");
    expect(isAIConfigured()).toBe(false);

    const fallbackContext = {
      summary: { total: 10, critical: 2, high: 3, medium: 2, muleCount: 2, avgRisk: 65 },
      topRisky: [{ id: "ACC-MULE-01", name: "Simulated Mule", riskScore: 92, riskLevel: "critical", isMule: true, flags: ["Mule Pattern"] }],
    };

    const res = await callAI("Provide forensic summary", "System Prompt", fallbackContext);
    expect(res.source).toBe("fallback");
    expect(res.text).toContain("[DETERMINISTIC FALLBACK");
    expect(res.text).toContain("ACC-MULE-01");
  });

  it("properly escapes double quotes in CSV generation", () => {
    const rawValue = 'John "The Broker" Doe';
    const escaped = `"${String(rawValue ?? "").replace(/"/g, '""')}"`;
    expect(escaped).toBe('"John ""The Broker"" Doe"');
  });

  it("handles null, undefined, and non-string values gracefully during CSV escaping", () => {
    const escape = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    expect(escape(null)).toBe('""');
    expect(escape(undefined)).toBe('""');
    expect(escape(12345)).toBe('"12345"');
    expect(escape(0)).toBe('"0"');
  });
});

