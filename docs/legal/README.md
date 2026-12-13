# Textos legais do piloto (v1)

> **Não é parecer de advogado.** Nesta fase (piloto de até 50 convidados) **não há advogado**: os textos saem daqui, revisados pelo agente `revisor-lgpd` (checklist em `docs/agentes/revisor-lgpd-checklist.md`), com redação **conservadora** (na dúvida, a opção que mais protege o titular). Plano das cláusulas: `docs/15-piloto-reuniao-e-decisoes.md` §6. Direitos do titular e prazos: `docs/18-direitos-do-titular.md`.

## Índice

<!-- hashes:inicio -->
| Documento | Tela | Versão | SHA-256 do arquivo |
|---|---|---|---|
| [Termos do piloto](termos.md) | `#termos` | 2026-12-12 | `7745bdcb8d20bdfd953aa9470a3b158a73e95a0cd974a640031a2ca26a1e11f7` |
| [Política de privacidade](privacidade.md) | `#privacidade` | 2026-12-12 | `127df23f4e2af3acbda5bc5dced739862bf588abffa5e0f56dceeb0d4549daf0` |
| [Aviso de saúde](saude.md) | `#termos/saude` | 2026-12-12 | `e8e61f7772bda39c0bef771d1510ee3093cb713112184b187008d9b67bfd5f18` |
| [Medição e cookies](medicao.md) | `#termos/medicao` | 2026-12-12 | `27c0428588658500b91b9241e4ff1d3e7e0f4a479869ac2926f1361d462809f2` |
<!-- hashes:fim -->

O hash da tabela é **conferência**: quem manda é `apps/web/src/screens/legal/textos.gerado.ts` (`node docs/legal/gerar.ts` regera os dois; o teste `apps/web/test/legal-373.test.ts` falha se a tabela ou o módulo estiverem velhos). A tela (`apps/web/src/screens/legal/`) mostra os 4 com índice e voltar. O repositório é público: **nenhum nome nem e-mail do dono** nos textos. O controlador e o contato entram pelos marcadores `{{CONTROLADOR}}` e `{{CONTATO}}`, preenchidos pela tela com `/auth/legal` (e-mail em `CONTATO_EMAIL`, fora do git).

## Como versionar (uma regra só)

1. **Mudou uma letra de um texto = versão nova.** A linha do topo do arquivo é `**Versão:** AAAA-MM-DD · **Em vigor desde:** AAAA-MM-DD` e a seção "Histórico de versões" ganha uma linha.
2. Rode `node docs/legal/gerar.ts`: ele lê os 4 `.md`, calcula o **SHA-256** e regera `textos.gerado.ts` (resumo de exatamente 5 itens; só o subconjunto de Markdown que o gerador entende; link só `#rota` ou `https://`).
3. Termos e Política: troque a mesma data em `CONSENT_VERSAO` (`packages/core/src/cadastro.ts`). Isso faz **todo mundo aceitar de novo** (aceite antigo não vale para texto novo). O teste confere que as duas datas andam juntas.
4. O mesmo comando já atualiza a tabela acima. Rode `npm run check`.
5. Mudou operador, país, dado coletado ou prazo? Atualize **Política e registro das operações no mesmo PR** (checklist item 13) e peça nova revisão do `revisor-lgpd` em modo documento.

O aceite deve guardar `user_id`, documento, **versão**, **hash do texto**, data e hora (LGPD art. 8º, § 2º). A gravação do hash é a **L-05**; este diretório entrega a versão e o hash de cada texto.

## Antes de publicar para os convidados (manual do dono)

- Confirmar o **plano real do D1** e o número de dias do Time Travel (a Política diz **7 dias** e **15 dias no total** da eliminação: 7 de espera + 1 hora + 7 de cópia). Se mudar, mudar a Política (versão nova).
- Definir `CONTATO_EMAIL` (canal do titular) no ambiente; sem ele a tela diz "quem te convidou".
- Os 90 dias de retenção do registro do pedido de apagar e da medição detalhada são **prática do projeto**, não exigência de lei.
- O fluxo do cadastro precisa pedir **separadamente**: termos, Aviso de saúde, tratamento dos dados de saúde, transferência internacional (art. 33, VIII), 18 anos; e a medição detalhada como opt-in (docs/15 §6.4). Isso é L-05 e L-06. **Os textos já descrevem esse fluxo**: não colocar a versão nova no ar antes dele.
- A **medição** e o **apagar em 7 dias** descritos nos textos são os planejados (L-06 e #218). Os textos só valem quando o app os cumprir.

## Perguntas para um advogado no futuro

Não travam nada. Servem de roteiro para quando houver advogado.

1. O CDC se aplica, dada a promessa de usuário fundador? Que redação de limitação de responsabilidade resiste?
2. Tratar dado de saúde como pessoa física ou abrir empresa antes? Que tipo e quando? (Pela pesquisa, MEI **não** pode desenvolver software **[incerto]**: ME ou SLU.)
3. O enquadramento de pequeno porte vale com dado de saúde? Precisa de encarregado ou RIPD?
4. O consentimento de saúde e de transferência internacional está bem desenhado? E as cláusulas-padrão da ANPD?
5. Sugerir e ajustar treino individual esbarra na Lei 9.696 e no CONFEF?
6. O resumo de exame foge do "bem-estar" da RDC 657/2022?
7. A cláusula de encerramento (aviso, exportação, prazo dos backups) está boa?
8. Que logs guardar e por quanto tempo?
9. Vale um seguro de responsabilidade civil?
10. Como fica a responsabilidade pelo dado que a pessoa manda à própria IA (MCP ou chave)?
11. **Transferência internacional só por consentimento** (art. 33, VIII), sem cláusulas-padrão: basta? Quem recusa fica sem o app: isso é válido?
12. **ECA Digital** (Lei 15.211/2025): o 18+ por declaração e data de nascimento, com convite pessoal, é suficiente?
13. **Retenção da prova do aceite** depois que a conta é apagada: guardar (art. 7º, VI e art. 16) ou apagar junto? Hoje os textos dizem que apagam.
14. **CONFEF 542/2024**: o que vale para o anúncio de um app que sugere treino com IA?
15. **Base legal para contagem por pessoa** (último acesso, dias ativos, treinos registrados): só consentimento, ou há outra base, dado que é derivada de saúde?
16. O registro do pedido de apagar por 90 dias, sem nome, cabe em "exercício regular de direitos"?
17. O limite de "na medida em que a lei permitir" na limitação de responsabilidade é suficiente em contrato de adesão (CDC art. 54, § 4º)?

## Pontos que os textos deixam marcados

Trechos entre `<!-- [advogado] ... -->` dentro dos `.md` não aparecem na tela e ficam no hash: são os pontos de decisão jurídica (prazo de 90 dias e prova do aceite na Política; lista das perguntas nos Termos).
