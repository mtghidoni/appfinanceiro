"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { erroDeAuth } from "@/lib/auth";
import { AuthButton, AuthCard, AuthError, AuthField } from "@/components/auth/AuthCard";

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("error")) {
      setError("O link expirou ou foi aberto em outro navegador. Peça um novo.");
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(erroDeAuth(error));
      setLoading(false);
    } else {
      router.push("/lancamento");
      router.refresh();
    }
  }

  return (
    <AuthCard titulo="Controle Financeiro" subtitulo="Entre na sua conta">
      <form onSubmit={handleSubmit} className="space-y-4">
        <AuthField label="E-mail" type="email" autoComplete="email" placeholder="seu@email.com"
          value={email} onChange={e => setEmail(e.target.value)} />
        <AuthField label="Senha" type="password" autoComplete="current-password" placeholder="••••••••"
          value={password} onChange={e => setPassword(e.target.value)} />
        <div className="text-right -mt-1">
          <Link href="/recuperar" className="text-sm text-brand font-medium hover:underline">Esqueci minha senha</Link>
        </div>
        <AuthError>{error}</AuthError>
        <AuthButton loading={loading}>{loading ? "Entrando…" : "Entrar"}</AuthButton>
      </form>

      <p className="text-center text-sm text-muted mt-6">
        Não tem conta?{" "}
        <Link href="/signup" className="text-brand font-semibold hover:underline">Cadastrar</Link>
      </p>
    </AuthCard>
  );
}
