CREATE TABLE IF NOT EXISTS leads (
  lead_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  lead_type TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  postal_code TEXT NOT NULL,
  area_name TEXT NOT NULL,
  service TEXT NOT NULL,
  final_pre_tax_cad REAL NOT NULL,
  payload_json TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads (created_at);
CREATE INDEX IF NOT EXISTS idx_leads_expires_at ON leads (expires_at);
