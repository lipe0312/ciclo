# Ciclo

**Treino com semana flexível, check-in diário, mapa de dor e dieta leve, administrados pelo Claude.** Sem API: o Claude usa a **sua assinatura** por um connector MCP. Custo de hospedagem: **R$ 0** (Cloudflare).

> Projeto pessoal, aberto para quem quiser copiar. Não é aconselhamento médico.

| Hoje | Treino | Corpo |
|---|---|---|
| objetivo no topo, check-in em 10 s, semana flexível (dias que ainda dá, tempo, academia, foco), compensatório **só a pedido**, pedidos ao Claude com diff | cronômetro, descanso que vibra e apita, "começou = fui", fecha sozinho em 2 h, trocar/editar/"não fiz", mídia do **seu** aparelho | mapa de dor (frente/costas) que tira exercícios e coloca fortalecimento; medidas de braço e cintura |

## Rodar em 1 minuto (local)
```bash
git clone https://github.com/lipe0312/ciclo && cd ciclo
npm install
npm run setup        # .dev.vars com token, build do front, banco local
npm run dev          # vite build --watch + wrangler dev → http://localhost:8791  (demo: /?demo)
npm run demo         # só o front (Vite :5173, /api e /mcp com proxy para :8791) em modo demonstração
npm run check        # typecheck (core, web, worker) + testes + build do front
npm run e2e:local    # roteiro de ponta a ponta numa conta fictícia (docs/09-teste-local.md)
```

## Usar na academia (Mac em casa desligado)
Deploy grátis na Cloudflare (Workers + D1 + R2, login por passkey): checklist copiável em [`docs/05-deploy-gratis.md`](docs/05-deploy-gratis.md) (`npm run cf:setup` → `npm run deploy` → conta com Face ID → connector → PWA → rotina/vigia). `npm run deploy:dry` confere tudo sem subir nada.

## Como funciona
![Arquitetura atual do Ciclo](docs/arquitetura/detalhada/atual.svg)

Um Worker na Cloudflare serve o app (PWA em Preact), a API, o servidor OAuth e o MCP; o `packages/core` (regras puras, testadas) roda igual no celular e no servidor; D1 guarda os dados e R2 os vídeos. Detalhes em [`docs/02-arquitetura.md`](docs/02-arquitetura.md).

- **O Claude decide, o código monta:** o Claude devolve só IDs e séries; o core valida (aparelho, dor, tempo, prioridades) e monta o treino com imagens e vídeos.
- **Modelo por pedido:** Haiku para registros, Sonnet para reorganizar o dia, Opus para dor e revisão.

## Documentação
| | |
|---|---|
| [01 · Requisitos v3](docs/01-requisitos-v3.md) | o que o app faz e por quê, ligado ao objetivo |
| [02 · Arquitetura](docs/02-arquitetura.md) | diagrama de sistema, zonas de confiança, fluxos, dados, limites de escala, ADRs |
| [03 · Segurança](docs/03-seguranca.md) | passkey, OAuth/token do MCP, CSP, limites, validação, segredos |
| [04 · Performance](docs/04-performance.md) | metas e técnicas (offline, 1 requisição, WebP) |
| [05 · Deploy grátis](docs/05-deploy-gratis.md) | Cloudflare passo a passo, celular, connector |
| [06 · Roadmap](docs/06-roadmap.md) | marcos M0–M5 |
| [07 · Claude](docs/07-claude.md) | ferramentas MCP, skills, modelo por pedido, automação |
| [09 · Teste local](docs/09-teste-local.md) | roteiro de ponta a ponta antes do deploy |
| [10 · Chat](docs/10-chat.md) | conectar com URL + Face ID (OAuth), regra/assinatura/API paga, rotina sem Mac |
| [11 · Testar antes de subir](docs/11-testar-antes-de-subir.md) | cenários locais (vazio, semi, dono), roteiros manual e e2e |
| [18 · Direitos do titular](docs/18-direitos-do-titular.md) · [runbook](docs/runbook-direitos-do-titular.md) | pedidos da LGPD; o passo a passo do dono para pedidos, falhas e restauração |
| [DESIGN](docs/DESIGN.md) · [ADRs](docs/adr) · [Concepção v2](docs/00-concepcao-v2.md) | |

## Licença
[PolyForm Noncommercial 1.0.0](LICENSE): o código é público para ler e auditar, e o **uso comercial exige autorização do dono**. A troca vale daqui para a frente: as versões já publicadas sob MIT continuam MIT (decisão em [ADR-0021](docs/adr/0021-licenca-do-codigo.md)). Do [free-exercise-db](https://github.com/yuhonas/free-exercise-db) o app usa só os IDs e o JSON do catálogo (Unlicense); as fotos saíram da produção (#460) por falta de origem comprovada. Veja [THIRD_PARTY.md](THIRD_PARTY.md). Exceção: o motor das animações, em [`scripts/animacoes/motor/`](scripts/animacoes/motor/LICENSE), é GPL-3.0-or-later.
