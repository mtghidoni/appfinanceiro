"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { erroDeAuth, SENHA_MINIMA } from "@/lib/auth";
import { AuthButton, AuthCard, AuthError, AuthField } from "@/components/auth/AuthCard";

export default function NovaSenhaPage() {
  const router = useRouter();
  const supabase = createClient();
  const [senha, setSenha] = useState("");
  const [repetir, setRepetir] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (senha !== repetir) return setError("As senhas não são iguais.");
    setError("");
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) {
      setError(erroDeAuth(error));
      setLoading(false);
    } else {
      router.push("/lancamento");
      router.refresh();
    }
  }

  return (
    <AuthCard titulo="Nova senha" icon={KeyRound}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <AuthField label="Nova senha" type="password" autoComplete="new-password" minLength={SENHA_MINIMA}
          placeholder={`mínimo ${SENHA_MINIMA} caracteres`} value={senha} onChange={e => setSenha(e.target.value)} />
        <AuthField label="Repita a nova senha" type="password" autoComplete="new-password" minLength={SENHA_MINIMA}
          value={repetir} onChange={e => setRepetir(e.target.value)} />
        <AuthError>{error}</AuthError>
        <AuthButton loading={loading}>{loading ? "Salvando…" : "Salvar senha"}</AuthButton>
      </form>
      <p className="text-center mt-6">
        <Link href="/lancamento" className="text-sm text-brand font-semibold hover:underline">Cancelar</Link>
      </p>
    </AuthCard>
  );
}
