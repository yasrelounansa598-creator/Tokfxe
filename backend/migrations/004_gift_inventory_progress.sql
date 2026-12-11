CREATE TABLE IF NOT EXISTS gift_inventory (
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 gift_id VARCHAR(40) NOT NULL CHECK (gift_id IN ('gift-rose','gift-neon-heart','gift-crown','gift-car','gift-falcon','gift-rocket')),
 quantity BIGINT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY (user_id, gift_id)
);
CREATE TABLE IF NOT EXISTS gift_inventory_transactions (
 id BIGSERIAL PRIMARY KEY,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 counterparty_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
 gift_id VARCHAR(40) NOT NULL CHECK (gift_id IN ('gift-rose','gift-neon-heart','gift-crown','gift-car','gift-falcon','gift-rocket')),
 quantity BIGINT NOT NULL CHECK (quantity > 0),
 transaction_type VARCHAR(16) NOT NULL CHECK (transaction_type IN ('purchase','sent','received')),
 coins_amount BIGINT NOT NULL DEFAULT 0 CHECK (coins_amount >= 0),
 idempotency_key UUID,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gift_inventory_tx_idempotency ON gift_inventory_transactions(user_id,idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_gift_inventory_tx_user_created ON gift_inventory_transactions(user_id,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS creator_progress (
 user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 supporter_xp BIGINT NOT NULL DEFAULT 0 CHECK (supporter_xp >= 0),
 creator_xp BIGINT NOT NULL DEFAULT 0 CHECK (creator_xp >= 0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);