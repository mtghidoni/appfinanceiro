// Leitura das tabelas para exportação e validação do arquivo de backup.

export type Linha = Record<string, unknown>;
type Erro = { code?: string; message: string };

// Erros do PostgREST/Postgres quando a tabela ainda não existe.
const SEM_TABELA = new Set(["42P01", "PGRST205"]);
const LISTAS = ["fixos", "variados", "entradas", "movs", "parcelas", "contas", "transacoes"] as const;
export type Backup = Record<(typeof LISTAS)[number], Linha[]>;

/** Lê uma tabela inteira em páginas. Qualquer erro interrompe: melhor falhar do que salvar pela metade. */
export async function lerTabela(
  nome: string,
  pagina: (de: number, ate: number) => PromiseLike<{ data: unknown[] | null; error: Erro | null }>,
): Promise<Linha[]> {
  const out: Linha[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) {
      if (error.code && SEM_TABELA.has(error.code)) return [];
      throw new Error(`Não foi possível ler ${nome}: ${error.message}`);
    }
    out.push(...((data as Linha[]) ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Valida o arquivo antes de qualquer escrita no banco. */
export function lerBackup(texto: string, userId: string): Backup {
  const invalido = () => new Error("Arquivo de backup inválido");
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(texto);
  } catch {
    throw invalido();
  }
  if (!json || typeof json !== "object") throw invalido();

  const out = {} as Backup;
  for (const k of LISTAS) {
    // Backups antigos não têm contas nem transações.
    const lista = json[k] ?? (k === "contas" || k === "transacoes" ? [] : null);
    if (!Array.isArray(lista) || !lista.every(r => r !== null && typeof r === "object")) throw invalido();
    out[k] = lista as Linha[];
  }

  // Backups feitos em família trazem dados de mais de uma pessoa: restaura só os seus.
  const donos = new Set(LISTAS.flatMap(k => out[k]).map(r => r.user_id).filter(Boolean));
  if (donos.size > 1) for (const k of LISTAS) out[k] = out[k].filter(r => r.user_id === userId);
  return out;
}

export function mensagemDoBanco(error: Erro): string {
  if (error.code === "PGRST202") {
    return "Falta atualizar o banco: rode supabase/correcoes_auditoria.sql no SQL Editor. Nada foi alterado.";
  }
  return error.message;
}
