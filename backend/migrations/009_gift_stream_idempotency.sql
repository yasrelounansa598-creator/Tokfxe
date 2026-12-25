-- Include the live-stream target in gift-send idempotency comparisons.
ALTER TABLE gift_inventory_transactions
  ADD COLUMN IF NOT EXISTS stream_uid VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_gift_inventory_tx_stream_uid
  ON gift_inventory_transactions(stream_uid)
  WHERE stream_uid IS NOT NULL;
