# Conferir extrato: ligar transações aos lançamentos

## Intenção
Acabar com a digitação em dobro e saber o que de fato foi pago e recebido. O app **sugere**
a qual lançamento uma transação corresponde; **nada é marcado sem confirmação**.

## Abordagens consideradas
- **Sugerir e confirmar (escolhida):** um toque por item; um engano não passa despercebido.
- Ligar automaticamente: menos trabalho, mas um casamento errado fica escondido.
- Lançamentos calculados a partir das transações: exigiria importar sempre; hoje não há contas.

## Comportamento
- Em Contas, um cartão "N para conferir" abre a tela de conferência do mês (abre também após importar).
- Cada transação: **Confirmar** a sugestão, **Outro** lançamento, **Virar gasto variado** (saídas) ou **Ignorar**.
- Confirmar marca o item como Pago/Recebido e avança o parcelamento.
- Valor diferente: opção de atualizar o valor planejado (não vale para parcelas).
- Um pagamento liga-se a um lançamento, e um lançamento a um pagamento.
- O vínculo pode ser desfeito (na transação); o item volta à situação e ao valor anteriores.
  Excluir a transação faz o mesmo.
- Em Lançamentos, o item ligado mostra "pago em 05/01 · Itaú".
- O app aprende: a mesma descrição de extrato volta a sugerir o mesmo lançamento.

## Sugestão
Mesmo sentido (saída ↔ gasto, entrada ↔ entrada); transferências ficam de fora. Candidatos do mês
da transação, mais o anterior (até dia 5) e o seguinte (a partir do dia 26). Pesam: valor igual ou
próximo (5% ou R$ 5), palavras em comum na descrição e vínculos anteriores.

## Fora de escopo
Dividir/juntar pagamentos, mudanças no Dashboard, conexão bancária automática.

## Restrições
- Cada operação é uma função no banco (tudo ou nada), respeitando o RLS.
- Sem o SQL novo aplicado, o app funciona como hoje, sem a conferência.
- Backup e restauração preservam os vínculos.
