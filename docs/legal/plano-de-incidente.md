# Plano de incidente de segurança

> **Documento interno, rascunho v1.** Não é parecer de advogado. Cumpre o que a Res. CD/ANPD 15/2024 e a LGPD (art. 48) pedem de um agente pequeno: saber o que fazer, em quanto tempo, quem avisa quem, e **guardar o registro**. **Sem dado de ninguém** neste arquivo. Para o caso de segredo vazado, o passo a passo técnico é o [runbook](../runbook-segredo-vazou.md); este plano vem **antes** (decidir se é incidente) e **depois** (avisar e registrar).

## 1. Papéis (pessoa física, piloto pequeno)
| Papel | Quem | Faz |
|---|---|---|
| Controlador e responsável pelo incidente | o dono do projeto | decide, troca segredos, avisa ANPD e titulares, mantém o registro |
| Canal do titular | endereço de `CONTATO_EMAIL` (configuração, nunca fixo aqui) | recebe aviso de quem desconfiar de problema |
| Operadores | Cloudflare, Google, provedores de IA | avisam o controlador se o incidente for do lado deles (conferir os termos de cada um em [operadores.md](operadores.md)) |
| Apoio | o agente Claude Code | ajuda a investigar e a redigir; **não** envia nada à ANPD nem a titulares |

Não há encarregado nomeado (regime de pequeno porte, [registro](registro-das-operacoes.md) seção 1).

## 2. O que é incidente
Qualquer evento que **exponha, perca, altere ou deixe acessível sem autorização** dado pessoal: segredo vazado junto de acesso ao D1, conta de uma pessoa vista por outra, backup ou espelho com identidade, token roubado, código publicado com dado real, operador avisando de violação. Dúvida = trate como incidente e **registre**.

## 3. Relógio: meta de 3 dias úteis
- **O prazo conta do conhecimento** de que o incidente afetou dado pessoal e pode causar **risco ou dano relevante** (Res. CD/ANPD 15/2024; checklist item 11).
- **Meta do projeto: comunicar a ANPD e os titulares atingidos em até 3 dias úteis.**
- Se ainda não dá para dizer o alcance, comunique o que se sabe e complemente depois (a resolução admite complementar depois; conferir o prazo no texto vigente).
- Dia 0 é o dia em que o dono soube. Anote **data e hora** de quando soube, não de quando aconteceu.

## 4. Passo a passo
1. **Conter (horas):** troque primeiro, investigue depois. Segredos: [runbook](../runbook-segredo-vazou.md). Conta atacada: "Sair de todos" e revogar tokens. Código ou arquivo com dado: remover e tratar como vazado.
2. **Registrar (no mesmo dia):** abrir a linha no registro de incidentes (seção 6), com hora em que soube.
3. **Avaliar:** que dado, de quantas pessoas, por quanto tempo, quem pôde ver? É dado de saúde? (se sim, o risco tende a ser relevante). Houve acesso real ou só exposição teórica? Cloudflare Audit Logs e o log do Worker ajudam; **nenhum dado de pessoa** vai para o registro, só contagem.
4. **Decidir:** sem acesso a dado e sem risco = só registrar. Com risco ou dano relevante, ou sem como descartar = comunicar (passos 5 e 6).
5. **Comunicar a ANPD** pelo formulário que ela publica para comunicação de incidente (conferir o endereço vigente no site da ANPD na hora; não fixo aqui). Conteúdo mínimo: natureza e categorias de dado, número de pessoas, medidas técnicas, riscos, o que foi feito, motivo de eventual atraso, contato do controlador.
6. **Comunicar os titulares atingidos:** por e-mail do cadastro (é a única forma, não há outro provedor), usando o modelo da seção 5, em linguagem simples.
7. **Corrigir e aprender:** causa, correção, teste que teria pegado; atualizar [RIPD](ripd.md) se o risco mudou.
8. **Fechar o registro** com o que foi feito e quando.

## 5. Modelo de mensagem ao titular (editar, sem dado de ninguém)
> **Assunto:** Aviso de segurança do Myko Health
>
> Olá. Em [data], descobrimos que [o que aconteceu, em uma frase simples]. Isso pode ter afetado [tipos de dado: por exemplo, seu cadastro e registros de treino]. [Não afetou / afetou] [senhas: o app não usa senha; passkeys não foram expostas].
>
> **O que já fizemos:** [medidas]. **O que você pode fazer:** [por exemplo, sair de todos os aparelhos em Conta > Aparelhos, revogar a conexão com o Claude, trocar a chave de IA no provedor]. **Riscos possíveis:** [descrever com honestidade].
>
> Você pode baixar ou apagar seus dados no app. Para falar com a gente: {{CONTATO}}. Você também pode reclamar à ANPD.

## 6. Registro de incidentes (guardar por 5 anos)
**Todo** incidente entra, também o que **não** foi comunicado (Res. CD/ANPD 15/2024, art. 10). Fica **fora do git** (repositório público), em arquivo do dono, com cópia de segurança. Modelo de linha (campos, não dados):

| Campo | Conteúdo |
|---|---|
| Código | INC-AAAA-NN |
| Quando soube / quando ocorreu | data e hora / data e hora ou "desconhecido" |
| O que houve | uma ou duas frases, sem dado pessoal |
| Dados e nº de pessoas | categorias e contagem |
| Risco ou dano relevante? | sim / não / não dá para descartar, e por quê |
| Medidas de contenção e correção | o que e quando |
| ANPD comunicada | data e hora, ou motivo de não comunicar |
| Titulares comunicados | data, forma, quantos |
| Causa e lição | texto curto |
| Guardar até | data do incidente + 5 anos |

## 7. Ensaio
Antes de abrir o piloto: ler este plano em voz alta uma vez, achar o formulário da ANPD e conferir que o dono acessa o e-mail do canal e o painel da Cloudflare. A cada incidente real ou ensaio, ajustar o texto.

## Histórico
- 2026-12-12: primeira versão (#374).
