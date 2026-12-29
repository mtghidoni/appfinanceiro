"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { MESES, CAT_TRANSFERENCIA } from "@/lib/constants";
import { addMonths, mesKey } from "@/lib/utils";
import { catVariado, montarMemoria, sugerir, type ItemPlanejado, type TipoItem } from "@/lib/conciliacao";
import { conferir } from "@/lib/tabela";
import type { Transacao } from "@/types";

const TABELAS: { tipo: TipoItem; tabela: string; coluna: "gasto_fixo_id" | "gasto_variado_id" | "entrada_id" }[] = [
  { tipo: "fixo", tabela: "gastos_fixos", coluna: "gasto_fixo_id" },
  { tipo: "variado", tabela: "gastos_variados", coluna: "gasto_variado_id" },
  { tipo: "entrada", tabela: "entradas", coluna: "entrada_id" },
];

export const temVinculo = (t: Transacao) => !!(t.gasto_fixo_id || t.gasto_variado_id || t.entrada_id);

type Par = { descricao: string } & Record<string, { desc: string } | null | string>;

/** Conferência do extrato de um mês. `disponivel` é falso enquanto o SQL não foi aplicado. */
export function useConciliacao(mes: string, ano: number, transacoes: Transacao[], recarregarTransacoes: () => Promise<void>) {
  const [supabase] = useState(createClient);
  const key = mesKey(MESES[MESES.indexOf(mes)], ano);
  const [disponivel, setDisponivel] = useState(false);
  const [itens, setItens] = useState<ItemPlanejado[]>([]);
  const [usados, setUsados] = useState<Set<string>>(new Set());
  const [memoria, setMemoria] = useState<Map<string, string>>(new Map());
  const pedido = useRef(0);

  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    const pares = await supabase.from("transacoes")
      .select("descricao,gastos_fixos(desc),gastos_variados(desc),entradas(desc)")
      .or(TABELAS.map(t => `${t.coluna}.not.is.null`).join(","))
      .order("data", { ascending: false }).limit(500);
    if (meu !== pedido.current) return;
    if (pares.error) return setDisponivel(false); // colunas ainda não existem

    const meses = [addMonths(key, -1), key, addMonths(key, 1)];
    const listas = await Promise.all(TABELAS.map(t =>
      supabase.from(t.tabela).select("*").in("mes_ano", meses).order("ordem")));
    const novos: ItemPlanejado[] = listas.flatMap((r, i) => ((r.data as Record<string, unknown>[]) ?? []).map(x => ({
      id: x.id as string, tipo: TABELAS[i].tipo, mes_ano: x.mes_ano as string,
      desc: (x.desc as string) || "Sem descrição", valor: Number(x.valor), parcela: !!x.parcelamento_id,
    })));

    const ligados = new Set<string>();
    if (novos.length) {
      const res = await supabase.from("transacoes").select("gasto_fixo_id,gasto_variado_id,entrada_id")
        .or(TABELAS.map(t => `${t.coluna}.in.(${novos.filter(n => n.tipo === t.tipo).map(n => n.id).join(",")})`)
          .filter(f => !f.endsWith(".in.()")).join(","));
      (res.data ?? []).forEach(r => Object.values(r).forEach(v => v && ligados.add(v as string)));
    }
    if (meu !== pedido.current) return;

    setItens(novos);
    setUsados(ligados);
    setMemoria(montarMemoria(((pares.data as unknown as Par[]) ?? []).reverse().map(p => ({
      descricao: p.descricao,
      desc: (["gastos_fixos", "gastos_variados", "entradas"]
        .map(k => (p[k] as { desc: string } | null)?.desc).find(Boolean)) ?? "",
    }))));
    setDisponivel(true);
  }, [supabase, key]);

  // Recarrega também quando as transações mudam (importação, exclusão…).
  useEffect(() => { carregar(); }, [carregar, transacoes]);

  const pendentes = useMemo(
    () => disponivel
      ? transacoes.filter(t => !temVinculo(t) && !t.ignorada && t.categoria !== CAT_TRANSFERENCIA)
      : [],
    [disponivel, transacoes],
  );
  const livres = useMemo(() => itens.filter(i => !usados.has(i.id)), [itens, usados]);
  const sugestoes = useMemo(() => sugerir(pendentes, livres, memoria), [pendentes, livres, memoria]);

  async function gravar(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    conferir(await fn());
    await recarregarTransacoes();
  }

  return {
    disponivel, pendentes, livres, sugestoes, itens,
    confirmar: (tx: string, item: ItemPlanejado, atualizarValor: boolean) =>
      gravar(() => supabase.rpc("vincular_transacao",
        { p_tx: tx, p_tipo: item.tipo, p_item: item.id, p_atualizar_valor: atualizarValor })),
    virarVariado: (t: Transacao) =>
      gravar(() => supabase.rpc("variado_da_transacao", { p_tx: t.id, p_cat: catVariado(t.categoria) })),
    ignorar: (tx: string) => gravar(() => supabase.from("transacoes").update({ ignorada: true }).eq("id", tx)),
    desvincular: (tx: string) => gravar(() => supabase.rpc("desvincular_transacao", { p_tx: tx })),
  };
}
