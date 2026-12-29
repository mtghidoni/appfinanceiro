import type { Parcelamento, StatusParc } from "@/types";

type Resumivel = Pick<Parcelamento, "situacao" | "valor_total" | "num_parcelas" | "parcelas_pagas">;

/** Totais do topo da tela: tudo que ainda se espera receber, inclusive de inadimplentes. */
export function resumoParcelamentos(lista: Resumivel[]) {
  const abertos = lista.filter(p => p.situacao === "Ativo" || p.situacao === "Inadimplente");
  const soma = (qtd: (p: Resumivel) => number) =>
    Math.round(abertos.reduce((s, p) => s + (p.valor_total / (p.num_parcelas || 1)) * qtd(p), 0) * 100) / 100;
  return {
    aReceber: soma(p => Math.max(0, p.num_parcelas - p.parcelas_pagas)),
    recebido: soma(p => p.parcelas_pagas),
    abertos: abertos.length,
  };
}

export function situacaoAoSalvar(escolhida: StatusParc, pagas: number, total: number): StatusParc {
  if (pagas >= total) return "Concluído";
  return escolhida === "Concluído" ? "Ativo" : escolhida;
}
