/**
 * src/domain/transactions/normalize.js
 *
 * Normalizes raw CSV/XLSX row objects into a consistent internal shape.
 *
 * Design decisions (documented per architecture.md):
 * - Never silently converts invalid/missing amounts to zero.
 * - Rejects rows with missing required endpoints or invalid amounts.
 * - Duplicate rows are flagged with isDuplicate=true and retained (not silently removed).
 * - Timestamps are stored as parsed ISO strings when parseable; kept as-is otherwise.
 * - BOM (\uFEFF) is stripped from field names.
 * - Header names are matched case-insensitively with whitespace trimmed.
 * - Unknown columns are passed through in the `metadata` object.
 */

// ─── Column alias map ────────────────────────────────────────────────────────────
// Maps canonical internal key → array of accepted header aliases (all lowercase, trimmed).
const COLUMN_ALIASES = {
  fromAccount: [
    "from_account", "from account", "fromaccount", "sender", "source_account",
    "source account", "from", "debit_account", "debit account", "from_acc", "from acc",
  ],
  toAccount: [
    "to_account", "to account", "toaccount", "receiver", "destination_account",
    "destination account", "to", "credit_account", "credit account", "to_acc", "to acc",
  ],
  amount: [
    "amount", "amt", "transaction_amount", "transaction amount",
    "value", "sum", "transfer_amount", "transfer amount",
  ],
  account: [
    "ac_no", "ac no", "account no", "account_no", "accountno", "account number",
    "account_number", "account", "acc_no", "acc no", "cust_ac_no", "cust_id", "customer id",
  ],
  debitAmount: [
    "dr_amt", "dr amt", "debit amount", "debit_amount", "dr_amount", "debit", "dr",
  ],
  creditAmount: [
    "cr_amt", "cr amt", "credit amount", "credit_amount", "cr_amount", "credit", "cr",
  ],
  narration: [
    "narration", "remarks", "rmks", "description", "txn particulars", "particulars", "inst_num",
  ],
  indicator: [
    "dr/cr", "cr/dr", "indicator", "d/c", "type", "tran_type", "sub_type",
  ],
  timestamp: [
    "time_of_activity", "time of activity", "timestamp", "date", "datetime",
    "transaction_date", "transaction date", "txn_date", "txn date",
    "transaction_time", "transaction time", "date_time", "time", "tran_date",
    "pstd_dt", "value_dt",
  ],
  accountName: [
    "account_name", "account name", "name", "holder_name", "holder name",
    "account_holder", "account holder", "customer_name", "customer name", "ac_name", "ac name",
  ],
  location: [
    "location", "city", "region", "country", "place", "geo", "geography",
    "loc", "origin", "init_sol",
  ],
  currency: [
    "currency", "curr", "ccy", "currency_code", "currency code", "crncy",
  ],
  transactionId: [
    "transaction_id", "transaction id", "txn_id", "txn id", "tx_id", "tx id",
    "id", "ref", "reference", "reference_number", "reference number", "tran_id", "ref number",
  ],
};

/**
 * Build a lookup: normalized header string → canonical key.
 * @returns {Map<string, string>}
 */
function buildHeaderLookup() {
  const lookup = new Map();
  for (const [canonical, aliases] of Object.entries(COLUMN_ALIASES)) {
    for (const alias of aliases) {
      lookup.set(alias, canonical);
    }
  }
  return lookup;
}

const HEADER_LOOKUP = buildHeaderLookup();

/**
 * Strip BOM and normalize a header string for matching.
 * @param {string} raw
 * @returns {string}
 */
function normalizeHeader(raw) {
  return String(raw)
    .replace(/^\uFEFF/, "")  // strip BOM
    .trim()
    .toLowerCase();
}

/**
 * Map raw row keys to canonical keys.
 * Returns { canonical: rawKey } for recognized columns and passes the
 * rest through as unknown columns for metadata.
 *
 * @param {string[]} rawHeaders
 * @returns {{ mapped: Record<string, string>, unknown: string[] }}
 */
export function mapHeaders(rawHeaders) {
  const mapped = {};  // canonical key → original raw header
  const unknown = [];

  for (const rawHeader of rawHeaders) {
    const normalized = normalizeHeader(rawHeader);
    const canonical = HEADER_LOOKUP.get(normalized);
    if (canonical) {
      // First match wins — avoids duplicate canonical keys
      if (!mapped[canonical]) mapped[canonical] = rawHeader;
    } else {
      unknown.push(rawHeader);
    }
  }

  return { mapped, unknown };
}

/**
 * Parse an amount string into a number.
 * Returns { value: number, valid: boolean, reason?: string }.
 * NEVER silently returns 0 for invalid values.
 *
 * @param {string|number|null|undefined} raw
 */
export function parseAmount(raw) {
  if (raw === null || raw === undefined || raw === "") {
    return { value: null, valid: false, reason: "Amount is missing" };
  }
  const str = String(raw).replace(/[₹$€£¥,\s]/g, "").trim();
  if (str === "") {
    return { value: null, valid: false, reason: "Amount is empty after stripping currency symbols" };
  }
  const n = Number(str);
  if (!Number.isFinite(n)) {
    return { value: null, valid: false, reason: `Amount "${raw}" is not a valid number` };
  }
  if (n < 0) {
    return { value: null, valid: false, reason: `Amount "${raw}" is negative` };
  }
  return { value: n, valid: true };
}

/**
 * Parse a timestamp string. Returns ISO string if parseable, otherwise null.
 * Intentionally does NOT assume local time = UTC; stores whatever the parser
 * produces and sets timestampValid accordingly.
 *
 * @param {string|null|undefined} raw
 * @returns {{ iso: string|null, valid: boolean, reason?: string }}
 */
export function parseTimestamp(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return { iso: null, valid: false, reason: "Timestamp is missing" };
  }
  const str = String(raw).trim();

  // Support numeric Excel serial dates (e.g. 45767 -> 2025-04-20)
  const num = Number(str);
  if (Number.isFinite(num) && num > 20000 && num < 75000) {
    const d = new Date((num - 25569) * 86400 * 1000);
    if (!isNaN(d.getTime())) {
      return { iso: d.toISOString(), valid: true };
    }
  }

  // Support bank timestamps formatted like 31OCT2020:17:43:41
  const cleaned = str.replace(
    /^(\d{2})([A-Za-z]{3})(\d{4}):?(\d{2}:\d{2}:\d{2})?$/,
    (_, day, mon, yr, time) => `${day} ${mon} ${yr} ${time || "00:00:00"}`
  );

  const d = new Date(cleaned);
  if (isNaN(d.getTime())) {
    return { iso: null, valid: false, reason: `Timestamp "${raw}" could not be parsed` };
  }
  return { iso: d.toISOString(), valid: true };
}

/**
 * Generate a stable row fingerprint for duplicate detection.
 * Two rows are duplicates if they have the same from, to, amount, and timestamp.
 *
 * @param {object} fields
 * @returns {string}
 */
function rowFingerprint({ fromAccount, toAccount, amount, timestamp }) {
  return `${fromAccount}|${toAccount}|${amount}|${timestamp}`;
}

/**
 * Normalize an array of raw row objects (from CSV or XLSX parser) into
 * the standard internal shape.
 *
 * @param {object[]} rawRows - raw key/value objects from the file parser
 * @returns {{
 *   accepted: NormalizedRow[],
 *   rejected: RejectedRow[],
 *   duplicates: number,
 *   headerMapping: Record<string, string>
 * }}
 *
 * @typedef {object} NormalizedRow
 * @property {string}      transactionId
 * @property {string}      fromAccount
 * @property {string}      toAccount
 * @property {number}      amount
 * @property {string|null} timestamp    - ISO string or null
 * @property {boolean}     timestampValid
 * @property {string|null} location
 * @property {string|null} currency
 * @property {string|null} accountName
 * @property {number}      sourceRow    - 1-based original row index
 * @property {boolean}     isDuplicate
 * @property {object}      metadata     - unmapped original columns
 *
 * @typedef {object} RejectedRow
 * @property {number}   sourceRow
 * @property {string[]} reasons
 * @property {object}   raw
 */
export function normalizeRows(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return { accepted: [], rejected: [], duplicates: 0, headerMapping: {} };
  }

  // Derive header mapping from the first row's keys
  const firstRowKeys = Object.keys(rawRows[0]);
  const { mapped, unknown: unknownHeaders } = mapHeaders(firstRowKeys);

  const accepted = [];
  const rejected = [];
  const seen = new Map(); // fingerprint → sourceRow of first occurrence
  let duplicates = 0;

  const isSOA = (!mapped.fromAccount || !mapped.toAccount) &&
    Boolean(mapped.account || mapped.fromAccount) &&
    Boolean(mapped.debitAmount || mapped.creditAmount || (mapped.amount && (mapped.indicator || mapped.debitAmount || mapped.creditAmount)));

  rawRows.forEach((raw, idx) => {
    const sourceRow = idx + 2; // 1-based, row 1 = headers
    const reasons = [];

    // ── Resolve field values using the header mapping ──────────────────────────
    const getRaw = (canonical) => {
      const originalKey = mapped[canonical];
      return originalKey !== undefined ? raw[originalKey] : undefined;
    };

    let fromRaw = "";
    let toRaw = "";
    let amount = 0;
    let amountValid = false;
    let amountReason = "Amount is invalid";

    if (isSOA) {
      const subjAccount = String(getRaw("account") ?? getRaw("fromAccount") ?? "").trim();
      const narration = String(getRaw("narration") ?? getRaw("transactionId") ?? "").trim();

      const drParsed = parseAmount(getRaw("debitAmount"));
      const crParsed = parseAmount(getRaw("creditAmount"));
      const amtParsed = parseAmount(getRaw("amount"));
      const ind = String(getRaw("indicator") ?? "").trim().toUpperCase();

      if (drParsed.valid && drParsed.value > 0) {
        fromRaw = subjAccount;
        toRaw = narration || `UNKNOWN-BENEFICIARY-ROW-${sourceRow}`;
        amount = drParsed.value;
        amountValid = true;
      } else if (crParsed.valid && crParsed.value > 0) {
        fromRaw = narration || `UNKNOWN-REMITTER-ROW-${sourceRow}`;
        toRaw = subjAccount;
        amount = crParsed.value;
        amountValid = true;
      } else if (amtParsed.valid && amtParsed.value > 0 && ind) {
        if (ind.startsWith("D")) {
          fromRaw = subjAccount;
          toRaw = narration || `UNKNOWN-BENEFICIARY-ROW-${sourceRow}`;
          amount = amtParsed.value;
          amountValid = true;
        } else if (ind.startsWith("C")) {
          fromRaw = narration || `UNKNOWN-REMITTER-ROW-${sourceRow}`;
          toRaw = subjAccount;
          amount = amtParsed.value;
          amountValid = true;
        }
      } else {
        amountReason = "Debit and credit amounts are both 0, missing, or unparseable";
      }
    } else {
      fromRaw = String(getRaw("fromAccount") ?? "").trim();
      toRaw = String(getRaw("toAccount") ?? "").trim();
      const parsed = parseAmount(getRaw("amount"));
      amount = parsed.value;
      amountValid = parsed.valid;
      amountReason = parsed.reason || "Amount is invalid";
    }

    if (!fromRaw) reasons.push("From account is missing or empty");
    if (!toRaw)   reasons.push("To account is missing or empty");
    if (!amountValid) reasons.push(amountReason);

    if (reasons.length > 0) {
      rejected.push({ sourceRow, reasons, raw });
      return;
    }

    const { iso: timestamp, valid: timestampValid } = parseTimestamp(getRaw("timestamp"));

    // ── Normalize account IDs ──────────────────────────────────────────────────
    const normalizeAccountId = (id) => {
      if (!id) return id;
      if (/^CRYPTO/i.test(id)) return id.toUpperCase();
      if (/^TXN-|^REF-|^BENEFICIARY-|^REMITTER-|^COUNTERPARTY-|^UNKNOWN-/i.test(id)) return id.trim();
      const digits = id.replace(/\D/g, "");
      return digits ? `ACC-${digits.padStart(4, "0")}` : id;
    };

    const fromAccount = normalizeAccountId(fromRaw);
    const toAccount   = normalizeAccountId(toRaw);

    // ── Build metadata from unknown columns ────────────────────────────────────
    const metadata = {};
    for (const key of unknownHeaders) {
      metadata[key] = raw[key];
    }
    // Also preserve original raw values for all mapped fields
    metadata._originalFrom = fromRaw;
    metadata._originalTo   = toRaw;

    // ── Resolve optional fields ─────────────────────────────────────────────────
    const locationRaw  = getRaw("location");
    const currencyRaw  = getRaw("currency");
    const accountName  = String(getRaw("accountName") ?? "").trim() || null;
    const txIdRaw      = getRaw("transactionId") || (isSOA ? getRaw("narration") : undefined);
    const transactionId = txIdRaw
      ? String(txIdRaw).trim()
      : `row-${sourceRow}-${fromAccount}-${toAccount}`;

    const location = locationRaw ? String(locationRaw).trim() || null : null;
    const currency = currencyRaw ? String(currencyRaw).trim().toUpperCase() || null : null;

    // ── Duplicate detection ────────────────────────────────────────────────────
    const fp = rowFingerprint({ fromAccount, toAccount, amount, timestamp });
    const isDuplicate = seen.has(fp);
    if (isDuplicate) {
      duplicates++;
    } else {
      seen.set(fp, sourceRow);
    }

    accepted.push({
      transactionId,
      fromAccount,
      toAccount,
      amount,
      timestamp,
      timestampValid,
      location,
      currency,
      accountName,
      sourceRow,
      isDuplicate,
      metadata,
    });
  });

  return {
    accepted,
    rejected,
    duplicates,
    headerMapping: mapped,
  };
}

