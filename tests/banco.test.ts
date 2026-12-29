// Roda os scripts SQL num Postgres local (PGlite), com um "auth" mínimo no lugar do Supabase.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const PARC = "aaaaaaaa-0000-0000-0000-000000000001";
const CONTA = "aaaaaaaa-0000-0000-0000-000000000002";
const sql = (f: string) => readFileSync(`supabase/${f}`, "utf8");

let db: PGlite;

async function como(user: string) {
  await db.exec(`RESET ROLE; SELECT set_config('app.uid', '${user}', false); SET ROLE authenticated;`);
}
const n = async (t: string) =>
  Number((await db.query<{ n: string }>(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);
const restaurar = (p: object) => db.query("SELECT restaurar_backup($1::jsonb)", [JSON.stringify(p)]);
const vazio = { fixos: [], variados: [], entradas: [], movs: [], parcelas: [], contas: [], transacoes: [] };
const backup = {
  ...vazio,
  fixos: [{ mes_ano: "01-2027", desc: "Aluguel", cat: "Moradia", valor: 1000, pago: "OK", ordem: 0 }],
  parcelas: [{ id: PARC, cliente: "Ana", valor_total: 100, num_parcelas: 2, parcelas_pagas: 0 }],
  entradas: [{ mes_ano: "01-2027", desc: "Ana", valor: 50, parcelamento_id: PARC, parcela_num: 1, user_id: B }],
  contas: [{ id: CONTA, nome: "Banco" }],
  transacoes: [{ conta_id: CONTA, data: "2027-01-05", valor: -10 }],
};

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('app.uid', true), '')::uuid $$;
    INSERT INTO auth.users VALUES ('${A}'), ('${B}');
  `);
  await db.exec(sql("schema.sql"));
  await db.exec(sql("contas.sql"));
  await db.exec(sql("correcoes_auditoria.sql"));
  await db.exec(sql("correcoes_auditoria.sql")); // idempotente
  await db.exec(`
    GRANT USAGE ON SCHEMA public, auth TO authenticated;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
    INSERT INTO gastos_fixos (user_id, mes_ano, "desc") VALUES ('${A}', '12-2026', 'antigo A'), ('${B}', '12-2026', 'do B');
  `);
  await como(A);
});

describe("restaurar_backup", () => {
  it("substitui só os dados de quem restaura e grava tudo no nome dele", async () => {
    await restaurar(backup);
    expect(await n("gastos_fixos")).toBe(1);
    expect(await n("entradas WHERE parcelamento_id IS NOT NULL")).toBe(1);
    expect(await n("transacoes")).toBe(1);
    await como(B);
    expect(await n("gastos_fixos")).toBe(1);
    expect(await n("entradas")).toBe(0);
  });

  it("não muda nada se uma linha do arquivo for inválida", async () => {
    const ruim = { ...backup, transacoes: [{ conta_id: CONTA, data: "não é data", valor: 1 }] };
    await expect(restaurar(ruim)).rejects.toThrow();
    expect(await n(`gastos_fixos WHERE "desc" = 'antigo A'`)).toBe(1);
    expect(await n("contas")).toBe(0);
  });

  it("recusa arquivo sem uma das listas, sem apagar", async () => {
    await expect(restaurar({ fixos: [] })).rejects.toThrow();
    expect(await n("gastos_fixos")).toBe(1);
  });
});

describe("apagar_meus_dados e restrições", () => {
  it("apaga apenas os dados do próprio usuário", async () => {
    await db.query("SELECT apagar_meus_dados()");
    expect(await n("gastos_fixos")).toBe(0);
    await como(B);
    expect(await n("gastos_fixos")).toBe(1);
  });

  it("recusa status e mês inválidos", async () => {
    await expect(db.exec(`INSERT INTO gastos_fixos (user_id, mes_ano, pago) VALUES ('${A}', '12-2026', 'talvez')`)).rejects.toThrow();
    await expect(db.exec(`INSERT INTO gastos_fixos (user_id, mes_ano) VALUES ('${A}', '2026-12')`)).rejects.toThrow();
  });

  it("um usuário não lê nem grava dados de outro", async () => {
    expect(await n(`gastos_fixos WHERE user_id = '${B}'`)).toBe(0);
    await expect(db.exec(`INSERT INTO gastos_fixos (user_id, mes_ano) VALUES ('${B}', '12-2026')`)).rejects.toThrow();
  });
});
