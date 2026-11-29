# Cartão: core e Worker (implementer)

- Regra de negócio: `packages/core` (TS puro, sem dependência). **Teste primeiro** em `packages/core/test` (`node --no-warnings --test <arquivo>`); veja-o falhar no código de hoje, depois implemente. O app e o Worker só chamam o core.
- Worker (`apps/worker/src`): SQL só com `bind`, sempre filtrado por `user_id` da sessão; entrada validada com `http.ts`; nada de dado pessoal em log. Isolamento entre contas = teste que **falha sem o filtro**.
- Migration: só se o brief liberar; arquivo novo `apps/worker/migrations/<NNNN>_<issue>_<slug>.sql`, `NNNN` = número da issue com 4 dígitos.
- Perfil: `profile.data` é JSON; campo opcional novo precisa de validador no core, rótulo humano e (se sensível) exclusão do espelho sanitizado (`espelho.ts`).
- Dados fictícios em seed, teste e screenshot. Nada de dependência nova.
- Antes de entregar: `npm run check`. Mais contexto de segurança: `docs/agentes/cartao-seguranca.md`.
