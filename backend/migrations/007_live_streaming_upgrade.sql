-- Tokfxe Live Streaming Upgrade (Migration 007)

ALTER TABLE live_streams
  ADD COLUMN IF NOT EXISTS cover_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS allow_comments BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS comments_followers_only BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS slow_mode_seconds INTEGER NOT NULL DEFAULT 0 CHECK (slow_mode_seconds >= 0 AND slow_mode_seconds <= 120),
  ADD COLUMN IF NOT EXISTS allow_gifts BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_guest_requests BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_polls BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_screen_share BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS play_together_mode VARCHAR(32) NOT NULL DEFAULT 'none';

ALTER TABLE live_stream_comments
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_gift BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS gift_id VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_live_stream_comments_pinned
  ON live_stream_comments(stream_id, is_pinned)
  WHERE is_pinned = TRUE;

CREATE TABLE IF NOT EXISTS live_stream_polls (
  id BIGSERIAL PRIMARY KEY,
  poll_uid VARCHAR(64) NOT NULL UNIQUE,
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question VARCHAR(240) NOT NULL,
  options JSONB NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_live_stream_polls_stream_status
  ON live_stream_polls(stream_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS live_poll_votes (
  poll_id BIGINT NOT NULL REFERENCES live_stream_polls(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  option_id VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (poll_id, user_id)
);

CREATE TABLE IF NOT EXISTS live_stream_guests (
  id BIGSERIAL PRIMARY KEY,
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  direction VARCHAR(16) NOT NULL CHECK (direction IN ('request', 'invite')),
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (stream_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_live_stream_guests_stream_status
  ON live_stream_guests(stream_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS live_stream_bans (
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  banned_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (stream_id, user_id)
);

CREATE TABLE IF NOT EXISTS live_stream_reports (
  id BIGSERIAL PRIMARY KEY,
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  reporter_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  comment_id BIGINT REFERENCES live_stream_comments(id) ON DELETE SET NULL,
  reason VARCHAR(120) NOT NULL,
  details VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
