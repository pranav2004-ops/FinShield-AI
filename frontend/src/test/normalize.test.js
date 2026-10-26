/**
 * src/test/normalize.test.js
 *
 * Unit tests for transaction normalization.
 * Covers: column aliases, BOM, header whitespace/case, missing columns,
 * invalid amounts, timestamps, deduplication, empty input, metadata passthrough.
 */

import { describe, it, expect } from "vitest";
import {
  mapHeaders,
  parseAmount,
  parseTimestamp,
  normalizeRows,
} from "../domain/transactions/normalize.js";

// ─── mapHeaders ──────────────────────────────────────────────────────────────────
describe("mapHeaders", () => {
  it("maps canonical column names (exact case)", () => {
    const { mapped } = mapHeaders(["From_Account", "To_Account", "Amount"]);
    expect(mapped.fromAccount).toBe("From_Account");
    expect(mapped.toAccount).toBe("To_Account");
    expect(mapped.amount).toBe("Amount");
  });

  it("maps aliases case-insensitively", () => {
    const { mapped } = mapHeaders(["SENDER", "RECEIVER", "VALUE"]);
    expect(mapped.fromAccount).toBe("SENDER");
    expect(mapped.toAccount).toBe("RECEIVER");
    expect(mapped.amount).toBe("VALUE");
  });

  it("strips BOM from header names", () => {
    const { mapped } = mapHeaders(["\uFEFFFrom_Account", "To_Account", "Amount"]);
    expect(mapped.fromAccount).toBeDefined();
  });

  it("strips whitespace from header names", () => {
    const { mapped } = mapHeaders(["  From_Account  ", "  To_Account  ", "  Amount  "]);
    expect(mapped.fromAccount).toBeDefined();
    expect(mapped.toAccount).toBeDefined();
    expect(mapped.amount).toBeDefined();
  });

  it("collects unknown headers separately", () => {
    const { unknown } = mapHeaders(["From_Account", "To_Account", "Amount", "FooBar"]);
    expect(unknown).toContain("FooBar");
  });

  it("does not duplicate canonical keys when multiple aliases present", () => {
    const { mapped } = mapHeaders(["From_Account", "Sender", "Amount", "To_Account"]);
    // First match wins — only one mapping per canonical key
    expect(Object.keys(mapped).filter(k => k === "fromAccount")).toHaveLength(1);
  });
});

// ─── parseAmount ─────────────────────────────────────────────────────────────────
describe("parseAmount", () => {
  it("parses a plain number string", () => {
    expect(parseAmount("12345")).toMatchObject({ value: 12345, valid: true });
  });

  it("strips currency symbols and commas", () => {
    expect(parseAmount("₹1,23,456")).toMatchObject({ value: 123456, valid: true });
    expect(parseAmount("$1,000")).toMatchObject({ value: 1000, valid: true });
  });

  it("rejects null", () => {
    const r = parseAmount(null);
    expect(r.valid).toBe(false);
    expect(r.value).toBeNull();
  });

  it("rejects empty string", () => {
    const r = parseAmount("");
    expect(r.valid).toBe(false);
  });

  it("rejects non-numeric string", () => {
    const r = parseAmount("abc");
    expect(r.valid).toBe(false);
    expect(r.reason).toMatch(/not a valid number/);
  });

  it("rejects negative amounts", () => {
    const r = parseAmount("-500");
    expect(r.valid).toBe(false);
    expect(r.reason).toMatch(/negative/);
  });

  it("rejects NaN (e.g. 'N/A')", () => {
    expect(parseAmount("N/A").valid).toBe(false);
  });

  it("accepts zero (0 is a valid amount)", () => {
    expect(parseAmount("0")).toMatchObject({ value: 0, valid: true });
  });

  it("NEVER silently returns 0 for invalid input", () => {
    const r = parseAmount("bad_value");
    expect(r.valid).toBe(false);
    expect(r.value).toBeNull();
  });
});

// ─── parseTimestamp ──────────────────────────────────────────────────────────────
describe("parseTimestamp", () => {
  it("parses ISO 8601 string with datetime precision", () => {
    const r = parseTimestamp("2025-01-14T02:14:00Z");
    expect(r.valid).toBe(true);
    expect(r.timestampPrecision).toBe("datetime");
    expect(r.iso).toMatch(/2025-01-14T02:14:00/);
  });

  it("parses space-separated datetime (CSV format)", () => {
    const r = parseTimestamp("2025-01-14 02:14");
    expect(r.valid).toBe(true);
    expect(r.timestampPrecision).toBe("datetime");
    expect(r.iso).toMatch(/2025-01-14T02:14:00/);
  });

  it("returns null iso for missing timestamp", () => {
    const r = parseTimestamp("");
    expect(r.valid).toBe(false);
    expect(r.iso).toBeNull();
    expect(r.timestampPrecision).toBeNull();
  });

  it("returns null iso for unparseable string", () => {
    const r = parseTimestamp("not-a-date");
    expect(r.valid).toBe(false);
    expect(r.iso).toBeNull();
    expect(r.timestampPrecision).toBeNull();
    expect(r.reason).toMatch(/could not be parsed/);
  });

  it("returns null for undefined", () => {
    expect(parseTimestamp(undefined).valid).toBe(false);
  });

  it("parses unambiguous YYYY-MM-DD ISO date strings correctly with date precision", () => {
    const r = parseTimestamp("2025-05-03");
    expect(r.valid).toBe(true);
    expect(r.timestampPrecision).toBe("date");
    expect(r.iso).toBe("2025-05-03T00:00:00.000Z");
  });

  it("parses DD-MM-YYYY format when day > 12 correctly as calendar date", () => {
    const r = parseTimestamp("28-11-2018");
    expect(r.valid).toBe(true);
    expect(r.timestampPrecision).toBe("date");
    expect(r.iso).toBe("2018-11-28T00:00:00.000Z");
  });

  it("parses ambiguous DD-MM-YYYY (e.g. 04-05-2025) as Indian banking Day-Month (May 4, 2025)", () => {
    const r = parseTimestamp("04-05-2025");
    expect(r.valid).toBe(true);
    expect(r.timestampPrecision).toBe("date");
    expect(r.iso).toBe("2025-05-04T00:00:00.000Z");
  });

  it("rejects invalid calendar dates like 31-02-2020", () => {
    const r = parseTimestamp("31-02-2020");
    expect(r.valid).toBe(false);
    expect(r.iso).toBeNull();
    expect(r.reason).toMatch(/Invalid calendar date/);
  });

  it("rejects leap day on non-leap years (29-02-2021)", () => {
    const r = parseTimestamp("29-02-2021");
    expect(r.valid).toBe(false);
    expect(r.iso).toBeNull();
  });

  it("accepts valid leap day (29-02-2020)", () => {
    const r = parseTimestamp("29-02-2020");
    expect(r.valid).toBe(true);
    expect(r.timestampPrecision).toBe("date");
    expect(r.iso).toBe("2020-02-29T00:00:00.000Z");
  });

  it("parses bank timestamps like 31OCT2020:17:43:41 with datetime precision", () => {
    const r = parseTimestamp("31OCT2020:17:43:41");
    expect(r.valid).toBe(true);
    expect(r.timestampPrecision).toBe("datetime");
    expect(r.iso).toBe("2020-10-31T17:43:41.000Z");
  });
});

// ─── normalizeRows ────────────────────────────────────────────────────────────────
describe("normalizeRows", () => {
  const makeRow = (overrides = {}) => ({
    From_Account: "ACC-4821",
    To_Account:   "ACC-1192",
    Amount:       "234000",
    Time_of_Activity: "2025-01-14 02:14",
    Location:     "Mumbai",
    Account_Name: "Ravi Kumar",
    ...overrides,
  });

  it("accepts a valid row", () => {
    const { accepted, rejected } = normalizeRows([makeRow()]);
    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(0);
    expect(accepted[0].amount).toBe(234000);
    expect(accepted[0].fromAccount).toBe("ACC-4821");
    expect(accepted[0].toAccount).toBe("ACC-1192");
  });

  it("normalizes account IDs to ACC-XXXX format", () => {
    const { accepted } = normalizeRows([makeRow({ From_Account: "4821", To_Account: "1192" })]);
    expect(accepted[0].fromAccount).toBe("ACC-4821");
    expect(accepted[0].toAccount).toBe("ACC-1192");
  });

  it("preserves CRYPTO addresses without normalization", () => {
    const { accepted } = normalizeRows([makeRow({ To_Account: "CRYPTO-USDT" })]);
    expect(accepted[0].toAccount).toBe("CRYPTO-USDT");
  });

  it("rejects rows missing From_Account", () => {
    const { rejected } = normalizeRows([makeRow({ From_Account: "" })]);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reasons.some(r => /from account/i.test(r))).toBe(true);
  });

  it("rejects rows missing To_Account", () => {
    const { rejected } = normalizeRows([makeRow({ To_Account: "" })]);
    expect(rejected).toHaveLength(1);
  });

  it("rejects rows with invalid amount (non-numeric)", () => {
    const { rejected } = normalizeRows([makeRow({ Amount: "not-a-number" })]);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reasons.some(r => /amount/i.test(r))).toBe(true);
  });

  it("rejects rows with negative amount", () => {
    const { rejected } = normalizeRows([makeRow({ Amount: "-500" })]);
    expect(rejected).toHaveLength(1);
  });

  it("rejects rows with missing amount", () => {
    const { rejected } = normalizeRows([makeRow({ Amount: "" })]);
    expect(rejected).toHaveLength(1);
  });

  it("accepts rows with missing timestamp (timestamp not required)", () => {
    const { accepted } = normalizeRows([makeRow({ Time_of_Activity: "" })]);
    expect(accepted).toHaveLength(1);
    expect(accepted[0].timestampValid).toBe(false);
    expect(accepted[0].timestamp).toBeNull();
  });

  it("handles empty input", () => {
    const result = normalizeRows([]);
    expect(result.accepted).toHaveLength(0);
    expect(result.rejected).toHaveLength(0);
    expect(result.duplicates).toBe(0);
  });

  it("flags duplicate rows (same from/to/amount/timestamp)", () => {
    const row = makeRow();
    const { accepted, duplicates } = normalizeRows([row, row]);
    expect(accepted).toHaveLength(2); // duplicates are RETAINED, not removed
    expect(duplicates).toBe(1);
    expect(accepted[1].isDuplicate).toBe(true);
    expect(accepted[0].isDuplicate).toBe(false);
  });

  it("does NOT flag rows as duplicates when amounts differ", () => {
    const { duplicates } = normalizeRows([
      makeRow({ Amount: "100" }),
      makeRow({ Amount: "200" }),
    ]);
    expect(duplicates).toBe(0);
  });

  it("uses column aliases (Sender/Receiver/Value)", () => {
    const raw = [{
      Sender: "ACC-001",
      Receiver: "ACC-002",
      Value: "5000",
      Timestamp: "2025-01-14 02:00",
    }];
    const { accepted, rejected } = normalizeRows(raw);
    expect(rejected).toHaveLength(0);
    // normalizeAccountId pads digit portion to 4 chars: "001" → "ACC-0001"
    expect(accepted[0].fromAccount).toBe("ACC-0001");
    expect(accepted[0].toAccount).toBe("ACC-0002");
    expect(accepted[0].amount).toBe(5000);
  });

  it("strips BOM from header names", () => {
    const raw = [{ "\uFEFFFrom_Account": "ACC-001", To_Account: "ACC-002", Amount: "100" }];
    const { accepted } = normalizeRows(raw);
    expect(accepted).toHaveLength(1);
    // normalizeAccountId pads to 4 digits
    expect(accepted[0].fromAccount).toBe("ACC-0001");
  });

  it("stores sourceRow as 1-based row index (row 2 = first data row)", () => {
    const { accepted } = normalizeRows([makeRow()]);
    expect(accepted[0].sourceRow).toBe(2);
  });

  it("passes unknown columns through in metadata", () => {
    const raw = [{ From_Account: "ACC-001", To_Account: "ACC-002", Amount: "100", CustomField: "xyz" }];
    const { accepted } = normalizeRows(raw);
    expect(accepted[0].metadata.CustomField).toBe("xyz");
  });

  it("generates a transactionId when none present", () => {
    const { accepted } = normalizeRows([makeRow()]);
    expect(accepted[0].transactionId).toBeDefined();
    expect(typeof accepted[0].transactionId).toBe("string");
  });

  it("uses existing transactionId from data if present", () => {
    const raw = [{ From_Account: "ACC-001", To_Account: "ACC-002", Amount: "100", Transaction_ID: "TXN-999" }];
    const { accepted } = normalizeRows(raw);
    expect(accepted[0].transactionId).toBe("TXN-999");
  });

  it("normalizes Bank Statement (SOA) Debit rows (account -> counterparty)", () => {
    const raw = [{
      "ACCOUNT NO": "99990000111122",
      "CUSTOMER NAME": "Sample Customer A",
      "NARRATION": "TXN-TCSD6ECWGA",
      "DEBIT AMOUNT": "439431.13",
      "CREDIT AMOUNT": "",
      "TRANSACTION DATE": "45710"
    }];
    const { accepted, rejected } = normalizeRows(raw);
    expect(rejected).toHaveLength(0);
    expect(accepted).toHaveLength(1);
    expect(accepted[0].fromAccount).toBe("ACC-99990000111122");
    expect(accepted[0].toAccount).toBe("TXN-TCSD6ECWGA");
    expect(accepted[0].amount).toBe(439431.13);
    expect(accepted[0].accountName).toBe("Sample Customer A");
    expect(accepted[0].timestampValid).toBe(true);
  });

  it("normalizes Bank Statement (SOA) Credit rows (counterparty -> account)", () => {
    const raw = [{
      "Ac_No": "88880000222233",
      "AC_Name": "Sample Customer B",
      "Dr_Amt": "0",
      "Cr_Amt": "83793.74",
      "Narration": "TXN-15SZAJNQVG",
      "Tran_Date": "44921"
    }];
    const { accepted, rejected } = normalizeRows(raw);
    expect(rejected).toHaveLength(0);
    expect(accepted).toHaveLength(1);
    expect(accepted[0].fromAccount).toBe("TXN-15SZAJNQVG");
    expect(accepted[0].toAccount).toBe("ACC-88880000222233");
    expect(accepted[0].amount).toBe(83793.74);
    expect(accepted[0].accountName).toBe("Sample Customer B");
  });

  it("isolates counterparties per row when SOA rows lack narration, preventing artificial super-hubs", () => {
    const raw = [
      {
        "Ac_No": "1001",
        "Dr_Amt": "5000",
        "Cr_Amt": "0",
        "Narration": "",
      },
      {
        "Ac_No": "2002",
        "Dr_Amt": "6000",
        "Cr_Amt": "0",
        "Narration": "",
      },
      {
        "Ac_No": "3003",
        "Dr_Amt": "0",
        "Cr_Amt": "7000",
        "Narration": "",
      },
    ];
    const { accepted, rejected } = normalizeRows(raw);
    expect(rejected).toHaveLength(0);
    expect(accepted).toHaveLength(3);
    // Row 2 (sourceRow = 2):
    expect(accepted[0].toAccount).toBe("UNKNOWN-BENEFICIARY-ROW-2");
    // Row 3 (sourceRow = 3):
    expect(accepted[1].toAccount).toBe("UNKNOWN-BENEFICIARY-ROW-3");
    // Row 4 (sourceRow = 4):
    expect(accepted[2].fromAccount).toBe("UNKNOWN-REMITTER-ROW-4");

    // Critical assertion: counterparties must be distinct to prevent artificial convergence hubs
    expect(accepted[0].toAccount).not.toBe(accepted[1].toAccount);
  });
});
