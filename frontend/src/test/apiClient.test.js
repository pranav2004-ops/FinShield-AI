/**
 * mulemind/src/test/apiClient.test.js
 *
 * Phase 12 — Frontend API Client & Offline Fallback Tests
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { checkBackendHealth, saveInvestigationCase, fetchSavedCases } from "../services/api/apiClient.js";

describe("Frontend API Client & Resilience", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it("checkBackendHealth returns offline status without throwing when endpoint is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const health = await checkBackendHealth();
    expect(health.online).toBe(false);
    expect(health.neonConnected).toBe(false);
  });

  it("saveInvestigationCase gracefully falls back to local storage when backend is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

    const payload = {
      title: "Offline Ring Investigation",
      total_volume: 120000,
      mule_count: 1,
    };

    const res = await saveInvestigationCase(payload);
    expect(res.status).toBe("local_saved");
    expect(res.isLocal).toBe(true);
    expect(res.caseId).toContain("CASE-LOCAL-");

    // Verify it is retrievable via fetchSavedCases
    const cases = await fetchSavedCases();
    expect(cases.length).toBeGreaterThan(0);
    expect(cases[0].title).toBe("Offline Ring Investigation");
  });

  it("saveInvestigationCase returns remote caseId when backend succeeds", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: "success", caseId: "CASE-REMOTE-999" }),
    });

    const res = await saveInvestigationCase({ title: "Remote Case" });
    expect(res.status).toBe("success");
    expect(res.caseId).toBe("CASE-REMOTE-999");
    expect(res.isLocal).toBe(false);
  });
});
