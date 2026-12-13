// Casca do app: navegação, faixa de avisos, mini-barra, folha e toast. Cada tela vive em screens/<tela>/.
import type { FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { C, S, commit, useStore } from "./lib/store/index.ts";
import { planIsStale, regeneratePlan } from "./lib/store/regras.ts";
import { SERVER, api, onQueue, queue, souContaAdmin } from "./lib/api/index.ts";
import { useRoute } from "./lib/roteador/index.ts";
import type { Route } from "./lib/roteador/index.ts";
import { Folha, closeSheet, setSheetRerender } from "./lib/folha/index.tsx";
import { Faixa, Toast, hideFaixa, setFaixaRerender, showFaixa } from "./lib/aviso/index.tsx";
import { MiniBarra } from "./lib/mini-barra/index.tsx";
import { Icon } from "./lib/ui/index.tsx";
import { MAIS, PRINCIPAL, indicePilula } from "./nav.ts";
import { BotaoMais, Pilula } from "./lib/pilula/index.tsx";
import "./screens/entrar/instalar-evento.ts"; // #175/#245 guarda o beforeinstallprompt desde o pacote inicial (o Entrar baixa à parte)
import { ehLocalhost } from "./lib/cenario/regras.ts";
import { ToastDesfazer } from "./lib/conversa/desfazer.tsx";
import { Voltar, useGestosVoltar } from "./lib/voltar/index.tsx";
import { preloadNoOcio, telaLenta } from "./lib/tela-lenta/index.tsx";
import Hoje, { esconderLembrete } from "./screens/hoje/index.tsx";
import Treino, { TreinoLentas } from "./screens/treino/index.tsx";
import { Marca } from "./lib/marca/index.tsx";
import { marcarInicial } from "./lib/lateral/inicial.ts";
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
const LENTAS = [...TreinoLentas, Mais, Semana, Diario, Comida, Chat, Perfil, Corpo, Academias, PrimeirosPassos, Vida, Evolucao, Conta, Entrar, Legal];

const SCREENS: Record<string, FunctionComponent<{ route: Route }>> = {
  hoje: Hoje, treino: Treino, diario: Diario, comida: Comida, chat: Chat, corpo: Corpo, academias: Academias,
  perfil: Perfil, conta: Conta, vida: Vida, semana: Semana, "primeiros-passos": PrimeirosPassos, mais: Mais, evolucao: Evolucao,
};
/** Telas da pílula (e o Chat, que agora fica em Mais): na raiz, a saída é a própria barra (sem "voltar" no topo para não poluir). */
const RAIZ = new Set(PRINCIPAL.map((d) => d.id));

function pillText() { return !SERVER ? "Demonstração" : queue.length ? `Offline · ${queue.length} na fila` : navigator.onLine ? "Online" : "Offline"; }

// #398/#400 A aparência (tema, modo, vidro, gráficos) vive em lib/aparencia: ./aplicar.ts pinta ao abrir (main.tsx) e o resto baixa à parte.
// O botão da lua alterna claro/escuro na hora e grava a escolha na conta pelo mesmo caminho do seletor.
function toggleTheme() {
  const claro = document.documentElement.dataset.modo === "claro";
  void import("./lib/aparencia/index.ts").then((m) => { const modo = claro ? "escuro" : "claro"; m.escolher({ modo }); if (S.account) return m.gravar({ modo }); }).catch(() => {}); // sem conta carregada (entrar, convite) só vale no aparelho: nada de erro à toa
}

const route2Of = (route: Route, screen: string): Route =>
  screen === route.screen ? route : screen === "chat" && route.screen === "claude" ? { ...route, screen } : { screen, parts: [], query: {} };

/** #27 O lembrete do Diário baixa à parte (orçamento de JS #64): já esperava o D.loaded para aparecer. */
function LembreteLento({ hidden }: { hidden: boolean }) {
  const [L, setL] = useState<FunctionComponent<{ hidden?: boolean }> | null>(null);
  useEffect(() => { void import("./lib/lembrete-diario/index.tsx").then((m) => setL(() => m.LembreteDiario)); }, []);
  return L ? <L hidden={hidden} /> : null;
}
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
  return L ? <L {...p} /> : falhou ? <button type="button" class="btn ghost side-tentar" onClick={f}>Tentar de novo</button> : null;
}
/** #70 O botão "↺ cenário" é ferramenta de desenvolvimento: só baixa em localhost, fora do JS inicial. */
function CenarioLento() {
  const [B, setB] = useState<FunctionComponent | null>(null);
  useEffect(() => { if (SERVER && ehLocalhost(location.hostname)) void import("./lib/cenario/index.tsx").then((m) => setB(() => m.BotaoCenario)); }, []);
  return B ? <B /> : null;
}

export function App() {
  useStore();
  const route = useRoute();
  const [tick, setTick] = useState(0);
  useEffect(() => { const f = () => setTick((x) => x + 1); setSheetRerender(f); setFaixaRerender(f); return onQueue(f); }, []);
  // #58: staging e túnel avisam que os dados não são os de verdade (o servidor diz em /api/health).
  useEffect(() => { if (SERVER) void import("./lib/ambiente.ts").then((m) => m.avisarAmbiente()); }, []); // baixa à parte (orçamento de JS)
  useEffect(() => { closeSheet(); scrollTo(0, 0); }, [route.screen, route.parts.join("/")]);
  useEffect(() => { preloadNoOcio(LENTAS); }, []);
  useEffect(() => {
    if (SERVER && (queue.length || !navigator.onLine)) showFaixa({ id: "offline", tone: "warn", text: `Sem conexão: usando o que está no aparelho${queue.length ? ` · ${queue.length} alteração(ões) na fila` : ""}.`, closable: false });
    else { hideFaixa("offline"); if (navigator.onLine) hideFaixa("boot"); } // #452 a faixa do arranque também some sozinha quando o sinal volta
  }, [tick]);
  // Conta nova: tudo cai nos Primeiros passos até terminar (Conta e o menu ⋯ continuam acessíveis; #71: antes o ⋯ caía de volta aqui).
  const pendente = SERVER && S.onboarding === "pendente";
  const pedida = route.screen === "claude" ? "chat" : route.screen; // #64: a aba virou Chat; #claude antigo continua abrindo
  // #268 a conta de administração só tem a Conta (sem barra de treino, sem lembrete e sem buscar treino, semana ou diário)
  const adm = SERVER && souContaAdmin();
  const wanted = adm ? (pedida === "mais" ? "mais" : "conta") : SCREENS[pedida] ? pedida : "hoje";
  const screen = C.telaComCheckupPendente(wanted, !!pendente);
  // Perfil mudou depois de o treino ser gerado: avisa e oferece regenerar (nunca regenera sozinho).
  const stale = planIsStale() && !pendente;
  useEffect(() => {
    if (stale) showFaixa({ id: "treino-desatualizado", tone: "warn", text: "Você mudou o perfil: o treino de hoje está desatualizado.", closable: false,
      action: { label: "Regenerar", onClick: () => { void regeneratePlan().then(commit); } } });
    else hideFaixa("treino-desatualizado");
  }, [stale]);
  const comVoltar = !pendente && !(RAIZ.has(screen) && route.parts.length === 0) && screen !== "hoje" && !(adm && route.parts.length === 0);
  const telaCheia = ["entrar", "convite", "personalizar", "termos", "privacidade", "seguranca"].includes(route.screen);
  useGestosVoltar(route2Of(route, screen), !pendente && !telaCheia);
  // #54/#62: #entrar, #convite/<código>, #termos e #privacidade são tela cheia, sem navegação (abrem sem sessão).
  if (route.screen === "personalizar" && SERVER) return <div class="app focus entrar-app"><main class="main"><div class="wrap"><Faixa /><Personalizar route={route} /></div></main><Toast /></div>;
  if (route.screen === "entrar" || route.screen === "convite") return <div class="app focus entrar-app"><main class="main"><div class="wrap"><Faixa /><Entrar route={route} /></div></main><Toast /></div>;
  if (route.screen === "termos" || route.screen === "privacidade" || route.screen === "seguranca") return <div class="app focus entrar-app"><main class="main"><div class="wrap">{route.screen === "seguranca" ? <Seguranca route={route} /> : <Legal route={route} />}</div></main><Toast /></div>;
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
          <div class="row" style="gap:8px"><span class="status-pill">{pillText()}</span>
            <button type="button" class="iconbtn" onClick={toggleTheme} aria-label="Alternar tema"><Icon id="moon" /></button>
            <BotaoMais screen={screen} adm={!!adm} /></div>
        </div>
        <Faixa />
        {!adm && <LembreteLento hidden={esconderLembrete(screen)} />}
        <section key={screen} class="view on" aria-label={screen}><Tela route={route2} /></section>
      </div>
    </main>
    {!adm && <MiniBarra screen={screen} />}
    {!adm && <Pilula indice={indicePilula(screen)} />}
    <Folha tick={tick} />
    <Toast />
    <ToastDesfazer />
  </div>;
}
