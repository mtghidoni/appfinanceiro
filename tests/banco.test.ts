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
  await db.exec(sql("conciliacao.sql"));
  await db.exec(sql("conciliacao.sql"));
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

describe("conciliação", () => {
  const FIXO = "bbbbbbbb-0000-0000-0000-000000000001";
  const ENTRADA = "bbbbbbbb-0000-0000-0000-000000000002";
  const SAIDA = "cccccccc-0000-0000-0000-000000000001";
  const RECEB = "cccccccc-0000-0000-0000-000000000002";
  const um = async (q: string) => Object.values((await db.query<Record<string, unknown>>(q)).rows[0])[0];
  const vincular = (tx: string, tipo: string, item: string, atualizar = false) =>
    db.query("SELECT vincular_transacao($1, $2, $3, $4)", [tx, tipo, item, atualizar]);
  const item = () => um(`SELECT pago || ' ' || valor FROM gastos_fixos WHERE id = '${FIXO}'`);

  beforeEach(async () => {
    await db.exec(`
      INSERT INTO gastos_fixos (id, user_id, mes_ano, "desc", valor) VALUES ('${FIXO}', '${A}', '01-2027', 'Luz', 100);
      INSERT INTO parcelamentos (id, user_id, num_parcelas) VALUES ('${PARC}', '${A}', 1);
      INSERT INTO entradas (id, user_id, mes_ano, valor, parcelamento_id, parcela_num)
        VALUES ('${ENTRADA}', '${A}', '01-2027', 50, '${PARC}', 1);
      INSERT INTO contas (id, user_id, nome) VALUES ('${CONTA}', '${A}', 'Banco');
      INSERT INTO transacoes (id, user_id, conta_id, data, descricao, valor) VALUES
        ('${SAIDA}', '${A}', '${CONTA}', '2027-01-05', 'ENEL', -120.50),
        ('${RECEB}', '${A}', '${CONTA}', '2027-01-06', 'PIX', 50);
    `);
  });

  it("vincula, atualiza o valor se pedido, e desfaz como era antes", async () => {
    await vincular(SAIDA, "fixo", FIXO, true);
    expect(await item()).toBe("OK 120.50");
    await db.query("SELECT desvincular_transacao($1)", [SAIDA]);
    expect(await item()).toBe("Pendente 100.00");
  });

  it("quem já estava pago continua pago ao desfazer", async () => {
    await db.exec(`UPDATE gastos_fixos SET pago = 'OK' WHERE id = '${FIXO}'`);
    await vincular(SAIDA, "fixo", FIXO);
    await db.query("SELECT desvincular_transacao($1)", [SAIDA]);
    expect(await item()).toBe("OK 100.00");
  });

  it("parcela recebida conclui o parcelamento e desfazer reabre", async () => {
    await vincular(RECEB, "entrada", ENTRADA, true);
    expect(await um(`SELECT situacao || ' ' || parcelas_pagas FROM parcelamentos`)).toBe("Concluído 1");
    await db.query("SELECT desvincular_transacao($1)", [RECEB]);
    expect(await um(`SELECT situacao || ' ' || parcelas_pagas FROM parcelamentos`)).toBe("Ativo 0");
  });

  it("excluir a conta desfaz o vínculo", async () => {
    await vincular(SAIDA, "fixo", FIXO, true);
    await db.exec(`DELETE FROM contas`);
    expect(await item()).toBe("Pendente 100.00");
  });

  it("recusa sentido errado, item já ligado e item de outro usuário", async () => {
    await expect(vincular(RECEB, "fixo", FIXO)).rejects.toThrow();
    await vincular(SAIDA, "fixo", FIXO);
    await expect(vincular(SAIDA, "fixo", FIXO)).rejects.toThrow();
    await db.query("SELECT desvincular_transacao($1)", [SAIDA]);
    await como(B);
    await expect(vincular(SAIDA, "fixo", FIXO)).rejects.toThrow();
    await expect(db.exec(`UPDATE transacoes SET gasto_fixo_id = '${FIXO}'`)).resolves.toBeDefined();
    await como(A);
    expect(await um(`SELECT count(*)::int FROM transacoes WHERE gasto_fixo_id IS NOT NULL`)).toBe(0);
  });

  it("um usuário não liga a própria transação a um item alheio", async () => {
    await db.exec(`RESET ROLE; INSERT INTO gastos_fixos (id, user_id, mes_ano) VALUES ('dddddddd-0000-0000-0000-000000000001', '${B}', '01-2027')`);
    await como(A);
    await expect(db.exec(`UPDATE transacoes SET gasto_fixo_id = 'dddddddd-0000-0000-0000-000000000001' WHERE id = '${SAIDA}'`)).rejects.toThrow();
  });

  it("vira gasto variado já pago e ligado", async () => {
    await db.query("SELECT variado_da_transacao($1, $2)", [SAIDA, "Casa"]);
    expect(await um(`SELECT mes_ano || ' ' || "desc" || ' ' || cat || ' ' || valor || ' ' || pago FROM gastos_variados`))
      .toBe("01-2027 ENEL Casa 120.50 OK");
    await expect(db.query("SELECT variado_da_transacao($1, $2)", [SAIDA, "Casa"])).rejects.toThrow();
  });

  it("backup com vínculo restaura ligado", async () => {
    await restaurar({
      ...vazio,
      fixos: [{ id: FIXO, mes_ano: "01-2027", pago: "OK" }],
      contas: [{ id: CONTA, nome: "Banco" }],
      transacoes: [{ conta_id: CONTA, data: "2027-01-05", valor: -1, gasto_fixo_id: FIXO, status_anterior: "Pendente" }],
    });
    expect(await um(`SELECT gasto_fixo_id FROM transacoes`)).toBe(FIXO);
  });
});
