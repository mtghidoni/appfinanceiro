import { describe, expect, it } from "vitest";
import { criarTabela, baseDosFixos } from "@/lib/tabela";

type Row = { id: string; ordem: number; valor: number };
const falha = { data: null, error: { message: "sem conexão" } };
const ok = (data: unknown = null) => ({ data, error: null });

// Dublê do cliente do Supabase: só o suficiente para devolver a resposta combinada.
function cliente(resposta: { data: unknown; error: { message: string } | null }) {
  const q: any = new Proxy({}, {
    get: (_, p) => p === "then" ? (r: any) => r(resposta) : () => q,
  });
  return { from: () => q, auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } } as any;
}

function estado(inicial: Row[]) {
  let rows = inicial;
  return { get: () => rows, set: (f: any) => { rows = typeof f === "function" ? f(rows) : f; } };
}

const linhas: Row[] = [{ id: "a", ordem: 0, valor: 10 }, { id: "b", ordem: 1, valor: 20 }];
const tabela = (resp: any, e: ReturnType<typeof estado>) =>
  criarTabela<Row>(cliente(resp), "t", "12-2026", e.get, e.set);

describe("erros de gravação aparecem e a tela volta ao que era", () => {
  it("save", async () => {
    const e = estado(linhas);
    await expect(tabela(falha, e).save("a", { valor: 99 })).rejects.toThrow("sem conexão");
    expect(e.get()).toEqual(linhas);
  });
  it("remove", async () => {
    const e = estado(linhas);
    await expect(tabela(falha, e).remove("a")).rejects.toThrow("sem conexão");
    expect(e.get()).toEqual(linhas);
  });
  it("create", async () => {
    const e = estado(linhas);
    await expect(tabela(falha, e).create({ valor: 1 })).rejects.toThrow("sem conexão");
    expect(e.get()).toEqual(linhas);
  });
  it("restore", async () => {
    const e = estado([linhas[1]]);
    await expect(tabela(falha, e).restore(linhas[0])).rejects.toThrow("sem conexão");
    expect(e.get()).toEqual([linhas[1]]);
  });
  it("com sucesso, mantém a alteração", async () => {
    const e = estado(linhas);
    await tabela(ok(), e).save("a", { valor: 99 });
    expect(e.get()[0].valor).toBe(99);
  });
});

describe("baseDosFixos", () => {
  const h = (mes_ano: string, desc: string) => ({ mes_ano, desc, cat: "Moradia", valor: 5, ordem: 0 });
  it("copia do mês anterior mais recente, olhando até 12 meses", () => {
    expect(baseDosFixos([h("10-2026", "velho"), h("11-2026", "novo")], "01-2027").map(i => i.desc)).toEqual(["novo"]);
  });
  it("sem histórico, usa a lista padrão zerada", () => {
    const base = baseDosFixos([h("01-2024", "antigo")], "01-2027");
    expect(base[0]).toMatchObject({ desc: "Aluguel", valor: 0 });
  });
});
