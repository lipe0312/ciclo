# Motion do vídeo: seleção (passos 1, 4, 7 e 9)

Issues #516 e #519, 17/12/2026. O dono trouxe passos de motion de um vídeo e pediu que se avaliasse a viabilidade e o encaixe no padrão
do Ciclo, aplicando só o que ficar melhor como peça reutilizável.

As regras não mudam:
- molas de `packages/core/src/molas.ts` (`--mola-*`);
- navegação e escolha sem quique (M10);
- Econômico com no máximo 320 ms e sem quique;
- `prefers-reduced-motion` com troca seca;
- só toque, alvo de 44 px ou mais;
- só `transform`, `opacity` e `clip-path` animam.

Os números e as regras puras ficam em `packages/core/src/selecao.ts` (teste em `packages/core/test/selecao-516.test.ts`). As peças
ficam em `apps/web/src/lib/ui/` (teste em `apps/web/test/selecao-516.test.ts`).

## Conferência

| Onde | O que tinha | Decisão |
|---|---|---|
| Pílula (`lib/pilula`) | Lente que desliza com a mola slide (ζ 1), estica pela velocidade e arrasta com o dedo (#399, #417) | Já existe. Fica como está |
| `Seg` em troca de vista: abas da Comida, métrica por refeição, Frente/Costas da Evolução, Semana/Mês do resumo | A opção escolhida trocava de fundo num salto | **Aplicado**: aba que desliza (passo 4) |
| `Seg` em resposta de formulário: Sim/Não, check-in, check-out, perfil, folhas de treino e semana, pump | Só estado | Não se aplica: é resposta, não navegação; várias por tela, e deslizar chamaria atenção para nada |
| `Seg` da janela do gráfico (`treino-resumo/index.tsx`) | Troca a rota (`replace`) | Fica sem: a tela redesenha e a aba não teria de onde vir |
| `Chip` (filtros, refeições a completar, chips das séries) | Cada chip é um estado próprio (escolha múltipla) e já tem o apertar com `--mola-press` | Não se aplica: não há "uma opção que passa para a outra" |
| Liga/desliga: `.cm-meta-switch` em `comida/metricas.tsx` | Único switch do app, com `translateX` em `--dur-2` | **Aplicado**: virou a peça `Liga` (passo 1) |
| Checkbox: rotinas do Chat, "para a rotina" no composer, consentimentos do cadastro, checklist da Sua IA | Caixa de marcar nativa | Fica: consentimento e lista são marcar, não ligar. As rotinas (`claude/rotinas.tsx`) são candidatas ao `Liga` numa issue de tela |
| Menus "Mais opções" (treino, conta, Chat, semana) | Abrem uma folha que já cresce do elemento tocado (`openSheet`, #402; dica 2) | Já existe |
| "+" do composer (Chat e Comida) | Popover próprio (`.cv-menu`), entrada `cv-abre` duplicada do M4, sem saída, sem teclado | **Aplicado**: virou a peça `Menu` (passo 7) |
| Slider | Não há nenhum `input type="range"` no app. Valor exato usa o `Stepper` (com digitação); escala curta usa o `Seg` | Não se aplica (passo 9) |

## Passo 1 · Botão elástico → **adaptado**

- **Porquê:** a bolinha que estica no caminho e chega redonda dá peso ao liga/desliga sem atrasar nada. Adaptado: corre com a mola
  `slide` (ζ 1, sem quique, porque é escolha) e estica pouco, 1,3 × 0,9 aos 40% (`LIGA` no core). Só anima depois do primeiro toque
  (abrir a tela não estica). No Econômico só corre (200 ms); com reduzir movimento, troca seca.
- **Onde:** `comida/metricas.tsx` (Metas e métricas → "Mostrar no resumo do dia": Proteína fixa, Calorias, Por refeição, Água).
- **API:** `import { Liga } from "lib/ui/liga.tsx"` ·
  `<Liga ligado={v} rotulo="Água" onMuda={(novo, el) => …} desabilitado? ocupado? cls? />`. É `role="switch"` com `aria-checked`,
  alvo de 44 px, e `ocupado` vira `aria-disabled`.

## Passo 4 · Aba deslizante → **aplicado**

- **Porquê:** numa troca de vista, a marca que anda de uma opção para a outra mostra de onde se veio. Do jeito do vídeo, a borda do
  lado do destino (a frente) sai primeiro e a outra corre atrás. As duas bordas seguem a mola `slide` (ζ 1, nunca passam do ponto) e
  a frente corre 1,8× mais rápido. No meio do caminho a marca fica até ~1,3× mais comprida.
- **Como anima:** só `transform` (`translateX` e `scaleX` com origem na borda esquerda), em 21 quadros calculados no core
  (`quadrosAba`) e tocados pela Web Animations em `linear`. A posição final vai direto no estilo. No Econômico, só desliza
  (200 ms, curva curta). Com reduzir movimento, troca seca. Toques seguidos partem de onde a marca está na tela. Sem JS (ou antes de
  medir), a opção escolhida se pinta sozinha como antes. Se a pessoa liga reduzir movimento no meio do deslize, a marca vai direto ao
  fim. Rótulo ou largura das opções que mudam (mesmo com o grupo do mesmo tamanho) remedem a marca sem animar (`ResizeObserver` no
  grupo e em cada opção).
- **Onde:** abas Dia/Semana/Alimentos e Proteína/Calorias da Comida; Frente/Costas da Evolução por músculo; Semana/Mês do resumo de
  treino.
- **API:** `<Seg desliza … />` (o resto do `Seg` não muda; `aria-pressed` continua nos botões e a marca é `aria-hidden`). A regra
  está em `planoAba(de, para, movimento)` e `quadrosAba(de, para)`, no core.

## Passo 7 · Menu que nasce do botão → **adaptado**

- **Porquê:** o app já faz isto nas folhas (crescem do elemento tocado, dica 2) e tem o M4 (`.entra-popover` de 0,95 com
  `--origem`). Faltava o menu curto preso ao botão como peça. Adaptado ao padrão: nasce de 0,95 (nunca de 0), com a origem no meio
  do botão, abre para o lado com mais espaço, fica a 8 px ou mais das bordas da tela e sai com `.sai-popover` (≈ 70% da entrada,
  M3), já inerte (`inert`, `aria-hidden`, toques desligados). Sem quique (M10). Ações com texto ou
  mais de 6 itens continuam na folha.
- **Foco e fechar (menu-button da WAI-ARIA):** abrir, por toque ou teclado, põe o foco no 1º item; setas, Home e End andam
  (`passoMenu`, core). Esc e escolher fecham e devolvem o foco ao botão. Tab fecha e segue para o próximo da página. Tocar fora
  fecha. Itens de 44 px.
- **Onde:** o "+" do composer (Chat: anexar, nova conversa; Comida: os atalhos da tela).
- **API:** `import { Menu } from "lib/ui/menu.tsx"` ·
  `<Menu rotulo="Atalhos" itens={[{ id, rotulo, icone?, onEscolher }]} gatilho={(p) => <BotaoIcone … {...p} />} cls? />`.
  O `gatilho` recebe `aria-haspopup`, `aria-expanded` e `onClick`. A posição vem de `posicaoMenu(botão, tela, largura)`, no core,
  que devolve `{ lado, x, origem }`.

## Passo 9 · Balão com peso (slider) → **não aplicável**

- **Porquê:** o dono recusou o balão que inclina pela velocidade ("Não gostei do balão com peso da forma que tá."). A versão sóbria
  (um balão de valor que acompanha o dedo e assenta com a mola) só faria sentido com um slider. O Ciclo não tem slider, nem caso
  que peça um:
  - carga, repetições, água e metas pedem valor exato: o `Stepper` com digitação acerta no primeiro toque, e o slider erra por
    alguns quilos num alvo de 390 px;
  - escalas curtas (pump 1–5, esforço, humor, sono) já são `Seg`: um toque, sem arrastar.
  - Criar um slider só para usar o balão iria contra o "componente só com caso real".
- **Onde:** em nenhum lugar. O balão que existe é o do gráfico (`lib/grafico/solido.tsx`), que já nasce com o M4.
- **API:** nenhuma. Se um slider real aparecer, o balão segue o M4 (`.entra-popover`) e assenta com `--mola-slide`, sem inclinar.
