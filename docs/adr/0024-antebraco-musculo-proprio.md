# ADR-0024 · Antebraço é um músculo próprio, com volume-base 0

**Status:** proposto (issue #692) · **Data:** 2026-12-24

## Contexto
Rosca de punho e caminhada do fazendeiro contavam no bíceps: quem as registrava perdia série de bíceps no resto da semana. O app assume que todo músculo registrado também é planejado, tem meta e pode ser escolhido como foco.

## Decisão
1. **`antebraco` entra em `MuscleId` com `base: 0`.** A série é gravada em `set_log.muscle` como a de qualquer músculo.
2. **Duas listas, e cada lugar escolhe uma.** `MUSCLE_IDS` é o que se registra e se mostra. `MUSCULOS_DO_PLANO` (base maior que 0) é o que o app monta, põe em meta, oferece como foco ou prioridade e conta em "2× na semana". Listas de volume usam `musculosComVolume`: os do plano e, dos outros, só os que têm série.
3. **A regra é o volume-base, nunca o nome.** O código pergunta `doPlano(m)`; não compara com `"antebraco"`.
4. **Dia só com músculo fora do plano** (`soForaDoPlano`) é dia treinado, mas não vale como o treino planejado. Na folga, nada muda no resto da semana: a folga segue folga e aparece como feita. Num dia de treino, o que ficou por fazer volta para o resto da semana, igual a uma falta.
5. **A prioridade fina "Antebraço" continua no bíceps** (martelo e rosca inversa), como já estava salva. Nenhum dado é migrado, e série antiga gravada como bíceps continua bíceps.

## Alternativa descartada
Manter só os músculos de antes e gravar um valor especial em `set_log.muscle`, fora de `MuscleId`. Tentada na #677: pediu 13 exceções espalhadas e ainda vazou em telas e no MCP, porque cada leitura precisava lembrar do caso.

## Consequências
- Lista nova que percorre músculos precisa escolher entre as duas. Na dúvida, `MUSCULOS_DO_PLANO`: não cria meta nem opção por acidente.
- Num dia de treino, a semana só se reorganiza depois que a sessão de hoje termina (ou passa de 2 h aberta): punho antes do treino não remonta nada nem troca o treino do dia. Se o treino vier depois, em outra sessão, a semana é refeita contando com ele: o bíceps volta ao de quem treinou, mas os exercícios dos dias seguintes podem mudar, como em qualquer semana refeita. Descartar a sessão de punho devolve a semana de antes.
- A duração média dos treinos ignora a sessão que só tem músculo fora do plano, mesmo no dia de um treino.
- Ao terminar um treino com série de antebraço, o app pergunta o pump só do que teve série. Sem antebraço, pergunta o de todos os músculos do treino, como antes.
- Exercício criado pela pessoa ainda não pode ser de antebraço: o `CHECK` da migration 0020 não aceita o valor.
- Planejar antebraço no futuro é dar a ele um volume-base e exercícios sem `planOff`, com novo ADR.
