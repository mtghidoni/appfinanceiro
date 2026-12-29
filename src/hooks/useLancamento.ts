"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { addMonths, mesKey } from "@/lib/utils";
import { baseDosFixos, conferir, criarTabela, type LinhaFixo } from "@/lib/tabela";
import type { GastoFixo, GastoVariado, Entrada, Movimentacao } from "@/types";

export function useLancamento(mes: string, ano: number) {
  const [supabase] = useState(createClient);
  const key = mesKey(mes, ano);

  const [fixos, setFixos] = useState<GastoFixo[]>([]);
  const [variados, setVariados] = useState<GastoVariado[]>([]);
  const [entradas, setEntradas] = useState<Entrada[]>([]);
  const [movs, setMovs] = useState<Movimentacao[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [pagamentos, setPagamentos] = useState<Record<string, { data: string; conta: string }>>({});
  const [tentativa, setTentativa] = useState(0);

  // Só lê: abrir um mês não grava nada nele.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [f, v, e, m] = await Promise.all([
        supabase.from("gastos_fixos").select("*").eq("mes_ano", key).order("ordem"),
        supabase.from("gastos_variados").select("*").eq("mes_ano", key).order("ordem"),
        supabase.from("entradas").select("*").eq("mes_ano", key).order("ordem"),
        supabase.from("movimentacoes").select("*").eq("mes_ano", key).order("ordem"),
      ]);
      if (cancelled) return;
      setErro((f.error ?? v.error ?? e.error ?? m.error)?.message ?? null);
      setFixos((f.data as GastoFixo[]) ?? []);
      setVariados((v.data as GastoVariado[]) ?? []);
      setEntradas((e.data as Entrada[]) ?? []);
      setMovs((m.data as Movimentacao[]) ?? []);
      setLoading(false);

      // Transações ligadas aos lançamentos do mês (vazio enquanto o SQL novo não rodar).
      const filtro = ([["gasto_fixo_id", f.data], ["gasto_variado_id", v.data], ["entrada_id", e.data]] as const)
        .filter(([, linhas]) => linhas?.length)
        .map(([col, linhas]) => `${col}.in.(${linhas!.map(l => l.id).join(",")})`)
        .join(",");
      const ligadas = filtro
        ? await supabase.from("transacoes").select("data,gasto_fixo_id,gasto_variado_id,entrada_id,contas(nome)").or(filtro)
        : null;
      if (cancelled) return;
      setPagamentos(Object.fromEntries((ligadas?.data ?? []).map(t => [
        t.gasto_fixo_id ?? t.gasto_variado_id ?? t.entrada_id,
        { data: t.data as string, conta: (t.contas as unknown as { nome: string } | null)?.nome ?? "" },
      ])));
    })();
    return () => { cancelled = true; };
  }, [supabase, key, tentativa]);

  const recarregar = useCallback(() => setTentativa(t => t + 1), []);

  /** Preenche um mês sem gastos fixos (ação do usuário). */
  async function copiarFixos() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Usuário não autenticado");

    // Outra aba pode ter copiado nesse meio tempo.
    const atuais = await supabase.from("gastos_fixos").select("*").eq("mes_ano", key).order("ordem");
    conferir(atuais);
    if (atuais.data?.length) return setFixos(atuais.data as GastoFixo[]);

    const anteriores = Array.from({ length: 12 }, (_, i) => addMonths(key, -(i + 1)));
    const hist = await supabase
      .from("gastos_fixos").select("desc,cat,valor,ordem,mes_ano").in("mes_ano", anteriores);
    conferir(hist);

    const rows = baseDosFixos((hist.data as LinhaFixo[]) ?? [], key).map((it, i) => ({
      ...it, user_id: user.id, mes_ano: key, pago: "Pendente" as const, ordem: i,
    }));
    const res = await supabase.from("gastos_fixos").insert(rows).select();
    conferir(res);
    setFixos(((res.data as GastoFixo[]) ?? []).sort((a, b) => a.ordem - b.ordem));
  }

  // Mantém parcelas_pagas/situacao do parcelamento em sincronia com os "recebido" das parcelas.
  async function syncParcelamentoProgress(parcelamentoId: string) {
    const contagem = await supabase
      .from("entradas")
      .select("id", { count: "exact", head: true })
      .eq("parcelamento_id", parcelamentoId)
      .eq("recebido", "OK");
    conferir(contagem);
    const pagas = contagem.count ?? 0;
    const busca = await supabase
      .from("parcelamentos").select("num_parcelas,situacao").eq("id", parcelamentoId).single();
    conferir(busca);
    const parc = busca.data;
    const num = (parc as { num_parcelas?: number } | null)?.num_parcelas ?? 0;
    const patch: { parcelas_pagas: number; situacao?: string } = { parcelas_pagas: pagas };
    // Conclui automaticamente quando todas recebidas; reabre se voltar a faltar parcela.
    if (num > 0 && pagas >= num) patch.situacao = "Concluído";
    else if ((parc as { situacao?: string } | null)?.situacao === "Concluído") patch.situacao = "Ativo";
    conferir(await supabase.from("parcelamentos").update(patch).eq("id", parcelamentoId));
  }

  return {
    loading, erro, recarregar, copiarFixos, pagamentos,
    fixos, variados, entradas, movs,
    api: {
      fixo: criarTabela(supabase, "gastos_fixos", key, () => fixos, setFixos),
      variado: criarTabela(supabase, "gastos_variados", key, () => variados, setVariados),
      entrada: criarTabela(supabase, "entradas", key, () => entradas, setEntradas, async (row, patch) => {
        if ("recebido" in patch && row?.parcelamento_id) await syncParcelamentoProgress(row.parcelamento_id);
      }),
      mov: criarTabela(supabase, "movimentacoes", key, () => movs, setMovs),
    },
  };
}
