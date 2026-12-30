// Modo treino (#420, D-02 §2.3): lista de cartões da sessão; o exercício abre do próprio cartão numa tela só (imagem, chips das séries,
// último treino, registro com o fantasma do último treino e o botão principal), sem alternar vistas. Minimizar (⌄ ou arrastar para baixo) não encerra: a mini-barra leva de volta (#522).
// #422 O cartão aberto termina no "Feito": e1RM ao vivo e escondido; o selo de recorde só aparece quando a série bate (D-02 §2.5).
import type { JSX } from "preact";
import type { ItemSessao } from "@ciclo/core/sessao-dia";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { C, S, commit, saveLocal } from "../../lib/store/index.ts";
import { EXB, mName, nomeLugar, suggestFor } from "../../lib/store/regras.ts";
import { Icon, Seg } from "../../lib/ui/index.tsx";
import { movimento } from "../../lib/dicas/nivel.ts";
import { SemFoto } from "../../lib/sem-foto/index.tsx";
import { Clipe, MiniClipe } from "../../lib/clipe/index.tsx";
import { fmt } from "../../lib/util.ts";
import { Relogio, useTick } from "./relogio.tsx";
/** #417 dica 1: concluir a série pulsa o botão tocado (lib/dicas baixa à parte: o Treino está no pacote inicial). Só pulsa se a série
 *  gravou de fato (`l.done` virou true): com a validação recusando ("Preencha as repetições"), nada pulsa. */
const pulsar = (el: Element) => { void import("../../lib/dicas/index.ts").then((d) => d.pulsa(el)); };
import { BotaoMenu, openComoFazer, openFinish, openSwap, maisDoExercicio } from "./abrir.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { toast } from "../../lib/ui/index.tsx";
import { dispensarToast } from "../../lib/aviso/toast.tsx";
import { href, replace } from "../../lib/roteador/index.ts";
import "./treino.css";
import { ligarArrastoMinimizar, ligarTeclado, minimizar } from "./fundo.ts";
import { SeloPersonalizado } from "./personalizado.tsx";
import { dropSet, desfazerNaoFiz, mexerTempo } from "./sessao-tirar.ts";
import { REASON_TXT, addSet, buildSummary, feitasMenos, recordeAntes, adjustRest, fimRest, pausarRest, curIdx, currentSets, doneSets, editedSet, ensureLogs, goEx, keepAwake, mexerSerie, modoDe, outraAcademiaDe, pastAll, pastOf, progress, running, setCur, setModo, skipRest, toggleSet, ultimoTreino, usaLinhas, valoresSerie } from "./sessao.ts";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Cartao as CartaoBase } from "../../lib/ui/cartao.tsx";
import { Barra } from "../../lib/ui/barra.tsx";

const kgReps = (kg: number, reps: number) => `${fmt(kg, kg % 1 ? 1 : 0)} kg × ${fmt(reps, reps % 1 ? 1 : 0)}`;


/** #421 (D-02 §2.7) O anel de 170 px no palco: esvazia por `stroke-dashoffset` a cada 250 ms; tocar pausa e continua. Só o traço e o texto mudam.
 *  Na volta ("vai") enche de novo no destaque e diz "Vai!" com a série que vem (#640). */
function AnelDescanso({ prox, vai, plan }: { prox: string; vai: boolean; plan: number }) {
  const [, set] = useState(0);
  useEffect(() => { // #743 no Econômico o anel anda só com o relógio de 1 s do modo treino
    const t = setInterval(() => { if (!document.hidden && movimento().nivel !== "eco") set((x) => x + 1); }, 250); return () => clearInterval(t); }, []);
  if (!S.session.rest) return null;
  if (S.session.rest.total == null) S.session.rest = C.fixarTotal(S.session.rest, Date.now(), plan);
  const r = S.session.rest;
  const left = C.restLeftMs(r, Date.now()), pausado = r.pausa != null, off = vai ? 0 : Math.round(100 * (1 - C.restFraction(left, C.restTotalMs(r, Date.now(), plan))) * 10) / 10;
  const hora = C.fmtClock(Math.ceil(left / 1000) * 1000);
  return <button type="button" class={`desc${vai ? " vai" : ""}${pausado ? " pausa" : ""}`} aria-pressed={pausado} disabled={vai}
    aria-label={vai ? `Vai! ${prox}` : `Descanso: ${hora}${pausado ? ", pausado" : ""}. Toque para ${pausado ? "continuar" : "pausar"}`} onClick={pausarRest}>
    <svg class="anel-d" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><circle class="ad-t" cx="50" cy="50" r="44" /><circle class="ad-v" cx="50" cy="50" r="44" pathLength="100" style={`stroke-dashoffset:${off}`} /></svg>
    <span class="ad-n" role={vai ? "status" : "timer"} aria-live={vai ? "assertive" : "off"}><b class="num">{vai ? "Vai!" : hora}</b><span>{vai ? prox : pausado ? "pausado" : "descanso"}</span></span></button>;
}

/** #106 alvo do item: "3 × 30–60 s" nos de tempo; "3 × 8–12" nos de reps. */
export function alvoTxt(it: C.PlanItem) {
  if (modoDe(it.exerciseId) !== "tempo") return `${it.sets} × ${it.reps[0]}–${it.reps[1]}`;
  return C.medidaDe(it.exerciseId) === "tempo" ? `${it.sets} × ${it.reps[0]}–${it.reps[1]} s` : `${it.sets} séries por tempo`;
}

/** #106 Referências por tempo: maior tempo da última vez, melhor tempo e o melhor de hoje. */
function RefsTempo({ exId }: { exId: string }) {
  const r = C.refsTempo(pastOf(exId)), hoje = C.refsTempo([doneSets(exId)]);
  if (!r) return <p class="tiny sub" style="margin-top:8px">Primeira vez por tempo neste exercício: sem referência ainda.</p>;
  return <><dl class="refs num" aria-label="Referências de tempo">
    <div><dt>Última vez</dt><dd>{C.fmtSegundos(r.ultimo)}</dd><dd class="tiny sub">maior de {r.series} séries</dd></div>
    <div><dt>Melhor tempo</dt><dd>{C.fmtSegundos(r.melhor)}</dd><dd class="tiny sub">de todas as sessões</dd></div>
    <div><dt>Hoje</dt><dd>{hoje ? C.fmtSegundos(hoje.ultimo) : "—"}</dd><dd class="tiny sub">{hoje && hoje.ultimo > r.melhor ? "recorde" : "maior série feita"}</dd></div></dl></>;
}

// ---------- #420 ícones Lucide locais (traço 1,8, soltos ou dentro de botão de verdade; D-02 §2.8) ----------
const P: Record<string, JSX.Element> = {
  voltar: <path d="m15 18-6-6 6-6" />,
  trocar: <><path d="M8 3 4 7l4 4" /><path d="M4 7h16" /><path d="m16 21 4-4-4-4" /><path d="M20 17H4" /></>,
  apoiado: <><rect x="6" y="2" width="12" height="20" rx="2" ry="2" /><path d="M12 18h.01" /></>,
  historico: <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  fechar: <><path d="M18 6 6 18" /><path d="m6 6 12 12" /></>,
  mais: <><path d="M5 12h14" /><path d="M12 5v14" /></>,
  menos: <path d="M5 12h14" />,
  minimizar: <path d="m6 9 6 6 6-6" />,
  avancar: <path d="m9 18 6-6-6-6" />,
  repetir: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11" /></>,
};
const Ic = ({ n }: { n: string }) => <svg class="mt-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">{P[n]}</svg>;
const Esporo = () => <svg class="s-esporo" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="3.7" r="2.5" /><circle cx="3.5" cy="7.9" r="2.5" /><circle cx="8.5" cy="7.9" r="2.5" /></svg>;

let apoiado = false; // celular apoiado: fonte maior e tela acesa (vale até fechar o app)
const DESK = "(min-width:960px)";
function useDesk() {
  const [d, set] = useState(() => matchMedia(DESK).matches);
  useEffect(() => { const m = matchMedia(DESK), f = () => set(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return d;
}
const stat = (it: ItemSessao) => { const logs = S.session.logs[it.exerciseId] ?? [], d = logs.filter((l: { done: boolean }) => l.done).length, n = it.trocado ? d : Math.max(it.sets, logs.length); /* #636 a série desfeita de quem foi trocado não conta */ return { d, n, skipped: S.session.skipped[it.exerciseId] }; };
const dtxt = (v: number) => String(v).replace(".", ",");

/** O cartão cresce até virar a tela do exercício (View Transition, dica 2) e volta para ele. Sem suporte: troca seca. */
const abrir = (i: number, de?: Element | null) => {
  const ir = () => goEx(i);
  void import("../../lib/dicas/index.ts").then((d) => d.cresceDe(de ?? null, ir, () => document.querySelector<HTMLElement>(".b-aberto"))).catch(ir);
};
const fechar = (i: number) => {
  const ir = () => replace(href("treino", ["ativo"]));
  void import("../../lib/dicas/index.ts").then((d) => d.voltaPara(document.querySelector(`.b-card[data-i="${i}"]`), ir, () => document.querySelector<HTMLElement>(".b-aberto"))).catch(ir);
};

/** #636 O selo "vai": o exercício da vez e, zerado o descanso, o aviso que fica (um padrão só; cor e texto, sem movimento). */
const SeloVai = () => <Dica estado="falta" as="span" cls="b-vai">vai</Dica>;
/** #522 Descanso que corre fora do anel (de outro exercício, ou visto da lista): faixa compacta do padrão novo, com o contador, −15,
 *  +15 e Pular. Tocar no tempo pausa e continua, como no anel. #636 Zerado, a faixa vira o "vai" e fica até o toque. */
function DescansoCompacto() {
  const r = S.session?.rest;
  if (!r) return null;
  const left = C.restLeftMs(r, Date.now()), pausado = r.pausa != null;
  if (C.descansoAcabou(r, Date.now())) return <div class="desc-faixa fim" role="alert">
    <button type="button" class="df-fim" onClick={fimRest} aria-label="Descanso acabou. Toque para dispensar"><i aria-hidden="true" />Descanso acabou</button></div>;
  const nm = S.session.plan.items.find((x: ItemSessao) => x.exerciseId === r.ex)?.nm, hora = C.fmtClock(Math.ceil(left / 1000) * 1000);
  return <div class="desc-faixa" role="group" aria-label={`Descanso${nm ? ` de ${nm}` : ""}`}>
    <button type="button" class="df-t" aria-pressed={pausado} onClick={pausarRest} aria-label={`Descanso: ${hora}${pausado ? ", pausado" : ""}. Toque para ${pausado ? "continuar" : "pausar"}`}>
      <b class="num" role="timer" aria-live="off">{hora}</b><span class="tiny sub">{pausado ? "pausado" : "descanso"}{nm ? ` · ${nm}` : ""}</span></button>
    <Botao cls="mini" onClick={() => adjustRest(-15000)} aria-label="Menos 15 segundos">−15</Botao>
    <Botao cls="mini" onClick={() => adjustRest(15000)} aria-label="Mais 15 segundos">+15</Botao>
    <Botao cls="mini" onClick={skipRest}>Pular</Botao></div>;
}

/** #422 O selo "Novo recorde · e1RM" (animação e troféu) baixa à parte e é pré-carregado ao abrir o cartão: fora do JS inicial (#64). */
let Selo: typeof import("./selo-recorde.tsx").SeloRecorde | undefined;
const carregaSelo = () => { if (!Selo) void import("./selo-recorde.tsx").then((m) => { Selo = m.SeloRecorde; commit(); }, () => {}); };

// ---------- registro: stepper com o fantasma do último treino ----------
/** #522 O que está sendo digitado na carga ou nas reps vai para a sessão (com 300 ms de espera) e volta ao recarregar ou ao voltar pela
 *  mini-barra; confirmar ou cancelar apaga o rascunho. */
let rascunhoT: ReturnType<typeof setTimeout> | undefined;
const guardarDigitado = (chave: string, txt: string | null) => {
  clearTimeout(rascunhoT);
  const grava = () => { if (!S.session) return; S.session.digitando = txt == null ? null : { chave, txt }; saveLocal(); };
  if (txt == null) grava(); else rascunhoT = setTimeout(grava, 300);
};
function Campo({ chave, rot, val, un, fant, passo, rotPasso, aoMudar }: { chave: string; rot: string; val: number; un: string; fant: boolean; passo: number; rotPasso: string; aoMudar: (v: number) => void }) {
  const [txt, setTxtL] = useState<string | null>(() => (S.session?.digitando?.chave === chave ? String(S.session.digitando.txt) : null));
  const setTxt = (v: string | null) => { setTxtL(v); guardarDigitado(chave, v); };
  const arr = useRef<{ x: number; v: number; moveu: boolean } | null>(null), campo = useRef<HTMLInputElement>(null), aberto = txt != null;
  useLayoutEffect(() => { if (aberto) campo.current?.focus?.(); }, [aberto]); // #636 o `autofocus` não vale em campo criado depois: sem isto o teclado não abria
  const mostra = dtxt(val);
  const ok = () => { const n = parseFloat(String(txt).replace(",", ".")); setTxt(null); if (Number.isFinite(n) && n >= 0 && n !== val) aoMudar(n); };
  /** #636 −/+ com o campo aberto: parte do que está digitado e o teclado fica. */
  const passa = (d: number) => {
    const n = txt == null ? val : parseFloat(txt.replace(",", ".")), novo = Math.max(0, Math.round(((Number.isFinite(n) ? n : val) + d) * 100) / 100);
    if (txt != null) setTxt(dtxt(novo));
    aoMudar(novo);
  };
  return <div class={`passo${fant ? " fantasma" : ""}`}>
    <button type="button" class="pb" onClick={() => passa(-passo)} aria-label={`Menos ${rotPasso}`}><Ic n="menos" /></button>
    {txt != null
      ? <div class="pv"><span class="pv-rot">{rot}</span><input ref={campo} class="pv-in num" inputMode="decimal" aria-label={rot} value={txt} onFocus={(e) => e.currentTarget.select?.()} onInput={(e) => setTxt(e.currentTarget.value)} onBlur={ok}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") setTxt(null); }} /></div>
      : <button type="button" class="pv" aria-label={`${rot}: ${mostra}${un}${fant ? ", igual ao último treino" : ""}. Toque para digitar; arraste para os lados para mudar`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); arr.current = { x: e.clientX, v: val, moveu: false }; }}
        onPointerMove={(e) => { const a = arr.current; if (!a) return; const n = Math.trunc((e.clientX - a.x) / 18); if (!n) return; a.x += n * 18; a.v = Math.max(0, a.v + n * passo); a.moveu = true; aoMudar(a.v); }}
        onPointerUp={() => { const a = arr.current; arr.current = null; if (a && !a.moveu) setTxt(mostra); }} onPointerCancel={() => { arr.current = null; }}>
        <span class="pv-rot">{rot}</span><b class="num">{mostra}{un && <small>{un}</small>}</b>
        {fant && <span class="pv-ant"><Ic n="historico" />como no último</span>}</button>}
    <button type="button" class="pb" onClick={() => passa(passo)} aria-label={`Mais ${rotPasso}`}><Ic n="mais" /></button></div>;
}
function Passos({ it, idx, k }: { it: ItemSessao; idx: number; k: number }) {
  const v = valoresSerie(it, k), inc = EXB[it.exerciseId]?.inc ?? 2.5, feita = ensureLogs(it)[k].done;
  const grava = (c: "kg" | "reps") => (x: number) => { mexerSerie(idx, k, c, x); if (feita) toast(`Série ${k + 1} corrigida`); };
  const semCarga = v.kg === 0 && v.kgFantasma; // peso do corpo no último treino: não mostra "0 kg, como no último"
  return <div class={`passos${semCarga ? " so-reps" : ""}`}>{!semCarga && <Campo chave={`${it.exerciseId}:${k}:kg`} rot="Carga" val={v.kg} un=" kg" fant={v.kgFantasma} passo={inc} rotPasso={`${dtxt(inc)} kg`} aoMudar={grava("kg")} />}
    <Campo chave={`${it.exerciseId}:${k}:reps`} rot="Reps · sobrar 1–2" val={v.reps} un="" fant={v.repsFantasma} passo={1} rotPasso="1 repetição" aoMudar={grava("reps")} /></div>;
}

/** #429 Série por tempo: o mesmo stepper da carga e das reps, em segundos (passo 5 s; tocar no número digita). */
export function PassoTempo({ it, idx, k }: { it: ItemSessao; idx: number; k: number }) {
  const l = ensureLogs(it)[k], v = C.lerSegundos(l.seg ?? "") ?? 0;
  return <div class="passos so-reps"><Campo chave={`${it.exerciseId}:${k}:seg`} rot="Tempo" val={v} un=" s" fant={false} passo={5} rotPasso="5 segundos" aoMudar={(x) => mexerTempo(idx, k, x)} /></div>;
}

function UltimoTreino({ it, k }: { it: ItemSessao; k: number }) {
  const exId = it.exerciseId, u = ultimoTreino(exId), porLocal = !!C.historicoPorLocal(exId, S.personalizados), aqui = nomeLugar(S.session.gymId ?? null);
  if (!u.sets) {
    const o = outraAcademiaDe(exId), top = o?.sets.filter((x) => x.kg > 0 && !x.segundos).sort((a, b) => C.epley(b.kg, b.reps) - C.epley(a.kg, a.reps))[0];
    return <section class="ult3" aria-label="Último treino"><p class="ult3-cab"><Ic n="historico" /><span>Primeira vez neste exercício{porLocal ? <> em <b>{aqui}</b></> : ""}</span></p>
      {o && top && <Dica estado="atencao" texto role="note">{C.AVISO_OUTRA_ACADEMIA}: {nomeLugar(o.gymId)} · <span class="num">{kgReps(top.kg, top.reps)}</span></Dica>}</section>;
  }
  const data = u.dia ? `${u.dia.slice(8, 10)}/${u.dia.slice(5, 7)}` : "", onde = porLocal ? nomeLugar(u.gymId) : "";
  return <section class="ult3" aria-label={`Último treino${data ? ", " + data : ""}${onde ? ", " + onde : ""}`}>
    <p class="ult3-cab"><Ic n="historico" /><span>Último treino</span><span class="sub num">{[data, onde].filter(Boolean).join(" · ")}</span></p>
    <ol class="ult3-s">{u.sets.map((x, i) => <li key={i} class={(x.n ?? i + 1) === k + 1 ? "on" : ""} aria-current={(x.n ?? i + 1) === k + 1 ? "true" : undefined}><span class="num">{x.n ?? i + 1}</span><b class="num">{x.segundos ? `${x.segundos} s` : `${fmt(x.kg, x.kg % 1 ? 1 : 0)}×${x.reps}`}</b></li>)}</ol></section>;
}

/** #429 O chip da última série pendente abre um menu curto ("Ir para a série N" e "Remover série N", com "Desfazer" por 5 s). O menu baixa à parte
 *  (lib/ui/menu.tsx fora do JS inicial): até chegar, o chip se comporta como os outros. */
let Rem: typeof import("./chip-remover.tsx").ChipRemover | undefined;
function Trilha({ it, idx, k, set }: { it: ItemSessao; idx: number; k: number; set: (i: number | null) => void }) {
  const logs = ensureLogs(it), cur = logs.findIndex((l) => !l.done), nf = logs.filter((l) => l.done).length, rem = C.serieRemovivel(logs.map((l) => l.done));
  const pct = logs.length > 1 ? Math.round((Math.max(0, nf - 0.5) / (logs.length - 1)) * 100) : 0;
  if (rem >= 0 && !Rem) void import("./chip-remover.tsx").then((m) => { Rem = m.ChipRemover; commit(); }, () => {});
  const cls = (i: number, l: { done: boolean }) => `s-chip${l.done ? " feita" : ""}${i === cur ? " atual" : ""}`;
  const rot = (i: number, l: { done: boolean }) => `Série ${i + 1}: ${l.done ? `feita, ${valoresSerie(it, i).kg} kg × ${valoresSerie(it, i).reps}. Toque para corrigir` : i === cur ? "agora" : "falta"}`;
  const miolo = (i: number, l: { done: boolean }) => <><b class="num">{i + 1}</b>{l.done ? <Ic n="check" /> : i === cur ? <Esporo /> : null}</>;
  return <div class="s-trilha" role="group" aria-label={`Séries: ${nf} de ${logs.length} feitas`}><span class="s-hifa" aria-hidden="true"><i style={`width:${nf ? pct : 0}%`} /></span>
    {logs.map((l, i) => i === rem && Rem
      ? <Rem key={i} n={i + 1} cls={cls(i, l)} selecionado={i === k} rotulo={rot(i, l)} aoIr={() => set(i)} aoRemover={() => { dropSet(idx); set(null); }}>{miolo(i, l)}</Rem>
      : <button type="button" key={i} class={cls(i, l)} aria-pressed={i === k} onClick={() => set(i)} aria-label={rot(i, l)}>{miolo(i, l)}</button>)}
    {logs.length < 12 && <button type="button" class="s-chip s-mais" aria-label="Adicionar uma série" onClick={() => { addSet(idx); set(logs.length); }}><Ic n="mais" /></button>}</div>;
}

function Aberto({ it, idx, desk }: { it: ItemSessao; idx: number; desk: boolean }) {
  const logs = ensureLogs(it), skipped = S.session.skipped[it.exerciseId], items: ItemSessao[] = S.session.plan.items;
  const tempo = usaLinhas(it.exerciseId);
  useEffect(() => { dispensarToast(); carregaSelo(); }, []); // abrir o exercício tira o aviso "Começou…" de cima dos botões
  // #522 a série escolhida (inclusive uma já feita aberta para corrigir) fica na sessão: a volta pela mini-barra e o recarregar caem nela
  const [sel, setSelL] = useState<number | null>(() => (S.session.sel?.ex === it.exerciseId && S.session.sel.k < logs.length ? S.session.sel.k : null));
  const setSel = (v: number | null) => { setSelL(v); S.session.sel = v == null ? null : { ex: it.exerciseId, k: v }; commit(); };
  const [vai, setVai] = useState(false), [volta, setVolta] = useState(false);
  const selOk = sel != null && sel < logs.length ? sel : null; // #429 a série escolhida pode ter saído (removida pelo chip pendente)
  const cur = logs.findIndex((l) => !l.done), k = Math.min(selOk ?? (cur < 0 ? logs.length - 1 : cur), logs.length - 1), editando = selOk != null && !!logs[k]?.done; // sem série escolhida não há edição ("Pronto" sai dela)
  const todos = items.map((x) => ({ exerciseId: x.exerciseId, sets: ensureLogs(x).length, trocado: x.trocado }));
  const pend = C.nextPending(todos, S.session.logs, S.session.skipped, idx, true);
  const p = progress(), ex = EXB[it.exerciseId], cat = C.CATALOG_BY_ID[it.exerciseId];
  const linha = skipped ? <>Não feito</> : editando ? <b>Editando a série {k + 1}</b> : <><b>Série {k + 1} de {logs.length}</b> · {it.reps[0]}–{it.reps[1]}</>; // #636 cabe numa linha em 390
  // #421/#429 descanso só no anel do palco, também depois da última série (a faixa antiga saiu)
  const rest = S.session.rest, doItem = C.restDe(rest, it.exerciseId) && !skipped && !editando;
  const descanso = doItem && !rest!.visto; // #640 zerou: o anel fica até o "Vai!" passar; depois, a linha
  const acabou = descanso && C.descansoAcabou(rest, Date.now());
  const nSerie = cur + 1, prox = cur >= 0 ? `série ${nSerie}` : pend >= 0 ? "próximo exercício" : "terminar";
  // #422 e1RM ao vivo, recorde oculto (D-02 §2.5): recalcula a cada −, +, arraste ou fantasma; o selo só existe quando bate
  const calcSelo = () => { const v = valoresSerie(it, k); return !tempo && !skipped && !descanso ? C.seloRecorde({ kg: v.kg, reps: v.reps }, recordeAntes(it.exerciseId), feitasMenos(it.exerciseId, k)) : null; };
  const selo = calcSelo();
  useEffect(() => { if (avisoAoAbrir) { toast(avisoAoAbrir); avisoAoAbrir = ""; } }, []); // #636 o recorde da série que fez avançar
  /** #636 "Feito": se era a última série, o treino vai sozinho para o próximo pendente e o descanso segue na faixa. */
  const concluir = (e: { currentTarget: Element }) => {
    if (avancou.para === idx && Date.now() - avancou.em < 500) return; // o 2º toque de um toque duplo cairia no "Feito" do próximo
    const bateu = calcSelo(); // lido agora: o que foi digitado acabou de entrar
    const antes = logs[k].done; toggleSet(idx, k); setSel(null); if (!antes && logs[k].done) pulsar(e.currentTarget);
    if (antes || !logs[k].done) return;
    const aviso = bateu?.bate ? `Novo recorde · e1RM ${fmt(bateu.e1rm, 1)} kg` : "";
    const prox = C.proximoAoConcluir(todos, S.session.logs, S.session.skipped, idx);
    if (prox < 0) { if (aviso) toast(aviso); return; }
    avancou = { para: prox, em: Date.now() }; avisoAoAbrir = aviso; goEx(prox); focarFeito();
  };
  useEffect(() => { // #640 "Vai!" no anel; depois o anel sai, a onda volta e o foco vai à ação da série que vem
    if (!acabou) return;
    setVai(true);
    const reduz = matchMedia("(prefers-reduced-motion:reduce)").matches;
    const t = setTimeout(() => {
      if (S.session.rest) S.session.rest.visto = true;
      commit(); setVai(false);
      if (!reduz) { setVolta(true); setTimeout(() => setVolta(false), 850); }
      focarFeito();
    }, reduz ? 400 : 700);
    return () => { clearTimeout(t); setVai(false); };
  }, [acabou]);
  let acoes;
  if (skipped) acoes = null;
  else if (descanso) acoes = <div class="b-acoes tres"><Botao cls="mini" disabled={acabou} onClick={() => adjustRest(-15000)} aria-label="Menos 15 segundos">−15</Botao>
    {cur >= 0 ? <Botao v="pri" grande cheio onClick={() => { skipRest(); focarFeito(); }}>Começar série {nSerie}</Botao>
      : pend >= 0 ? <Botao v="pri" grande cheio data-feito onClick={(e) => { skipRest(); abrir(pend, e.currentTarget); }}>Próximo exercício<Ic n="avancar" /></Botao>
      : <Botao v="pri" grande cheio data-feito onClick={() => { skipRest(); openFinish(); }}>Terminar treino</Botao>}
    <Botao cls="mini" disabled={acabou} onClick={() => adjustRest(15000)} aria-label="Mais 15 segundos">+15</Botao></div>;
  else if (editando) acoes = <div class="b-acoes dois"><Botao v="perigo" grande cheio onClick={() => { toggleSet(idx, k); setSel(null); }}><Ic n="repetir" /><span>Desfazer</span></Botao>
    <Botao v="pri" grande cheio onClick={() => setSel(cur < 0 ? null : cur)}>{cur < 0 ? "Pronto" : `Ir à série ${cur + 1}`}</Botao></div>;
  else if (cur < 0 && pend >= 0) acoes = <div class="b-acoes"><Botao v="pri" grande cheio data-feito onClick={(e) => abrir(pend, e.currentTarget)}>Próximo exercício<Ic n="avancar" /></Botao></div>;
  else if (cur < 0) acoes = <div class="b-acoes"><Botao v="pri" grande cheio data-feito onClick={openFinish}><Ic n="check" /><span>Terminar treino ({p.setsDone} séries)</span></Botao></div>;
  else acoes = <div class="b-acoes"><Botao v="pri" grande cheio data-feito data-uso="registrar_serie" onClick={concluir}><Ic n="check" /><span>Feito</span></Botao></div>;
  return <article class={`b-aberto vidro${desk ? " no-lado" : ""}${volta ? " volta" : ""}`} role="dialog" aria-label={it.nm}>
    <header class="b-cab">{!desk && <BotaoIcone rotulo="Voltar à lista do treino" onClick={() => fechar(idx)}><Ic n="voltar" /></BotaoIcone>}
      <div class="b-tit"><h2>{it.nm}</h2><p class="num">{linha}</p></div>
      {!it.trocado && (skipped || cur >= 0) && <BotaoIcone rotulo="Trocar exercício" onClick={() => openSwap(idx)}><Ic n="trocar" /></BotaoIcone>}
      <BotaoIcone aria-pressed={apoiado} rotulo="Celular apoiado: fonte grande e tela acesa" onClick={alternarApoiado}><Ic n="apoiado" /></BotaoIcone>
      <BotaoIcone rotulo={`Mais opções de ${it.nm}`} icone="more" onClick={() => maisDoExercicio(idx)} /></header>
    {skipped ? <div class="b-naofiz"><Dica estado="atencao" texto role="status">Não fiz · {REASON_TXT[skipped] ?? skipped}</Dica><Botao onClick={() => desfazerNaoFiz(it.exerciseId)}><Ic n="repetir" />Desfazer</Botao></div> : <>
      <figure class={`ex-palco${descanso ? " em-desc" : ""}`}>{!descanso && <Clipe key={it.exerciseId} id={it.exerciseId} tardio reserva={<SemFoto size={96} />} />}{!descanso && <button type="button" class="ex-palco-bt" aria-label={`Como fazer ${it.nm}`} onClick={() => openComoFazer(it.exerciseId)} />}{descanso && <div class="ex-desc"><AnelDescanso prox={prox} vai={vai} plan={it.rest} /></div>}
        {selo?.bate && Selo && <Selo chave={`${it.exerciseId}:${k}`} e1rm={selo.e1rm} antes={selo.antes} />}<figcaption class="ex-leg"><span class="mus"><i aria-hidden="true" />{mName(it.muscle)}</span>{it.trocado && <span class="mus aj">trocado</span>}{it.manual && <span class="mus aj">seu · em revisão</span>}{it.personalizado && <SeloPersonalizado />}</figcaption></figure>
      {C.temSeletorMedida(it.exerciseId) && <Seg cls="tl-medida" label="Registrar por" opts={[["tempo", "Tempo"], ["reps", "Reps"]] as [C.ModoSerie, string][]} value={modoDe(it.exerciseId)} onPick={(v) => setModo(idx, v)} />}
      {tempo && <RefsTempo exId={it.exerciseId} />}
      <Trilha it={it} idx={idx} k={k} set={setSel} /><UltimoTreino it={it} k={k} />{logs[k]?.modo === "tempo" ? <PassoTempo it={it} idx={idx} k={k} /> : <Passos it={it} idx={idx} k={k} />}</>}
    {!descanso && <DescansoCompacto />}
    {acoes}
  </article>;
}
/** #636 Quando o avanço sozinho aconteceu e o aviso que espera o cartão novo abrir (abrir um cartão tira os avisos). */
let avancou = { para: -1, em: 0 }, avisoAoAbrir = "";
/** O foco volta ao "Feito" da série que vem (o botão troca de lugar com "Começar série N" no mesmo render). */
const focarFeito = () => { setTimeout(() => document.querySelector<HTMLElement>("[data-feito]")?.focus(), 60); };
function alternarApoiado() {
  apoiado = !apoiado;
  if (apoiado) { void keepAwake(); if (!("wakeLock" in navigator)) toast("Este aparelho não segura a tela acesa: deixe-a ligada nos ajustes"); }
  commit();
}

// ---------- lista da sessão ----------
/** `vez` (#636): o exercício atual, o próximo a fazer ("vai"). `coberto`: há um exercício aberto por cima da lista. */
function Cartao({ it, idx, vez, parceiro, coberto }: { it: ItemSessao; idx: number; vez: number; parceiro?: string; coberto: boolean }) {
  const { d, n, skipped } = stat(it), feito = d >= n && n > 0, logs = ensureLogs(it), k = Math.min(Math.max(logs.findIndex((l) => !l.done), 0), logs.length - 1), v = valoresSerie(it, k);
  const selos = C.selosDoItem(it, parceiro);
  const est = feito ? <Dica estado="feito" as="span">feito</Dica> : skipped ? <Dica estado="atencao" as="span">não fiz</Dica> : idx === vez ? <SeloVai /> : null;
  return <li><CartaoBase cls={`b-card${idx === vez ? " atual" : ""}${feito ? " feito" : ""}${skipped ? " skipped" : ""}`} data-i={idx} onClick={(e) => abrir(idx, e.currentTarget as HTMLElement)} aria-label={`${it.nm}: ${d} de ${n} séries. Abrir`}>
    <MiniClipe key={it.exerciseId} cls="b-mini" id={it.exerciseId} size={40} anima coberto={coberto} />
    <span class="b-txt"><b>{it.nm}</b><span class="sub small num">{d} de {n} séries{!skipped && v.kg ? ` · ${kgReps(v.kg, v.reps)}` : ""}</span>
      {(est || selos.length > 0) && <span class="b-selos">{est}{selos.map((s) => <Dica key={s.id} estado={s.estado} as="span">{s.texto}</Dica>)}</span>}</span></CartaoBase></li>;
}

/** #422 No fim: "Recordes de hoje (e1RM)", só as séries que passaram o recorde (regra do core). */
function RecordesHoje() {
  const prs = buildSummary(Date.now()).prs.filter((x) => x.kind === "e1rm");
  if (!prs.length) return null;
  return <div class="fim-pr"><p class="pv-rot">Recordes de hoje (e1RM)</p><ul>{prs.map((x) => <li key={x.exerciseId}><span>{EXB[x.exerciseId]?.nm ?? x.exerciseId}</span><b class="num">{fmt(x.value, 1)} kg</b><span class="sub small num">antes {fmt(x.prev, 1)}</span></li>)}</ul></div>;
}
function Fim({ revendo, desk }: { revendo: () => void; desk: boolean }) {
  const p = progress(), vol = Object.values(currentSets()).flat().reduce((a, x) => a + x.kg * x.reps, 0);
  return <div class="mt-fim"><div class="fim-ok"><Ic n="check" /></div><h1>Treino feito</h1><p class="sub">{S.session.plan.name}</p>
    <dl class="fim-n"><div><dt>Séries</dt><dd class="num">{p.setsDone}</dd></div><div><dt>Volume</dt><dd class="num">{fmt(vol)} kg</dd></div><div><dt>Tempo</dt><dd class="num"><Relogio /></dd></div></dl>
    <RecordesHoje />
    {desk && <Botao v="pri" onClick={openFinish}><Ic n="check" /><span>Terminar treino ({p.setsDone} séries)</span></Botao>}
    <Botao v="texto" onClick={revendo}>Rever os exercícios</Botao></div>;
}

export function Timeline({ idx }: { idx: number | null }) {
  useTick();
  const desk = useDesk(), [revendo, setRevendo] = useState(false);
  useEffect(() => { document.documentElement.classList.add("modo-on"); return () => document.documentElement.classList.remove("modo-on"); }, []);
  const cur = idx != null && S.session ? Math.min(Math.max(idx, 0), S.session.plan.items.length - 1) : curIdx();
  useEffect(() => { if (running()) setCur(cur); }, [cur]);
  useEffect(() => {
    const m = document.querySelector<HTMLElement>(".mt-modo"); if (!m) return undefined;
    const solta = [ligarArrastoMinimizar(m), ligarTeclado(m)];
    return () => solta.forEach((f) => f());
  }, [running()]);
  useEffect(() => { document.documentElement.style.setProperty("--modo-foot", "112px"); return () => { document.documentElement.style.removeProperty("--modo-foot"); }; }, []);
  if (!running()) return <CartaoBase style="margin-top:12px"><h1>Treino encerrado</h1><p class="small sub" style="margin:6px 0 12px">Não há treino em andamento.</p><Botao v="pri" href="#treino">Ver o treino de hoje</Botao></CartaoBase>;
  const s = S.session, items: ItemSessao[] = s.plan.items, p = progress();
  const tudo = p.setsDone > 0 && C.nextPending(items.map((x) => ({ exerciseId: x.exerciseId, sets: ensureLogs(x).length, trocado: x.trocado })), s.logs, s.skipped, 0) < 0;
  const fim = tudo && idx == null && !revendo;
  const aberto = idx != null ? cur : desk && !fim ? cur : null;
  const vs = C.sessionVolumeVsAvg(currentSets(), pastAll()), vol = Object.values(currentSets()).flat().reduce((a, x) => a + x.kg * x.reps, 0);
  const pct = p.setsTotal ? Math.round((p.setsDone / p.setsTotal) * 100) : 0;
  const topo = <>{!desk && <span class="mt-alca" aria-hidden="true" />}<header class="mt-topo"><BotaoIcone rotulo="Minimizar treino: ele segue rodando na barra de baixo" onClick={minimizar}><Ic n="minimizar" /></BotaoIcone>
      <div class="mt-prog"><h1 class="b-sess">{s.plan.name}</h1><p class="sub small num"><span>{p.setsDone} de {p.setsTotal} séries</span> · <Relogio /></p>
        {vol > 0 && <p class="tiny sub num">{fmt(vol)} kg{vs.pct != null && <> ({vs.pct >= 0 ? "+" : ""}{vs.pct}% vs média)</>}</p>}</div>
      <Botao onClick={openFinish}>Terminar</Botao><BotaoMenu /></header>
    <Barra pct={pct} rotulo="Séries feitas" fina />
    {S.ui.avisoSessao && <div class="tl-dica"><Dica estado="atencao" texto role="status">{S.ui.avisoSessao}</Dica><Botao v="texto" onClick={() => { S.ui.avisoSessao = null; commit(); }}>Entendi</Botao></div>}</>;
  const parceiroDe = (it: ItemSessao) => (it.par ? items.find((x) => x !== it && x.par?.[0] === it.par![0])?.nm : undefined);
  const vez = C.nextPending(items.map((x) => ({ exerciseId: x.exerciseId, sets: ensureLogs(x).length, trocado: x.trocado })), s.logs, s.skipped, cur);
  const lista = <ol class="b-lista">{items.map((it, i) => <Cartao key={it.exerciseId + i} it={it} idx={i} vez={vez} parceiro={parceiroDe(it)} coberto={aberto != null && !desk} />)}</ol>;
  // #429 (decisão do dono): sem o botão fixo "Abrir <exercício>"; o cartão "agora" é o alvo. Com série em andamento, só um "Continuar ·
  // série N" curto; tudo feito, o Terminar.
  const logsCur = items[cur] ? ensureLogs(items[cur]) : [], feitasCur = logsCur.filter((l) => l.done).length, nCur = logsCur.findIndex((l) => !l.done) + 1;
  const continuar = !tudo && feitasCur > 0 && nCur > 0 && !s.skipped[items[cur].exerciseId];
  const barra = tudo ? <div class="mt-barra vidro um"><Botao v="pri" grande cheio onClick={openFinish}><Ic n="check" /><span>Terminar treino ({p.setsDone} séries)</span></Botao></div>
    : continuar ? <div class="mt-continuar"><Botao v="pri" grande onClick={(e) => abrir(cur, e.currentTarget)}>Continuar · série {nCur}</Botao></div> : null;
  return <div class={`modo mt-modo${desk ? " desk" : ""}${apoiado ? " apoiado" : ""}`} role="region" aria-label="Modo treino">
    {desk ? <div class="mt-desk"><aside class="mt-side vidro">{topo}{lista}</aside>
      <div class="mt-col">{aberto != null ? <Aberto key={items[aberto].exerciseId + aberto} it={items[aberto]} idx={aberto} desk /> : <Fim desk={desk} revendo={() => setRevendo(true)} />}</div></div>
      : <><div class={`mt mt-b${aberto == null && barra ? " com-barra" : ""}`}>{topo}{fim ? <Fim desk={desk} revendo={() => setRevendo(true)} /> : <><DescansoCompacto />{lista}<p class="sub small b-dica">Toque no exercício: a imagem, as séries e o registro abrem juntos.</p></>}</div>
        {aberto == null && barra}
        {aberto != null && <><div class="b-fundo" onClick={() => fechar(aberto)} /><Aberto key={items[aberto].exerciseId + aberto} it={items[aberto]} idx={aberto} desk={false} /></>}</>}
  </div>;
}
