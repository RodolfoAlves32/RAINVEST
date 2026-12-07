-- RA Invest — esquema inicial
-- Todos os valores monetários são armazenados em CENTAVOS (BIGINT) para evitar erros de ponto flutuante.
-- Quantidades de ativos e preços unitários usam NUMERIC de precisão fixa.
-- Todas as tabelas de dados possuem user_id: o isolamento é garantido pela camada de serviço
-- (todas as consultas filtram por user_id e as chaves estrangeiras são verificadas por usuário).

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY, -- hash SHA-256 do token; o token em si nunca é armazenado
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  institution text NOT NULL DEFAULT '',
  type text NOT NULL CHECK (type IN ('checking','savings','digital','wallet','investment','international','business','other')),
  initial_balance bigint NOT NULL DEFAULT 0,
  color text NOT NULL DEFAULT '#10b981',
  icon text NOT NULL DEFAULT 'landmark',
  active boolean NOT NULL DEFAULT true,
  include_in_total boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS accounts_user_idx ON accounts(user_id);

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('income','expense')),
  color text NOT NULL DEFAULT '#10b981',
  icon text NOT NULL DEFAULT 'tag',
  archived boolean NOT NULL DEFAULT false,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, name)
);

CREATE TABLE IF NOT EXISTS cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  institution text NOT NULL DEFAULT '',
  brand text NOT NULL DEFAULT 'other',
  limit_amount bigint NOT NULL CHECK (limit_amount >= 0),
  closing_day int NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  due_day int NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  color text NOT NULL DEFAULT '#10b981',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS recurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('income','expense')),
  description text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  subcategory text NOT NULL DEFAULT '',
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  card_id uuid REFERENCES cards(id) ON DELETE SET NULL,
  payment_method text NOT NULL DEFAULT 'pix',
  frequency text NOT NULL CHECK (frequency IN ('weekly','monthly','quarterly','semiannual','annual','custom')),
  interval_days int,
  start_date date NOT NULL,
  next_date date NOT NULL,
  end_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','cancelled')),
  is_subscription boolean NOT NULL DEFAULT false,
  renewal_date date,
  cancelled_at date,
  fixed boolean NOT NULL DEFAULT true,
  essential boolean NOT NULL DEFAULT true,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS recurrence_price_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recurrence_id uuid NOT NULL REFERENCES recurrences(id) ON DELETE CASCADE,
  old_amount bigint NOT NULL,
  new_amount bigint NOT NULL,
  changed_at date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS debts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('loan','financing','personal','bank','installment','other')),
  creditor text NOT NULL DEFAULT '',
  original_amount bigint NOT NULL CHECK (original_amount > 0),
  interest_rate numeric(10,6) NOT NULL DEFAULT 0, -- % ao mês
  system text NOT NULL CHECK (system IN ('price','sac','none')),
  installments int NOT NULL CHECK (installments BETWEEN 1 AND 600),
  first_due_date date NOT NULL,
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','settled','cancelled')),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename text NOT NULL,
  format text NOT NULL,
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  imported_count int NOT NULL DEFAULT 0,
  skipped_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS investments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  ticker text NOT NULL DEFAULT '',
  type text NOT NULL CHECK (type IN ('treasury','cdb','lci_lca','stock','fii','etf','fund','crypto','international','pension','other')),
  institution text NOT NULL DEFAULT '',
  liquidity text NOT NULL DEFAULT 'daily',
  acquisition_date date,
  maturity_date date,
  valuation_mode text NOT NULL DEFAULT 'manual' CHECK (valuation_mode IN ('quantity','manual')),
  current_price numeric(24,6),         -- preço unitário atual em centavos (modo quantidade)
  current_value bigint,                -- valor atual em centavos (modo manual)
  value_updated_at date,
  price_source text NOT NULL DEFAULT 'manual',
  active boolean NOT NULL DEFAULT true,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS investment_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  investment_id uuid NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('buy','sell','income')),
  date date NOT NULL,
  quantity numeric(28,8) NOT NULL DEFAULT 0,
  amount bigint NOT NULL CHECK (amount > 0),
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('income','expense','transfer','card_payment','invest_contribution','invest_withdrawal','invest_income','debt_payment')),
  description text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  paid_amount bigint NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status text NOT NULL CHECK (status IN ('pending','paid','partial','scheduled','cancelled')),
  date date NOT NULL,             -- data de competência / compra / prevista
  due_date date,                  -- vencimento
  paid_date date,                 -- data efetiva do pagamento/recebimento
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  to_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  card_id uuid REFERENCES cards(id) ON DELETE SET NULL,
  invoice_month text,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  subcategory text NOT NULL DEFAULT '',
  payment_method text NOT NULL DEFAULT '',
  fixed boolean NOT NULL DEFAULT false,
  essential boolean NOT NULL DEFAULT false,
  notes text NOT NULL DEFAULT '',
  recurrence_id uuid REFERENCES recurrences(id) ON DELETE SET NULL,
  debt_id uuid REFERENCES debts(id) ON DELETE CASCADE,
  installment_number int,
  installment_total int,
  principal bigint,
  interest bigint,
  investment_movement_id uuid REFERENCES investment_movements(id) ON DELETE CASCADE,
  import_id uuid REFERENCES imports(id) ON DELETE SET NULL,
  external_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (paid_amount <= amount),
  CHECK (kind <> 'transfer' OR (account_id IS NOT NULL AND to_account_id IS NOT NULL AND account_id <> to_account_id))
);
CREATE INDEX IF NOT EXISTS transactions_user_date_idx ON transactions(user_id, date);
CREATE INDEX IF NOT EXISTS transactions_user_status_idx ON transactions(user_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS transactions_recurrence_date_uq ON transactions(recurrence_id, date) WHERE recurrence_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS card_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id uuid NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  description text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  installments int NOT NULL DEFAULT 1 CHECK (installments BETWEEN 1 AND 72),
  purchase_date date NOT NULL,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  subcategory text NOT NULL DEFAULT '',
  fixed boolean NOT NULL DEFAULT false,
  essential boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','refunded')),
  refunded_at date,
  recurrence_id uuid REFERENCES recurrences(id) ON DELETE SET NULL,
  import_id uuid REFERENCES imports(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS card_purchases_recurrence_date_uq ON card_purchases(recurrence_id, purchase_date) WHERE recurrence_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS card_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purchase_id uuid NOT NULL REFERENCES card_purchases(id) ON DELETE CASCADE,
  card_id uuid NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  number int NOT NULL,
  total int NOT NULL,
  amount bigint NOT NULL,          -- negativo para créditos (estornos/descontos)
  invoice_month text NOT NULL,     -- 'AAAA-MM' do vencimento da fatura
  kind text NOT NULL DEFAULT 'installment' CHECK (kind IN ('installment','refund_credit','discount')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','refunded')),
  anticipated boolean NOT NULL DEFAULT false,
  original_invoice_month text
);
CREATE INDEX IF NOT EXISTS card_installments_card_idx ON card_installments(card_id, invoice_month);

CREATE TABLE IF NOT EXISTS budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  month text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  UNIQUE (user_id, category_id, month)
);

CREATE TABLE IF NOT EXISTS goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'other',
  target_amount bigint NOT NULL CHECK (target_amount > 0),
  deadline date,
  linked_type text NOT NULL DEFAULT 'manual' CHECK (linked_type IN ('manual','account','investment')),
  linked_id uuid,
  color text NOT NULL DEFAULT '#10b981',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','archived')),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS goal_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  date date NOT NULL,
  amount bigint NOT NULL CHECK (amount <> 0),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('real_estate','vehicle','equipment','other')),
  acquisition_date date,
  purchase_value bigint NOT NULL DEFAULT 0 CHECK (purchase_value >= 0),
  current_value bigint NOT NULL CHECK (current_value >= 0),
  active boolean NOT NULL DEFAULT true,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS valuations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity text NOT NULL CHECK (entity IN ('investment','asset')),
  entity_id uuid NOT NULL,
  date date NOT NULL,
  value bigint NOT NULL CHECK (value >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS valuations_entity_idx ON valuations(entity_id);

CREATE TABLE IF NOT EXISTS net_worth_snapshots (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month text NOT NULL,
  assets bigint NOT NULL,
  liabilities bigint NOT NULL,
  net bigint NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, month)
);

CREATE TABLE IF NOT EXISTS notification_states (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key text NOT NULL,
  state text NOT NULL CHECK (state IN ('read','dismissed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

CREATE TABLE IF NOT EXISTS attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  transaction_id uuid REFERENCES transactions(id) ON DELETE CASCADE,
  card_purchase_id uuid REFERENCES card_purchases(id) ON DELETE CASCADE,
  filename text NOT NULL,
  mime text NOT NULL,
  size int NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Integração futura com Open Finance: tabela de conexões preparada, sem conexões simuladas.
CREATE TABLE IF NOT EXISTS external_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  external_account_id text NOT NULL,
  account_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'inactive',
  consent_expires_at timestamptz,
  last_sync_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
