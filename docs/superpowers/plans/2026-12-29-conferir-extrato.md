# Conferir extrato — plano de implementação

**Goal:** sugerir o vínculo entre transação e lançamento e gravar só após confirmação.
**Architecture:** colunas de vínculo em `transacoes` + funções transacionais no banco; sugestão em função pura no cliente.
**Tech Stack:** Next.js 15, Supabase/Postgres, Vitest, PGlite.
**Spec:** `docs/superpowers/specs/2026-12-29-conferir-extrato-design.md`
**Execução:** na própria sessão, teste antes do código.

## Review Focus
1. Item de outro usuário passado à função de vínculo: recusar.
2. Desfazer item que já estava "Pago" antes do vínculo: continua "Pago".
3. Excluir conta/transação ligada: item volta ao estado anterior.
4. Duas transações iguais e um só item: só uma é sugerida.
5. SQL ainda não aplicado: telas funcionam como hoje.

### Task 1: banco (`supabase/conciliacao.sql`, `tests/banco.test.ts`)
Produces:
- `transacoes.{gasto_fixo_id, gasto_variado_id, entrada_id, ignorada, status_anterior, valor_anterior}`
- `vincular_transacao(p_tx uuid, p_tipo text 'fixo'|'variado'|'entrada', p_item uuid, p_atualizar_valor boolean)`
- `desvincular_transacao(p_tx uuid)`; gatilho de exclusão com o mesmo efeito
- `variado_da_transacao(p_tx uuid, p_cat text)`
- `restaurar_backup` preservando ids e vínculos
Testes: vínculo marca OK; sentido errado, item alheio e item já ligado são recusados; desfazer restaura
situação e valor; parcela avança e volta; excluir conta desfaz; backup com vínculo restaura ligado.

### Task 2: sugestão (`src/lib/conciliacao.ts`, `tests/conciliacao.test.ts`)
Produces: `sugerir(txs: TxParaConferir[], itens: ItemPlanejado[], historico: Map<string,string>): Map<txId, ItemPlanejado>`,
`montarMemoria(pares)`, `catVariado(categoria)`, `rotuloPago(data, conta)`.
Testes: valor exato; valor próximo só com nome; memória; sentido; transferência; janela de mês; disputa.

### Task 3: tela (`src/hooks/useConciliacao.ts`, `src/components/contas/ConferirModal.tsx`, `ContasScreen.tsx`, `TransacaoModal.tsx`)
Cartão "N para conferir", abre após importar; Confirmar / Outro / Virar gasto variado / Ignorar; desfazer na transação.

### Task 4: Lançamentos (`useLancamento.ts`, `LancamentoScreen.tsx`)
Item ligado mostra "pago em dd/mm · Conta" (entradas: "recebido em"). README com o SQL novo.

### Task 5: verificação
`npm test`, `tsc`, lint, build; fluxo no navegador contra backend falso.
