"use client";

import { useId } from "react";
import { Wallet, type LucideIcon } from "lucide-react";

export function AuthCard({ titulo, subtitulo, icon: Icon = Wallet, children }: {
  titulo: string; subtitulo?: React.ReactNode; icon?: LucideIcon; children: React.ReactNode;
}) {
  return (
    <main className="min-h-dvh bg-bg flex items-center justify-center px-4 py-8">
      <div className="bg-card border border-border rounded-2xl p-8 w-full max-w-sm shadow-[0_8px_30px_rgba(0,0,0,.06)]">
        <div className="text-center mb-8">
          <span className="mx-auto mb-4 size-12 grid place-items-center rounded-2xl bg-brand text-onbrand"><Icon size={24} /></span>
          <h1 className="text-xl font-semibold text-heading">{titulo}</h1>
          {subtitulo && <p className="text-sm text-muted mt-1">{subtitulo}</p>}
        </div>
        {children}
      </div>
    </main>
  );
}

export function AuthField({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium mb-1.5">{label}</label>
      <input
        id={id}
        required
        {...props}
        className="w-full border border-border rounded-lg px-3 py-2.5 text-base sm:text-sm font-sans outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 focus:bg-card bg-bg transition"
      />
    </div>
  );
}

export function AuthError({ children }: { children: string }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-danger-ink text-sm bg-danger-soft border border-danger/30 rounded-lg px-3 py-2">
      {children}
    </p>
  );
}

export function AuthButton({ loading, children }: { loading: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="w-full bg-brand text-onbrand rounded-full py-2.5 text-sm font-semibold hover:bg-brand/90 transition-colors disabled:opacity-60"
    >
      {children}
    </button>
  );
}
