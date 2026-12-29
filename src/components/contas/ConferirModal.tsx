"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { brl, mesLabel } from "@/lib/utils";
import type { ItemPlanejado, TipoItem } from "@/lib/conciliacao";
import type { Transacao } from "@/types";
import { BTN_PRIMARY, FIELD } from "./form";

const TIPO: Record<TipoItem, string> = { fixo: "Gasto fixo", variado: "Gasto variado", entrada: "Entrada" };
const BTN = "rounded-full border border-border px-3 py-2 text-[13px] font-semibold hover:bg-thead transition-colors disabled:opacity-40";

interface Acoes {
  confirmar: (tx: string, item: ItemPlanejado, atualizarValor: boolean) => Promise<void>;
  virarVariado: (t: Transacao) => Promise<void>;
  ignorar: (tx: string) => Promise<void>;
}

interface Props extends Acoes {
  open: boolean;
  pendentes: Transacao[];
  sugestoes: Map<string, ItemPlanejado>;
  livres: ItemPlanejado[];
  onClose: () => void;
  onErro: (mensagem: string) => void;
}

export default function ConferirModal({ open, pendentes, sugestoes, livres, onClose, onErro, ...acoes }: Props) {
  // Com sugestão primeiro: é o que se resolve com um toque.
  const ordenadas = [...pendentes].sort((a, b) => Number(sugestoes.has(b.id)) - Number(sugestoes.has(a.id)));

  return (
    <Modal open={open} onClose={onClose} title="Conferir extrato" width="560px">
      {ordenadas.length === 0 ? (
        <p className="text-sm text-muted py-6 text-center">Nada para conferir neste mês.</p>
      ) : (
        <>
          <p className="text-sm text-muted mb-3">Nada é marcado como pago ou recebido sem a sua confirmação.</p>
          <ul className="space-y-3">
            {ordenadas.map(t => (
              <Linha key={t.id} t={t} sugestao={sugestoes.get(t.id)} onErro={onErro} {...acoes}
                opcoes={livres.filter(i => (i.tipo === "entrada") === (t.valor > 0))} />
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}

function Linha({ t, sugestao, opcoes, confirmar, virarVariado, ignorar, onErro }: Acoes & {
  t: Transacao; sugestao?: ItemPlanejado; opcoes: ItemPlanejado[]; onErro: (m: string) => void;
}) {
  const [escolhendo, setEscolhendo] = useState(false);
  const [escolhido, setEscolhido] = useState("");
  const [atualizar, setAtualizar] = useState(false);
  const [busy, setBusy] = useState(false);

  const item = escolhendo ? opcoes.find(o => o.id === escolhido) : sugestao;
  const valor = Math.abs(t.valor);
  const difere = item && !item.parcela && Math.abs(item.valor - valor) >= 0.01;

  async function fazer(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      onErro((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-2xl border border-border p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-medium break-words">{t.descricao || "Sem descrição"}</p>
          <p className="text-xs text-muted tabular-nums">{t.data.split("-").reverse().join("/")}</p>
        </div>
        <span className={`text-[15px] font-semibold tabular-nums whitespace-nowrap ${t.valor > 0 ? "text-income" : ""}`}>
          {t.valor > 0 ? "+" : "−"}{brl(valor)}
        </span>
      </div>

      {escolhendo ? (
        <select value={escolhido} onChange={e => setEscolhido(e.target.value)} className={FIELD + " py-2 text-sm"} aria-label="Lançamento">
          <option value="">{opcoes.length ? "Escolha o lançamento…" : "Nenhum lançamento disponível"}</option>
          {opcoes.map(o => (
            <option key={o.id} value={o.id}>{`${mesLabel(o.mes_ano)} · ${TIPO[o.tipo]} · ${o.desc} · ${brl(o.valor)}`}</option>
          ))}
        </select>
      ) : sugestao ? (
        <p className="flex items-start gap-2 rounded-xl bg-thead px-3 py-2 text-sm">
          <ArrowRight size={16} className="text-brand shrink-0 mt-0.5" />
          <span><strong className="font-semibold">{sugestao.desc}</strong>
            <span className="text-muted"> · {TIPO[sugestao.tipo]} de {mesLabel(sugestao.mes_ano)} · {brl(sugestao.valor)}</span></span>
        </p>
      ) : (
        <p className="text-[13px] text-muted">Nenhum lançamento parecido.</p>
      )}

      {difere && (
        <label className="flex items-center gap-2.5 text-[13px]">
          <input type="checkbox" checked={atualizar} onChange={e => setAtualizar(e.target.checked)} className="size-4" />
          Atualizar o valor planejado para {brl(valor)}
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        {item && (
          <button type="button" disabled={busy} className={`${BTN_PRIMARY} !py-2 !px-4 !text-[13px]`}
            onClick={() => fazer(() => confirmar(t.id, item, !!difere && atualizar))}>
            Confirmar
          </button>
        )}
        <button type="button" disabled={busy} className={BTN} onClick={() => { setEscolhendo(v => !v); setAtualizar(false); }}>
          {escolhendo ? "Voltar" : "Outro"}
        </button>
        {t.valor < 0 && (
          <button type="button" disabled={busy} className={BTN} onClick={() => fazer(() => virarVariado(t))}>
            Virar gasto variado
          </button>
        )}
        <button type="button" disabled={busy} className={BTN} onClick={() => fazer(() => ignorar(t.id))}>Ignorar</button>
      </div>
    </li>
  );
}
