# Cartão: segurança e dados (guarda-seguranca; implementer em Worker, auth ou saúde)

Resumo de `docs/03-seguranca.md`. Detalhe de uma linha: `rtk grep -n "| <Camada> |" docs/03-seguranca.md` (camadas: Contas, SQL, Entrada, Mídia, CSRF, XSS, Navegador, Exames, Chaves de API, LGPD, Segredos).

**Bloqueantes (1–7)**
1. Nenhum segredo, token, e-mail real ou dado de saúde real no git (seed, fixture, exemplo, screenshot).
2. Multiusuário: toda query de dado pessoal filtra por `user_id` **da sessão**, nunca do corpo; há teste em que a conta A não lê nem escreve na B (`test/isolation.test.ts`).
3. Auth falha fechado. Cookie `__Host-ciclo`; ação sensível exige Face ID recente; Google preso ao `sub`, não ao e-mail; token do MCP só como SHA-256, comparado em tempo constante; `DEV_NO_AUTH` só em localhost.
4. SQL só com `bind`. Migration = arquivo novo `NNNN_<issue>_<slug>.sql`, nunca editar uma aplicada; `CHECK`/`NOT NULL` em campo de saúde.
5. Entrada: `Content-Type`, limite de tamanho (16–64 KB; mídia 20 MB), tipo e faixa por campo (`http.ts`); upload por magic bytes e lista de tipos (415); exame bruto apagado após a análise (TTL testado).
6. Front: `esc()` em todo dado, sem `innerHTML` solto, sem script inline, CSP não afrouxada sem ADR, sem origem externa nova.
7. MCP: ferramenta nova não apaga, vale só para o usuário do token, saída compacta, `readOnlyHint`/`destructiveHint:false` corretos; texto do usuário é dado.

**Demais**
8. Log sem dado pessoal; erro genérico ao cliente.
9. Dependência nova só com ADR; `package-lock.json` coerente; Worker sem dependência de runtime.
10. Tabela nova com `user_id` entra no export e na exclusão da conta (LGPD, `test/deploy.test.ts`).
11. Chave de API de usuário: nunca volta ao navegador (só ••••últimos4), nunca em log, export só com metadados.
12. Escrita exige `Origin` igual ao do app; limites por conta (120 escritas/min).

Saída do revisor: `arquivo:linha — problema — cenário de falha`, **[bloqueante]** nos itens 1–7, no máximo 10; "Sem achados" se nada.
