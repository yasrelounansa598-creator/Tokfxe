-- Tighten the live-room constraints and add query indexes without editing
-- migrations that may already have been applied on existing installations.

UPDATE live_streams
SET slow_mode_seconds = LEAST(GREATEST(slow_mode_seconds, 0), 120)
WHERE slow_mode_seconds < 0 OR slow_mode_seconds > 120;

UPDATE live_streams
SET play_together_mode = 'none'
WHERE play_together_mode NOT IN ('none', 'pk', 'quiz', 'challenge');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'live_streams_slow_mode_seconds_check'
      AND conrelid = 'live_streams'::regclass
  ) THEN
    ALTER TABLE live_streams
      ADD CONSTRAINT live_streams_slow_mode_seconds_check
      CHECK (slow_mode_seconds BETWEEN 0 AND 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'live_streams_play_together_mode_check'
      AND conrelid = 'live_streams'::regclass
  ) THEN
    ALTER TABLE live_streams
      ADD CONSTRAINT live_streams_play_together_mode_check
      CHECK (play_together_mode IN ('none', 'pk', 'quiz', 'challenge'));
  END IF;
END $$;

-- Keep only the newest active poll if older data contains duplicates.
WITH ranked_active_polls AS (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY stream_id
           ORDER BY created_at DESC, id DESC
         ) AS position
  FROM live_stream_polls
  WHERE status = 'active'
)
UPDATE live_stream_polls AS poll
SET status = 'closed',
    closed_at = COALESCE(poll.closed_at, NOW())
FROM ranked_active_polls AS ranked
WHERE poll.id = ranked.id
  AND ranked.position > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_live_stream_polls_one_active_per_stream
  ON live_stream_polls(stream_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_live_stream_guests_user_status
  ON live_stream_guests(user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_live_stream_bans_user
  ON live_stream_bans(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_live_poll_votes_poll
  ON live_poll_votes(poll_id, option_id);

CREATE INDEX IF NOT EXISTS idx_live_stream_reports_stream_created
  ON live_stream_reports(stream_id, created_at DESC);
