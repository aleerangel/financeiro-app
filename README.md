# 🐤 Financeiro App — Primeira Geração do Canário (Arquivado)

> [!IMPORTANT]
> **Este repositório representa a primeira versão do projeto e não recebe mais atualizações.**
>
> Todo o aprendizado acumulado aqui deu origem ao **Canário 1.0**, reconstruído do zero com foco em clareza de UX, precisão contábil, performance na borda e arquitetura PWA *offline-first*.
>
> 👉 **Novo repositório:** **[github.com/aleerangel/canario](https://github.com/aleerangel/canario)**
> 🌐 **Aplicação atual em produção:** **[canario.aleerangel.workers.dev](https://canario.aleerangel.workers.dev)**

---

## A História por Trás deste Repositório

Este projeto nasceu como uma ferramenta prática para gestão de barbearia (*BarberFin*) e foi crescendo de forma orgânica até virar uma plataforma híbrida de **finanças pessoais e gestão de pequenos negócios** — usada de verdade no dia a dia.

Foi construindo, mantendo e usando esta primeira versão em produção que ficaram evidentes não só o que funcionava bem, mas principalmente os limites que surgem quando um produto cresce rápido demais sem fronteiras rígidas de domínio, design e dados.

Em vez de continuar empilhando remendos sobre a mesma base, fiz uma **auditoria completa** deste repositório e decidi reconstruir o produto do zero no [**Canário 1.0**](https://github.com/aleerangel/canario), levando comigo os dados reais (migrados para o novo modelo limpo) e todas as lições aprendidas.

---

## O que Esta Primeira Versão Me Ensinou

Cada dor vivida aqui virou uma decisão concreta de produto ou engenharia no **Canário 1.0**:

- **Foco vence volume de funcionalidades:** tentar abraçar 7 segmentos de negócio, estoque, clube de assinaturas e templates de WhatsApp ao mesmo tempo inchou o produto. No Canário 1.0, o corte de escopo priorizou **finanças pessoais de alta clareza** com uma **camada comercial enxuta** no regime de caixa.
- **Um único fluxo responsivo (sem duplicar Desktop e Mobile):** manter árvores separadas de componentes e modais para desktop e mobile fez a mesma operação obedecer a regras diferentes dependendo da tela. O 1.0 unificou navegação, formulários e regras em uma única base responsiva.
- **Modelagem explícita e atomicidade contábil:** codificar conceitos estruturais (transferências, ajustes, escopo, pagamentos parciais) em campos de texto livre gera divergências silenciosas entre painéis. O 1.0 passou a usar **centavos em `BIGINT`**, transações **ACID**, idempotência e uma única fórmula contábil canônica.
- **Performance nasce na modelagem e nas consultas:** carregar históricos inteiros em memória e disparar dezenas de queries por tela cria lentidão perceptível no uso diário. O 1.0 foi desenhado com consultas SARGable, agregações no Postgres e API leve rodando na borda (**Cloudflare Workers + Hono RPC + Neon Postgres SP**).
- **Design System e acessibilidade desde o primeiro dia:** estilização ad-hoc e modais artesanais cobram caro em manutenção e usabilidade. O 1.0 nasceu *dark-first* com tokens semânticos, primitivos acessíveis (**Radix UI / WCAG 2.1 AA**) e proteção contra erros acidentais (*hold-to-delete*).
- **Engenharia orientada a especificações e testes reais:** evoluir com confiança exige mais do que testes unitários isolados. O 1.0 introduziu especificações versionadas no Git, ADRs, Gerência de Mudanças (`CR-NNN`) e CI em 4 portões (incluindo integração em PostgreSQL 16 real e Playwright E2E com `axe-core`).

---

## O que Existe Neste Repositório (Registro Histórico)

Mantido público como registro da evolução do projeto e da jornada técnica:

- **Escopo original:** gestão financeira pessoal + módulos comerciais (checkout de vendas/comandas, fiados, clube de mensalidades, catálogo/estoque, CRM com radar de retorno e WhatsApp, cartões, contas com projeção CDI e recorrências).
- **Stack da 1ª geração:** **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Supabase (PostgreSQL + RLS)** e **Vitest**.
- **Documentação histórica:** registros de evolução preservados em [`docs/saas-canario/`](docs/saas-canario/) e [`docs/especificacoes/`](docs/especificacoes/).

---

## Continue no Canário 1.0

Para conhecer a versão atual, ver a vitrine das telas, a arquitetura completa e o processo de engenharia:

- 📦 **Repositório oficial:** **[github.com/aleerangel/canario](https://github.com/aleerangel/canario)**
- 🚀 **App hospedado:** **[canario.aleerangel.workers.dev](https://canario.aleerangel.workers.dev)**

---

## Licença

Distribuído sob a licença [MIT](LICENSE).
