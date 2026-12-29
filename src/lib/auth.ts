export const SENHA_MINIMA = 8;

/** Só permite redirecionar para caminhos do próprio app. */
export function caminhoInterno(next: string | null): string {
  return next && /^\/(?![/\\])[\w\-/?=&.%]*$/.test(next) ? next : "/lancamento";
}

const MENSAGENS: Record<string, string> = {
  invalid_credentials: "E-mail ou senha incorretos.",
  email_not_confirmed: "Confirme seu e-mail antes de entrar.",
  user_already_exists: "Já existe uma conta com esse e-mail.",
  signup_disabled: "Novos cadastros estão desativados.",
  weak_password: "Senha fraca: use uma senha mais longa e que não seja comum.",
  same_password: "A nova senha precisa ser diferente da atual.",
  over_request_rate_limit: "Muitas tentativas. Aguarde alguns minutos.",
  over_email_send_rate_limit: "Muitos e-mails enviados. Aguarde alguns minutos.",
  session_not_found: "O link expirou. Peça um novo.",
};

export function erroDeAuth(error: { code?: string; message: string }): string {
  return (error.code && MENSAGENS[error.code]) || "Não foi possível concluir. Tente de novo.";
}
