/**
 * src/domain/transactions/validate.js
 *
 * File-level validation: runs before normalization.
 * Checks for empty files, completely unknown headers, and
 * provides a human-readable summary of what was accepted/rejected.
 */

import { mapHeaders } from "./normalize.js";

/**
 * Validate that a raw row array has at minimum the required columns.
 *
 * @param {object[]} rawRows
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export function validateFileStructure(rawRows) {
  const errors = [];
  const warnings = [];

  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    errors.push("File is empty or contains no data rows.");
    return { valid: false, errors, warnings };
  }

  const headers = Object.keys(rawRows[0]);
  if (headers.length === 0) {
    errors.push("File has no column headers.");
    return { valid: false, errors, warnings };
  }

  const { mapped, unknown } = mapHeaders(headers);

  const hasPairwise = Boolean(mapped.fromAccount && mapped.toAccount && mapped.amount);
  const hasSOA = Boolean(
    (mapped.account || mapped.fromAccount) &&
    (mapped.debitAmount || mapped.creditAmount || (mapped.amount && (mapped.indicator || mapped.debitAmount || mapped.creditAmount)))
  );

  let missing = [];
  if (!hasPairwise && !hasSOA) {
    const required = ["fromAccount", "toAccount", "amount"];
    missing = required.filter(k => !mapped[k]);
    errors.push(
      `Required column(s) not found: ${missing.join(", ")}. ` +
      `For bank statements (SOA), provide account and debit/credit columns. ` +
      `Detected headers: ${headers.map(h => `"${h}"`).join(", ")}.`
    );
  }

  if (!mapped.timestamp) {
    warnings.push(
      "No timestamp column found. Time-based signals (night activity, velocity) will be unavailable."
    );
  }

  if (!mapped.location) {
    warnings.push(
      "No location column found. Geographic risk signal will be unavailable."
    );
  }

  if (unknown.length > 0 && unknown.length === headers.length) {
    warnings.push(
      `None of the ${headers.length} column(s) matched known aliases. ` +
      `Check that headers match expected names (e.g. "From_Account", "To_Account", "Amount").`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Build a human-readable import summary.
 *
 * @param {{ accepted: object[], rejected: object[], duplicates: number }} normalized
 * @param {{ errors: string[], warnings: string[] }} fileValidation
 * @returns {ImportSummary}
 *
 * @typedef {object} ImportSummary
 * @property {number}   totalRows
 * @property {number}   acceptedRows
 * @property {number}   rejectedRows
 * @property {number}   duplicateRows
 * @property {string[]} errors
 * @property {string[]} warnings
 * @property {Array<{ sourceRow: number, reasons: string[] }>} rejectionDetails
 */
export function buildImportSummary(
  normalized,
  fileValidation = { errors: [], warnings: [] },
  referenceDate = new Date()
) {
  const { accepted, rejected, duplicates } = normalized;
  const totalRows = accepted.length + rejected.length;
  const warnings = [...(fileValidation.warnings ?? [])];

  const refIso = typeof referenceDate === "string"
    ? referenceDate
    : (referenceDate instanceof Date ? referenceDate.toISOString().split("T")[0] : new Date().toISOString().split("T")[0]);

  let futureCount = 0;
  for (let i = 0; i < accepted.length; i++) {
    const row = accepted[i];
    if (row.timestampValid && row.timestamp) {
      const datePart = row.timestamp.split("T")[0];
      if (datePart > refIso) {
        futureCount++;
      }
    }
  }

  if (futureCount > 0) {
    warnings.push(
      `Data quality warning: ${futureCount.toLocaleString()} transaction(s) have timestamps dated in the future (after reference date ${refIso}). These rows are retained and analyzed as-is without silent modification.`
    );
  }

  return {
    totalRows,
    acceptedRows: accepted.length,
    rejectedRows: rejected.length,
    duplicateRows: duplicates,
    futureDatedRows: futureCount,
    errors: fileValidation.errors ?? [],
    warnings,
    rejectionDetails: rejected.map(r => ({
      sourceRow: r.sourceRow,
      reasons: r.reasons,
    })),
  };
}

