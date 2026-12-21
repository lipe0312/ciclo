// #398/#400 Estado da aparência no app (tema, modo, vidro, gráficos): aplica no <html>, guarda no aparelho e grava na conta por
// /api/preferencias (#397). Baixa à parte (orçamento de JS #64): o pacote inicial só tem ./aplicar.ts. Regras no core.
import {
  APARENCIA_PADRAO, CAMPOS_APARENCIA, CURVAS, ECO_TETO_MS, FPS_MINIMO, JANELA_FPS_MS, aparenciaDaLinha, atributosHtml, fpsDosQuadros, nivelDoAparelho, nivelFinal, plataformaDoUA, razaoDoAutomatico,
} from "@ciclo/core";
import type { NivelGrafico, PreferenciaAparencia, SinaisAparelho } from "@ciclo/core";
import { SERVER, api, contaNaFila, perfilDaConta, queue, send } from "../api/index.ts";
import { lsGet, lsSet } from "../util.ts";
import { CHAVE_APARENCIA, rotaDeConvite, sistemaEscuro } from "./aplicar.ts";
import { pintarBarra } from "./barra.ts";
import "./aparencia.css";

let pref: PreferenciaAparencia = { ...APARENCIA_PADRAO };
let fps: number | undefined;
let medindo = false;
/** Campos que a pessoa mexeu desde que o GET começou: a resposta do servidor vale nos outros, não nestes. */
let tocados = new Set<string>();
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());
export const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };

export const preferencia = (): PreferenciaAparencia => pref;
export const nivelAtual = (): NivelGrafico => nivelDe(pref, fps);
/** "Automático: Alto (iPhone)": a razão escrita embaixo do seletor de gráficos (D-01 §3.4h). */
export const razaoGraficos = (): string => razaoDoAutomatico({ ...sinaisDoAparelho(), escolha: pref.graf, fps });

export function sinaisDoAparelho(): SinaisAparelho {
  const n = navigator as Navigator & { deviceMemory?: number };
  return { plataforma: plataformaDoUA(n.userAgent, n.maxTouchPoints), nucleos: n.hardwareConcurrency, memoria: n.deviceMemory };
}
/** Nível pela decisão do core: a escolha manual vence; no automático vale o aparelho e, se já rodou, o teste de fps. */
const nivelDe = (p: PreferenciaAparencia, f?: number): NivelGrafico => nivelFinal({ escolha: p.graf, aparelho: nivelDoAparelho(sinaisDoAparelho()), fps: f });

/** Pinta o <html> e guarda a escolha (com o nível já decidido) para a primeira pintura da próxima abertura (./aplicar.ts). */
function pintar() {
  const nivel = nivelAtual(), raiz = document.documentElement;
  for (const [k, v] of Object.entries(atributosHtml(pref, nivel, sistemaEscuro()))) raiz.setAttribute(k, v);
  pintarBarra(); // #443 theme-color acompanha o fundo (modo claro inclusive)
  lsSet(CHAVE_APARENCIA, { ...pref, nivel });
  avisar();
}

/** Troca de tema e de modo: máscara em círculo saindo do toque (View Transition, 360 ms, ease-in-out, sem quique; #417); sem origem (o
 *  automático do sistema mudou), crossfade de 320 ms; sem suporte ou com reduzir movimento, troca seca. Econômico: ≤ 320 ms. */
const TEMA_MS = 360, CRUZA_MS = 320;
function comMascara(origem: { x: number; y: number } | undefined, troca: () => void) {
  const d = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void> } };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { troca(); return; }
  const raiz = document.documentElement;
  // sem suporte, ou a aba sem foco (a transição espera um quadro que não vem): troca seca (#417; cor nunca interpola)
  if (!d.startViewTransition || !document.hasFocus()) { troca(); return; }
  const eco = raiz.getAttribute("data-graf") === "eco", ms = (n: number) => (eco ? Math.min(n, ECO_TETO_MS) : n);
  const x = origem?.x ?? innerWidth / 2, y = origem?.y ?? innerHeight / 2, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  // rede de segurança: se o navegador não rodar o quadro da transição (aba em segundo plano, headless), a troca acontece mesmo assim
  let feito = false;
  const uma = () => { if (!feito) { feito = true; troca(); } };
  setTimeout(uma, 400);
  d.startViewTransition(uma).ready
    .then(() => {
      if (!origem) { // crossfade (efeito: só opacidade, sem quique); o velho por baixo continua inteiro, nada pisca branco
        raiz.animate({ opacity: [0, 1] }, { duration: ms(CRUZA_MS), easing: CURVAS.inOut, pseudoElement: "::view-transition-new(root)" });
        return;
      }
      raiz.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: ms(TEMA_MS), easing: CURVAS.inOut, pseudoElement: "::view-transition-new(root)" });
    })
    .catch(() => {});
}

/** Muda a aparência agora (o app repinta ao vivo) sem gravar na conta; `gravar` faz isso. Tema e modo repintam com máscara. */
export function escolher(parcial: Partial<PreferenciaAparencia>, origem?: { x: number; y: number }) {
  const muda = ("tema" in parcial && parcial.tema !== pref.tema) || ("modo" in parcial && parcial.modo !== pref.modo);
  const grafAntes = pref.graf;
  pref = { ...pref, ...parcial }; Object.keys(parcial).forEach((k) => tocados.add(k));
  if (muda) comMascara(origem, pintar); else pintar();
  if (pref.graf !== grafAntes) medirNoAutomatico();
}

/** Volta ao padrão sem gravar nada ("Pular"). */
export function voltarAoPadrao() { pref = { ...APARENCIA_PADRAO }; CAMPOS_APARENCIA.forEach((k) => tocados.add(k)); fps = undefined; pintar(); }

/** Grava na conta (PUT parcial). `conta` = a conta de origem (o cadastro sabe a que acabou de criar; as outras telas, a que está aberta): vai no
 *  X-Ciclo-Conta e é o dono do item na fila, então sem sinal ele espera por ela e nenhuma outra conta deste aparelho o envia. Sem conta, não grava nem enfileira. */
export async function gravar(campos: Partial<PreferenciaAparencia>, conta: string | null | undefined = perfilDaConta.atual()): Promise<"ok" | "fila"> {
  if (!SERVER || !Object.keys(campos).length) return "ok";
  if (!conta) throw new Error("conta desconhecida");
  return (await send("PUT", "/api/preferencias", campos, conta)) === null ? "fila" : "ok";
}

/** Há alteração de aparência desta conta esperando na fila (sem sinal ou à espera do Face ID)? */
export const aparenciaNaFila = (conta: string | null | undefined = perfilDaConta.atual()) => queue.some((q) => q.path === "/api/preferencias" && !!conta && contaNaFila(q) === conta);

/** Depois de entrar: a preferência da conta vence a do aparelho. Falha (sem sinal, sem sessão) deixa o que já está pintado. */
export async function sincronizar(conta: string | null | undefined = perfilDaConta.atual()) {
  // campos desta conta ainda por enviar (sem sinal ou à espera do Face ID): a do servidor é mais velha e não os desfaz, mas vale nos outros
  const naFila: Record<string, unknown> = {}; // o valor ENFILEIRADO (o mais novo vence), não o cache compartilhado do aparelho
  for (const q of queue) if (q.path === "/api/preferencias" && !!conta && contaNaFila(q) === conta) Object.assign(naFila, q.body ?? {});
  tocados = new Set();
  try {
    const r = await api<{ preferencias: PreferenciaAparencia }>("GET", "/api/preferencias");
    const srv = aparenciaDaLinha(r.preferencias); // a pessoa pode ter tocado em algo depois que o pedido saiu: o servidor vale só no que ela não tocou
    pref = { ...srv, ...Object.fromEntries(Object.entries(pref).filter(([k]) => tocados.has(k))), ...naFila } as PreferenciaAparencia; pintar(); medirNoAutomatico();
  } catch { /* fica a do aparelho */ }
}

/** Primeira pintura já feita em ./aplicar.ts: aqui só carrega o que o aparelho guardou no estado e liga o teste de fps. */
export function iniciar() {
  const guardada = lsGet<Record<string, unknown> | null>(CHAVE_APARENCIA, null);
  if (rotaDeConvite()) { pref = { ...APARENCIA_PADRAO }; } // o convite abre em Reishi escuro, qualquer que seja o cache do aparelho
  else pref = aparenciaDaLinha(guardada ?? (lsGet<string>("ciclo:theme", "") === "light" ? { modo: "claro" } : null)); // "ciclo:theme": a escolha de antes da #398
  pintar();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (pref.modo === "sistema") comMascara(undefined, pintar); }); // #417: crossfade
  medirNoAutomatico();
}

/** Passo 4 da detecção: 2 s de requestAnimationFrame depois de abrir; abaixo de 28 fps cai para Econômico. Só no automático, só se ainda está em Alto. */
function medirNoAutomatico() {
  if (medindo || pref.graf !== "auto" || fps !== undefined || nivelAtual() === "eco") return;
  medindo = true;
  const quadros: number[] = [];
  let oculto = false;
  const aba = () => { if (document.hidden) oculto = true; };
  document.addEventListener("visibilitychange", aba);
  const passo = (t: number) => {
    quadros.push(t);
    if (!oculto && t - quadros[0] < JANELA_FPS_MS) { requestAnimationFrame(passo); return; }
    document.removeEventListener("visibilitychange", aba); medindo = false;
    if (oculto) return; // aba em segundo plano não mede (o navegador para os quadros)
    fps = fpsDosQuadros(quadros);
    if (fps !== undefined && fps < FPS_MINIMO) pintar();
  };
  requestAnimationFrame(() => requestAnimationFrame(passo));
}

/** Só para teste: esquece o fps medido (o app mede uma vez por abertura). */
export function zerarMedicaoDeFps() { fps = undefined; medindo = false; }
