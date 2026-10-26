/**
 * mulemind/src/services/api/apiClient.js
 *
 * Client-side API integration bridge for FinShield-AI.
 * Connects frontend to Express backend with automatic offline fallback.
 */

const API_BASE = import.meta.env?.VITE_API_BASE || "http://localhost:3001/api";
const TIMEOUT_MS = 3000;

async function fetchWithTimeout(url, options = {}, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const _memoryStorage = new Map();

function getStorageItem(key) {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(key);
    }
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage.getItem(key);
    }
  } catch {}
  return _memoryStorage.get(key) || null;
}

function setStorageItem(key, val) {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, val);
      return;
    }
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      globalThis.localStorage.setItem(key, val);
      return;
    }
  } catch {}
  _memoryStorage.set(key, val);
}

/**
 * Check backend API health and Neon connection status.
 * @returns {Promise<{ online: boolean, neonConnected: boolean }>}
 */
export async function checkBackendHealth() {
  try {
    const res = await fetchWithTimeout(`${API_BASE}/health`, {}, 1500);
    if (!res.ok) return { online: false, neonConnected: false };
    const data = await res.json();
    return { online: true, neonConnected: Boolean(data.neonConnected) };
  } catch {
    return { online: false, neonConnected: false };
  }
}

/**
 * Save an investigation case to backend or local storage fallback.
 * @param {object} casePayload
 * @returns {Promise<{ status: string, caseId: string, isLocal?: boolean }>}
 */
export async function saveInvestigationCase(casePayload) {
  try {
    const res = await fetchWithTimeout(`${API_BASE}/cases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(casePayload),
    });

    if (res.ok) {
      const data = await res.json();
      return { status: data.status, caseId: data.caseId, isLocal: false };
    }
  } catch {
    // Fall through to local fallback on network error or timeout
  }

  // Graceful local storage fallback when backend is unavailable
  const localId = `CASE-LOCAL-${Date.now().toString(36).toUpperCase()}`;
  try {
    const raw = getStorageItem("finshield_saved_cases");
    const existing = raw ? JSON.parse(raw) : [];
    const record = { ...casePayload, id: localId, createdAt: new Date().toISOString(), isLocal: true };
    existing.unshift(record);
    setStorageItem("finshield_saved_cases", JSON.stringify(existing.slice(0, 20)));
  } catch {}

  return { status: "local_saved", caseId: localId, isLocal: true };
}

/**
 * Retrieve saved cases from backend API or local storage.
 * @returns {Promise<Array<object>>}
 */
export async function fetchSavedCases() {
  try {
    const res = await fetchWithTimeout(`${API_BASE}/cases`, {}, 2000);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.cases) && data.cases.length > 0) {
        return data.cases;
      }
    }
  } catch {}

  // Fallback to local storage
  try {
    const raw = getStorageItem("finshield_saved_cases");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
