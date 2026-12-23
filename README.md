# Hub do Caio — back-end

API de acompanhamento de clientes (patrimônio, evolução, distribuição) alimentada
pelos relatórios do HUB XP ("Minha carteira" e "Diversificação") ou pela planilha
mensal consolidada do Caio. Next.js 16 + TypeScript, Postgres no Neon, Drizzle
e Auth.js (usuário único). O contrato da API está em
[docs/api-contract.md](docs/api-contract.md).

## Primeiros passos

1. `npm install`
2. Crie um projeto no [Neon](https://neon.com) e copie a connection string.
3. `cp .env.example .env.local` e preencha:
   - `DATABASE_URL`: a connection string do Neon.
   - `AUTH_SECRET`: `npx auth secret` (ou `openssl rand -base64 32`).
   - `ADMIN_EMAIL` e `ADMIN_PASSWORD_HASH`: rode `npm run hash-password` e cole o resultado.
     No `.env.local` o `# Hub do Caio — back-end

API de acompanhamento de clientes (patrimônio, evolução, distribuição) alimentada
pelos relatórios do HUB XP ("Minha carteira" e "Diversificação") ou pela planilha
mensal consolidada do Caio. Next.js 16 + TypeScript, Postgres no Neon, Drizzle
e Auth.js (usuário único). O contrato da API está em
[docs/api-contract.md](docs/api-contract.md).

## Primeiros passos

1. `npm install`
2. Crie um projeto no [Neon](https://neon.com) e copie a connection string.
3. `cp .env.example .env.local` e preencha:
   - `DATABASE_URL`: a connection string do Neon.
   - `AUTH_SECRET`: `npx auth secret` (ou `openssl rand -base64 32`).
   - `ADMIN_EMAIL` e `ADMIN_PASSWORD_HASH`: rode `npm run hash-password` e cole o resultado.
 do hash precisa de barra (`\# Hub do Caio — back-end

API de acompanhamento de clientes (patrimônio, evolução, distribuição) alimentada
pelos relatórios do HUB XP ("Minha carteira" e "Diversificação") ou pela planilha
mensal consolidada do Caio. Next.js 16 + TypeScript, Postgres no Neon, Drizzle
e Auth.js (usuário único). O contrato da API está em
[docs/api-contract.md](docs/api-contract.md).

## Primeiros passos

1. `npm install`
2. Crie um projeto no [Neon](https://neon.com) e copie a connection string.
3. `cp .env.example .env.local` e preencha:
   - `DATABASE_URL`: a connection string do Neon.
   - `AUTH_SECRET`: `npx auth secret` (ou `openssl rand -base64 32`).
   - `ADMIN_EMAIL` e `ADMIN_PASSWORD_HASH`: rode `npm run hash-password` e cole o resultado.
); o script já imprime assim.
   - `GEMINI_API_KEY` (opcional): chave da API do Gemini (Google AI Studio) para o assistente de IA.
4. `npm run db:migrate` (cria as tabelas no Neon).
5. `npm run dev`, depois entre em `/api/auth/signin`.

Na Vercel, cadastre as mesmas variáveis (o hash vai sem barras) e rode
`npm run db:migrate` uma vez com o `DATABASE_URL` de produção.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Testes (parser, cálculos e integração com Postgres em memória) |
| `npm run typecheck` / `lint` | Verificações estáticas |
| `npm run db:generate` | Gera migration a partir de `src/db/schema.ts` |
| `npm run db:migrate` | Aplica as migrations em `drizzle/` no banco |
| `npm run hash-password` | Gera o hash da senha do login |

## Estrutura

- `src/db/schema.ts`: tabelas (clientes, saldos, diversificação, ativos, tarefas, notas, acessos, uploads).
- `src/lib/import/`: leitura da planilha consolidada (`parse-workbook`) e dos relatórios do HUB XP
  (`parse-hub`), com gravação idempotente (`apply-import`, `apply-hub-import`).
- `src/lib/suitability.ts`: limites por perfil e margem de tolerância do enquadramento.
- `src/lib/attention.ts`: regras dos pontos de atenção (vencimentos, saldo parado, follow-up…).
- `src/lib/ai/assistant.ts`: assistente de IA (Gemini) para atendimento e rotina.
- `src/lib/metrics.ts`: cálculos (funções puras) e o filtro do modo apresentação.
- `src/app/api/`: rotas. Todas passam por `protectedRoute` (exige login).

## Dados de clientes

Planilhas (`*.xlsx`, `*.csv`) e `.env*` estão no `.gitignore`. Nunca versionar
dados reais de clientes.

## Importação do HUB XP

Em **Importar dados**, envie os dois relatórios da mesma data:

- **Minha carteira**: Conta, Cliente, Saldo disponível, Patrimônio XP, Suitability e
  Data/hr da últ. mov. Atualiza o cadastro (nome, perfil) e grava o saldo da data.
- **Diversificação**: todos os ativos de todos os clientes. Gera a posição atual,
  o % por classe (RF, RV, Internacional) e a exposição comparada ao suitability.

A importação só roda com os dois arquivos. Cada envio vira um ponto no histórico
(uma data), então não é preciso manter uma coluna por mês. O leitor procura as
colunas pelo nome do cabeçalho; se o HUB mudar o nome de alguma coluna, ajuste
os sinônimos em `src/lib/import/parse-hub.ts`.

Regras confirmadas com relatórios reais (12/2026):

- O **Patrimônio XP não inclui a conta internacional** (produtos INVESTMENTS e Disney).
  O saldo e a evolução usam o Patrimônio XP; a distribuição soma os ativos, com a internacional.
- **CI** é a conta investimento, ou seja, o saldo disponível. Aparece como "Saldo disponível".
- A classe vem do produto e do "Fator de Risco". Multimercados e alternativos contam como
  renda variável; Renda Variável Global (BDR, ETF e fundos no exterior) conta como internacional.

## Pendências de negócio

- Confirmar com o Caio como classificar multimercados/alternativos e BDR/ETF global.
- A Diversificação não traz rentabilidade nem taxa: os destaques e o filtro de
  rentabilidade ficam vazios até haver outra fonte.
- A liquidez é deduzida pelo tipo do ativo (o relatório não traz). O Caio vai confirmar.
- Aportes planejados × realizados e objetivos dependem de dados que os relatórios não têm.
