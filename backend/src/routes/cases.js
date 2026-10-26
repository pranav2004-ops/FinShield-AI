/**
 * backend/src/routes/cases.js
 *
 * Case persistence and retrieval routes for FinShield-AI.
 * Validates inputs server-side, uses parameterized queries, and handles offline/decoupled state.
 */

import { Router } from "express";
import { sql } from "../db/neon.js";

export const casesRouter = Router();

// Validation helper
function validateCasePayload(body) {
  if (!body || typeof body !== "object") {
    return "Request body must be a JSON object.";
  }
  if (!body.title || typeof body.title !== "string" || body.title.trim().length === 0) {
    return "Case 'title' is required and must be a non-empty string.";
  }
  if (body.title.length > 255) {
    return "Case 'title' must not exceed 255 characters.";
  }
  if (body.status && !["open", "sar_filed", "archived", "closed"].includes(body.status)) {
    return "Invalid 'status'. Allowed values: open, sar_filed, archived, closed.";
  }
  if (body.total_volume !== undefined && (typeof body.total_volume !== "number" || body.total_volume < 0)) {
    return "'total_volume' must be a non-negative number.";
  }
  if (body.mule_count !== undefined && (!Number.isInteger(body.mule_count) || body.mule_count < 0)) {
    return "'mule_count' must be a non-negative integer.";
  }
  if (body.flagged_accounts && !Array.isArray(body.flagged_accounts)) {
    return "'flagged_accounts' must be an array.";
  }
  return null;
}

// ── GET /api/cases — List saved cases ──────────────────────────────────────────
casesRouter.get("/", async (req, res) => {
  if (!sql) {
    return res.json({
      status: "decoupled",
      message: "Database not connected. Operating in standalone client mode.",
      cases: [],
    });
  }

  try {
    const cases = await sql`
      SELECT id, title, status, total_volume, total_accounts, mule_count, created_at, updated_at
      FROM investigation_cases
      ORDER BY created_at DESC
      LIMIT 50;
    `;
    return res.json({ status: "success", cases });
  } catch (err) {
    return res.status(500).json({ status: "error", error: "Database query failed." });
  }
});

// ── POST /api/cases — Save a new investigation case ─────────────────────────────
casesRouter.post("/", async (req, res) => {
  const validationError = validateCasePayload(req.body);
  if (validationError) {
    return res.status(400).json({ status: "error", error: validationError });
  }

  const {
    title,
    status = "open",
    total_volume = 0,
    total_accounts = 0,
    mule_count = 0,
    analyst_note = "",
    sar_narrative = "",
    flagged_accounts = [],
  } = req.body;

  const caseId = `CASE-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const now = new Date().toISOString();

  if (!sql) {
    return res.status(201).json({
      status: "decoupled",
      message: "Database not configured. Case acknowledged in standalone prototype mode.",
      caseId,
      createdAt: now,
    });
  }

  try {
    // Parameterized INSERT into investigation_cases
    await sql`
      INSERT INTO investigation_cases (
        id, title, status, total_volume, total_accounts, mule_count, analyst_note, sar_narrative, created_at, updated_at
      ) VALUES (
        ${caseId}, ${title.trim()}, ${status}, ${total_volume}, ${total_accounts}, ${mule_count}, ${analyst_note}, ${sar_narrative}, ${now}, ${now}
      );
    `;

    // Parameterized INSERT into case_flagged_entities
    for (const entity of flagged_accounts.slice(0, 50)) {
      if (!entity.id && !entity.account_id) continue;
      const accId = String(entity.id || entity.account_id).trim();
      const name = entity.name || entity.account_name || null;
      const score = Math.max(0, Math.min(100, Math.round(entity.riskScore ?? entity.risk_score ?? 0)));
      const level = entity.riskLevel || entity.risk_level || "safe";
      const isMule = Boolean(entity.isMule ?? entity.is_mule);
      const flagsJson = JSON.stringify(entity.flags || []);
      const sent = Number(entity.sent || entity.volume_sent || 0);
      const recv = Number(entity.received || entity.volume_received || 0);
      const turnaround = entity.turnaroundSpeedLabel || entity.turnaround_label || null;

      await sql`
        INSERT INTO case_flagged_entities (
          case_id, account_id, account_name, risk_score, risk_level, is_mule, flags, volume_sent, volume_received, turnaround_label, created_at
        ) VALUES (
          ${caseId}, ${accId}, ${name}, ${score}, ${level}, ${isMule}, ${flagsJson}::jsonb, ${sent}, ${recv}, ${turnaround}, ${now}
        );
      `;
    }

    return res.status(201).json({ status: "success", caseId, createdAt: now });
  } catch (err) {
    return res.status(500).json({ status: "error", error: "Failed to persist case to database." });
  }
});

// ── GET /api/cases/:id — Retrieve case dossier ───────────────────────────────────
casesRouter.get("/:id", async (req, res) => {
  const caseId = String(req.params.id || "").trim();
  if (!caseId || caseId.length > 64) {
    return res.status(400).json({ status: "error", error: "Invalid case ID format." });
  }

  if (!sql) {
    return res.status(404).json({ status: "decoupled", error: "Database not connected. Case not found in standalone mode." });
  }

  try {
    const cases = await sql`SELECT * FROM investigation_cases WHERE id = ${caseId} LIMIT 1;`;
    if (cases.length === 0) {
      return res.status(404).json({ status: "error", error: "Case not found." });
    }

    const entities = await sql`SELECT * FROM case_flagged_entities WHERE case_id = ${caseId} ORDER BY risk_score DESC;`;
    return res.json({ status: "success", case: { ...cases[0], flagged_accounts: entities } });
  } catch (err) {
    return res.status(500).json({ status: "error", error: "Database query failed." });
  }
});

