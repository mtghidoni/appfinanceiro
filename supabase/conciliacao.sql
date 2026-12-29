-- =============================================================================
-- Conferência de extrato: liga transações a lançamentos, com confirmação.
-- Rode no SQL Editor do Supabase DEPOIS do correcoes_auditoria.sql (e de novo se
-- rodar aquele outra vez). É idempotente e não altera dados existentes.
-- =============================================================================

BEGIN;

ALTER TABLE transacoes
  ADD COLUMN IF NOT EXISTS gasto_fixo_id    UUID REFERENCES gastos_fixos(id)    ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS gasto_variado_id UUID REFERENCES gastos_variados(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS entrada_id       UUID REFERENCES entradas(id)        ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ignorada         BOOLEAN NOT NULL DEFAULT FALSE,
  -- Como o item estava antes do vínculo, para desfazer ('criado' = nasceu da transação).
  ADD COLUMN IF NOT EXISTS status_anterior  TEXT,
  ADD COLUMN IF NOT EXISTS valor_anterior   NUMERIC(12,2);

ALTER TABLE transacoes DROP CONSTRAINT IF EXISTS transacoes_um_vinculo_check;
ALTER TABLE transacoes ADD CONSTRAINT transacoes_um_vinculo_check
  CHECK (num_nonnulls(gasto_fixo_id, gasto_variado_id, entrada_id) <= 1);

-- Um lançamento liga-se a um pagamento só.
CREATE UNIQUE INDEX IF NOT EXISTS uq_transacoes_fixo    ON transacoes(gasto_fixo_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_transacoes_variado ON transacoes(gasto_variado_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_transacoes_entrada ON transacoes(entrada_id);

-- Só dá para ligar a lançamentos próprios (as subconsultas respeitam o RLS).
DROP POLICY IF EXISTS "owner_transacoes" ON transacoes;
CREATE POLICY "owner_transacoes" ON transacoes FOR ALL
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND conta_id IN (SELECT id FROM contas)
    AND (gasto_fixo_id    IS NULL OR gasto_fixo_id    IN (SELECT id FROM gastos_fixos))
    AND (gasto_variado_id IS NULL OR gasto_variado_id IN (SELECT id FROM gastos_variados))
    AND (entrada_id       IS NULL OR entrada_id       IN (SELECT id FROM entradas))
  );

CREATE OR REPLACE FUNCTION public.atualizar_parcelamento(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE pagas INTEGER;
BEGIN
  SELECT count(*) INTO pagas FROM entradas WHERE parcelamento_id = p_id AND recebido = 'OK';
  UPDATE parcelamentos SET parcelas_pagas = pagas,
         situacao = CASE WHEN pagas >= num_parcelas THEN 'Concluído'
                         WHEN situacao = 'Concluído' THEN 'Ativo' ELSE situacao END
   WHERE id = p_id;
END $$;

-- Devolve o lançamento ao que era antes do vínculo.
CREATE OR REPLACE FUNCTION public.reverter_vinculo(t transacoes)
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE parc UUID;
BEGIN
  IF t.gasto_fixo_id IS NOT NULL THEN
    UPDATE gastos_fixos SET pago = coalesce(t.status_anterior, pago), valor = coalesce(t.valor_anterior, valor)
     WHERE id = t.gasto_fixo_id;
  ELSIF t.gasto_variado_id IS NOT NULL THEN
    IF t.status_anterior = 'criado' THEN
      DELETE FROM gastos_variados WHERE id = t.gasto_variado_id;
    ELSE
      UPDATE gastos_variados SET pago = coalesce(t.status_anterior, pago), valor = coalesce(t.valor_anterior, valor)
       WHERE id = t.gasto_variado_id;
    END IF;
  ELSIF t.entrada_id IS NOT NULL THEN
    UPDATE entradas SET recebido = coalesce(t.status_anterior, recebido), valor = coalesce(t.valor_anterior, valor)
     WHERE id = t.entrada_id RETURNING parcelamento_id INTO parc;
    IF parc IS NOT NULL THEN PERFORM atualizar_parcelamento(parc); END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.vincular_transacao(p_tx UUID, p_tipo TEXT, p_item UUID, p_atualizar_valor BOOLEAN DEFAULT FALSE)
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE t transacoes; antes TEXT; v NUMERIC; parc UUID; novo NUMERIC; troca BOOLEAN;
BEGIN
  SELECT * INTO t FROM transacoes WHERE id = p_tx AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transação não encontrada'; END IF;
  IF num_nonnulls(t.gasto_fixo_id, t.gasto_variado_id, t.entrada_id) > 0 THEN
    RAISE EXCEPTION 'Esta transação já está ligada a um lançamento';
  END IF;
  IF p_tipo IS NULL OR p_tipo NOT IN ('fixo', 'variado', 'entrada') THEN RAISE EXCEPTION 'Tipo inválido'; END IF;
  IF (p_tipo = 'entrada') <> (t.valor > 0) THEN
    RAISE EXCEPTION 'Saídas ligam-se a gastos; entradas, a receitas';
  END IF;

  IF p_tipo = 'fixo' THEN
    SELECT pago, valor INTO antes, v FROM gastos_fixos WHERE id = p_item AND user_id = auth.uid() FOR UPDATE;
  ELSIF p_tipo = 'variado' THEN
    SELECT pago, valor INTO antes, v FROM gastos_variados WHERE id = p_item AND user_id = auth.uid() FOR UPDATE;
  ELSE
    SELECT recebido, valor, parcelamento_id INTO antes, v, parc FROM entradas WHERE id = p_item AND user_id = auth.uid() FOR UPDATE;
  END IF;
  IF antes IS NULL THEN RAISE EXCEPTION 'Lançamento não encontrado'; END IF;

  -- O valor de uma parcela pertence ao parcelamento: nunca é alterado aqui.
  novo := abs(t.valor);
  troca := coalesce(p_atualizar_valor, FALSE) AND parc IS NULL AND novo <> v;

  UPDATE transacoes SET
    gasto_fixo_id    = CASE WHEN p_tipo = 'fixo'    THEN p_item END,
    gasto_variado_id = CASE WHEN p_tipo = 'variado' THEN p_item END,
    entrada_id       = CASE WHEN p_tipo = 'entrada' THEN p_item END,
    status_anterior  = antes,
    valor_anterior   = CASE WHEN troca THEN v END,
    ignorada         = FALSE
  WHERE id = p_tx;

  IF p_tipo = 'fixo' THEN
    UPDATE gastos_fixos SET pago = 'OK', valor = CASE WHEN troca THEN novo ELSE valor END WHERE id = p_item;
  ELSIF p_tipo = 'variado' THEN
    UPDATE gastos_variados SET pago = 'OK', valor = CASE WHEN troca THEN novo ELSE valor END WHERE id = p_item;
  ELSE
    UPDATE entradas SET recebido = 'OK', valor = CASE WHEN troca THEN novo ELSE valor END WHERE id = p_item;
    IF parc IS NOT NULL THEN PERFORM atualizar_parcelamento(parc); END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.desvincular_transacao(p_tx UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE t transacoes;
BEGIN
  SELECT * INTO t FROM transacoes WHERE id = p_tx AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transação não encontrada'; END IF;
  PERFORM reverter_vinculo(t);
  UPDATE transacoes SET gasto_fixo_id = NULL, gasto_variado_id = NULL, entrada_id = NULL,
         status_anterior = NULL, valor_anterior = NULL WHERE id = p_tx;
END $$;

CREATE OR REPLACE FUNCTION public.variado_da_transacao(p_tx UUID, p_cat TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE t transacoes; mes TEXT; novo UUID;
BEGIN
  SELECT * INTO t FROM transacoes WHERE id = p_tx AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transação não encontrada'; END IF;
  IF t.valor >= 0 OR num_nonnulls(t.gasto_fixo_id, t.gasto_variado_id, t.entrada_id) > 0 THEN
    RAISE EXCEPTION 'Só uma saída ainda sem vínculo pode virar gasto variado';
  END IF;
  mes := to_char(t.data, 'MM-YYYY');
  INSERT INTO gastos_variados (user_id, mes_ano, "desc", cat, valor, pago, ordem)
  SELECT t.user_id, mes, t.descricao, coalesce(p_cat, 'Outros'), abs(t.valor), 'OK', coalesce(max(ordem) + 1, 0)
    FROM gastos_variados WHERE user_id = t.user_id AND mes_ano = mes
  RETURNING id INTO novo;
  UPDATE transacoes SET gasto_variado_id = novo, status_anterior = 'criado', ignorada = FALSE WHERE id = p_tx;
END $$;

-- Excluir a transação (ou a conta) também desfaz o vínculo.
CREATE OR REPLACE FUNCTION public.ao_excluir_transacao()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM reverter_vinculo(OLD);
  RETURN OLD;
END $$;

CREATE OR REPLACE TRIGGER trg_transacoes_excluir
  BEFORE DELETE ON transacoes
  FOR EACH ROW EXECUTE FUNCTION ao_excluir_transacao();

REVOKE ALL ON FUNCTION public.vincular_transacao(UUID, TEXT, UUID, BOOLEAN),
  public.desvincular_transacao(UUID), public.variado_da_transacao(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vincular_transacao(UUID, TEXT, UUID, BOOLEAN),
  public.desvincular_transacao(UUID), public.variado_da_transacao(UUID, TEXT) TO authenticated;

-- Restaurar backup passa a preservar os ids dos lançamentos e os vínculos.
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

  INSERT INTO gastos_fixos (id, user_id, mes_ano, "desc", cat, valor, pago, ordem)
  SELECT coalesce(r.id, gen_random_uuid()), eu, r.mes_ano, coalesce(r."desc", ''), coalesce(r.cat, 'Outros'), coalesce(r.valor, 0),
         coalesce(r.pago, 'Pendente'), coalesce(r.ordem, 0)
    FROM jsonb_populate_recordset(NULL::gastos_fixos, p -> 'fixos') r;

  INSERT INTO gastos_variados (id, user_id, mes_ano, "desc", cat, valor, pago, ordem)
  SELECT coalesce(r.id, gen_random_uuid()), eu, r.mes_ano, coalesce(r."desc", ''), coalesce(r.cat, 'Outros'), coalesce(r.valor, 0),
         coalesce(r.pago, 'Pendente'), coalesce(r.ordem, 0)
    FROM jsonb_populate_recordset(NULL::gastos_variados, p -> 'variados') r;

  -- Entrada ligada a um parcelamento que não veio no arquivo vira lançamento avulso.
  INSERT INTO entradas (id, user_id, mes_ano, "desc", tipo, valor, recebido, parcela, ordem, parcelamento_id, parcela_num)
  SELECT coalesce(r.id, gen_random_uuid()), eu, r.mes_ano, coalesce(r."desc", ''), coalesce(r.tipo, 'Outros'), coalesce(r.valor, 0),
         coalesce(r.recebido, 'Pendente'), coalesce(r.parcela, ''), coalesce(r.ordem, 0),
         pa.id, CASE WHEN pa.id IS NULL THEN NULL ELSE r.parcela_num END
    FROM jsonb_populate_recordset(NULL::entradas, p -> 'entradas') r
    LEFT JOIN parcelamentos pa ON pa.id = r.parcelamento_id AND pa.user_id = eu;

  INSERT INTO movimentacoes (user_id, mes_ano, "desc", tipo, valor, ordem)
  SELECT eu, r.mes_ano, coalesce(r."desc", ''), coalesce(r.tipo, 'Retirada da reserva'),
         coalesce(r.valor, 0), coalesce(r.ordem, 0)
    FROM jsonb_populate_recordset(NULL::movimentacoes, p -> 'movs') r;

  -- Vínculo só é mantido se o lançamento veio no arquivo.
  INSERT INTO transacoes (user_id, conta_id, data, descricao, valor, categoria, observacao, origem, external_id,
                          gasto_fixo_id, gasto_variado_id, entrada_id, ignorada, status_anterior, valor_anterior)
  SELECT eu, r.conta_id, r.data, coalesce(r.descricao, ''), coalesce(r.valor, 0),
         coalesce(r.categoria, 'Outros'), coalesce(r.observacao, ''),
         CASE WHEN r.origem IN ('importacao', 'pluggy') THEN 'importacao' ELSE 'manual' END, r.external_id,
         f.id, v.id, e.id, coalesce(r.ignorada, false), r.status_anterior, r.valor_anterior
    FROM jsonb_populate_recordset(NULL::transacoes, p -> 'transacoes') r
    LEFT JOIN gastos_fixos    f ON f.id = r.gasto_fixo_id    AND f.user_id = eu
    LEFT JOIN gastos_variados v ON v.id = r.gasto_variado_id AND v.user_id = eu
    LEFT JOIN entradas        e ON e.id = r.entrada_id       AND e.user_id = eu
   WHERE r.conta_id IN (SELECT id FROM contas);
END $$;

COMMIT;
