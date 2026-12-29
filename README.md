This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Banco de dados (Supabase)

Cada usuário vê e edita somente os próprios dados. No SQL Editor do Supabase:

- **Instalação nova:** rode `supabase/schema.sql` e depois `supabase/contas.sql`.
- **Banco que já usava família ou Pluggy:** rode `supabase/contas.sql` e depois
  `supabase/remover_familia_pluggy.sql`. Faça um backup antes.

- **Depois, em qualquer caso:** rode `supabase/correcoes_auditoria.sql`. Sem ele,
  restaurar backup e apagar os dados ficam indisponíveis.

- **Conferência de extrato:** rode também `supabase/conciliacao.sql`, depois do
  `correcoes_auditoria.sql`.

Para o "Esqueci minha senha" funcionar, inclua `https://SEU-DOMINIO/auth/callback**`
em Authentication → URL Configuration → Redirect URLs, no painel do Supabase.

`npm test` roda os testes (inclusive os SQL, num Postgres local).

Contas e transações são cadastradas à mão ou importadas de extratos OFX/CSV.
