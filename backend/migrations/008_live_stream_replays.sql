-- Live replay recording lifecycle. This migration is applied only by the normal backend migration process.
CREATE TABLE IF NOT EXISTS live_stream_replays (
  id BIGSERIAL PRIMARY KEY,
  stream_id BIGINT NOT NULL UNIQUE REFERENCES live_streams(id) ON DELETE CASCADE,
  stream_uid VARCHAR(64) NOT NULL UNIQUE,
  egress_id VARCHAR(128) UNIQUE,
  object_key TEXT,
  status VARCHAR(16) NOT NULL DEFAULT 'disabled'
    CHECK (status IN ('disabled', 'starting', 'active', 'stopping', 'completed', 'failed')),
  failure_reason VARCHAR(500) NOT NULL DEFAULT '',
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_stream_replays_status_updated
  ON live_stream_replays(status, updated_at DESC);
