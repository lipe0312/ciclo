// #401 Liga e desliga a Onda e o puxão pelo nível gráfico (lib/aparencia, #400), "reduzir movimento", Vidro sólido e aba oculta (regra no
// core: ondaLigada). Baixa depois do primeiro desenho (main.tsx) e assume o que main fazia com a aparência: iniciar e sincronizar.
// O motor WebGL2 (./motor.ts) só baixa quando a Onda liga: no Econômico nem o arquivo vem. Redesenho em duas fases: a barra (onde o
// dedo está) primeiro, o fundo e as cores do fundo em requestIdleCallback.
import { elasticoNativo, ondaLigada, precisaElastico } from "@ciclo/core";
import * as A from "../aparencia/index.ts";
import type { Peca, TipoOnda } from "./motor.ts";

interface Motor { criar(host: HTMLElement, tipo: TipoOnda, lente?: HTMLElement | null): Peca; definirAlto(v: boolean): void }
let carregar: () => Promise<Motor> = () => import("./motor.ts");
let motor: Promise<Motor> | null = null;
let fundo: Peca | null = null, barra: Peca | null = null;
let rodada = 0;

const REDUZ = "(prefers-reduced-motion: reduce)", TRANSP = "(prefers-reduced-transparency: reduce)";
const reduz = () => matchMedia(REDUZ).matches;
const ocioso = (f: () => void) => ("requestIdleCallback" in globalThis ? requestIdleCallback(f, { timeout: 600 }) : setTimeout(f, 60));
const ligada = () => ondaLigada({ nivel: A.nivelAtual(), reduzirMovimento: reduz(), reduzirTransparencia: matchMedia(TRANSP).matches, vidro: document.documentElement.getAttribute("data-vidro") ?? "padrao", oculta: !!document.hidden });

/** O que está montado agora (para o teste e para a depuração). */
export const montada = () => ({ fundo: !!fundo, barra: !!barra });

function desmontar() { fundo?.parar(); barra?.parar(); fundo = barra = null; }

/** Decide de novo: liga o que falta, desliga tudo se não pode, troca a barra se a pílula foi redesenhada. */
export async function avaliar(): Promise<void> {
  const minha = ++rodada;
  if (!ligada()) { desmontar(); return; }
  const m = await (motor ??= carregar());
  if (minha !== rodada || !ligada()) return; // outra decisão veio depois (ou o estado mudou enquanto o motor baixava)
  m.definirAlto(A.nivelAtual() === "alto");
  const pil = document.querySelector<HTMLElement>(".pilula");
  if (barra && (!pil || !barra.el.isConnected)) { barra.parar(); barra = null; }
  if (pil && !barra) barra = m.criar(pil, "barra", pil.querySelector<HTMLElement>(".lente"));
  else barra?.cores();
  ocioso(() => {
    if (minha !== rodada || !ligada()) return;
    if (!fundo) fundo = m.criar(document.body, "fundo"); else fundo.cores();
  });
}

let puxarSolto: (() => void) | undefined;
let geracaoPuxar = 0;
/** Liga o puxão uma vez só: cada troca de "reduzir movimento" abre uma geração nova e o import que volta de uma geração velha é descartado. */
function puxar() {
  const minha = ++geracaoPuxar;
  if (reduz()) { puxarSolto?.(); puxarSolto = undefined; return; }
  if (puxarSolto) return;
  puxarSolto = () => {};
  void import("./puxar.ts").then((p) => { if (minha === geracaoPuxar && !reduz()) puxarSolto = p.ligarPuxar(document); });
}

let elasticoSolto: (() => void) | undefined;
let geracaoElastico = 0;
/** #417 dica 4: elástico no topo e no fim da rolagem, só onde o navegador não tem o nativo (precisaElastico, core) e sem reduzir movimento. */
function elastico() {
  const minha = ++geracaoElastico, aparelho = { ua: navigator.userAgent, toque: navigator.maxTouchPoints ?? 0, reduzir: reduz() };
  // no WebKit de toque o nativo devolve a página: o app.css suprime o overscroll (#64) e esta classe o libera
  const cl = document.documentElement.classList;
  if (elasticoNativo(aparelho)) cl.add("elastico-nativo"); else cl.remove("elastico-nativo");
  if (!precisaElastico(aparelho)) { elasticoSolto?.(); elasticoSolto = undefined; return; }
  if (elasticoSolto) return;
  elasticoSolto = () => {};
  void import("../dicas/elastico.ts").then((p) => { if (minha === geracaoElastico) elasticoSolto = p.ligarElastico(document); });
}

/** Chamado uma vez depois do primeiro desenho. `sincronizar` = há sessão: a preferência da conta vence a do aparelho. */
let iniciado = false;
export function iniciar(sincronizar: boolean) {
  if (iniciado) return; // os ouvintes entram uma vez só
  iniciado = true;
  A.iniciar();
  if (sincronizar) void A.sincronizar();
  A.assinar(() => { void avaliar(); });
  matchMedia(REDUZ).addEventListener("change", () => { puxar(); elastico(); void avaliar(); });
  matchMedia(TRANSP).addEventListener("change", () => { void avaliar(); });
  document.addEventListener("visibilitychange", () => { void avaliar(); });
  addEventListener("hashchange", () => { setTimeout(() => void avaliar(), 0); }); // a pílula some no modo foco e volta depois
  puxar();
  elastico();
  void avaliar();
}

/** Só para teste: troca o motor por um falso (sem WebGL) e esquece o que montou. */
export function _motorDeTeste(f: () => Promise<Motor>) { carregar = f; motor = null; desmontar(); }
