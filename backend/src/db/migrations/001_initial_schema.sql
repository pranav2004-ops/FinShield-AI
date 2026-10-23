-- Migration: 001_initial_schema.sql
-- Description: Creates investigation_cases and case_flagged_entities tables
-- Target: PostgreSQL / Neon Serverless

-- UP
CREATE TABLE IF NOT EXISTS investigation_cases (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'sar_filed', 'archived', 'closed')),
  total_volume NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (total_volume >= 0),
  total_accounts INTEGER NOT NULL DEFAULT 0 CHECK (total_accounts >= 0),
  mule_count INTEGER NOT NULL DEFAULT 0 CHECK (mule_count >= 0),
  analyst_note TEXT,
  sar_narrative TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS case_flagged_entities (
  id SERIAL PRIMARY KEY,
  case_id VARCHAR(64) NOT NULL REFERENCES investigation_cases(id) ON DELETE CASCADE,
  account_id VARCHAR(64) NOT NULL,
  account_name VARCHAR(128),
  risk_score SMALLINT NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100),
  risk_level VARCHAR(16) NOT NULL CHECK (risk_level IN ('critical', 'high', 'medium', 'low', 'safe')),
  is_mule BOOLEAN NOT NULL DEFAULT false,
  flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  volume_sent NUMERIC(18, 2) NOT NULL DEFAULT 0,
  volume_received NUMERIC(18, 2) NOT NULL DEFAULT 0,
  turnaround_label VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Performance & Query Indexes
CREATE INDEX IF NOT EXISTS idx_cases_created ON investigation_cases(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_status ON investigation_cases(status);
CREATE INDEX IF NOT EXISTS idx_flagged_case_id ON case_flagged_entities(case_id);
CREATE INDEX IF NOT EXISTS idx_flagged_account ON case_flagged_entities(account_id);
CREATE INDEX IF NOT EXISTS idx_flagged_risk ON case_flagged_entities(risk_score DESC);

-- DOWN (Rollback script for reference)
-- DROP TABLE IF EXISTS case_flagged_entities CASCADE;
-- DROP TABLE IF EXISTS investigation_cases CASCADE;
