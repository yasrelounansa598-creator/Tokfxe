-- Manual CCP / BaridiMob top-ups. Prices are USD; settlement is fixed in DZD per admin-configured rate.
CREATE TABLE IF NOT EXISTS manual_payment_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  usd_to_dzd_rate NUMERIC(12,4) NOT NULL CHECK (usd_to_dzd_rate > 0),
  payment_method_label VARCHAR(80) NOT NULL DEFAULT 'CCP / BaridiMob',
  account_holder VARCHAR(120) NOT NULL DEFAULT '',
  account_identifier VARCHAR(80) NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by VARCHAR(128),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS manual_payment_packages (
  package_id VARCHAR(40) PRIMARY KEY,
  title VARCHAR(100) NOT NULL,
  coins INTEGER NOT NULL CHECK (coins > 0),
  bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (bonus_coins >= 0),
  price_usd NUMERIC(10,2) NOT NULL CHECK (price_usd > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

INSERT INTO manual_payment_packages(package_id,title,coins,bonus_coins,price_usd,sort_order)
VALUES
 ('coins-70','70 Coins',70,0,0.99,1),
 ('coins-350','350 Coins',350,20,4.99,2),
 ('coins-1400','1,400 Coins',1400,100,19.99,3),
 ('coins-3500','3,500 Coins',3500,350,49.99,4),
 ('coins-7000','7,000 Coins',7000,800,99.99,5)
ON CONFLICT(package_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS manual_payment_orders (
  id UUID PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  package_id VARCHAR(40) NOT NULL REFERENCES manual_payment_packages(package_id),
  coins INTEGER NOT NULL CHECK (coins > 0),
  bonus_coins INTEGER NOT NULL DEFAULT 0 CHECK (bonus_coins >= 0),
  price_usd NUMERIC(10,2) NOT NULL CHECK (price_usd > 0),
  usd_to_dzd_rate NUMERIC(12,4) NOT NULL CHECK (usd_to_dzd_rate > 0),
  amount_dzd BIGINT NOT NULL CHECK (amount_dzd > 0),
  payment_method_label VARCHAR(80) NOT NULL,
  account_holder VARCHAR(120) NOT NULL,
  account_identifier VARCHAR(80) NOT NULL,
  payment_instructions TEXT NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment','submitted','approved','rejected','expired')),
  sender_name VARCHAR(120),
  transfer_reference VARCHAR(120),
  transfer_date DATE,
  proof_url TEXT,
  admin_note TEXT,
  reviewed_by VARCHAR(128),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_manual_payment_orders_user_created
  ON manual_payment_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_manual_payment_orders_status_created
  ON manual_payment_orders(status, created_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_manual_payment_orders_transfer_reference_unique
  ON manual_payment_orders(LOWER(BTRIM(transfer_reference)))
  WHERE transfer_reference IS NOT NULL;

CREATE TABLE IF NOT EXISTS manual_payment_audit (
  id BIGSERIAL PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES manual_payment_orders(id) ON DELETE RESTRICT,
  actor_uid VARCHAR(128) NOT NULL,
  action VARCHAR(24) NOT NULL CHECK (action IN ('created','submitted','approved','rejected')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
