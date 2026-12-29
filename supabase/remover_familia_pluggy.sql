-- =============================================================================
-- Remove o compartilhamento em família e a integração com a Pluggy de um banco
-- que já os usava. Cada usuário passa a ver somente os próprios dados.
--
-- FAÇA UM BACKUP ANTES. Rode no SQL Editor do Supabase DEPOIS do contas.sql.
-- É idempotente e roda numa única transação.
--
-- Nenhum lançamento, conta ou transação é apagado. O que some: famílias,
-- membros e os registros de bancos conectados (pluggy_itens).
-- =============================================================================

BEGIN;

-- 1. Dono dos dados cruzados: a transação fica com o dono da conta, e a parcela
--    lançada nas entradas fica com o dono do parcelamento.
UPDATE transacoes t SET user_id = c.user_id
  FROM contas c WHERE c.id = t.conta_id AND t.user_id <> c.user_id;
UPDATE entradas e SET user_id = p.user_id
  FROM parcelamentos p WHERE p.id = e.parcelamento_id AND e.user_id <> p.user_id;

-- 2. Pluggy: o que veio do banco continua como conta manual / extrato importado.
UPDATE contas     SET origem = 'manual'     WHERE origem = 'pluggy';
UPDATE transacoes SET origem = 'importacao' WHERE origem = 'pluggy';

ALTER TABLE contas DROP CONSTRAINT IF EXISTS contas_origem_check;
ALTER TABLE contas ADD  CONSTRAINT contas_origem_check CHECK (origem IN ('manual'));
ALTER TABLE transacoes DROP CONSTRAINT IF EXISTS transacoes_origem_check;
ALTER TABLE transacoes ADD  CONSTRAINT transacoes_origem_check CHECK (origem IN ('manual','importacao'));

DROP VIEW IF EXISTS contas_saldo;
DROP INDEX IF EXISTS uq_contas_pluggy_external;
ALTER TABLE contas DROP COLUMN IF EXISTS pluggy_item_id;
DROP TABLE IF EXISTS pluggy_itens;

CREATE VIEW contas_saldo WITH (security_invoker = true) AS
  SELECT c.*,
         c.saldo_inicial + COALESCE(t.total, 0) AS saldo,
         t.ultima_data
    FROM contas c
    LEFT JOIN (
      SELECT conta_id, SUM(valor) AS total, MAX(data) AS ultima_data
        FROM transacoes GROUP BY conta_id
    ) t ON t.conta_id = c.id;

-- 3. Políticas: cada um só com os próprios dados.
DROP POLICY IF EXISTS "familia_gastos_fixos" ON gastos_fixos;
DROP POLICY IF EXISTS "owner_gastos_fixos" ON gastos_fixos;
CREATE POLICY "owner_gastos_fixos" ON gastos_fixos FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "familia_gastos_variados" ON gastos_variados;
DROP POLICY IF EXISTS "owner_gastos_variados" ON gastos_variados;
CREATE POLICY "owner_gastos_variados" ON gastos_variados FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "familia_entradas" ON entradas;
DROP POLICY IF EXISTS "owner_entradas" ON entradas;
CREATE POLICY "owner_entradas" ON entradas FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "familia_movimentacoes" ON movimentacoes;
DROP POLICY IF EXISTS "owner_movimentacoes" ON movimentacoes;
CREATE POLICY "owner_movimentacoes" ON movimentacoes FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "familia_parcelamentos" ON parcelamentos;
DROP POLICY IF EXISTS "owner_parcelamentos" ON parcelamentos;
CREATE POLICY "owner_parcelamentos" ON parcelamentos FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "familia_contas" ON contas;
DROP POLICY IF EXISTS "owner_contas" ON contas;
CREATE POLICY "owner_contas" ON contas FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "familia_transacoes" ON transacoes;
DROP POLICY IF EXISTS "owner_transacoes" ON transacoes;
CREATE POLICY "owner_transacoes" ON transacoes FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND conta_id IN (SELECT id FROM contas));

-- 4. Funções e tabelas da família.
DROP FUNCTION IF EXISTS public.criar_familia(TEXT);
DROP FUNCTION IF EXISTS public.entrar_familia(TEXT);
DROP FUNCTION IF EXISTS public.sair_familia();
DROP FUNCTION IF EXISTS public.definir_meu_nome(TEXT);
DROP FUNCTION IF EXISTS public.novo_codigo_convite();
DROP FUNCTION IF EXISTS public._nome_do_usuario(UUID);
DROP TABLE IF EXISTS familia_membros;
DROP TABLE IF EXISTS familias;
DROP FUNCTION IF EXISTS public.ids_da_familia();
DROP FUNCTION IF EXISTS public.minha_familia_id();

COMMIT;
