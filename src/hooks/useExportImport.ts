"use client";

import { createClient } from "@/lib/supabase/client";
import { MESES } from "@/lib/constants";
import { mesLabel } from "@/lib/utils";
import { lerBackup, lerTabela, mensagemDoBanco, type Linha } from "@/lib/backup";

export function useExportImport() {
  const supabase = createClient();

  async function todas(table: string, order: string[]): Promise<Linha[]> {
    return lerTabela(table, (de, ate) => {
      let q = supabase.from(table).select("*");
      for (const col of order) q = q.order(col);
      return q.order("id").range(de, ate);
    });
  }

  async function fetchAll() {
    const [fixos, variados, entradas, movs, parcelas, contas, transacoes] = await Promise.all([
      todas("gastos_fixos", ["mes_ano", "ordem"]),
      todas("gastos_variados", ["mes_ano", "ordem"]),
      todas("entradas", ["mes_ano", "ordem"]),
      todas("movimentacoes", ["mes_ano", "ordem"]),
      todas("parcelamentos", ["created_at"]),
      todas("contas", ["ordem", "created_at"]),
      todas("transacoes", ["data"]),
    ]);
    return { fixos, variados, entradas, movs, parcelas, contas, transacoes };
  }

  async function exportarExcel() {
    const XLSX = await import("xlsx"); // carregado só na hora: é pesado
    const { fixos, variados, entradas, movs, parcelas, contas, transacoes } = await fetchAll();
    const wb = XLSX.utils.book_new();

    const mesSet = new Set([
      ...fixos.map(r => r.mes_ano as string),
      ...variados.map(r => r.mes_ano as string),
      ...entradas.map(r => r.mes_ano as string),
    ]);

    for (const key of Array.from(mesSet).sort()) {
      const [mn, an] = key.split("-");
      const nome = MESES[parseInt(mn) - 1].slice(0, 3) + "-" + an.slice(2);

      const fx = fixos.filter(r => r.mes_ano === key);
      const vr = variados.filter(r => r.mes_ano === key);
      const en = entradas.filter(r => r.mes_ano === key);
      const mv = movs.filter(r => r.mes_ano === key);

      const tFx = fx.reduce((s, r) => s + Number(r.valor), 0);
      const tVr = vr.reduce((s, r) => s + Number(r.valor), 0);
      const tEn = en.reduce((s, r) => s + Number(r.valor), 0);

      const rows: unknown[][] = [];
      rows.push([`${MESES[parseInt(mn) - 1]} / ${an}`, "", "", ""]);
      rows.push([]);
      rows.push(["GASTOS FIXOS", "", "", ""]);
      rows.push(["Descrição", "Categoria", "Valor (R$)", "Status"]);
      fx.forEach(r => rows.push([r.desc, r.cat, Number(r.valor), r.pago]));
      rows.push(["Subtotal", "", tFx, ""]); rows.push([]);
      rows.push(["GASTOS VARIADOS", "", "", ""]);
      rows.push(["Descrição", "Categoria", "Valor (R$)", "Status"]);
      vr.forEach(r => rows.push([r.desc, r.cat, Number(r.valor), r.pago]));
      rows.push(["Subtotal", "", tVr, ""]); rows.push([]);
      rows.push(["ENTRADAS", "", "", ""]);
      rows.push(["Descrição", "Tipo", "Valor (R$)", "Status"]);
      en.forEach(r => rows.push([r.desc, r.parcela ? `${r.tipo} (${r.parcela})` : r.tipo, Number(r.valor), r.recebido]));
      rows.push(["Total Receita Real", "", tEn, ""]); rows.push([]);
      rows.push(["MOVIMENTAÇÕES", "", "", ""]);
      mv.forEach(r => rows.push([r.desc, r.tipo, Number(r.valor), ""]));
      rows.push([]); rows.push(["RESULTADO DO MÊS", "", tEn - tFx - tVr, ""]);

      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = [{ wch: 32 }, { wch: 18 }, { wch: 14 }, { wch: 12 }];
      XLSX.utils.book_append_sheet(wb, ws, nome);
    }

    // Dashboard
    const dRows: unknown[][] = [["DASHBOARD HISTÓRICO"], []];
    dRows.push(["Mês", "Receita Real", "Total Gastos", "Resultado", "% Gasto/Receita", "Gastos Fixos", "Gastos Variados"]);
    for (const key of Array.from(mesSet).sort()) {
      const rec = entradas.filter(r => r.mes_ano === key).reduce((s, r) => s + Number(r.valor), 0);
      const gfx = fixos.filter(r => r.mes_ano === key).reduce((s, r) => s + Number(r.valor), 0);
      const gvr = variados.filter(r => r.mes_ano === key).reduce((s, r) => s + Number(r.valor), 0);
      dRows.push([mesLabel(key), rec, gfx + gvr, rec - gfx - gvr, rec ? (gfx + gvr) / rec : 0, gfx, gvr]);
    }
    const wd = XLSX.utils.aoa_to_sheet(dRows);
    wd["!cols"] = [{wch:12},{wch:14},{wch:14},{wch:14},{wch:16},{wch:14},{wch:14}];
    XLSX.utils.book_append_sheet(wb, wd, "DASHBOARD");

    // Parcelamentos
    const pRows: unknown[][] = [["CONTROLE DE PARCELAMENTOS"], []];
    pRows.push(["Cliente","Descrição","1ª Parcela","Valor Total","Parcelas","Pagas","Restantes","R$/Parcela","Recebido","A Receber","Situação"]);
    parcelas.forEach(p => {
      const vp = Number(p.valor_total) / (Number(p.num_parcelas) || 1);
      const rst = Math.max(0, Number(p.num_parcelas) - Number(p.parcelas_pagas));
      const ini = p.mes_inicial ? mesLabel(p.mes_inicial as string) : "";
      pRows.push([p.cliente, p.desc, ini, p.valor_total, p.num_parcelas, p.parcelas_pagas, rst, vp, vp * Number(p.parcelas_pagas), vp * rst, p.situacao]);
    });
    const wp = XLSX.utils.aoa_to_sheet(pRows);
    wp["!cols"] = [{wch:22},{wch:22},{wch:11},{wch:14},{wch:10},{wch:10},{wch:10},{wch:14},{wch:14},{wch:14},{wch:14}];
    XLSX.utils.book_append_sheet(wb, wp, "PARCELAMENTOS");

    // Transações das contas
    if (transacoes.length) {
      const nomeConta = new Map(contas.map(c => [c.id as string, c.nome as string]));
      const tRows: unknown[][] = [["TRANSAÇÕES"], []];
      tRows.push(["Data", "Conta", "Descrição", "Categoria", "Valor (R$)", "Observação"]);
      transacoes.forEach(t => {
        const [y, m, d] = String(t.data).split("-");
        tRows.push([`${d}/${m}/${y}`, nomeConta.get(t.conta_id as string) ?? "", t.descricao, t.categoria, Number(t.valor), t.observacao ?? ""]);
      });
      const wt = XLSX.utils.aoa_to_sheet(tRows);
      wt["!cols"] = [{wch:11},{wch:20},{wch:40},{wch:16},{wch:14},{wch:24}];
      XLSX.utils.book_append_sheet(wb, wt, "TRANSAÇÕES");
    }

    XLSX.writeFile(wb, `Controle_Financeiro_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  async function exportarJSON() {
    const all = await fetchAll();
    const backup = { version: 3, exportado_em: new Date().toISOString(), ...all };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `backup_financeiro_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Restaurar e apagar rodam dentro do banco, numa única transação: ou tudo, ou nada.
  async function restaurarJSON(file: File) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Usuário não autenticado");
    const backup = lerBackup(await file.text(), user.id);
    const { error } = await supabase.rpc("restaurar_backup", { p: backup });
    if (error) throw new Error(mensagemDoBanco(error));
  }

  async function apagarTudo() {
    const { error } = await supabase.rpc("apagar_meus_dados");
    if (error) throw new Error(mensagemDoBanco(error));
  }

  return { exportarExcel, exportarJSON, restaurarJSON, apagarTudo };
}
