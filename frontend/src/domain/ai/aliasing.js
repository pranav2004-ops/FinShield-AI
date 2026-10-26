/**
 * frontend/src/domain/ai/aliasing.js
 *
 * Account ID Aliasing Module for AI Interactions.
 *
 * SECURITY & PRIVACY GUARANTEE:
 * - Real bank account IDs (e.g. ACC-706712176758) are NEVER transmitted to external LLMs.
 * - An in-memory bidirectional alias map is created and retained in browser session memory ONLY.
 * - Account IDs in prompts and user chat inputs are aliased to anonymous tokens (e.g. ANON-ACC-001).
 * - Received LLM completions containing alias tokens are automatically translated back to real IDs
 *   before being presented to the forensic investigator in the UI.
 */

/**
 * Creates an in-memory Account Aliaser instance.
 * Reversible per-session alias map retained in browser memory only.
 *
 * @param {string[]|Set<string>} [initialKnownIds=[]]
 * @returns {object}
 */
export function createAccountAliaser(initialKnownIds = []) {
  const realToAlias = new Map();
  const aliasToReal = new Map();
  const knownAccountIds = new Set();
  let counter = 1;

  /**
   * Register known account IDs for exact matching.
   * @param {string[]|Set<string>} ids
   */
  function registerKnownIds(ids) {
    if (!ids) return;
    const iterable = ids instanceof Set ? ids : Array.isArray(ids) ? ids : [];
    for (const id of iterable) {
      if (id && typeof id === "string") {
        const clean = id.trim();
        if (clean.length > 0) {
          knownAccountIds.add(clean);
          getAlias(clean);
        }
      }
    }
  }

  // Register initial known IDs if provided
  registerKnownIds(initialKnownIds);

  /**
   * Get or create an anonymous alias for a given real account ID.
   * @param {string} realId
   * @returns {string}
   */
  function getAlias(realId) {
    if (!realId || typeof realId !== "string") return realId;
    const clean = realId.trim();
    if (clean.length === 0) return realId;
    if (!realToAlias.has(clean)) {
      const alias = `ANON-ACC-${String(counter++).padStart(3, "0")}`;
      realToAlias.set(clean, alias);
      aliasToReal.set(alias, clean);
      knownAccountIds.add(clean);
    }
    return realToAlias.get(clean);
  }

  /**
   * Resolve an anonymous alias back to the original real account ID.
   * @param {string} alias
   * @returns {string}
   */
  function getReal(alias) {
    if (!alias || typeof alias !== "string") return alias;
    return aliasToReal.get(alias.trim()) || alias;
  }

  /**
   * Anonymize text by exact matching against the known set of account IDs
   * plus specific placeholder patterns.
   *
   * @param {string} text
   * @param {string[]|Set<string>} [knownIds=[]]
   * @returns {string}
   */
  function anonymizeText(text, knownIds = []) {
    if (!text || typeof text !== "string") return text;

    // Register any additional known IDs passed in call
    if (knownIds) {
      registerKnownIds(knownIds);
    }

    // Specific placeholder and account patterns:
    const placeholderPatterns = [
      /\bACC(?:[-_][A-Za-z0-9_-]+|\d{4,})\b/gi,
      /\bUNKNOWN-BENEFICIARY-ROW-\d+\b/gi,
      /\bUNKNOWN[-_]COUNTERPARTY\b/gi,
      /\bCRYPTO-[A-Za-z0-9_x-]+\b/gi,
    ];

    for (const pat of placeholderPatterns) {
      const matches = text.match(pat);
      if (matches) {
        for (const m of matches) {
          if (!m.toUpperCase().startsWith("ANON-")) {
            getAlias(m);
          }
        }
      }
    }

    let result = text;

    // Replace all currently registered real IDs (sorted longest first to prevent partial substring collisions)
    const sortedReals = Array.from(realToAlias.keys()).sort((a, b) => b.length - a.length);
    for (const real of sortedReals) {
      const alias = realToAlias.get(real);
      const escaped = real.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // Exact token boundary match: surrounded by non-alphanumeric or start/end of string
      const regex = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, "gi");
      result = result.replace(regex, alias);
    }

    return result;
  }

  /**
   * Deanonymize text by replacing all alias tokens back to real account IDs.
   * Reversible per-session transformation for presentation in UI.
   *
   * @param {string} text
   * @returns {string}
   */
  function deanonymizeText(text) {
    if (!text || typeof text !== "string") return text;

    let result = text;
    const sortedAliases = Array.from(aliasToReal.keys()).sort((a, b) => b.length - a.length);
    for (const alias of sortedAliases) {
      const real = aliasToReal.get(alias);
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, "g");
      result = result.replace(regex, real);
    }

    return result;
  }

  return {
    registerKnownIds,
    getAlias,
    getReal,
    anonymizeText,
    deanonymizeText,
    size: () => realToAlias.size,
    getKnownIds: () => Array.from(knownAccountIds),
    clear: () => {
      realToAlias.clear();
      aliasToReal.clear();
      knownAccountIds.clear();
      counter = 1;
    },
  };
}

