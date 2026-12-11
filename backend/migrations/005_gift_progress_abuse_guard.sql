CREATE TABLE IF NOT EXISTS gift_progress_awards (
 sender_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 receiver_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 award_date DATE NOT NULL DEFAULT CURRENT_DATE,
 supporter_xp BIGINT NOT NULL CHECK (supporter_xp >= 0),
 creator_xp BIGINT NOT NULL CHECK (creator_xp >= 0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY (sender_user_id, receiver_user_id, award_date),
 CHECK (sender_user_id <> receiver_user_id)
);