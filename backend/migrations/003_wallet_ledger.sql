-- Tokfxe wallet foundation: server-authoritative balances and immutable ledger.
CREATE TABLE IF NOT EXISTS wallet_accounts (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  coin_balance BIGINT NOT NULL DEFAULT 0 CHECK (coin_balance >= 0),
  diamonds_earned BIGINT NOT NULL DEFAULT 0 CHECK (diamonds_earned >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  counterparty_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  transaction_type VARCHAR(24) NOT NULL CHECK (
    transaction_type IN ('purchase', 'sent_gift', 'received_gift', 'admin_adjustment', 'refund')
  ),
  currency VARCHAR(12) NOT NULL CHECK (currency IN ('coins', 'diamonds')),
  amount BIGINT NOT NULL CHECK (amount <> 0),
  description VARCHAR(255) NOT NULL,
  reference_id VARCHAR(128),
  idempotency_key UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (transaction_type = 'sent_gift' AND currency = 'coins' AND amount < 0)
    OR (transaction_type = 'received_gift' AND currency = 'diamonds' AND amount > 0)
    OR transaction_type IN ('purchase', 'admin_adjustment', 'refund')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_transactions_idempotency
  ON wallet_transactions(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_created
  ON wallet_transactions(user_id, created_at DESC, id DESC);
