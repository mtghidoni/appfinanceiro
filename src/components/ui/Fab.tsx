"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";

/** Botão flutuante do celular. Sai da frente ao rolar para baixo e volta ao rolar para cima. */
export default function Fab({ label, onClick }: { label: string; onClick: () => void }) {
  const [escondido, setEscondido] = useState(false);

  useEffect(() => {
    let anterior = 0;
    function onScroll(e: Event) {
      const alvo = e.target as HTMLElement;
      if (!alvo.closest?.("main") || alvo.closest("[role=dialog]")) return;
      const y = alvo.scrollTop;
      if (Math.abs(y - anterior) < 8) return;
      setEscondido(y > anterior && y > 80);
      anterior = y;
    }
    document.addEventListener("scroll", onScroll, true);
    return () => document.removeEventListener("scroll", onScroll, true);
  }, []);

  return (
    <button
      type="button"
      onClick={onClick}
      onFocus={() => setEscondido(false)}
      aria-label={label}
      className={`md:hidden fixed z-sticky right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] size-14 grid place-items-center rounded-2xl bg-brand text-onbrand shadow-[0_8px_24px_-4px] shadow-brand/50 active:scale-95 transition ${
        escondido ? "translate-y-6 opacity-0 pointer-events-none" : ""
      }`}
    >
      <Plus size={26} strokeWidth={2.5} />
    </button>
  );
}
