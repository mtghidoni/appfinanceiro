"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { erroDeAuth } from "@/lib/auth";
import { AuthButton, AuthCard, AuthError, AuthField } from "@/components/auth/AuthCard";

export default function RecuperarPage() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/nova-senha`,
    });
    if (error) setError(erroDeAuth(error));
    else setEnviado(true);
    setLoading(false);
  }

  return (
    <AuthCard titulo="Recuperar senha" icon={KeyRound}
      subtitulo={enviado
        ? "Se houver uma conta com esse e-mail, o link chega em instantes. Abra neste mesmo navegador."
        : "Enviamos um link para você criar uma nova senha."}>
      {!enviado && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <AuthField label="E-mail" type="email" autoComplete="email" placeholder="seu@email.com"
            value={email} onChange={e => setEmail(e.target.value)} />
          <AuthError>{error}</AuthError>
          <AuthButton loading={loading}>{loading ? "Enviando…" : "Enviar link"}</AuthButton>
        </form>
      )}
      <p className="text-center mt-6">
        <Link href="/login" className="text-sm text-brand font-semibold hover:underline">Voltar ao login</Link>
      </p>
    </AuthCard>
  );
}
