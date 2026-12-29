import { describe, expect, it } from "vitest";
import { resumoParcelamentos, situacaoAoSalvar } from "@/lib/parcelas";

const p = (situacao: any, pagas: number) => ({ situacao, valor_total: 1000, num_parcelas: 10, parcelas_pagas: pagas });

describe("parcelamentos", () => {
  it("inadimplentes contam no a receber", () => {
    expect(resumoParcelamentos([p("Ativo", 6), p("Inadimplente", 2), p("Concluído", 10)]))
      .toEqual({ aReceber: 1200, recebido: 800, abertos: 2 });
  });
  it("concluído que ganha parcelas volta a ficar ativo", () => {
    expect(situacaoAoSalvar("Concluído", 4, 6)).toBe("Ativo");
    expect(situacaoAoSalvar("Ativo", 6, 6)).toBe("Concluído");
    expect(situacaoAoSalvar("Suspenso", 1, 6)).toBe("Suspenso");
  });
});
