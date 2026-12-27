// Casca do app: navegação, faixa de avisos, mini-barra, folha e toast. Cada tela vive em screens/<tela>/.
import type { ComponentChild, FunctionComponent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { C, S, commit, useStore } from "./lib/store/index.ts";
import { planIsStale, regeneratePlan } from "./lib/store/regras.ts";
import { SERVER, onQueue, paraEntrar, rotaPublica, souContaAdmin, souContaEmRevisao } from "./lib/api/index.ts";
import { useRoute } from "./lib/roteador/index.ts";
import type { Route } from "./lib/roteador/index.ts";
import { Folha, closeSheet, setSheetRerender } from "./lib/folha/index.tsx";
import { Faixa, Toast, hideFaixa, setFaixaRerender, showFaixa } from "./lib/aviso/index.tsx";
import { MiniBarra } from "./lib/mini-barra/index.tsx";
import { Botao } from "./lib/ui/botao.tsx";
import { BotaoTema } from "./lib/aparencia/botao-tema.tsx";
import { Conexao, Orfaos } from "./lib/faixa/conexao.tsx";
import { MAIS, PRINCIPAL, indicePilula } from "./nav.ts";
import { BotaoMais, Pilula } from "./lib/pilula/index.tsx";
import "./screens/entrar/instalar-evento.ts"; // #175/#245 guarda o beforeinstallprompt desde o pacote inicial (o Entrar baixa à parte)
import { ehLocalhost } from "./lib/cenario/regras.ts";
import { ToastDesfazer } from "./lib/conversa/desfazer.tsx";
import { Voltar, posicaoNaPilha, useGestosVoltar } from "./lib/voltar/index.tsx";
import { preloadNoOcio, telaLenta } from "./lib/tela-lenta/index.tsx";
import Hoje from "./screens/hoje/index.tsx";
import Treino, { TreinoLentas } from "./screens/treino/index.tsx";
import { FOLHAS_TREINO } from "./screens/treino/abrir.tsx";
import { folhasSemana } from "./screens/semana/folhas.tsx";
import { menu as menuAvatar } from "./screens/conta/avatar.tsx";
import { Marca } from "./lib/marca/index.tsx";
import { marcarInicial } from "./lib/lateral/inicial.ts";
import { LimiteTela } from "./lib/erro-app/limite.tsx";
import { marcarTela } from "./lib/erro-app/captura.ts";
import "./lib/lateral/lateral.css";
marcarInicial(); // #418 lateral aberta/recolhida antes do primeiro desenho (o botão baixa à parte)

// #64 Hoje e Treino (a academia) vêm no pacote inicial; o resto baixa ao abrir ou no ócio (fica no service worker).
type P = { route: Route };
const Semana = telaLenta<P>(() => import("./screens/semana/index.tsx"));
const Diario = telaLenta<P>(() => import("./screens/diario/index.tsx"));
const Comida = telaLenta<P>(() => import("./screens/comida/index.tsx"));
const Chat = telaLenta<P>(() => import("./screens/claude/index.tsx"));
const Corpo = telaLenta<P>(() => import("./screens/corpo/index.tsx"));
const Academias = telaLenta<P>(() => import("./screens/academias/index.tsx"));
const Perfil = telaLenta<P>(() => import("./screens/perfil/index.tsx"));
const Conta = telaLenta<P>(() => import("./screens/conta/index.tsx"));
const Vida = telaLenta<P>(() => import("./screens/vida/index.tsx"));
const PrimeirosPassos = telaLenta<P>(() => import("./screens/primeiros-passos/index.tsx"));
const Evolucao = telaLenta<P>(() => import("./screens/evolucao/index.tsx")); // #147
const Mais = telaLenta<P>(() => import("./screens/mais/index.tsx")); // #171 com o Sobre (versão no ar), fora do JS inicial
const Seguranca = telaLenta<P>(() => import("./screens/seguranca/index.tsx"));
const Entrar = telaLenta<P>(() => import("./screens/entrar/index.tsx")); // #245 login e termos só pesam para quem precisa deles
const Personalizar = telaLenta<P>(() => import("./screens/entrar/tema.tsx")); // #398 passo 2 de 3 para quem criou a conta pelo Google (volta em #personalizar)
const Legal = telaLenta<P>(() => import("./screens/legal/index.tsx"), { rodape: <><a class="link44" href="#termos">Termos</a> · <a class="link44" href="#privacidade">Privacidade</a></> });
const Catalogo = telaLenta<P>(() => import("./screens/catalogo/index.tsx")); // #504/#662 ferramenta de desenvolvimento: só em localhost, nunca em endereço publicado, nem com ?demo
const LENTAS = [...TreinoLentas, Mais, Semana, Diario, Comida, Chat, Perfil, Corpo, Academias, PrimeirosPassos, Vida, Evolucao, Conta, Entrar, Legal];

const SCREENS: Record<string, FunctionComponent<{ route: Route }>> = {
  hoje: Hoje, treino: Treino, diario: Diario, comida: Comida, chat: Chat, corpo: Corpo, academias: Academias,
  perfil: Perfil, conta: Conta, vida: Vida, semana: Semana, "primeiros-passos": PrimeirosPassos, mais: Mais, evolucao: Evolucao,
  ...(ehLocalhost(location.hostname) ? { catalogo: Catalogo } : {}),
};
/** Telas da pílula (e o Chat, que agora fica em Mais): na raiz, a saída é a própria barra (sem "voltar" no topo para não poluir). */
const RAIZ = new Set(PRINCIPAL.map((d) => d.id));

// #398/#400 A aparência (tema, modo, vidro, gráficos) vive em lib/aparencia: ./aplicar.ts pinta ao abrir (main.tsx) e o resto baixa à parte.
// #504 O botão de tema (lua no escuro, sol no claro) mora em lib/aparencia/botao-tema.tsx; a pílula de status e a faixa "Sem conexão" viraram a Conexao.

const route2Of = (route: Route, screen: string): Route =>
  screen === route.screen ? route : screen === "chat" && route.screen === "claude" ? { ...route, screen } : { screen, parts: [], query: {} };

/** #418 A lateral do computador (links e botão de recolher) baixa à parte e só no computador (orçamento de JS #64);
 *  a largura já vem certa do CSS (<html data-lateral>), então nada pula quando ela chega. */
type PropsLateral = { screen: string; adm: boolean };
function LateralLenta(p: PropsLateral) {
  const [L, setL] = useState<FunctionComponent<PropsLateral> | null>(null);
  const [falhou, setFalhou] = useState(false);
  const mq = matchMedia("(min-width:960px)");
  const f = () => { if (mq.matches) void import("./lib/lateral/index.tsx").then((m) => { setL(() => m.Lateral); setFalhou(false); }, () => setFalhou(true)); };
  useEffect(() => { f(); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, []);
  // falhou: a pílula volta como reserva (CSS .sem-lateral) e aqui fica só o "Tentar de novo"
  useEffect(() => { document.documentElement.classList.toggle("sem-lateral", falhou && !L); }, [falhou, L]);
  return L ? <L {...p} /> : falhou ? <Botao v="texto" cls="side-tentar" onClick={f}>Tentar de novo</Botao> : null;
}
/** #70 O botão "↺ cenário" é ferramenta de desenvolvimento: só baixa em localhost, fora do JS inicial. */
function CenarioLento() {
  const [B, setB] = useState<FunctionComponent | null>(null);
  useEffect(() => { if (SERVER && ehLocalhost(location.hostname)) void import("./lib/cenario/index.tsx").then((m) => setB(() => m.BotaoCenario)); }, []);
  return B ? <B /> : null;
}

// #523 Direção da troca de rota (tela + partes): pura, a partir da rota anterior e da atual guardadas num ref (não há estado de módulo).
// `par` alterna a cada troca para a animação reiniciar também em subrotas (a tela não remonta; ver .view.on[data-par] no app.css).
interface TrocaDe { chave: string; screen: string; parts: readonly string[]; idx: number; dir: C.DirecaoTroca; par: 0 | 1 }
function useDirecaoDaTroca(screen: string, parts: readonly string[]): { dir: C.DirecaoTroca; par: 0 | 1 } {
  const ref = useRef<TrocaDe | null>(null);
  const chave = `${screen}/${parts.join("/")}`, idx = posicaoNaPilha(), ant = ref.current;
  if (!ant) ref.current = { chave, screen, parts, idx, dir: "lateral", par: 0 };
  else if (ant.chave !== chave) ref.current = { chave, screen, parts, idx, dir: C.direcaoDaTroca(ant.screen, ant.parts, screen, parts, idx - ant.idx), par: ant.par ? 0 : 1 };
  return ref.current!;
}

export function App() {
  useStore();
  const route = useRoute();
  const [tick, setTick] = useState(0);
  useEffect(() => { const f = () => setTick((x) => x + 1); setSheetRerender(f); setFaixaRerender(f); return onQueue(f); }, []);
  // #58: staging e túnel avisam que os dados não são os de verdade (o servidor diz em /api/health).
  useEffect(() => { if (SERVER) void import("./lib/ambiente.ts").then((m) => m.avisarAmbiente()); }, []); // baixa à parte (orçamento de JS)
  useEffect(() => { closeSheet(); scrollTo(0, 0); }, [route.screen, route.parts.join("/")]);
  // #565 conta em revisão: trocar de rota pela barra ou pelo endereço volta para o aviso (entrar, termos e privacidade seguem abertos)
  const presa = souContaEmRevisao() && !["entrar", "convite", "termos", "privacidade", "seguranca"].includes(route.screen);
  useEffect(() => { if (presa) paraEntrar("revisao"); }, [route.screen]);
  useEffect(() => { preloadNoOcio([...LENTAS, ...FOLHAS_TREINO, folhasSemana, menuAvatar, { preload: () => import("./lib/erro-app/relato.ts") }]); }, []); // #504 as folhas do Treino e o menu do avatar também; #543 as da Semana (baixam no toque)
  // #543 as folhas da Semana são as primeiras a baixar quando a Semana abre (no ócio elas vão no fim da fila)
  useEffect(() => { if (route.screen === "semana") folhasSemana.preload().catch(() => {}); }, [route.screen]);
  // Conta nova: tudo cai nos Primeiros passos até terminar (Conta e o menu ⋯ continuam acessíveis; #71: antes o ⋯ caía de volta aqui).
  const pendente = SERVER && S.onboarding === "pendente";
  const pedida = route.screen === "claude" ? "chat" : route.screen; // #64: a aba virou Chat; #claude antigo continua abrindo
  // #268 a conta de administração só tem a Conta (sem barra de treino, sem lembrete e sem buscar treino, semana ou diário)
  const adm = SERVER && souContaAdmin();
  // #536 a faixa do lembrete saiu da casca (#524), mas o Diário continua abrindo uma vez por sessão daqui (o mesmo pedaço de JS que baixava
  // a faixa): sem isso, o Diário aberto antes de a Hoje montar o lembrete ficava no esqueleto para sempre.
  const publica = SERVER && rotaPublica(); // #633 rota que abre sem sessão: nada de buscar o Diário
  useEffect(() => { if (souContaEmRevisao() || publica) return; if (!adm) void import("./lib/lembrete-diario/index.tsx").then((m) => m.garantirDiario(), () => {}); }, [adm, publica]);
  const wanted = adm ? (pedida === "mais" ? "mais" : "conta") : SCREENS[pedida] ? pedida : "hoje";
  const screen = C.telaComCheckupPendente(wanted, !!pendente);
  // Perfil mudou depois de o treino ser gerado: avisa e oferece regenerar (nunca regenera sozinho).
  const stale = planIsStale() && !pendente && !souContaEmRevisao() && route.screen !== "entrar"; // #565 nem na revisão nem em #entrar
  useEffect(() => {
    if (stale) showFaixa({ id: "treino-desatualizado", tone: "warn", text: "Você mudou o perfil: o treino de hoje está desatualizado.", closable: false,
      action: { label: "Regenerar", onClick: () => { void regeneratePlan().then(commit); } } });
    else hideFaixa("treino-desatualizado");
  }, [stale]);
  const comVoltar = !pendente && !(RAIZ.has(screen) && route.parts.length === 0) && screen !== "hoje" && !(adm && route.parts.length === 0);
  const telaCheia = ["entrar", "convite", "personalizar", "termos", "privacidade", "seguranca"].includes(route.screen);
  const troca = useDirecaoDaTroca(screen, route2Of(route, screen).parts);
  // #378 medição de uso: a tela que de fato está na frente (o coletor baixa à parte e só mede o que o core aceita)
  const medida = telaCheia ? null : screen, partes = route2Of(route, screen).parts;
  useEffect(() => { void import("./lib/uso.ts").then((m) => m.tela(medida, partes), () => {}); }, [medida, partes.join("/")]);
  useGestosVoltar(route2Of(route, screen), !pendente && !telaCheia);
  marcarTela(presa ? null : telaCheia ? route.screen : screen); // #744 o relato de erro diz a tela desenhada, não o endereço
  if (presa) return null; // #565 sem um quadro sequer do treino salvo antes do aviso
  // #744 toda tela dentro do limite de erro: a que quebrar mostra o erro no lugar dela, sem derrubar o app
  const protegida = (tela: ComponentChild) => <LimiteTela key={route.screen} chave={route.parts.join("/")}>{tela}</LimiteTela>;
  // #54/#62: #entrar, #convite/<código>, #termos e #privacidade são tela cheia, sem navegação (abrem sem sessão).
  if (route.screen === "personalizar" && SERVER) return <div class="app focus entrar-app"><main class="main"><div class="wrap"><Faixa />{protegida(<Personalizar route={route} />)}</div></main><Toast /></div>;
  if (route.screen === "entrar" || route.screen === "convite") return <div class="app focus entrar-app"><main class="main"><div class="wrap"><Faixa />{protegida(<Entrar route={route} />)}</div></main><Toast /></div>;
  if (route.screen === "termos" || route.screen === "privacidade" || route.screen === "seguranca") return <div class="app focus entrar-app"><main class="main"><div class="wrap">{protegida(route.screen === "seguranca" ? <Seguranca route={route} /> : <Legal route={route} />)}</div></main><Toast /></div>;
  const Tela = SCREENS[screen];
  const route2 = route2Of(route, screen);
  void S;
  return <div class={`app${screen === "primeiros-passos" || adm ? " focus" : ""}`}>
    <nav class="side" aria-label="Principal">
      <span class="side-vidro" aria-hidden="true"><i class="sv-esq" /><i class="sv-meio" /><i class="sv-dir" /></span>
      <LateralLenta screen={screen} adm={!!adm} />
    </nav>
    <main class="main">
      <div class="wrap" data-largura={screen === "evolucao" ? "graficos" : undefined}>
        <CenarioLento />
        <div class="top">
          {comVoltar ? <Voltar route={route2} /> : <Marca />}
          <div class="row top-acoes"><Conexao /><BotaoTema /><BotaoMais screen={screen} adm={!!adm} /></div>
        </div>
        <Orfaos />
        <Faixa />
        {/* #524 o lembrete do Diário não se repete em toda tela: aparece só na Hoje, no slot de avisos (#431) */}
        <section key={screen} class="view on" data-dir={troca.dir} data-par={troca.par} aria-label={screen}><LimiteTela chave={route2.parts.join("/")}><Tela route={route2} /></LimiteTela></section>
      </div>
    </main>
    {!adm && <MiniBarra screen={screen} />}
    {!adm && <Pilula indice={indicePilula(screen)} />}
    <Folha tick={tick} />
    <Toast />
    <ToastDesfazer />
  </div>;
}
