/**
 * src/test/validate.test.js
 *
 * Unit tests for file-level validation (validateFileStructure)
 * and import summary generation (buildImportSummary).
 */

import { describe, it, expect } from "vitest";
import { validateFileStructure, buildImportSummary } from "../domain/transactions/validate.js";

// ─── validateFileStructure ────────────────────────────────────────────────────────
describe("validateFileStructure", () => {
  it("accepts file with required columns present", () => {
    const rows = [{ From_Account: "A", To_Account: "B", Amount: "100" }];
    const { valid, errors } = validateFileStructure(rows);
    expect(valid).toBe(true);
    expect(errors).toHaveLength(0);
  });

  it("rejects empty array", () => {
    const { valid, errors } = validateFileStructure([]);
    expect(valid).toBe(false);
    expect(errors.some(e => /empty/i.test(e))).toBe(true);
  });

  it("rejects file missing From_Account", () => {
    const rows = [{ To_Account: "B", Amount: "100" }];
    const { valid, errors } = validateFileStructure(rows);
    expect(valid).toBe(false);
    expect(errors.some(e => /fromAccount/i.test(e))).toBe(true);
  });

  it("rejects file missing To_Account", () => {
    const rows = [{ From_Account: "A", Amount: "100" }];
    const { valid, errors } = validateFileStructure(rows);
    expect(valid).toBe(false);
    expect(errors.some(e => /toAccount/i.test(e))).toBe(true);
  });

  it("rejects file missing Amount", () => {
    const rows = [{ From_Account: "A", To_Account: "B" }];
    const { valid, errors } = validateFileStructure(rows);
    expect(valid).toBe(false);
    expect(errors.some(e => /amount/i.test(e))).toBe(true);
  });

  it("issues a warning (not error) for missing timestamp column", () => {
    const rows = [{ From_Account: "A", To_Account: "B", Amount: "100" }];
    const { valid, warnings } = validateFileStructure(rows);
    expect(valid).toBe(true);  // timestamp is not required
    expect(warnings.some(w => /timestamp/i.test(w))).toBe(true);
  });

  it("issues a warning for missing location column", () => {
    const rows = [{ From_Account: "A", To_Account: "B", Amount: "100" }];
    const { warnings } = validateFileStructure(rows);
    expect(warnings.some(w => /location/i.test(w))).toBe(true);
  });

  it("accepts column aliases for required fields", () => {
    const rows = [{ Sender: "A", Receiver: "B", Value: "100" }];
    const { valid } = validateFileStructure(rows);
    expect(valid).toBe(true);
  });

  it("accepts bank statement (SOA) format with Ac_No, Dr_Amt, Cr_Amt", () => {
    const rows = [{ Ac_No: "12345", Dr_Amt: "100", Cr_Amt: "0", Narration: "TXN-1" }];
    const { valid, errors } = validateFileStructure(rows);
    expect(valid).toBe(true);
    expect(errors).toHaveLength(0);
  });

  it("accepts bank statement (SOA) format with ACCOUNT NO, DEBIT AMOUNT, CREDIT AMOUNT", () => {
    const rows = [{ "ACCOUNT NO": "98765", "DEBIT AMOUNT": "500", "CREDIT AMOUNT": "0", "NARRATION": "TXN-2" }];
    const { valid, errors } = validateFileStructure(rows);
    expect(valid).toBe(true);
    expect(errors).toHaveLength(0);
  });
});

// ─── buildImportSummary ───────────────────────────────────────────────────────────
describe("buildImportSummary", () => {
  const makeNormalized = (accepted = [], rejected = [], duplicates = 0) => ({
    accepted, rejected, duplicates,
  });

  it("reports correct counts", () => {
    const normalized = makeNormalized(
      [{ id: "1" }, { id: "2" }],
      [{ sourceRow: 3, reasons: ["Amount invalid"] }],
      1,
    );
    const summary = buildImportSummary(normalized);
    expect(summary.totalRows).toBe(3);
    expect(summary.acceptedRows).toBe(2);
    expect(summary.rejectedRows).toBe(1);
    expect(summary.duplicateRows).toBe(1);
  });

  it("includes rejection details with sourceRow and reasons", () => {
    const normalized = makeNormalized(
      [],
      [{ sourceRow: 5, reasons: ["From account is missing"], raw: {} }],
    );
    const { rejectionDetails } = buildImportSummary(normalized);
    expect(rejectionDetails).toHaveLength(1);
    expect(rejectionDetails[0].sourceRow).toBe(5);
    expect(rejectionDetails[0].reasons).toContain("From account is missing");
  });

  it("passes through file validation errors and warnings", () => {
    const normalized = makeNormalized([], []);
    const fileValidation = { errors: ["File is empty"], warnings: ["No timestamp"] };
    const summary = buildImportSummary(normalized, fileValidation);
    expect(summary.errors).toContain("File is empty");
    expect(summary.warnings).toContain("No timestamp");
  });

  it("handles no file validation passed (defaults to empty arrays)", () => {
    const summary = buildImportSummary(makeNormalized());
    expect(summary.errors).toEqual([]);
    expect(summary.warnings).toEqual([]);
  });

  it("totalRows = acceptedRows + rejectedRows", () => {
    const normalized = makeNormalized(
      Array(7).fill({}),
      Array(3).fill({ sourceRow: 1, reasons: [] }),
    );
    const summary = buildImportSummary(normalized);
    expect(summary.totalRows).toBe(summary.acceptedRows + summary.rejectedRows);
  });

  it("issues data quality warning for future-dated rows against injectable reference date", () => {
    const accepted = [
      { timestamp: "2025-01-01T00:00:00.000Z", timestampValid: true },
      { timestamp: "2027-05-15T00:00:00.000Z", timestampValid: true },
      { timestamp: "2027-10-23T00:00:00.000Z", timestampValid: true },
    ];
    const normalized = makeNormalized(accepted, []);
    const summary = buildImportSummary(normalized, { errors: [], warnings: [] }, "2026-10-25");

    expect(summary.futureDatedRows).toBe(2);
    expect(summary.acceptedRows).toBe(3); // Never dropped!
    expect(summary.warnings.some(w => /Data quality warning.*future.*2026-10-25/i.test(w))).toBe(true);
  });

  it("does not issue future date warning when all rows are before reference date", () => {
    const accepted = [
      { timestamp: "2024-01-01T00:00:00.000Z", timestampValid: true },
      { timestamp: "2025-05-01T00:00:00.000Z", timestampValid: true },
    ];
    const normalized = makeNormalized(accepted, []);
    const summary = buildImportSummary(normalized, { errors: [], warnings: [] }, "2026-10-25");

    expect(summary.futureDatedRows).toBe(0);
    expect(summary.warnings.some(w => /future/i.test(w))).toBe(false);
  });
});

