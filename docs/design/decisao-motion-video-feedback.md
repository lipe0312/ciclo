# Motion do vídeo: segurar, progresso, esqueleto, busca, ímã e coração (#517, #518, #520)

Fonte: o reel "10 animações que a IA só faz se você pedir", citado nas issues. Este documento cobre os passos 2, 3, 5, 6, 8 e 10. Os passos 1, 4, 7 e 9 ficam com as issues #516 e #519.

Regras que valem para tudo aqui:
- O app é só de toque. Nada depende de passar o mouse.
- Alvo de toque com 44 px ou mais.
- Só `transform`, `opacity` e `clip-path` animam.
- Molas de `packages/core/src/molas.ts` (`--mola-*`).
- No nível Econômico: curto e sem quique.
- Com `prefers-reduced-motion`: troca seca.
- A tela só chama a peça; a regra pura mora no core e tem teste.

Não reabra estas decisões sem um fato novo: uma tela nova, um pedido do dono ou um dado de uso.

## Resumo

| Passo | Decisão | Peça |
|---|---|---|
| 2 · Segurar para confirmar | **Adaptado**: atalho por cima dos 2 toques do perigo (#432) | `Botao segurar`, `BotaoPerigo` |
| 3 · Botão ímã | **Não aplicável** | nenhuma (o puxão elástico já existe) |
| 5 · Carregar e revelar | **Aplicado** | `Esqueleto forma`, `ComEsqueleto`, `Revela` |
| 6 · Botão que vira progresso | **Adaptado**: só com fração real; sem total, continua o pulso | `Botao progresso`, `useProgresso`, `EncheBotao` |
| 8 · Busca que abre | **Não aplicável agora** | nenhuma |
| 10 · Coração líquido | **Adaptado**: não há coração; o líquido já é o tubo de água | `Agua` (`lib/grafico`), agora com mola ao registrar |

## Passo 2 · Segurar para confirmar: adaptado

**Por quê.** O perigo já tem os 2 toques (#432), e eles funcionam com teclado, leitor de tela e dificuldade motora. Trocar os 2 toques pelo segurar tiraria essa saída. O segurar entrou como **atalho**:
- Segurou 800 ms: confirma.
- Soltou antes: o preenchimento volta e nada acontece.
- Toque curto (menos de 250 ms), Enter, Espaço ou leitor de tela: segue no `onClick`, que é a alternativa acessível (os 2 toques).
- Rolar a tela (`pointercancel`) ou o dedo sair do botão cancela.
- O menu do toque longo não abre.

Os 800 ms são tempo de segurança, como a janela de 3 s dos 2 toques, e não duração de animação. Por isso o Econômico mantém o tempo. O preenchimento é linear, preso ao dedo, sem quique. Ao soltar, ele recolhe com `--t-sai` e `--ease-in`.

Com reduzir movimento o gesto desliga: sem o preenchimento, não há como ver quanto falta. Fica só o toque, que é a troca seca.

**Conferência.**
- Onde já existe confirmação: o `BotaoPerigo` (`screens/conta/dois-toques.tsx`), usado em:
  - Conta: segurança (sair de todos, apagar passkey, desconectar Google, códigos novos), pessoas (resetar acesso), chaves (apagar) e dados (apagar a conta);
  - Comida: apagar bebida;
  - Perfil: remover treino.
- Onde o segurar protege: em todos esses, porque são irreversíveis e não têm "Desfazer". Recebem o atalho pelo próprio `BotaoPerigo`, sem mudar a tela. O `direto` (códigos sem nenhum restante) não segura.
- Onde só atrapalha: onde já existe "Desfazer" (`comDesfazer`, `decisao-comida.md` §2.6), como apagar refeição salva e o toast da Comida, e em toda ação comum. Esses continuam com toque simples.
- Onde falta, para o dono decidir:
  - "Apagar a conversa" no Chat (`screens/claude/index.tsx`) apaga com um toque, sem Desfazer. Candidato ao `BotaoPerigo`.
  - Os 2 toques feitos à mão em `diario/exames.tsx` (apagar exame), `treino/personalizado.tsx`, `comida/cartao-refeicao.tsx` e `conta/espelho*.tsx` podem migrar para o `BotaoPerigo` e ganhar o atalho junto.

**API.**
```tsx
<Botao v="perigo" segurar={apagar} onClick={armarDoisToques}>Apagar</Botao>   // segurar confirma; o toque é a alternativa
<BotaoPerigo rotulo="Apagar" armado="Toque de novo para apagar" onConfirmar={apagar} />  // já vem com o segurar
```
Os arquivos:
- regra: `packages/core/src/botao-motion.ts` (`SEGURAR`, `soltouSegurar`, `podeSegurar`);
- gesto: `apps/web/src/lib/ui/segurar.ts` (`criaSegurar`);
- desenho: `apps/web/src/lib/ui/botao-motion.css` (`.botao.segura`).

## Passo 3 · Botão ímã: não aplicável

**Por quê.**
- O ímã depende do mouse chegando perto. O Ciclo é só de toque (D-02, padrões aprovados), e no celular não existe "chegar perto".
- No computador, um alvo que anda contraria a dica 7 (Fitts): o alvo tem de ficar onde está.
- O equivalente de toque já existe. É o puxão elástico, em que o botão segue o dedo até 10 px e volta como gel: `borracha`, `esticaDoPuxao` e a mola `gel` em `molas.ts`, aplicados em `.botao`, `.chip`, `.botao-icone` e `.met` por `lib/onda/onda.css`.

**Onde.** Em nenhum lugar novo. **API.** Nenhuma.

## Passo 5 · Carregar e revelar: aplicado

**Por quê.** O `Esqueleto` (#452) só tinha uma forma, título e cartões de 96 px. Listas carregavam com um "Carregando…" em texto, e o conteúdo chegava num salto.

Agora o esqueleto tem a forma do que vem, e o conteúdo entra por máscara de cima para baixo. É a dica 5, com os mesmos tokens:
- `--dur-mascara`: 380 ms; 320 ms no Econômico; 0 com reduzir movimento;
- `--curva-mascara`.

O brilho continua o de antes: 3 passadas e depois para; estático com reduzir movimento.

A animação só corre quando a tela passou pelo esqueleto. Dado que já estava na memória aparece direto. A máscara não fica presa depois de acabar (`backwards`), então foco e sombra não são cortados.

**Conferência.**
- Onde já existe: Hoje (esqueleto próprio da tela), Evolução, Treino resumo, Chat (entrada), Semana, Diário, metas da Comida e `telaLenta`.
- Onde faltava e foi aplicado:
  - Treino › Histórico (`treino/historico.tsx`): lista;
  - Treino › cargas do exercício (`treino/carga-exercicio.tsx`): lista, também ao trocar o filtro de academia;
  - Chat › Mais opções › Conversas (`claude/index.tsx`): lista.
- Onde ainda há "Carregando…" em texto, de propósito: telas de conta (perfil, segurança, chaves), Sua IA e Avançado. São telas raras, de uma linha, e ficam para a varredura #455. O "Carregar mais" mantém o texto no próprio botão.

**API.**
```tsx
<Esqueleto forma="lista" linhas={4} />       // padrao | lista | cartao | detalhe
<ComEsqueleto pronto={!busy} forma="lista" linhas={4}>{() => <ul>…</ul>}</ComEsqueleto>
<Revela>{conteúdo}</Revela>                   // só a máscara, para quem já controla o esqueleto
```
Os arquivos: `apps/web/src/lib/aviso/esqueleto.tsx` e `aviso.css` (`.esq-lista`, `.esq-detalhe`, `.esq-revela`). Não usa JavaScript de animação: o esqueleto está no JS inicial.

## Passo 6 · Botão que vira progresso: adaptado

**Por quê.**
- Progresso honesto: o botão só enche com uma fração real (`fracaoHonesta(feito, total)`). Sem total conhecido, o valor é `null`, e a espera continua com o pulso de `carregando`. Nunca aparece uma porcentagem inventada.
- O preenchimento fica atrás do rótulo e anima com `scaleX`, `--dur-entra` e `--ease-out`, sem quique. Progresso não passa do ponto.
- O "Pronto" com check que se desenha (`clip-path`) aparece por cima do rótulo. O rótulo fica escondido com `visibility`, então a largura não muda. Depois de 1,2 s o botão volta a ser botão.
- Com reduzir movimento, o preenchimento salta de passo em passo e o "Pronto" aparece seco.

**Conferência: onde há espera real no app.**
- Ler o PDF do exame tem **progresso real**: páginas lidas de páginas a ler. **Aplicado** no "Escolher PDF" (`diario/exames.tsx`, `diario/pdf.ts` com `onPagina`).
- Comprimir o vídeo do aparelho também tem progresso real (`lib/video`), mas a mídia do aparelho está desligada (`MIDIA_APARELHO_ATIVA = false`). Aplicar quando ela voltar.
- Gravar com espera curta e sem total:
  - "Registrar 250 ml" de água (Hoje › métrica). **Aplicado** só o "Pronto", porque a folha fica aberta e o toque se repete.
  - Salvar, gerar a semana e o Chat são indeterminados: continuam com `carregando` e com o toast ou pulso de sempre (dica 1).

**API.**
```tsx
const p = useProgresso();                      // p.de(feito, total) · p.pronto() · p.zera() · p.valor
<Botao progresso={p.valor}>Escolher PDF</Botao> // fração 0–1, "pronto" ou null
// <label> de arquivo (classeBotao): cls "com-enche", rótulo em <span class="botao-rot"> e <EncheBotao p={p.valor} />
```
Os arquivos:
- regra: `packages/core/src/botao-motion.ts` (`fracaoHonesta`, `PROGRESSO.prontoMs`);
- peça: `apps/web/src/lib/ui/botao.tsx` e `progresso.ts`;
- desenho: `botao-motion.css`.

## Passo 8 · Busca que abre (a lupa vira o campo): não aplicável agora

**Por quê.** As buscas que o app tem são a tarefa principal da tela delas e já nascem abertas:
- a biblioteca de exercícios (`treino/biblioteca.tsx`);
- a busca da dor (`corpo/marcar.tsx`), com o "limpar" já em crossfade (dica 3);
- o endereço da academia (`academias/mapa.tsx`).

Esconder qualquer uma atrás de uma lupa custaria um toque a mais antes do teclado (Fitts e Hick) sem ganhar espaço que falte em 390 px. A Comida não tem busca: registra por texto livre.

**Quando reabrir.** Se aparecer uma busca **secundária** num cabeçalho, isto é, numa lista longa onde buscar não é a tarefa principal. Aí a peça cresce do botão, o foco vai para o campo e fechar devolve o foco à lupa sem perder a lista. Seria feita com `cresceDe` e `voltaPara` (dica 2) e com `IconeTroca` (lupa ↔ ×). **API.** Nenhuma por enquanto.

## Passo 10 · Coração líquido: adaptado (sem coração)

**Por quê.**
- O produto não tem favorito, e inventar um coração seria enfeite sem função.
- O "líquido" já existe onde faz sentido: o tubo de Água (`Agua` em `lib/grafico/medidor.tsx`), com a ondinha na borda no Alto. Os anéis e barras enchem com `--mola-grafico`, que passa uns 4,6% do ponto e assenta: é o "enche, balança e para".

**O que faltava e foi aplicado.** Ao tocar em "Registrar 250 ml", o nível saltava. Agora ele sobe com a mesma mola (`.met-nivel{transition:translate var(--t-grafico) var(--mola-grafico)}`). No Econômico a curva é curta e sem quique; com reduzir movimento, seco. Só `translate` anima.

**Onde.** Hoje › métrica Água, no box e no detalhe. **API.** Nenhuma nova: `<Agua pct rotulo grande />`.

## Pendente

- Conferência visual em 390 e 1280, antes e depois, das telas afetadas: o preenchimento do segurar, o "Escolher PDF" enchendo, o "Pronto" da água, o nível de água subindo e as listas com o esqueleto.

## Testes

- `packages/core/test/botao-motion-517.test.ts`: tempos, soltar cedo, no meio e no fim, reduzir movimento e fração honesta.
- `apps/web/test/motion-517.test.ts`, que confere:
  - o gesto: confirma, volta, toque curto, cancelar e reduzir movimento;
  - o `Botao` e o `BotaoPerigo` com segurar e travado;
  - o progresso e o "Pronto";
  - as formas do esqueleto e o `ComEsqueleto`;
  - o CSS: tempo igual ao do core, só `transform`, `opacity` e `clip-path`, e reduzir movimento seco.
