CREATE TABLE IF NOT EXISTS demo_cards (
  chat_id TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  owner_user_id TEXT NOT NULL,
  order_type TEXT NOT NULL DEFAULT 'не выбран',
  quantity TEXT NOT NULL DEFAULT 'не задано',
  status TEXT NOT NULL CHECK (status IN ('active', 'confirmed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (chat_id, message_id)
);

CREATE INDEX IF NOT EXISTS idx_demo_cards_owner_status ON demo_cards(owner_user_id, status, created_at);

CREATE TABLE IF NOT EXISTS processed_telegram_updates (
  update_id INTEGER PRIMARY KEY,
  processed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
