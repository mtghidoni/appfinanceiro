-- =============================================================================
-- Contas (corrente, cartão, investimento...) e transações com data exata,
-- lançadas à mão ou importadas de extratos (OFX/CSV).
--
-- Rode no SQL Editor do Supabase DEPOIS do schema.sql. É idempotente.
-- =============================================================================

CREATE TABLE IF NOT EXISTS contas (
  id            UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id       UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  nome          TEXT NOT NULL DEFAULT '',
  instituicao   TEXT NOT NULL DEFAULT '',
  tipo          TEXT NOT NULL DEFAULT 'corrente'
                CHECK (tipo IN ('corrente','poupanca','cartao','investimento','carteira','outro')),
  saldo_inicial NUMERIC(14,2) NOT NULL DEFAULT 0,
  arquivada     BOOLEAN NOT NULL DEFAULT FALSE,
  origem        TEXT NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual')),
  external_id   TEXT,
  ordem         INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- valor com sinal: positivo = entrou dinheiro, negativo = saiu.
-- external_id: identificador do banco (FITID do OFX) ou chave
-- calculada na importação de CSV — evita duplicar ao importar o mesmo extrato de novo.
CREATE TABLE IF NOT EXISTS transacoes (
  id          UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  conta_id    UUID REFERENCES contas(id) ON DELETE CASCADE NOT NULL,
  data        DATE NOT NULL,
  descricao   TEXT NOT NULL DEFAULT '',
  valor       NUMERIC(14,2) NOT NULL DEFAULT 0,
  categoria   TEXT NOT NULL DEFAULT 'Outros',
  observacao  TEXT NOT NULL DEFAULT '',
  origem      TEXT NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual','importacao')),
  external_id TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contas_user           ON contas(user_id);
CREATE INDEX IF NOT EXISTS idx_transacoes_conta_data ON transacoes(conta_id, data);
CREATE INDEX IF NOT EXISTS idx_transacoes_user_data  ON transacoes(user_id, data);
-- Índice único "cheio" (não parcial) para o upsert do app conseguir usá-lo em
-- ON CONFLICT. Linhas com external_id NULL (lançamentos manuais) não conflitam.
CREATE UNIQUE INDEX IF NOT EXISTS uq_transacoes_conta_external
  ON transacoes(conta_id, external_id);

ALTER TABLE contas     ENABLE ROW LEVEL SECURITY;
ALTER TABLE transacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_contas" ON contas;
CREATE POLICY "owner_contas" ON contas FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- A transação precisa ser do usuário e estar numa conta dele.
DROP POLICY IF EXISTS "owner_transacoes" ON transacoes;
CREATE POLICY "owner_transacoes" ON transacoes FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND conta_id IN (SELECT id FROM contas));

CREATE OR REPLACE TRIGGER trg_contas_updated_at
  BEFORE UPDATE ON contas
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Saldo atual de cada conta = saldo inicial + soma das transações.
-- security_invoker: a view respeita o RLS de quem consulta.
DROP VIEW IF EXISTS contas_saldo;
CREATE VIEW contas_saldo WITH (security_invoker = true) AS
  SELECT c.*,
         c.saldo_inicial + COALESCE(t.total, 0) AS saldo,
         t.ultima_data
    FROM contas c
    LEFT JOIN (
      SELECT conta_id, SUM(valor) AS total, MAX(data) AS ultima_data
        FROM transacoes GROUP BY conta_id
    ) t ON t.conta_id = c.id;
