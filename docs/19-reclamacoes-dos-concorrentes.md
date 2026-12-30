# Do que reclamam nos apps concorrentes, e como está o Ciclo (dez/2026)

> Pesquisa de 27/12/2026. O código conferido é o da `main` em `72ef960`. Nenhuma avaliação foi copiada: aqui só há contagem e tema.

## 1. Como foi feito
- **Fonte:** feed público de avaliações da App Store (`itunes.apple.com/<país>/rss/customerreviews`), lojas do Brasil e dos EUA. São 8.125 avaliações de 16 apps, das quais 2.613 têm 1 ou 2 estrelas.
- **Recorte:** as **1.581** de 1 e 2 estrelas entre 01/07/2025 e 25/12/2026. Tirando 32 sem motivo claro, sobram **1.549**, a base das porcentagens.
- **Classificação:** lista fechada de temas, até 3 por avaliação, lida por 4 classificadores de IA. Em 40 avaliações repetidas entre eles, o tema principal coincidiu em 85% dos pares.
- **Segunda evidência:** dois estudos acadêmicos apontam na mesma direção. [JMIR 2021](https://doi.org/10.2196/25160) (72.084 avaliações, 15 apps de dieta): nota baixa vem de cobrança, falha técnica e adicionar alimento. [Empirical Software Engineering 2022](https://doi.org/10.1007/s10664-022-10222-6) (mais de 5 milhões, 278 apps): apps de atividade física têm as piores notas, e metade de quem reclama de conta e login dá 1 estrela.

**Limites**
- O feed entrega no máximo 500 avaliações recentes por app e país. Quem recebe muita avaliação aparece com poucos meses, então **a contagem compara temas, não apps**.
- Não inclui Google Play, Reclame Aqui nem Trustpilot (os dois últimos bloqueiam acesso automático).
- Uma avaliação pode ter mais de um tema: as porcentagens somam mais de 100%.

## 2. Tabela
"Onde mais aparece" traz a contagem por app; os links estão na seção 5.

| Tema | Frequência | Onde mais aparece | Situação no Ciclo | Ação |
|---|---|---|---|---|
| Pago, "diz que é grátis" | 310 (20,0%) | Cal AI 85, MyFitnessPal 53, Fitbod 44 | Não cobra no piloto | Descarte (§4) |
| Trava, fecha, não abre | 306 (19,8%) | MFIT Personal 67, MyFitnessPal 53, YAZIO 35 | Tem tela de erro com saída e relato anônimo (#744). Não medido em aparelho real | Nenhuma: sem defeito achado |
| Atualização piorou o app | 216 (13,9%) | MyFitnessPal 80, YAZIO 35, Strong 21 | **Tinha:** versão nova recarregava em cima do texto digitado | PR #761 |
| Cobrança indevida, cancelar é difícil | 211 (13,6%) | Cal AI 43, Befit 41, Fitbod 32 | Não cobra | Descarte (§4) |
| Caloria ou porção errada | 131 (8,5%) | Cal AI 57, MacroFactor 33, MyFitnessPal 18 | **Tinha:** "1,5 banana" contava 5; "1 colher de arroz", uma porção inteira | PR #759, issue #763 |
| Anúncio e insistência | 129 (8,3%) | MyFitnessPal 55, YAZIO 43, Cal AI 9 | Resolvido: sem anúncio; o único aviso é o do descanso | Frase 1 |
| Suporte não responde | 118 (7,6%) | Cal AI 26, Gym WP 19, MyFitnessPal 17 | **Tem:** não há onde pedir ajuda no app | Issue #764 |
| Perdeu treino ou registro | 109 (7,0%) | Gym WP 28, MFIT Personal 24, Strong 14 | Séries resolvidas (#740). **Tem:** comida apagada sem internet volta | Frase 2, issue #762 |
| Relógio e sincronização | 104 (6,7%) | Strong 47, Gym WP 14, MyFitnessPal 11 | **Não tem** importação. O caminho já foi pesquisado (#389) | Issue #766 |
| Questionário longo antes de usar | 97 (6,3%) | Cal AI 37, YAZIO 26, MacroFactor 13 | Em parte: 11 ou 12 telas, mas dá para pular e volta de onde parou | Frase 3 |
| Registrar comida dá trabalho | 83 (5,4%) | MyFitnessPal 33, YAZIO 13, Lifesum 12 | Repetir é rápido. **Tinha:** refeição salva perdia o valor corrigido | Frase 4, PR #760 |
| Não consegue entrar | 82 (5,3%) | MyFitnessPal 22, Cal AI 11, Gym WP 10 | Resolvido no dia a dia. **Tem:** quem perde aparelho e códigos fica sem saída na tela | Frase 5, issue #764 |
| Treino não deixa editar | 48 (3,1%) | Strong 12, MFIT Personal 11, Fitbod 10 | Em parte: troca, tira e corrige; não acrescenta nem reordena | Issue #765 |
| Treino gerado ruim ou repetido | 46 (3,0%) | Fitbod 29, Gym WP 13 | Resolvido: respeita aparelho, tempo e dor, e varia | Frase 6 |
| Alimento não encontrado | 42 (2,7%) | MacroFactor 15, MyFitnessPal 11, Cal AI 7 | **Tem.** Código de barras já está no PR #738 | Issue #763 |
| IA empurrada | 39 (2,5%) | MyFitnessPal 19, Lifesum 9, Fitbod 5 | Resolvido: funciona sem IA. A aba Chat continua visível | Frase 7 |
| Privacidade | 32 (2,1%) | MyFitnessPal 9, Cal AI 8, MFIT Personal 4 | Exportar e apagar já são na tela. O aceite de saúde ainda vai junto com os Termos | Frase 8 |
| Descanso, cronômetro, música | 29 (1,9%) | MFIT Personal 13, Strong 6, Befit 5 | Resolvido no código: conta pelo relógio; o clipe não tem som | Frase 9 |
| Idioma e unidade | 16 (1,0%) | FatSecret 4, MyFitnessPal 4, MacroFactor 2 | Resolvido com o PR #759 | Frase 10 |
| Sem internet | 13 (0,8%) | MFIT Personal 10 | Em parte: o treino aberto continua. **Tem:** abrir num dia novo sem sinal | Issue #762 |
| Explicação do exercício | 12 (0,8%) | Befit 3, MFIT Personal 2, Fitbod 2 | Resolvido: 153 de 153 exercícios com texto | Frase 11 |
| Outros motivos | 80 (5,2%) | MacroFactor 20, MFIT Personal 13 | Casos soltos, sem tema dominante | Nenhuma |

## 3. Frases para divulgação futura
O piloto é fechado: nada disto é para publicar agora. A coluna da direita diz o que conferir antes.

| # | Frase | Antes de usar |
|---|---|---|
| 1 | Sem anúncio e sem insistência. O único aviso que o app manda é o do fim do descanso. | Reconferir se entrar outro aviso |
| 2 | Marcou a série, ficou salva no celular. Se o app fechar no meio, o treino volta de onde parou. | — |
| 3 | Perguntas curtas, dá para pular, e nenhuma cobrança esperando no final. | Só enquanto não houver cobrança |
| 4 | Comeu igual a ontem? Dois toques e está registrado. | — |
| 5 | Entre com o rosto. Sem senha para esquecer nem código por e-mail que não chega. | — |
| 6 | Treino que respeita os aparelhos que você tem, o tempo de hoje e onde está doendo. | Não soar como tratamento de dor |
| 7 | IA só se você quiser. Sem ela, o app monta seu treino do mesmo jeito. | — |
| 8 | Quer sair? Baixe seus dados e apague a conta na própria tela, sem pedir para ninguém. | Reconferir depois do PR #634 |
| 9 | O descanso continua contando com a tela bloqueada, e o vídeo do exercício não para a sua música. | Testar num iPhone com música tocando |
| 10 | Feito em português: quilo, colher, concha e "1,5" contam certo. | Depois do merge do PR #759 |
| 11 | Todo exercício do catálogo explicado em português, sem precisar adivinhar. | — |

## 4. Descartes
- **Preço, "tudo pago":** é sobre o preço do concorrente, e o Ciclo não cobra no piloto.
- **Cobrança indevida e cancelamento:** idem. Se um dia houver cobrança, este é o 4º maior motivo de nota baixa: cancelar precisa ser tão fácil quanto assinar (#579).

## 5. Fontes
Avaliações na App Store: [Hevy](https://apps.apple.com/br/app/id1458862350?see-all=reviews), [Strong](https://apps.apple.com/br/app/id464254577?see-all=reviews), [Fitbod](https://apps.apple.com/br/app/id1041517543?see-all=reviews), [Befit](https://apps.apple.com/br/app/id6504535443?see-all=reviews), [Gym WP](https://apps.apple.com/br/app/id1524374229?see-all=reviews), [MFIT Personal](https://apps.apple.com/br/app/id1283273690?see-all=reviews), [FitKeeper](https://apps.apple.com/br/app/id1209637489?see-all=reviews), [Muscle Booster](https://apps.apple.com/br/app/id1446447749?see-all=reviews), [MyFitnessPal](https://apps.apple.com/br/app/id341232718?see-all=reviews), [YAZIO](https://apps.apple.com/br/app/id946099227?see-all=reviews), [FatSecret](https://apps.apple.com/br/app/id347184248?see-all=reviews), [Lifesum](https://apps.apple.com/br/app/id286906691?see-all=reviews), [Tecnonutri](https://apps.apple.com/br/app/id574794938?see-all=reviews), [Cal AI](https://apps.apple.com/br/app/id6480417616?see-all=reviews), [MacroFactor](https://apps.apple.com/br/app/id1553503471?see-all=reviews), [Dieta.ai](https://apps.apple.com/br/app/id6754710163?see-all=reviews).

Também dos EUA (`/us/`): Hevy, Strong, Fitbod, MyFitnessPal, Cal AI e MacroFactor.
