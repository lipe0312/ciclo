# Checklist do revisor-lgpd

Lida pelo `revisor-lgpd` (`.claude/agents/revisor-lgpd.md`). **Não é parecer jurídico**: nesta fase não há advogado, e a revisão existe para reduzir erro grosseiro e documentar a boa-fé (LGPD art. 50 e art. 52, §1º). Contexto do plano: `docs/15-piloto-reuniao-e-decisoes.md` §6 e §11.1. Fontes conferidas em 2026-12-11 no texto oficial; norma muda, então um artigo que não bate com a fonte vira `atenção`, não `ok`.

Siglas: **LGPD** https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm · **CDC** https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm · **MCI** https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm

## Saída
Uma linha por achado: `arquivo:linha (ou cláusula) — bloqueante|atenção|ok — regra (item, art.) — o que mudar — fonte (URL)`. No máximo 12 achados; o que passa sem ressalva entra no resumo final ("ok: itens 1, 4, 9"). Fecha com: `Revisão automatizada, não substitui advogado. Itens [advogado] de docs/15 seguem abertos.`
- **bloqueante**: o texto ou código **viola** a regra (cláusula nula, dado de saúde sem consentimento destacado, rastreador não necessário ligado por padrão, dado pessoal em log, "prescrição" na interface). Não subir sem corrigir.
- **atenção**: lacuna, prova que falta ou dúvida jurídica real. Pode subir se o PR registrar; vira issue `[follow-up]`.
- **ok**: conferido contra a fonte. Nunca use "ok" por ausência de achado quando o diff não toca o item: diga "não se aplica".
- Dado pessoal real encontrado no diff: bloqueante e **não repita** o valor.

## LGPD
| # | Regra | O que olhar | Fonte |
|---|---|---|---|
| 1 | Toda coleta tem **base legal** própria (art. 7º; sensível: art. 11) e finalidade declarada | campo/tabela/evento novo sem base nem finalidade na Política; "legítimo interesse" sem registro | LGPD art. 7º e 11 · https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm |
| 2 | **Dado de saúde** (treino com dor, exame, peso, comida, sono) só com consentimento **específico e destacado**, em aceite **separado** dos termos | aceite de saúde dentro do aceite dos termos; caixa pré-marcada; recusar derruba o app inteiro sem necessidade | LGPD art. 5º, II; art. 11, I; art. 8º, §1º (mesma URL) |
| 3 | **Prova do aceite**: o ônus é do controlador (`user_id`, documento, versão, **hash do texto**, data) | aceite sem versão ou sem hash do texto; texto mudou sem versão nova | LGPD art. 8º, §2º (mesma URL) |
| 4 | **Revogar** é gratuito e fácil (tão fácil quanto aceitar); revogar opt-in apaga o que dependia dele | opt-in sem tela de revogação; revogar não apaga os detalhes | LGPD art. 8º, §5º; art. 18, IX (mesma URL) |
| 5 | **Minimização** e finalidade: só o necessário, nunca peso, dor, comida, exame, mídia ou texto digitado em medição | evento de uso com campo livre ou dado de saúde; coluna "para o futuro"; CPF/RG/CNS/endereço | LGPD art. 6º, I e III (mesma URL) |
| 6 | **Transparência**: controlador, canal, finalidade, duração, operadores e países ditos em linguagem clara | operador ou finalidade nova sem a Política atualizada; texto enganoso invalida o consentimento (art. 9º, §1º) | LGPD art. 9º (mesma URL) |
| 7 | **Transferência internacional** (Cloudflare, provedor de IA): consentimento **específico e em destaque** nomeando operador e países, ou outro mecanismo do art. 33. A Res. 19/2024 só obriga cláusulas-padrão quando é esse o mecanismo escolhido; premissa do projeto: o DPA da Cloudflare não as traz (docs/15 §6.1, não conferida aqui) | operador novo fora do Brasil sem aviso e aceite; "dados ficam no Brasil" afirmado sem prova | LGPD art. 33, VIII (mesma URL) · Res. CD/ANPD 19/2024 https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024 |
| 8 | **Direitos do titular**: confirmar, acessar, corrigir, eliminar, portar, revogar, saber com quem se compartilha; sem custo; canal de contato publicado (prazo do projeto: 15 dias, docs/15 §6.3) | tabela com `user_id` fora do **export** ou fora da **exclusão da conta**; exportar/apagar que cobra ou exige passo humano | LGPD art. 18 (mesma URL) |
| 9 | **Eliminação**: fim da relação ou pedido apaga tudo (backup no prazo da política); só se guarda o que lei exige | `ON DELETE` faltando; cópia em log, R2 ou analytics que sobrevive à conta; retenção sem prazo | LGPD art. 16; MCI art. 7º, X (mesma URL do MCI acima) |
| 10 | **Anônimo x pseudônimo**: só é anonimizado o que não permite identificar por meio razoável. `HMAC(salt, user_id)`, hash de IP e de e-mail **continuam dado pessoal** (têm chave) | texto ou código chamando de "anônimo" um HMAC/hash; prazo e direitos esquecidos para o pseudônimo | LGPD art. 5º, III e art. 12 (mesma URL) |
| 11 | **Incidente**: comunicar ANPD e titulares em **3 dias úteis** quando houver risco ou dano relevante; manter registro de **todo** incidente por **5 anos** (inclusive o não comunicado) | plano de incidente ou página "Segurança" com prazo diferente; falha silenciosa sem registro | LGPD art. 48 (mesma URL) · Res. CD/ANPD 15/2024, arts. 6º, 9º e 10 https://www.in.gov.br/en/web/dou/-/resolucao-cd/anpd-n-15-de-24-de-abril-de-2024-556243024 (link que a ANPD publica na lista de regulamentações) |
| 12 | **Pequeno porte** (Res. 2/2022): dispensa o encarregado **mas exige canal de contato**. Dado sensível é critério **específico** de alto risco: com larga escala ou impacto significativo (critério geral), o agente perde o regime. Não afirmar "estamos dispensados" | texto que diz "pequeno porte, logo sem obrigações"; canal do titular ausente | Res. CD/ANPD 2/2022, arts. 3º, 4º e 11 https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022 |
| 13 | **Operador e registro**: operador novo (provedor de IA, e-mail, analytics) = registro das operações e Política atualizados antes de ir ao ar | dependência, `fetch` ou binding novo para serviço externo | LGPD art. 37 e 39 (mesma URL) |
| 14 | **Segurança desde a concepção**; detalhe técnico é do `guarda-seguranca` (`cartao-seguranca.md`) | só aponte: não duplique | LGPD art. 46 (mesma URL) |
| 15 | **Menor de idade**: tratar dado de criança exige consentimento de um dos pais. O Ciclo é 18+ por convite; o app não deve coletar idade menor nem "ser para adolescentes" | texto ou campo aceitando <18; marketing para jovens | LGPD art. 14, §1º (mesma URL) |

## Cookies, armazenamento local e medição
| # | Regra | O que olhar | Fonte |
|---|---|---|---|
| 16 | O Guia da ANPD trata cookies **e tecnologias similares** (`localStorage`, `sessionStorage`, IndexedDB, pixel): o que não é estritamente necessário ao serviço pedido precisa de opt-in claro; o necessário **não** usa consentimento como base | gravação nova no navegador sem classificar (necessário / preferência / medição); medição ligada por padrão | Guia ANPD, Cookies e Proteção de Dados Pessoais (2022, atual. 2025) https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia_orientativo_cookies_e_protecao_de_dados_pessoais |
| 17 | **Recusar não tira função** (sem cookie wall); "Agora não" tão fácil quanto "Aceitar"; nada pré-marcado | botão de recusa escondido; app que trava sem o opt-in | mesmo Guia |

## Consumidor e contrato
| # | Regra | O que olhar | Fonte |
|---|---|---|---|
| 18 | **Sem "zero responsabilidade"**: cláusula que exonera ou atenua o dever de indenizar é vedada/nula. Defensáveis: "é beta", "sem SLA", "sem promessa de resultado", ciência do risco. Redija como se o CDC valesse (docs/15 §6.1) | "não nos responsabilizamos por qualquer dano"; limitação sem ressalva de dolo, culpa grave e direitos do consumidor | CDC arts. 25 e 51, I · https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm |
| 19 | Cláusula que **limita direito** vai **em destaque** (negrito, caixa própria) e legível, em contrato de adesão | limitação no meio de parágrafo corrido, letra miúda, só em link | CDC art. 54, §4º (mesma URL) |
| 20 | **Marco Civil**: exclusão definitiva a pedido ao fim da relação; contrato de adesão oferece o **foro brasileiro**. A guarda de logs por 6 meses (art. 15) é de pessoa jurídica com fins econômicos: se o projeto guardar log, **declare** na Política | foro estrangeiro; "guardamos tudo para sempre"; log sem prazo | MCI arts. 7º, X, 8º (par. único, II) e 15 · https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm |
| 21 | **"Sem fins financeiros" tem de ser verdade**; mudança de condições do piloto exige novo aceite (nova versão = novo hash) | promessa de "fundador" com benefício vago; termos editados sem versão | docs/15 §6.1 e §6.6 (interno; sem fonte externa) |

## Treino, saúde e regulação
| # | Regra | O que olhar | Fonte |
|---|---|---|---|
| 22 | **Educação Física**: atuar na área é prerrogativa de profissional registrado. O app **organiza e sugere** a partir do que a pessoa informa; não prescreve, não avalia, não substitui. Termos proibidos na interface e nos textos: "personal", "prescrição", "avaliação física", "treino prescrito" | `grep -i` desses termos em `apps/web`, `docs/legal`, prompts do treinador; "seu personal virtual" | Lei 9.696/1998 arts. 1º e 3º · https://www.planalto.gov.br/ccivil_03/leis/l9696.htm |
| 23 | **Exame não diagnostica**: sem "normal/anormal" conclusivo, sem tratamento, sem dose; reorganiza, explica e manda procurar o médico | texto de `ciclo_exame_concluir`, tela de exames, prompt de resumo | ANVISA, Perguntas e Respostas RDC 657/2022 https://www.gov.br/anvisa/pt-br/assuntos/noticias-anvisa/2022/software-como-dispositivo-medico-perguntas-e-respostas/perguntas-respostas-rdc-657-de-2022-v1-01-09-2022.pdf/@@download/file |
| 24 | **Dor**: no mesmo P&R (perguntas 10 e 11), software que **monta séries de exercício a partir de dor informada** ou **mapeia a evolução de dores sugerindo interromper/exercitar** é tratado como dispositivo médico (SaMD, classe I a II); só **registrar** dor para avaliação por profissional não é. Fitness/hipertrofia sem relação com dor é bem-estar. **Sempre `atenção`** em diff que liga dor a ajuste ou sugestão de treino; não conclua a classificação | skill `dor`, ajuste automático por dor, "fortalecimento" sugerido, tela de dor | mesmo P&R da ANVISA |
| 25 | **Aviso de saúde** visível e aceito no cadastro (procure médico e profissional de EF; PAR-Q é declaração da pessoa; pare se houver dor forte, tontura, dor no peito) | tela de saúde sem aviso; aviso só em rodapé | docs/15 §6.2 (interno) |
| 26 | **ECA Digital** (Lei 15.211/2025, em vigor desde 17/03/2026): vale para serviço que menores **provavelmente acessam**. O Ciclo é 18+ e por convite pessoal; sem rede social, sem perfil público. A vedação de autodeclaração (art. 9º, §1º) é para conteúdo impróprio a menores; o 18+ do cadastro por declaração + nascimento continua `atenção` | convite aberto a qualquer um; recurso social; texto que atrai menores | Lei 15.211/2025 arts. 1º, 9º e 12 · https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/l15211.htm |

## Regras do repositório (do plano, não de lei)
27. **Dado real nunca no git** (seed, fixture, screenshot, exemplo de texto jurídico com nome ou e-mail reais). `bloqueante`.
28. **Nada de dado pessoal em log** (e-mail, nome, medida de saúde, texto digitado, IP puro); só `user_id` opaco ou contador. `bloqueante`.
29. **Operador novo** (provedor, serviço, pacote que chama a rede) = Política e registro das operações atualizados no mesmo PR (item 13).
30. **Texto legal** (`docs/legal/`, `apps/web/src/screens/legal/`): versão nova muda a constante de versão e o hash do texto; aceite antigo não vale para texto novo.

## Modo documento
Para cada cláusula: `§ ou título — bloqueante|atenção|ok — item(ns) — trecho curto — redação sugerida mais conservadora`. Confira ao fim se o documento cobre o que docs/15 §6.3 pede para ele (Termos, Política, Aviso de saúde, Medição e cookies). Marque `[advogado]` onde o próprio docs/15 já marca.

## Fora desta checklist
Segurança técnica (`cartao-seguranca.md`), design (`cartao-tela.md`) e licença MIT, marca e INPI (docs/15 §11.1, decisão do dono). Não cite lei que não esteja aqui: peça para acrescentar com fonte primária.
