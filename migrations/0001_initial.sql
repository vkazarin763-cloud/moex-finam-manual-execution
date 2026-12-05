CREATE TABLE IF NOT EXISTS execution_intents (
  id TEXT PRIMARY KEY,
  telegram_user_id TEXT NOT NULL,
  telegram_chat_id TEXT NOT NULL,
  instrument TEXT NOT NULL,
  instrument_type TEXT NOT NULL CHECK (instrument_type IN ('stock', 'future')),
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL CHECK (status IN ('draft', 'previewed', 'confirmed', 'submitted', 'rejected', 'expired', 'cancelled')),
  signal_created_at TEXT,
  quote_at TEXT,
  quote_price REAL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS execution_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  intent_id TEXT,
  event_type TEXT NOT NULL,
  actor_telegram_user_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (intent_id) REFERENCES execution_intents(id)
);

CREATE INDEX IF NOT EXISTS idx_execution_intents_status
  ON execution_intents(status, created_at);

CREATE INDEX IF NOT EXISTS idx_execution_audit_intent
  ON execution_audit(intent_id, created_at);
