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
 * Validate calendar date limits (leap years, 28-31 day bounds).
 * @param {number} year
 * @param {number} month - 1-12
 * @param {number} day - 1-31
 * @returns {boolean}
 */
export function isValidCalendarDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12) return false;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
  const daysInMonth = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= daysInMonth[month - 1];
}

/**
 * Parse a timestamp string explicitly without timezone shifts or fabricated hours.
 * Returns { iso, valid, timestampPrecision, reason }.
 * timestampPrecision is 'date' (calendar date only, no time of day) or 'datetime'.
 *
 * @param {string|null|undefined} raw
 * @returns {{ iso: string|null, valid: boolean, timestampPrecision: "date"|"datetime"|null, reason?: string }}
 */
export function parseTimestamp(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return { iso: null, valid: false, timestampPrecision: null, reason: "Timestamp is missing" };
  }
  const str = String(raw).trim();

  // 1. Support numeric Excel serial dates (e.g. 45767 -> 2025-04-20)
  const num = Number(str);
  if (Number.isFinite(num) && num > 20000 && num < 75000) {
    const isInteger = Number.isInteger(num);
    const d = new Date(Math.round((num - 25569) * 86400 * 1000));
    if (!isNaN(d.getTime())) {
      return {
        iso: d.toISOString(),
        valid: true,
        timestampPrecision: isInteger ? "date" : "datetime",
      };
    }
  }

  // 2. Explicit ISO Date check: YYYY-MM-DD
  const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/);
  if (ymdMatch) {
    const y = Number(ymdMatch[1]);
    const m = Number(ymdMatch[2]);
    const d = Number(ymdMatch[3]);
    if (!isValidCalendarDate(y, m, d)) {
      return { iso: null, valid: false, timestampPrecision: null, reason: `Invalid calendar date: ${str}` };
    }
    const hasTime = ymdMatch[4] !== undefined;
    if (hasTime) {
      const hh = Number(ymdMatch[4]);
      const mm = Number(ymdMatch[5]);
      const ss = Number(ymdMatch[6] || 0);
      if (hh > 23 || mm > 59 || ss > 59) {
        return { iso: null, valid: false, timestampPrecision: null, reason: `Invalid time of day: ${str}` };
      }
      const isoStr = new Date(Date.UTC(y, m - 1, d, hh, mm, ss)).toISOString();
      return { iso: isoStr, valid: true, timestampPrecision: "datetime" };
    }
    const mStr = String(m).padStart(2, "0");
    const dStr = String(d).padStart(2, "0");
    return { iso: `${y}-${mStr}-${dStr}T00:00:00.000Z`, valid: true, timestampPrecision: "date" };
  }

  // 3. Explicit Indian Banking format: DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{2})-(\d{2})-(\d{4})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (!isValidCalendarDate(y, m, d)) {
      return { iso: null, valid: false, timestampPrecision: null, reason: `Invalid calendar date: ${str}` };
    }
    const hasTime = dmyMatch[4] !== undefined;
    if (hasTime) {
      const hh = Number(dmyMatch[4]);
      const mm = Number(dmyMatch[5]);
      const ss = Number(dmyMatch[6] || 0);
      if (hh > 23 || mm > 59 || ss > 59) {
        return { iso: null, valid: false, timestampPrecision: null, reason: `Invalid time of day: ${str}` };
      }
      const isoStr = new Date(Date.UTC(y, m - 1, d, hh, mm, ss)).toISOString();
      return { iso: isoStr, valid: true, timestampPrecision: "datetime" };
    }
    const mStr = String(m).padStart(2, "0");
    const dStr = String(d).padStart(2, "0");
    return { iso: `${y}-${mStr}-${dStr}T00:00:00.000Z`, valid: true, timestampPrecision: "date" };
  }

  // 4. Support bank timestamps formatted like 31OCT2020:17:43:41
  const bankMatch = str.match(/^(\d{2})([A-Za-z]{3})(\d{4}):?(\d{2}:\d{2}:\d{2})?$/);
  if (bankMatch) {
    const day = Number(bankMatch[1]);
    const monStr = bankMatch[2].toUpperCase();
    const yr = Number(bankMatch[3]);
    const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
    const mon = MONTHS[monStr];
    if (mon && isValidCalendarDate(yr, mon, day)) {
      const timePart = bankMatch[4];
      if (timePart) {
        const [hh, mm, ss] = timePart.split(":").map(Number);
        return {
          iso: new Date(Date.UTC(yr, mon - 1, day, hh, mm, ss)).toISOString(),
          valid: true,
          timestampPrecision: "datetime",
        };
      }
      return {
        iso: `${yr}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}T00:00:00.000Z`,
        valid: true,
        timestampPrecision: "date",
      };
    }
  }

  return { iso: null, valid: false, timestampPrecision: null, reason: `Timestamp "${raw}" could not be parsed` };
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
export function normalizeAccountId(id) {
  if (!id) return id;
  if (/^CRYPTO/i.test(id)) return id.toUpperCase();
  if (/^TXN-|^REF-|^BENEFICIARY-|^REMITTER-|^COUNTERPARTY-|^UNKNOWN-/i.test(id)) return id.trim();
  const digits = id.replace(/\D/g, "");
  return digits ? `ACC-${digits.padStart(4, "0")}` : id;
}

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

  const fromKey = mapped.fromAccount;
  const toKey = mapped.toAccount;
  const amtKey = mapped.amount;
  const drKey = mapped.debitAmount;
  const crKey = mapped.creditAmount;
  const accKey = mapped.account;
  const narrKey = mapped.narration;
  const indKey = mapped.indicator;
  const tsKey = mapped.timestamp;
  const locKey = mapped.location;
  const ccyKey = mapped.currency;
  const nameKey = mapped.accountName;
  const txIdKey = mapped.transactionId;

  const isSOA = (!fromKey || !toKey) &&
    Boolean(accKey || fromKey) &&
    Boolean(drKey || crKey || (amtKey && (indKey || drKey || crKey)));

  for (let idx = 0; idx < rawRows.length; idx++) {
    const raw = rawRows[idx];
    const sourceRow = idx + 2; // 1-based, row 1 = headers
    const reasons = [];

    let fromRaw = "";
    let toRaw = "";
    let amount = 0;
    let amountValid = false;
    let amountReason = "Amount is invalid";

    if (isSOA) {
      const subjAccount = String((accKey ? raw[accKey] : (fromKey ? raw[fromKey] : "")) ?? "").trim();
      const narration = String((narrKey ? raw[narrKey] : (txIdKey ? raw[txIdKey] : "")) ?? "").trim();

      const drParsed = parseAmount(drKey ? raw[drKey] : undefined);
      const crParsed = parseAmount(crKey ? raw[crKey] : undefined);
      const amtParsed = parseAmount(amtKey ? raw[amtKey] : undefined);
      const ind = String((indKey ? raw[indKey] : "") ?? "").trim().toUpperCase();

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
      fromRaw = String((fromKey ? raw[fromKey] : "") ?? "").trim();
      toRaw = String((toKey ? raw[toKey] : "") ?? "").trim();
      const parsed = parseAmount(amtKey ? raw[amtKey] : undefined);
      amount = parsed.value;
      amountValid = parsed.valid;
      amountReason = parsed.reason || "Amount is invalid";
    }

    if (!fromRaw) reasons.push("From account is missing or empty");
    if (!toRaw)   reasons.push("To account is missing or empty");
    if (!amountValid) reasons.push(amountReason);

    if (reasons.length > 0) {
      rejected.push({ sourceRow, reasons, raw });
      continue;
    }

    const { iso: timestamp, valid: timestampValid, timestampPrecision } = parseTimestamp(tsKey ? raw[tsKey] : undefined);

    const fromAccount = normalizeAccountId(fromRaw);
    const toAccount   = normalizeAccountId(toRaw);

    // ── Build metadata from unknown columns ────────────────────────────────────
    const metadata = {};
    for (let k = 0; k < unknownHeaders.length; k++) {
      const uKey = unknownHeaders[k];
      metadata[uKey] = raw[uKey];
    }
    metadata._originalFrom = fromRaw;
    metadata._originalTo   = toRaw;

    // ── Resolve optional fields ─────────────────────────────────────────────────
    const locationRaw  = locKey ? raw[locKey] : undefined;
    const currencyRaw  = ccyKey ? raw[ccyKey] : undefined;
    const accountName  = nameKey ? String(raw[nameKey] ?? "").trim() || null : null;
    const txIdRaw      = txIdKey ? raw[txIdKey] : (isSOA && narrKey ? raw[narrKey] : undefined);
    const transactionId = txIdRaw
      ? String(txIdRaw).trim()
      : `row-${sourceRow}-${fromAccount}-${toAccount}`;

    const location = locationRaw ? String(locationRaw).trim() || null : null;
    const currency = currencyRaw ? String(currencyRaw).trim().toUpperCase() || null : null;

    // ── Duplicate detection ────────────────────────────────────────────────────
    const fp = `${fromAccount}|${toAccount}|${amount}|${timestamp}`;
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
      timestampPrecision,
      location,
      currency,
      accountName,
      sourceRow,
      isDuplicate,
      metadata,
    });
  }

  return {
    accepted,
    rejected,
    duplicates,
    headerMapping: mapped,
  };
}

