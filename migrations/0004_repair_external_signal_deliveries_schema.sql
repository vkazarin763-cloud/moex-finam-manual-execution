-- The D1 table was initially created manually with a reduced schema.
-- Add the columns required by src/signal-ingest.ts without dropping existing rows.
ALTER TABLE external_signal_deliveries ADD COLUMN source_signal_id TEXT;
ALTER TABLE external_signal_deliveries ADD COLUMN instrument TEXT;
ALTER TABLE external_signal_deliveries ADD COLUMN direction TEXT;
ALTER TABLE external_signal_deliveries ADD COLUMN published_at TEXT;

-- Preserve the old signal identifier where present.
UPDATE external_signal_deliveries
SET source_signal_id = signal_id
WHERE source_signal_id IS NULL AND signal_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_external_signal_deliveries_source_signal_id
ON external_signal_deliveries(source_signal_id);
