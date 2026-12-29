"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { erroDeAuth, SENHA_MINIMA } from "@/lib/auth";
import { AuthButton, AuthCard, AuthError, AuthField } from "@/components/auth/AuthCard";

export default function SignupPage() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const { error } = await supabase.auth.signUp({ email, password });
    if (error) setError(erroDeAuth(error));
    else setSuccess(true);
    setLoading(false);
  }

  if (success) {
    return (
      <AuthCard titulo="Verifique seu e-mail" icon={Mail}
        subtitulo={<>Enviamos um link de confirmação para <strong>{email}</strong>.</>}>
        <p className="text-center">
          <Link href="/login" className="text-sm text-brand font-semibold hover:underline">Voltar ao login</Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard titulo="Criar conta" subtitulo="Comece a controlar suas finanças">
      <form onSubmit={handleSubmit} className="space-y-4">
        <AuthField label="E-mail" type="email" autoComplete="email" placeholder="seu@email.com"
          value={email} onChange={e => setEmail(e.target.value)} />
        <AuthField label="Senha" type="password" autoComplete="new-password" minLength={SENHA_MINIMA}
          placeholder={`mínimo ${SENHA_MINIMA} caracteres`} value={password} onChange={e => setPassword(e.target.value)} />
        <AuthError>{error}</AuthError>
        <AuthButton loading={loading}>{loading ? "Cadastrando…" : "Cadastrar"}</AuthButton>
      </form>

      <p className="text-center text-sm text-muted mt-6">
        Já tem conta?{" "}
        <Link href="/login" className="text-brand font-semibold hover:underline">Entrar</Link>
      </p>
    </AuthCard>
  );
}
