import { describe, expect, it } from "vitest";
import { lerBackup, lerTabela, mensagemDoBanco } from "@/lib/backup";

const pagina = (data: unknown[] | null, error: { code?: string; message: string } | null = null) =>
  async () => ({ data, error });

describe("lerTabela", () => {
  it("junta as páginas de 1000 em 1000", async () => {
    const todas = Array.from({ length: 1500 }, (_, i) => ({ i }));
    const out = await lerTabela("t", async (de, ate) => ({ data: todas.slice(de, ate + 1), error: null }));
    expect(out).toHaveLength(1500);
  });
  it("falha em vez de gerar backup incompleto", async () => {
    await expect(lerTabela("entradas", pagina(null, { message: "rede caiu" }))).rejects.toThrow(/entradas.*rede caiu/);
  });
  it("trata tabela que ainda não existe como vazia", async () => {
    await expect(lerTabela("contas", pagina(null, { code: "PGRST205", message: "x" }))).resolves.toEqual([]);
  });
});

describe("lerBackup", () => {
  const base = { fixos: [], variados: [], entradas: [], movs: [], parcelas: [] };
  it("aceita backup antigo sem contas e transações", () => {
    expect(lerBackup(JSON.stringify(base), "eu")).toMatchObject({ contas: [], transacoes: [] });
  });
  it.each(["não é json", "null", "{}", JSON.stringify({ ...base, fixos: "x" }), JSON.stringify({ ...base, movs: [1] })])(
    "recusa %s", texto => {
      expect(() => lerBackup(texto, "eu")).toThrow("Arquivo de backup inválido");
    });
  it("em backup antigo de família, fica só com os dados do usuário", () => {
    const b = { ...base, fixos: [{ user_id: "eu" }, { user_id: "outro" }] };
    expect(lerBackup(JSON.stringify(b), "eu").fixos).toHaveLength(1);
  });
});

describe("mensagemDoBanco", () => {
  it("explica que falta rodar o SQL quando a função não existe", () => {
    expect(mensagemDoBanco({ code: "PGRST202", message: "x" })).toMatch(/correcoes_auditoria\.sql.*Nada foi alterado/);
  });
});
