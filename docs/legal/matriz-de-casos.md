# Matriz de casos do piloto (#624)

> **Documento interno, rascunho v2.** Não é parecer de advogado. Fica fora do hash e do aceite. Sem dado de ninguém.
> Conferido no código em 2026-12-22. "Cláusula": **T** Termos, **P** Política, **S** Aviso de saúde, **M** Medição, com o número da seção.
> "O app faz hoje" descreve o código, não o texto. O que falta no código aparece em "Lacuna" com a issue, ou como **sem issue**.

Caminhos curtos: `core/` = `packages/core/src/`, `worker/` = `apps/worker/src/`, `web/` = `apps/web/src/`.

## 1. Corpo, saúde e sugestão

| Caso | Risco | Cláusula | O app faz hoje (arquivo) | Lacuna |
|---|---|---|---|---|
| Lesão ou mal-estar no treino | dano físico e disputa sobre quem responde | T4, T5; S3, S8 | Sugere treino; não vê a execução. Aviso repetido no cadastro (`web/screens/entrar/aceite-passos.tsx`) | O aceite do Aviso de saúde como item próprio está desligado (`core/consentimento.ts`, `aviso_saude`, `vigente: false`). A cópia no cadastro não fala do SAMU nem da dor no treino |
| Dor marcada | pessoa achar que o app cuida da dor | S3, S5 | Tira exercícios da região e põe fortalecimento no aquecimento (`core/plan-day.ts`, `core/gerador.ts` `carregaDor`); aviso de dor forte nos Primeiros passos (`core/caminho-pp.ts`) e no Corpo (`web/screens/corpo/marcar.tsx`) | Enquadramento como software de saúde (RDC 657/2022) em aberto [advogado]. Nenhum texto resolve |
| Gestação ou pós-parto | treino inadequado | S4 | Só mostra aviso (`core/saude-avisos.ts`); o gerador não muda | Treino não é adaptado. Decisão de produto |
| Doença, medicação, transtorno alimentar | treino ou meta inadequados | S2, S4, S6; T3 | Não pergunta nem faz triagem; não há PAR-Q em nenhuma tela | docs/15 §6.2 previa o PAR-Q como declaração: não existe (**sem issue**) |
| Alergia ou intolerância | ideia de refeição que faz mal | S6 | Ideias de refeição combinam o que a pessoa já registrou (`core/comida-ideias.ts`); não há campo de alergia | Só aviso |
| Sugestão errada (app ou IA) | carga, volume, caloria ou porção errados | T3, T5, T7; S1, S6 | Validadores (`core/validate.ts`) e prévia antes de gravar em parte dos fluxos; não garantem acerto | Nenhum texto evita o erro |
| Resumo de exame errado | decisão de saúde sobre valor mal lido | S7; P2 | Aviso fixo no resumo (`core/diario.ts` `EXAM_AVISO`) | A pessoa precisa comparar com o laudo |

## 2. Quem usa a conta e o que entra nela

| Caso | Risco | Cláusula | O app faz hoje (arquivo) | Lacuna |
|---|---|---|---|---|
| Menor de 18 | dado de criança ou adolescente | T2, T10; P2, P3, P12 | Cadastro pede só a caixa 18+ (`core/cadastro.ts`); idade abaixo de 18 nos Primeiros passos não é gravada e **trava Continuar, Pular e Gerar** até a pessoa informar 18 ou mais ou confirmar, também depois de recarregar (#659, `web/screens/primeiros-passos/index.tsx`, `web/lib/store/rascunho.ts`); confirmada ali, ou informada em Conta > Perfil ou pela IA conectada, a conta vai para **revisão** (#565, `worker/conta-revisao.ts`): trava, prazo na tela, exportar, pedir cópia e apagar; decisão em até 7 dias; a administração só apaga depois deles e sem cópia pendente; nada automático | A idade é declarada, não verificada; recarregar com o campo ainda aberto, ou sair e entrar de novo, solta a pergunta não respondida |
| Conta emprestada ou convite repassado | outra pessoa vê dado de saúde; termo aceito por quem não usa | T2; P9 | Convite de uso único, passkey, sessões e conexões revogáveis em Conta | O app não detecta quem está com o aparelho |
| Aparelho compartilhado, perdido ou roubado | dado no navegador e sessão aberta | T2, T12; P6, P9; M1 | Sair e apagar limpam o navegador (`web/screens/conta/comum.tsx` `limparNavegador`); **sem rede o Sair limpa o aparelho, mas a sessão não é encerrada no servidor** (`sair`); sessões encerráveis em Conta | Sair sem internet: **#626**. Sessão vencida ou conta apagada por outro aparelho não limpa este (**sem issue**) |
| Perda de todos os meios de entrar | pessoa sem os dados | T2 | Códigos de recuperação; o dono gera novo link (`worker/auth-conta.ts`, `people/:id/reset`) | Prova de identidade é manual (**#623**) |
| Foto ou vídeo de terceiro | imagem de quem não consentiu | T6; P2 | Só confere o tipo e o tamanho do arquivo; não reconhece pessoas | Depende de denúncia; retirada é manual |
| Dado de terceiro em texto ou exame | dado alheio guardado | T6; P2 | Filtro de identificadores (`core/pii.ts`); falha às vezes | Filtro não garante |
| Uso indevido ou risco | dano a outros ou ao app | T6, T10 | Limites e cotas; o reset derruba sessões e conexões, **mas as passkeys continuam** até o novo link ser usado | **Não há função de suspender conta** (**sem issue**): bloqueia publicar (seção 6) |
| Suspensão por engano | pessoa fica sem os dados | T10 | Não se aplica (não há suspensão) | Acesso aos dados de conta travada depende de **#617, #619, #620, #621** |
| Convidado que nunca criou conta | nome e e-mail guardados sem ele saber | P2, P3, P6 | Limpeza 30 dias depois de vencer (`worker/auth-conta.ts`) | Sem aviso no convite (**sem issue**) |
| Conta criada antes da v2 | dado de saúde guardado com aceite antigo, junto dos Termos | T14; P3, P13 | Com os itens novos em vigor, a escrita trava até aceitar; ler, exportar e apagar seguem (`core/consentimento.ts` `itensPendentes`). Hoje estão desligados | Ligar os itens ao publicar (seção 6) |
| Retirar só um consentimento (saúde, IA, medição) | revogar mais difícil que aceitar | P5, P7; M3 | O servidor revoga o que é revogável (`core/consentimento.ts`); não há tela | Meus consentimentos: **#378** |
| Projeto muda de responsável (empresa, venda) | dado de saúde passa a outro controlador | T1 | Nada | Só com aviso e novo aceite |
| Crise emocional escrita em nota, humor ou Chat | pessoa achar que alguém lê e socorre | S4 | Nada acompanha o que é escrito em tempo real | Só aviso (CVV 188, conferido em gov.br em 2026-12-22) |
| Dado de conta copiado para o ambiente de testes | uso fora da finalidade | registro das operações | Espelho só com a marca da conta e token (`worker/espelho-semanal.ts`); a administração pode marcar outra conta de treino | Recomendação pendente: só a conta do dono; se abrir a convidado, aceite próprio |

## 3. Dados, disponibilidade e segurança

| Caso | Risco | Cláusula | O app faz hoje (arquivo) | Lacuna |
|---|---|---|---|---|
| Perda de dado | histórico de treino, comida ou mídia some | T5, T12 | Fila sem sinal no `localStorage` (`web/lib/api/index.ts`); Sair limpa tudo; export sem arquivos de mídia (`worker/db.ts` `exportAccount`); R2 sem cópia de segurança | Aviso antes de Sair com fila pendente seria sugestão (**sem issue**) |
| App fora do ar | treino sem acesso; pedido sem resposta | T5, T11 | Plano gratuito, com cota e trava (`worker/limites.ts`); cópia do app no aparelho (`apps/web/public/sw.js`, sem `/api`) | Sem SLA; o canal de e-mail precisa funcionar fora do app |
| Vazamento | dano de privacidade | P9, P10; T5 | Isolamento por `user_id`, passkey, CSP (`apps/web/public/_headers`). Plano em `plano-de-incidente.md` | Não há envio de e-mail pelo app: aviso é manual, por uma pessoa só |
| Dado no aparelho (inclui `ciclo:pp-rascunho` e `ciclo:v1:rascunhos`) | saúde exposta no navegador | M1; P2, P6 | Guarda treino, fila e rascunhos (`web/lib/store/index.ts`, `saveLocal` e `rascunhoPP`; `web/lib/store/rascunhos.ts`, ligado à conta, 48 h; inclui a mensagem do Chat não enviada e a nota de dor, nunca o texto do formulário de exame) | Sem cifra no aparelho |
| Controlador vê o banco | confiança e sigilo | P1 | Acesso técnico pela conta Cloudflare; não há cifra por pessoa (só das chaves de IA) | Nenhum texto elimina o acesso |
| Ordem legal ou pedido de autoridade | entrega de dado | P3, P4, P6 | Sem função própria; seria manual | Procedimento no runbook (**#623**) |
| Terceiro interessado (família, empregador, seguradora) | entrega sem base | P4, P7 | Nenhuma integração nem acesso de terceiro | Pedido é recusado à mão |

## 4. IA, custos e terceiros

| Caso | Risco | Cláusula | O app faz hoje (arquivo) | Lacuna |
|---|---|---|---|---|
| IA conectada (assistente) | lê e altera dados; dado sai do país | T7; P4, P5 | OAuth mostra os escopos antes do Face ID (`worker/oauth.ts`); revogar em Conta. Com `transferencia_ia` em vigor, `/mcp`, Chat, rotina e chave exigem o aceite (#625, `worker/terceiros.ts`) | Pôr `transferencia_ia` em vigor (publicação dos textos) |
| IA com chave do controlador | dado vai ao provedor sem a pessoa escolher | P4, P5; T7 | #625: porção (inclusive Workers AI) e pedidos de treino só com o aceite daquele operador (`transferencia_app_openai`, `_anthropic`, `_cloudflare`); em rascunho, o recurso fica desligado e o registro manual segue | Publicar o texto do item; países a confirmar |
| Chave própria e custos | cobrança inesperada; chave vazada | T7 | Chave cifrada, teto e estimativa (`worker/chaves.ts`) | Estimativa pode divergir da fatura |
| Chave grátis (Gemini, OpenRouter) | provedor usa dado de saúde | P4 | Avisa ao cadastrar (`core/chaves.ts` `avisoChaveGratis`) | Fora do controle do app |
| Open Food Facts, mapa e voz | texto, IP ou áudio a terceiro | P4, P5 | #625: servidor e tela só enviam com o aceite (`transferencia_off`, `transferencia_osm`, `transferencia_voz_navegador`, `transferencia_voz_cloudflare`); em rascunho, desligados | Nome do alimento sem filtro de identificador (`worker/porcao-ia.ts`); países a confirmar |

## 5. Fim da relação, representação e disputa

| Caso | Risco | Cláusula | O app faz hoje (arquivo) | Lacuna |
|---|---|---|---|---|
| Apagar a conta | apagar sem querer ou sobrar dado | T12; P7, P8 | Na main: **imediato e sem volta** (`worker/api.ts`, `worker/db.ts` `deleteAccount`). **#616** (pronta, fora da main): vira pedido com 7 dias, passkey dos últimos 60 s e as sessões caem; nada é executado até a #618 | Bloqueio na carência **#617**, execução **#618** (inclui tirar a ligação com a conta apagada do `admin_log.alvo`, que hoje fica), entrar de novo e código **#620**; por categoria e telas: **#619** |
| Exportar e corrigir | não conseguir exercer o direito | T12; P7 | Na main: exporta em JSON, sem arquivos de mídia, e edita na tela | Aceites com versão e hash, medição detalhada e histórico errado: **#622** (em correção). Fotos e vídeos seguem pelo canal, em até 15 dias |
| Pedido pelo canal | pessoa sem acesso | T10, T12; P7 | Só o e-mail na tela da Política | **#621** e **#623**; definir `CONTATO_EMAIL` |
| Encerramento do piloto | perda sem aviso | T11; P6 | Sem aviso automático e sem rotina de inatividade | Aviso e apagamento de conta parada são manuais |
| Morte ou incapacidade da pessoa | família sem caminho; dado parado | P7 | Nada automático | Análise caso a caso [advogado] |
| Morte ou incapacidade do controlador | app para sem aviso; dado fica na Cloudflare sem responsável | T11 | Nada | **Nenhum texto resolve**: falta quem assuma (decisão do dono) |
| Medição de uso | dado coletado sem saber | M2, M3, M5; P3 | Na main: servidor pronto (`worker/uso.ts`), o app não envia | Coletor, Meus consentimentos e Medição e cookies: **#378** (em revisão). Com ela, a IA conectada é medida pela conexão real (conector ou chave ativa); `semana_gerada` (origem da semana) e `primeiros_passos` **ainda não** são emitidos: **#483**, antes de publicar |
| Disputa | foro, prova e cláusula abusiva | T5, T13, T15 | Aceite dos Termos selado com hash (`core/consentimento.ts`); demais textos sem `publicadoEm` | Publicar; base da MP 2.200-2/2001 [advogado] |

## 6. O que ainda impede publicar

1. Funções: **#378**, **#483** (sem os passos de dores e de corpo no nível agregado: a issue ainda os lista), **#565**, **#616** a **#622**, **#626**, **#633** (textos gerados nas telas legais e frase aceita por versão). A contagem dos Primeiros passos e a origem da semana **ainda não são emitidas** pelo app (#483): os textos já as descrevem.
2. **#625** (no código): nenhum envio a provedor de IA (inclusive Workers AI), Open Food Facts, mapa ou voz sem o aceite daquele operador. Falta revisar o texto dos itens novos (IA do app e ditado, um por operador) e criar a tela de pedido do Open Food Facts e da porção pela IA.
3. Pôr em vigor, em telas e caixas próprias: `aviso_saude`, `saude_dados` e `transferencia_internacional`; `medicao_detalhada` como opcional. Enquanto a saúde for aceita junto dos Termos, **não publicar**.
4. Procedimento de suspensão por abuso (os Termos, item 10, prometem) e de aviso de conta parada (**sem issue**). No runbook (**#623**): na revisão de idade, decidir em até 7 dias da abertura e só apagar depois deles, sem cópia pendente. Nos outros casos de acesso encerrado, a pessoa tem 7 dias para pedir cópia, e a cópia pedida precisa ser **entregue antes de abrir a eliminação** (o executor automático não sabe disso).
5. Medição padrão (checklist itens 1 e 2): "iniciar" e "concluir treino" ficam ligados ao código do dia por legítimo interesse, e o art. 11 não prevê essa base para dado de saúde; docs/15 §6.5 pedia aceite. Passar para a detalhada ou contar sem código, e **fazer a avaliação de legítimo interesse (LIA)** antes de publicar.
6. Manual do dono: `CONTATO_EMAIL`, plano do D1, runbook (**#623**) e as decisões abaixo.
7. **Executor da eliminação ligado em produção** (**#618**, **#623**): sem ele, os prazos de eliminação da Política não se cumprem. O runbook cobre pedido que falhou (tentar de novo e avisar do atraso) e restauração do banco (refazer as exclusões registradas e avisar todas as pessoas sobre pedidos recentes).

### Decisão do dono antes de publicar

Os textos valem sem o número; o valor entra neles quando decidido.

| Assunto | Recomendação |
|---|---|
| Prazo máximo para concluir a revisão de idade quando a decisão atrasar (T10, P12) | os textos já dizem decisão em 7 dias; recomendação: concluir em no máximo 15 |
| Guarda dos registros de funcionamento, N dias (P6) | conferir o prazo do plano da Cloudflare e escrever esse número; não ligar exportação de log |
| Provedor de IA com chave do controlador em produção (P4) | dizer o nome e o caminho; se nenhum, escrever que o app não usa |
| Países do Open Food Facts, OpenStreetMap e voz (P5) | confirmar na política de cada um antes de publicar |
| Espelho no ambiente de testes | só a conta do próprio dono |
| 48 h mínimas para desfazer pedido pelo canal (P7, provisório) | manter |
| Quem assume se o dono ficar impedido (T11) | nomear alguém no runbook |
| Questionário de aptidão (PAR-Q, docs/15 §6.2) | decidir se entra no app |

## Histórico
- 2026-12-22: primeira versão (#624).
