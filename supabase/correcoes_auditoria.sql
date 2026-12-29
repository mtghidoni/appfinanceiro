-- =============================================================================
-- Correções da auditoria (dez/2026). Rode no SQL Editor do Supabase DEPOIS do
-- schema.sql e do contas.sql. É idempotente e roda numa única transação.
-- Não apaga nem altera nenhum dado existente.
--
--   1. Restaurar backup e apagar tudo viram operações "tudo ou nada".
--   2. Restrições (CHECK) nos campos de situação, mês e parcelas.
--   3. Políticas de RLS mais rápidas.
--   4. Ajustes apontados pelos alertas do Supabase.
-- =============================================================================

BEGIN;

-- 1. Funções transacionais. SECURITY INVOKER: o RLS continua valendo.
CREATE OR REPLACE FUNCTION public.apagar_meus_dados()
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado'; END IF;
  DELETE FROM gastos_fixos    WHERE user_id = auth.uid();
  DELETE FROM gastos_variados WHERE user_id = auth.uid();
  DELETE FROM entradas        WHERE user_id = auth.uid();
  DELETE FROM movimentacoes   WHERE user_id = auth.uid();
  DELETE FROM parcelamentos   WHERE user_id = auth.uid();
  DELETE FROM transacoes      WHERE user_id = auth.uid();
  DELETE FROM contas          WHERE user_id = auth.uid();
END $$;

CREATE OR REPLACE FUNCTION public.restaurar_backup(p JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE k TEXT; eu UUID := auth.uid();
BEGIN
  FOREACH k IN ARRAY ARRAY['fixos','variados','entradas','movs','parcelas','contas','transacoes'] LOOP
    IF jsonb_typeof(p -> k) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Arquivo de backup inválido: falta a lista "%"', k;
    END IF;
  END LOOP;

  PERFORM apagar_meus_dados();

  -- Parcelamentos e contas mantêm o id: entradas e transações apontam para eles.
  INSERT INTO parcelamentos (id, user_id, cliente, "desc", valor_total, num_parcelas, parcelas_pagas, situacao, mes_inicial)
  SELECT coalesce(r.id, gen_random_uuid()), eu, coalesce(r.cliente, ''), coalesce(r."desc", ''),
         coalesce(r.valor_total, 0), coalesce(r.num_parcelas, 1), coalesce(r.parcelas_pagas, 0),
         coalesce(r.situacao, 'Ativo'), coalesce(r.mes_inicial, '')
    FROM jsonb_populate_recordset(NULL::parcelamentos, p -> 'parcelas') r;

  INSERT INTO contas (id, user_id, nome, instituicao, tipo, saldo_inicial, arquivada, external_id, ordem)
  SELECT coalesce(r.id, gen_random_uuid()), eu, coalesce(r.nome, ''), coalesce(r.instituicao, ''),
         coalesce(r.tipo, 'corrente'), coalesce(r.saldo_inicial, 0), coalesce(r.arquivada, false),
         r.external_id, coalesce(r.ordem, 0)
    FROM jsonb_populate_recordset(NULL::contas, p -> 'contas') r;

  INSERT INTO gastos_fixos (user_id, mes_ano, "desc", cat, valor, pago, ordem)
  SELECT eu, r.mes_ano, coalesce(r."desc", ''), coalesce(r.cat, 'Outros'), coalesce(r.valor, 0),
         coalesce(r.pago, 'Pendente'), coalesce(r.ordem, 0)
    FROM jsonb_populate_recordset(NULL::gastos_fixos, p -> 'fixos') r;

  INSERT INTO gastos_variados (user_id, mes_ano, "desc", cat, valor, pago, ordem)
  SELECT eu, r.mes_ano, coalesce(r."desc", ''), coalesce(r.cat, 'Outros'), coalesce(r.valor, 0),
         coalesce(r.pago, 'Pendente'), coalesce(r.ordem, 0)
    FROM jsonb_populate_recordset(NULL::gastos_variados, p -> 'variados') r;

  -- Entrada ligada a um parcelamento que não veio no arquivo vira lançamento avulso.
  INSERT INTO entradas (user_id, mes_ano, "desc", tipo, valor, recebido, parcela, ordem, parcelamento_id, parcela_num)
  SELECT eu, r.mes_ano, coalesce(r."desc", ''), coalesce(r.tipo, 'Outros'), coalesce(r.valor, 0),
         coalesce(r.recebido, 'Pendente'), coalesce(r.parcela, ''), coalesce(r.ordem, 0),
         pa.id, CASE WHEN pa.id IS NULL THEN NULL ELSE r.parcela_num END
    FROM jsonb_populate_recordset(NULL::entradas, p -> 'entradas') r
    LEFT JOIN parcelamentos pa ON pa.id = r.parcelamento_id AND pa.user_id = eu;

  INSERT INTO movimentacoes (user_id, mes_ano, "desc", tipo, valor, ordem)
  SELECT eu, r.mes_ano, coalesce(r."desc", ''), coalesce(r.tipo, 'Retirada da reserva'),
         coalesce(r.valor, 0), coalesce(r.ordem, 0)
    FROM jsonb_populate_recordset(NULL::movimentacoes, p -> 'movs') r;

  INSERT INTO transacoes (user_id, conta_id, data, descricao, valor, categoria, observacao, origem, external_id)
  SELECT eu, r.conta_id, r.data, coalesce(r.descricao, ''), coalesce(r.valor, 0),
         coalesce(r.categoria, 'Outros'), coalesce(r.observacao, ''),
         CASE WHEN r.origem IN ('importacao', 'pluggy') THEN 'importacao' ELSE 'manual' END, r.external_id
    FROM jsonb_populate_recordset(NULL::transacoes, p -> 'transacoes') r
   WHERE r.conta_id IN (SELECT id FROM contas);
END $$;

REVOKE ALL ON FUNCTION public.apagar_meus_dados() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restaurar_backup(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apagar_meus_dados() TO authenticated;
GRANT EXECUTE ON FUNCTION public.restaurar_backup(JSONB) TO authenticated;

-- 2. Restrições.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('gastos_fixos',    'gastos_fixos_pago_check',       'pago IN (''OK'',''Pendente'',''Não pagou'')'),
    ('gastos_variados', 'gastos_variados_pago_check',    'pago IN (''OK'',''Pendente'',''Não pagou'')'),
    ('entradas',        'entradas_recebido_check',       'recebido IN (''OK'',''Pendente'',''Inadimplente'')'),
    ('parcelamentos',   'parcelamentos_situacao_check',  'situacao IN (''Ativo'',''Concluído'',''Inadimplente'',''Suspenso'')'),
    ('parcelamentos',   'parcelamentos_parcelas_check',  'num_parcelas >= 1 AND parcelas_pagas >= 0'),
    ('gastos_fixos',    'gastos_fixos_mes_check',        'mes_ano ~ ''^(0[1-9]|1[0-2])-[0-9]{4}$'''),
    ('gastos_variados', 'gastos_variados_mes_check',     'mes_ano ~ ''^(0[1-9]|1[0-2])-[0-9]{4}$'''),
    ('entradas',        'entradas_mes_check',            'mes_ano ~ ''^(0[1-9]|1[0-2])-[0-9]{4}$'''),
    ('movimentacoes',   'movimentacoes_mes_check',       'mes_ano ~ ''^(0[1-9]|1[0-2])-[0-9]{4}$''')
  ) AS v(tabela, nome, expr) LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r.tabela, r.nome);
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%s)', r.tabela, r.nome, r.expr);
  END LOOP;
END $$;

-- 3. (SELECT auth.uid()) é avaliado uma vez por consulta, não uma vez por linha.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['gastos_fixos','gastos_variados','entradas','movimentacoes','parcelamentos','contas'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'owner_' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id)',
      'owner_' || t, t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "owner_transacoes" ON transacoes;
CREATE POLICY "owner_transacoes" ON transacoes FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id AND conta_id IN (SELECT id FROM contas));

-- 4. Alertas do Supabase.
ALTER FUNCTION public.update_updated_at() SET search_path = public;
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END $$;

COMMIT;
