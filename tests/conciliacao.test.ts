import { describe, expect, it } from "vitest";
import { catVariado, montarMemoria, sugerir, type ItemPlanejado, type TxParaConferir } from "@/lib/conciliacao";

const tx = (p: Partial<TxParaConferir>): TxParaConferir =>
  ({ id: "t1", data: "2027-01-15", descricao: "PIX ENVIADO", valor: -100, categoria: "Outros", ...p });
const item = (p: Partial<ItemPlanejado>): ItemPlanejado =>
  ({ id: "i1", tipo: "fixo", mes_ano: "01-2027", desc: "Aluguel", valor: 100, ...p });
const de = (t: TxParaConferir[], i: ItemPlanejado[], m = new Map<string, string>()) =>
  [...sugerir(t, i, m)].map(([k, v]) => `${k}>${v.id}`);

describe("sugerir", () => {
  it("valor igual basta", () => expect(de([tx({})], [item({})])).toEqual(["t1>i1"]));
  it("valor só parecido precisa de nome em comum", () => {
    expect(de([tx({ valor: -103 })], [item({})])).toEqual([]);
    expect(de([tx({ valor: -103, descricao: "ALUGUEL SALA" })], [item({})])).toEqual(["t1>i1"]);
  });
  it("lembra o que foi confirmado antes, mesmo com valor diferente", () => {
    const m = montarMemoria([{ descricao: "ENEL 12/2026", desc: "Energia elétrica" }]);
    expect(de([tx({ descricao: "ENEL 01/2027", valor: -187 })], [item({ desc: "Energia elétrica", valor: 150 })], m))
      .toEqual(["t1>i1"]);
  });
  it("saída não casa com entrada, e vice-versa", () => {
    expect(de([tx({ valor: 100 })], [item({})])).toEqual([]);
    expect(de([tx({})], [item({ tipo: "entrada" })])).toEqual([]);
    expect(de([tx({ valor: 100 })], [item({ tipo: "entrada" })])).toEqual(["t1>i1"]);
  });
  it("ignora transferências", () => expect(de([tx({ categoria: "Transferência" })], [item({})])).toEqual([]));
  it("olha o mês vizinho só nas bordas", () => {
    const dez = item({ mes_ano: "12-2026" });
    expect(de([tx({ data: "2027-01-15" })], [dez])).toEqual([]);
    expect(de([tx({ data: "2027-01-03" })], [dez])).toEqual(["t1>i1"]);
    expect(de([tx({ data: "2027-01-28" })], [item({ mes_ano: "02-2027" })])).toEqual(["t1>i1"]);
  });
  it("um item não é sugerido para duas transações", () => {
    expect(de([tx({}), tx({ id: "t2", descricao: "ALUGUEL" })], [item({})])).toEqual(["t2>i1"]);
  });
});

it("catVariado traduz para as categorias de gasto variado", () => {
  expect(["Mercado", "Moradia", "Lazer", "Assinaturas"].map(catVariado)).toEqual(["Alimentação", "Casa", "Lazer", "Outros"]);
});
