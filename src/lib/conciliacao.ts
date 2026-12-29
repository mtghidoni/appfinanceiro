// Sugere a qual lançamento uma transação do extrato corresponde. Nada aqui grava:
// a decisão é sempre do usuário.
import { chaveDescricao } from "@/lib/categorizacao";
import { CAT_TRANSFERENCIA, CATS_VAR } from "@/lib/constants";
import { normalizar } from "@/lib/importacao";
import { addMonths } from "@/lib/utils";

export type TipoItem = "fixo" | "variado" | "entrada";
export interface TxParaConferir { id: string; data: string; descricao: string; valor: number; categoria: string }
export interface ItemPlanejado { id: string; tipo: TipoItem; mes_ano: string; desc: string; valor: number; parcela?: boolean }

const NOTA_MINIMA = 0.45;

export const mesDaData = (data: string) => `${data.slice(5, 7)}-${data.slice(0, 4)}`;

/** Meses em que o lançamento de uma transação pode estar (folga nas viradas de mês). */
export function mesesCandidatos(data: string): string[] {
  const mes = mesDaData(data);
  const dia = Number(data.slice(8, 10));
  return [mes, ...(dia <= 5 ? [addMonths(mes, -1)] : []), ...(dia >= 26 ? [addMonths(mes, 1)] : [])];
}

/** Descrição do extrato → descrição do lançamento confirmado antes (os mais recentes por último). */
export function montarMemoria(pares: { descricao: string; desc: string }[]): Map<string, string> {
  return new Map(pares.map(p => [chaveDescricao(p.descricao), normalizar(p.desc)] as const).filter(([k, v]) => k && v));
}

const palavras = (s: string) => new Set(chaveDescricao(s).split(" ").filter(p => p.length >= 3));

function nota(t: TxParaConferir, i: ItemPlanejado, memoria: Map<string, string>): number {
  if ((i.tipo === "entrada") !== (t.valor > 0)) return 0;
  if (!mesesCandidatos(t.data).includes(i.mes_ano)) return 0;

  const diff = Math.abs(Math.abs(t.valor) - i.valor);
  const valor = i.valor <= 0 ? 0 : diff < 0.01 ? 0.6 : diff <= Math.max(5, i.valor * 0.05) ? 0.3 : 0;
  const doItem = [...palavras(i.desc)];
  const daTx = palavras(t.descricao);
  const nome = doItem.length ? 0.35 * (doItem.filter(p => daTx.has(p)).length / doItem.length) : 0;
  const lembrado = memoria.get(chaveDescricao(t.descricao)) === normalizar(i.desc) ? 0.7 : 0;

  const n = valor + nome + lembrado;
  return n >= NOTA_MINIMA ? n + (i.mes_ano === mesDaData(t.data) ? 0.05 : 0) : 0;
}

/** Melhores pares primeiro; cada transação e cada lançamento entram uma vez só. */
export function sugerir(
  txs: TxParaConferir[], itens: ItemPlanejado[], memoria: Map<string, string>,
): Map<string, ItemPlanejado> {
  const pares = txs
    .filter(t => t.categoria !== CAT_TRANSFERENCIA)
    .flatMap(t => itens.map(i => ({ t, i, n: nota(t, i, memoria) })))
    .filter(p => p.n > 0)
    .sort((a, b) => b.n - a.n);
  const out = new Map<string, ItemPlanejado>();
  const usados = new Set<string>();
  for (const { t, i } of pares) {
    if (out.has(t.id) || usados.has(i.id)) continue;
    out.set(t.id, i);
    usados.add(i.id);
  }
  return out;
}

const PARA_VARIADO: Record<string, string> = { Mercado: "Alimentação", Moradia: "Casa" };

export function catVariado(categoria: string): string {
  const c = PARA_VARIADO[categoria] ?? categoria;
  return CATS_VAR.includes(c) ? c : "Outros";
}
