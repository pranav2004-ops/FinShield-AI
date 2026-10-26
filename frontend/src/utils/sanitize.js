/**
 * sanitize.js — Security and sanitization utilities.
 *
 * Prevents:
 * 1. DOM XSS in dynamically injected HTML strings (e.g. Leaflet popups).
 * 2. Formula Injection (CSV injection) in exported spreadsheets.
 */

/**
 * Escapes unsafe HTML characters in a string to prevent XSS.
 * Safe for use inside innerHTML, attribute values, and Leaflet popup templates.
 *
 * @param {unknown} val
 * @returns {string}
 */
export function escapeHtml(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sanitizes and wraps a cell value for safe CSV export.
 * Neutralizes formula triggers (=, +, -, @, tab, carriage return)
 * so spreadsheet software does not execute arbitrary commands.
 *
 * @param {unknown} val
 * @returns {string}
 */
export function sanitizeCsvCell(val) {
  let s = String(val ?? "").replace(/"/g, '""');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  return `"${s}"`;
}

