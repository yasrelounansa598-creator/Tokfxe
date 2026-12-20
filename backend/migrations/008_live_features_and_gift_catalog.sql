-- Complete the live feature schema used by the API and expand the server-owned gift catalogue.
-- Safe to apply repeatedly on existing self-hosted installations.

ALTER TABLE live_streams
  ADD COLUMN IF NOT EXISTS allow_comments BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS comments_followers_only BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS slow_mode_seconds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allow_gifts BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_guest_requests BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_polls BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS allow_screen_share BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS play_together_mode VARCHAR(16) NOT NULL DEFAULT 'none';

ALTER TABLE live_stream_comments
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_gift BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS gift_id VARCHAR(40);

CREATE TABLE IF NOT EXISTS live_stream_bans (
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  banned_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (stream_id, user_id)
);

CREATE TABLE IF NOT EXISTS live_stream_guests (
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  direction VARCHAR(16) NOT NULL CHECK (direction IN ('request', 'invite')),
  status VARCHAR(16) NOT NULL CHECK (status IN ('pending', 'accepted', 'removed', 'rejected')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (stream_id, user_id)
);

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

CREATE INDEX IF NOT EXISTS idx_live_stream_polls_stream_created
  ON live_stream_polls(stream_id, created_at DESC);

CREATE TABLE IF NOT EXISTS live_poll_votes (
  id BIGSERIAL PRIMARY KEY,
  poll_id BIGINT NOT NULL REFERENCES live_stream_polls(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  option_id VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (poll_id, user_id)
);

CREATE TABLE IF NOT EXISTS live_stream_reports (
  id BIGSERIAL PRIMARY KEY,
  stream_id BIGINT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
  reporter_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  comment_id BIGINT REFERENCES live_stream_comments(id) ON DELETE SET NULL,
  reason VARCHAR(80) NOT NULL,
  details VARCHAR(1000) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE live_stream_bans
  ALTER COLUMN reason TYPE VARCHAR(500);
ALTER TABLE live_stream_reports
  ALTER COLUMN reason TYPE VARCHAR(120),
  ALTER COLUMN details TYPE VARCHAR(1000);
ALTER TABLE live_stream_comments
  ALTER COLUMN gift_id TYPE VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_live_stream_comments_slow_mode
  ON live_stream_comments(stream_id, user_id, created_at DESC)
  WHERE is_gift = FALSE;

-- Migration 004 constrained inventory and transaction rows to the original six gifts.
DO $$
DECLARE constraint_row RECORD;
BEGIN
  FOR constraint_row IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'gift_inventory'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%gift-rose%'
  LOOP
    EXECUTE format('ALTER TABLE gift_inventory DROP CONSTRAINT %I', constraint_row.conname);
  END LOOP;

  FOR constraint_row IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'gift_inventory_transactions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%gift-rose%'
  LOOP
    EXECUTE format('ALTER TABLE gift_inventory_transactions DROP CONSTRAINT %I', constraint_row.conname);
  END LOOP;
END $$;

ALTER TABLE gift_inventory
  ADD CONSTRAINT gift_inventory_gift_id_check CHECK (gift_id IN (
    'gift-rose','gift-finger-heart','gift-coffee','gift-donut','gift-perfume',
    'gift-sunglasses','gift-neon-heart','gift-crown','gift-trophy','gift-car',
    'gift-motorcycle','gift-falcon','gift-yacht','gift-castle','gift-dragon',
    'gift-planet','gift-rocket','gift-phoenix','gift-lion'
  ));

ALTER TABLE gift_inventory_transactions
  ADD CONSTRAINT gift_inventory_transactions_gift_id_check CHECK (gift_id IN (
    'gift-rose','gift-finger-heart','gift-coffee','gift-donut','gift-perfume',
    'gift-sunglasses','gift-neon-heart','gift-crown','gift-trophy','gift-car',
    'gift-motorcycle','gift-falcon','gift-yacht','gift-castle','gift-dragon',
    'gift-planet','gift-rocket','gift-phoenix','gift-lion'
  ));
