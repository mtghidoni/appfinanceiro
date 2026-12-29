// Operações das tabelas mensais, com atualização otimista que é desfeita se o banco recusar.
import type { createClient } from "@/lib/supabase/client";
import { FIXOS_PADRAO } from "@/lib/constants";
import { addMonths } from "@/lib/utils";

type SupabaseClient = ReturnType<typeof createClient>;
type Row = { id: string; ordem: number };
type SetRows<T> = (f: (prev: T[]) => T[]) => void;

export interface TableApi<T extends Row> {
  create: (payload: Partial<T>) => Promise<void>;
  save: (id: string, patch: Partial<T>) => Promise<void>;
  remove: (id: string) => Promise<T | undefined>;
  restore: (row: T) => Promise<void>;
}

export function conferir(res: { error: { message: string } | null }) {
  if (res.error) throw new Error(res.error.message);
}

const byOrdem = (a: { ordem: number }, b: { ordem: number }) => a.ordem - b.ordem;

export function criarTabela<T extends Row>(
  supabase: SupabaseClient,
  name: string,
  key: string,
  getRows: () => T[],
  setRows: SetRows<T>,
  afterSave?: (row: T | undefined, patch: Partial<T>) => Promise<void>,
): TableApi<T> {
  const devolver = (row: T) => setRows(prev => [...prev.filter(r => r.id !== row.id), row].sort(byOrdem));
  const tirar = (id: string) => setRows(prev => prev.filter(r => r.id !== id));

  return {
    async create(payload) {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Usuário não autenticado");
      const ordem = getRows().reduce((m, r) => Math.max(m, r.ordem + 1), 0);
      const res = await supabase
        .from(name)
        .insert({ ...payload, user_id: user.id, mes_ano: key, ordem } as never)
        .select().single();
      conferir(res);
      devolver(res.data as T);
    },
    async save(id, patch) {
      const antes = getRows().find(r => r.id === id);
      setRows(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)));
      const res = await supabase.from(name).update(patch as never).eq("id", id);
      if (res.error && antes) devolver(antes);
      conferir(res);
      if (afterSave) await afterSave(antes, patch);
    },
    async remove(id) {
      const antes = getRows().find(r => r.id === id);
      tirar(id);
      const res = await supabase.from(name).delete().eq("id", id);
      if (res.error && antes) devolver(antes);
      conferir(res);
      return antes;
    },
    async restore(row) {
      devolver(row);
      const res = await supabase.from(name).insert(row as never);
      if (res.error) tirar(row.id);
      conferir(res);
    },
  };
}

export interface LinhaFixo { mes_ano: string; desc: string; cat: string; valor: number; ordem: number }

/** O que copiar para um mês sem gastos fixos: o mês anterior mais recente (até 12) ou a lista padrão. */
export function baseDosFixos(historico: LinhaFixo[], key: string) {
  const anteriores = Array.from({ length: 12 }, (_, i) => addMonths(key, -(i + 1)));
  const ultimo = anteriores.find(k => historico.some(h => h.mes_ano === k));
  return ultimo
    ? historico.filter(h => h.mes_ano === ultimo).sort(byOrdem)
        .map(h => ({ desc: h.desc, cat: h.cat, valor: Number(h.valor) }))
    : FIXOS_PADRAO.map(it => ({ desc: it.desc, cat: it.cat as string, valor: 0 }));
}
