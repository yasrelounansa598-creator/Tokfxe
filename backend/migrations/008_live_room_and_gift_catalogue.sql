-- Tok Fxe live-room settings, moderation, guests, polls, and expanded gifts.
-- Safe to apply more than once; this migration does not modify existing rows destructively.

ALTER TABLE live_streams
  ADD COLUMN IF NOT EXISTS allow_comments BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS comments_followers_only BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS slow_mode_seconds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allow_gifts BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_guest_requests BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_polls BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_screen_share BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS play_together_mode VARCHAR(24) NOT NULL DEFAULT 'none';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'live_streams_slow_mode_seconds_check') THEN
    ALTER TABLE live_streams
      ADD CONSTRAINT live_streams_slow_mode_seconds_check
      CHECK (slow_mode_seconds BETWEEN 0 AND 120);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'live_streams_play_together_mode_check') THEN
    ALTER TABLE live_streams
      ADD CONSTRAINT live_streams_play_together_mode_check
      CHECK (play_together_mode IN ('none', 'pk', 'quiz', 'challenge'));
  END IF;
END $$;

ALTER TABLE live_stream_comments
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_gift BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS gift_id VARCHAR(40);

CREATE TABLE IF NOT EXISTS live_stream_guests (
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  direction VARCHAR(12) NOT NULL CHECK (direction IN ('request', 'invite')),
  status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'removed')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (stream_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_live_stream_guests_user_status
  ON live_stream_guests(user_id, status);

CREATE TABLE IF NOT EXISTS live_stream_bans (
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  banned_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason VARCHAR(240) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (stream_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_live_stream_bans_user
  ON live_stream_bans(user_id);

CREATE TABLE IF NOT EXISTS live_stream_polls (
  id BIGSERIAL PRIMARY KEY,
  poll_uid UUID NOT NULL UNIQUE,
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question VARCHAR(240) NOT NULL,
  options JSONB NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'closed')),
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_live_stream_polls_stream_created
  ON live_stream_polls(stream_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_live_stream_polls_one_active_per_stream
  ON live_stream_polls(stream_id) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS live_poll_votes (
  id BIGSERIAL PRIMARY KEY,
  poll_id BIGINT NOT NULL REFERENCES live_stream_polls(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  option_id VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (poll_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_live_poll_votes_poll
  ON live_poll_votes(poll_id);

CREATE TABLE IF NOT EXISTS live_stream_reports (
  id BIGSERIAL PRIMARY KEY,
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  reporter_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  comment_id BIGINT REFERENCES live_stream_comments(id) ON DELETE SET NULL,
  reason VARCHAR(120) NOT NULL,
  details VARCHAR(1000) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_live_stream_reports_stream_created
  ON live_stream_reports(stream_id, created_at DESC);

-- Expand the six legacy gift IDs to the complete server-validated catalogue.
ALTER TABLE gift_inventory
  DROP CONSTRAINT IF EXISTS gift_inventory_gift_id_check;
ALTER TABLE gift_inventory_transactions
  DROP CONSTRAINT IF EXISTS gift_inventory_transactions_gift_id_check;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_inventory_gift_id_check') THEN
    ALTER TABLE gift_inventory
      ADD CONSTRAINT gift_inventory_gift_id_check CHECK (gift_id IN (
        'gift-rose','gift-finger-heart','gift-coffee','gift-donut','gift-perfume',
        'gift-sunglasses','gift-neon-heart','gift-crown','gift-trophy','gift-car',
        'gift-motorcycle','gift-falcon','gift-yacht','gift-castle','gift-dragon',
        'gift-planet','gift-rocket','gift-phoenix','gift-lion'
      ));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'gift_inventory_transactions_gift_id_check') THEN
    ALTER TABLE gift_inventory_transactions
      ADD CONSTRAINT gift_inventory_transactions_gift_id_check CHECK (gift_id IN (
        'gift-rose','gift-finger-heart','gift-coffee','gift-donut','gift-perfume',
        'gift-sunglasses','gift-neon-heart','gift-crown','gift-trophy','gift-car',
        'gift-motorcycle','gift-falcon','gift-yacht','gift-castle','gift-dragon',
        'gift-planet','gift-rocket','gift-phoenix','gift-lion'
      ));
  END IF;
END $$;
