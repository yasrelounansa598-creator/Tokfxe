-- Tokfxe Live Streaming Schema (Migration 002)

CREATE TABLE IF NOT EXISTS live_streams (
  id BIGSERIAL PRIMARY KEY,
  stream_uid VARCHAR(64) NOT NULL UNIQUE,
  host_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'سوالف ومواهب',
  status VARCHAR(16) NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'ended')),
  viewers_count INTEGER NOT NULL DEFAULT 0 CHECK (viewers_count >= 0),
  likes_count INTEGER NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  diamonds_count INTEGER NOT NULL DEFAULT 0 CHECK (diamonds_count >= 0),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  room_name VARCHAR(128) NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_live_streams_host_id ON live_streams(host_id);
CREATE INDEX IF NOT EXISTS idx_live_streams_status ON live_streams(status);

CREATE TABLE IF NOT EXISTS live_stream_comments (
  id BIGSERIAL PRIMARY KEY,
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text VARCHAR(1000) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_stream_comments_stream_id ON live_stream_comments(stream_id, created_at ASC);
