ALTER TABLE execution_intents ADD COLUMN source_signal_id TEXT;
ALTER TABLE execution_intents ADD COLUMN order_type TEXT CHECK (order_type IN ('market', 'limit'));
ALTER TABLE execution_intents ADD COLUMN signal_price TEXT;
ALTER TABLE execution_intents ADD COLUMN limit_price TEXT;
ALTER TABLE execution_intents ADD COLUMN stop_loss TEXT;
ALTER TABLE execution_intents ADD COLUMN take_profit TEXT;
ALTER TABLE execution_intents ADD COLUMN time_in_force TEXT;
ALTER TABLE execution_intents ADD COLUMN signal_payload_json TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_execution_intents_source_signal
  ON execution_intents(source_signal_id)
  WHERE source_signal_id IS NOT NULL;
