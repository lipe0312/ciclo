// Modo treino (#420, D-02 §2.3): lista de cartões da sessão; o exercício abre do próprio cartão numa tela só (imagem, chips das séries,
// último treino, registro com o fantasma do último treino e o botão principal), sem alternar vistas. Sair (×) não encerra: a mini-barra leva de volta.
import type { JSX } from "preact";
import type { ItemSessao } from "@ciclo/core/sessao-dia";
import { useEffect, useRef, useState } from "preact/hooks";
import { C, S, commit } from "../../lib/store/index.ts";
import { EXB, mName, nomeLugar, suggestFor } from "../../lib/store/regras.ts";
import { Icon, Seg } from "../../lib/ui/index.tsx";
import { SemFoto } from "../../lib/sem-foto/index.tsx";
import { fmt } from "../../lib/util.ts";
import { Relogio, useTick } from "./relogio.tsx";
/** #417 dica 1: concluir a série pulsa o botão tocado (lib/dicas baixa à parte: o Treino está no pacote inicial). Só pulsa se a série
 *  gravou de fato (`l.done` virou true): com a validação recusando ("Preencha as repetições"), nada pulsa. */
const pulsar = (el: Element) => { void import("../../lib/dicas/index.ts").then((d) => d.pulsa(el)); };
import { BotaoMenu, openEdit, openComoFazer, openFinish, openSkip, openSwap } from "./abrir.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { toast } from "../../lib/ui/index.tsx";
import { dispensarToast } from "../../lib/aviso/toast.tsx";
import { go, href, replace } from "../../lib/roteador/index.ts";
import "./treino.css";
import { MediaBox } from "./midia.tsx";
import { InfoPersonalizado, SeloPersonalizado } from "./personalizado.tsx";
import { REASON_TXT, addSet, adjustRest, cancelarTreino, fimRest, pausarRest, curIdx, currentSets, doneSets, dropSet, editedSet, ensureLogs, goEx, keepAwake, mexerSerie, modoDe, onTick, outraAcademiaDe, pastAll, pastOf, progress, refsOf, running, setCur, setModo, skipRest, toggleSet, ultimoTreino, usaLinhas, valoresSerie } from "./sessao.ts";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Cartao as CartaoBase } from "../../lib/ui/cartao.tsx";
import { Barra } from "../../lib/ui/barra.tsx";

const kgReps = (kg: number, reps: number) => `${fmt(kg, kg % 1 ? 1 : 0)} kg × ${fmt(reps, reps % 1 ? 1 : 0)}`;


/** Contagem do descanso: grande, +15/−15 e pular. */
function Descanso() {
  useTick();
  const r = S.session.rest, left = r ? Math.ceil(C.restLeftMs(r, Date.now()) / 1000) : 0;
  if (!r) return null;
  const pausado = r.pausa != null;
  return <div class={`tl-rest ${left <= 0 && !pausado ? "done" : ""}`} role="group" aria-label="Descanso">
    <span class="tl-rest-t num" role="timer" aria-live="off">{left > 0 || pausado ? C.fmtClock(left * 1000) : "Vai!"}{pausado && <small class="tiny sub"> pausado</small>}</span>
    <Botao onClick={() => adjustRest(-15000)} aria-label="Menos 15 segundos">−15</Botao>
    <Botao onClick={() => adjustRest(15000)} aria-label="Mais 15 segundos">+15</Botao>
    <Botao onClick={skipRest}>Pular</Botao></div>;
}

/** #421 (D-02 §2.7) O anel de 170 px no palco: esvazia por `stroke-dashoffset` a cada 250 ms; tocar pausa e continua. Só o traço e o texto mudam.
 *  Na volta ("vai") enche de novo no destaque e diz "Vai!" com a série que vem. */
function AnelDescanso({ n, vai, plan }: { n: number; vai: boolean; plan: number }) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((x) => x + 1), 250); return () => clearInterval(t); }, []);
  if (!S.session.rest) return null;
  if (S.session.rest.total == null) S.session.rest = C.fixarTotal(S.session.rest, Date.now(), plan);
  const r = S.session.rest;
  const left = C.restLeftMs(r, Date.now()), pausado = r.pausa != null, off = vai ? 0 : Math.round(100 * (1 - C.restFraction(left, C.restTotalMs(r, Date.now(), plan))) * 10) / 10;
  const hora = C.fmtClock(Math.ceil(left / 1000) * 1000);
  return <button type="button" class={`desc${vai ? " vai" : ""}${pausado ? " pausa" : ""}`} aria-pressed={pausado} disabled={vai}
    aria-label={vai ? `Vai! Série ${n}` : `Descanso: ${hora}${pausado ? ", pausado" : ""}. Toque para ${pausado ? "continuar" : "pausar"}`} onClick={pausarRest}>
    <svg class="anel-d" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><circle class="ad-t" cx="50" cy="50" r="44" /><circle class="ad-v" cx="50" cy="50" r="44" pathLength="100" style={`stroke-dashoffset:${off}`} /></svg>
    <span class="ad-n" role={vai ? "status" : "timer"} aria-live={vai ? "assertive" : "off"}><b class="num">{vai ? "Vai!" : hora}</b><span>{vai ? `série ${n}` : pausado ? "pausado" : "descanso"}</span></span></button>;
}

/** #106 alvo do item: "3 × 30–60 s" nos de tempo; "3 × 8–12" nos de reps. */
export function alvoTxt(it: C.PlanItem) {
  if (modoDe(it.exerciseId) !== "tempo") return `${it.sets} × ${it.reps[0]}–${it.reps[1]}`;
  return C.medidaDe(it.exerciseId) === "tempo" ? `${it.sets} × ${it.reps[0]}–${it.reps[1]} s` : `${it.sets} séries por tempo`;
}

/** #248 De qual academia são a "última vez" e os recordes (só máquina e polia; halter, barra e peso do corpo valem em qualquer lugar). */
function LugarRefs({ exId }: { exId: string }) {
  if (!C.historicoPorLocal(exId, S.personalizados)) return null;
  const aqui = nomeLugar(S.session.gymId ?? null);
  return <p class="tiny sub refs-lugar" style="margin-top:8px">Histórico de <b>{aqui}</b>: este aparelho tem carga própria em cada academia.</p>;
}
/** #248 Primeira vez no aparelho nesta academia: sem referência aqui, só a carga de outra para conferir. */
function PrimeiraVezAqui({ exId }: { exId: string }) {
  const o = outraAcademiaDe(exId), aqui = nomeLugar(S.session.gymId ?? null);
  const top = o?.sets.filter((x) => x.kg > 0 && !x.segundos).sort((a, b) => C.epley(b.kg, b.reps) - C.epley(a.kg, a.reps))[0];
  return <p class="tiny sub" style="margin-top:8px">Primeira vez neste aparelho em <b>{aqui}</b>: sem referência ainda.{o && top ? <> {C.AVISO_OUTRA_ACADEMIA}. Em {nomeLugar(o.gymId)} você fez <span class="num">{kgReps(top.kg, top.reps)}</span>.</> : null} O app aprende daqui.</p>;
}

/** #106 Referências por tempo: maior tempo da última vez, melhor tempo e o melhor de hoje. */
function RefsTempo({ exId }: { exId: string }) {
  const r = C.refsTempo(pastOf(exId)), hoje = C.refsTempo([doneSets(exId)]);
  if (!r) return <><LugarRefs exId={exId} /><p class="tiny sub" style="margin-top:8px">Primeira vez por tempo neste exercício: sem referência ainda.</p></>;
  return <><LugarRefs exId={exId} /><dl class="refs num" aria-label="Referências de tempo">
    <div><dt>Última vez</dt><dd>{C.fmtSegundos(r.ultimo)}</dd><dd class="tiny sub">maior de {r.series} séries</dd></div>
    <div><dt>Melhor tempo</dt><dd>{C.fmtSegundos(r.melhor)}</dd><dd class="tiny sub">de todas as sessões</dd></div>
    <div><dt>Hoje</dt><dd>{hoje ? C.fmtSegundos(hoje.ultimo) : "—"}</dd><dd class="tiny sub">{hoje && hoje.ultimo > r.melhor ? "recorde" : "maior série feita"}</dd></div></dl></>;
}

/** Médias e referências do exercício: última vez, média das últimas 4, melhor marca e e1RM de hoje. */
function Refs({ exId }: { exId: string }) {
  if (modoDe(exId) === "tempo") return <RefsTempo exId={exId} />;
  const r = refsOf(exId), today = C.setStats(doneSets(exId));
  if (!r.last) return C.historicoPorLocal(exId, S.personalizados) ? <PrimeiraVezAqui exId={exId} /> : <p class="tiny sub" style="margin-top:8px">Primeira vez neste exercício: sem referência ainda. O app aprende daqui.</p>;
  return <><LugarRefs exId={exId} /><dl class="refs num" aria-label="Médias e referências">
    <div><dt>Última vez</dt><dd>{kgReps(r.last.avgKg, r.last.avgReps)}</dd><dd class="tiny sub">média das {r.last.n} séries</dd></div>
    <div><dt>Últimas {r.avg4!.sessions}</dt><dd>{kgReps(r.avg4!.avgKg, r.avg4!.avgReps)}</dd><dd class="tiny sub">média por série</dd></div>
    <div><dt>Melhor marca</dt><dd>{r.best ? kgReps(r.best.kg, r.best.reps) : "—"}</dd><dd class="tiny sub">{r.best ? `e1RM ${fmt(r.best.e1rm, 1)} kg` : "sem série que valha"}</dd></div>
    <div><dt>e1RM hoje</dt><dd>{today?.bestE1rm != null ? `${fmt(today.bestE1rm, 1)} kg` : "—"}</dd><dd class="tiny sub">{today?.bestE1rm != null && C.e1rmBateRecorde(today.bestE1rm, r.best?.e1rm) ? "recorde" : "melhor série feita"}</dd></div></dl></>;
}

/** Séries do exercício atual. #106: medida "ambos" ganha o seletor Tempo | Reps; série por tempo tem um campo só (segundos). */
export function SetRows({ idx, it }: { idx: number; it: C.PlanItem }) {
  const logs = ensureLogs(it), lastSets = pastOf(it.exerciseId)[0]; // a mesma série da sessão anterior, ao lado de cada linha
  const prevTxt = (x: C.SetLog) => C.ehSerieTempo(x) || !(x.kg > 0) ? C.fmtSerie(x) : kgReps(x.kg, x.reps);
  /** #106 a última vez em outra unidade (ex.: reps com o campo em tempo) vem esmaecida e com a unidade na frente. */
  const prev = (k: number) => {
    const x = lastSets?.[k]; if (!x) return <span class="prev tiny sub">—</span>;
    const era: C.ModoSerie = C.ehSerieTempo(x) ? "tempo" : "reps", agora: C.ModoSerie = logs[k].modo === "tempo" ? "tempo" : "reps";
    return era === agora ? <span class="prev tiny sub">{prevTxt(x)}</span> : <span class="prev tiny sub outra">{era === "tempo" ? "tempo " : x.kg > 0 ? "reps: " : ""}{prevTxt(x)}</span>;
  };
  const modo = modoDe(it.exerciseId), tempo = (k: number) => logs[k].modo === "tempo";
  const algumTempo = logs.some((l) => l.modo === "tempo"), algumReps = logs.some((l) => l.modo !== "tempo");
  return <div class="tl-sets">
    {C.temSeletorMedida(it.exerciseId) && <Seg cls="tl-medida" label="Registrar por" opts={[["tempo", "Tempo"], ["reps", "Reps"]] as [C.ModoSerie, string][]} value={modo} onPick={(v) => setModo(idx, v)} />}
    {algumReps && <div class="tl-set head tiny sub" aria-hidden="true"><span>#</span><span>última</span><span>kg</span><span>reps</span><span /></div>}
    {algumTempo && !algumReps && <div class="tl-set tempo head tiny sub" aria-hidden="true"><span>#</span><span>última</span><span>tempo (s)</span><span /></div>}
    {logs.map((l, k) => <div key={k} class={`tl-set num ${tempo(k) ? "tempo" : ""} ${l.done ? "done" : ""}`}>
      <span class="sub">{k + 1}</span>{prev(k)}
      {tempo(k) ? <span class="tl-seg"><input class="input" inputMode="numeric" aria-label={`tempo série ${k + 1} (segundos)`} placeholder="30" value={C.lerSegundos(l.seg ?? "") != null ? String(C.lerSegundos(l.seg ?? "")) : l.seg} onFocus={() => { const v = C.lerSegundos(l.seg ?? ""); if (v != null) l.segOk = String(v); }} onInput={(e) => { l.seg = e.currentTarget.value; }} onBlur={() => editedSet(idx, k)} /><span class="tl-suf small sub" aria-hidden="true">s</span></span>
        : <><input class="input" inputMode="decimal" aria-label={`kg série ${k + 1}`} value={l.kg} onInput={(e) => { l.kg = e.currentTarget.value; }} onBlur={() => editedSet(idx, k)} />
      <input class="input" inputMode="numeric" aria-label={`reps série ${k + 1}`} value={l.reps} onInput={(e) => { l.reps = e.currentTarget.value; }} onBlur={() => editedSet(idx, k)} /></>}
      <button type="button" class="ck" data-feito={!l.done && logs.findIndex((x) => !x.done) === k ? "" : undefined} aria-pressed={l.done} onClick={(e) => { const antes = l.done; toggleSet(idx, k); if (!antes && l.done) pulsar(e.currentTarget); }} aria-label={l.done ? `Desfazer série ${k + 1}` : `Concluir série ${k + 1}`}><Icon id="check" /></button></div>)}
    {algumTempo && <p class="tiny sub tl-dica">Tempo em segundos (ex.: 45 ou 90).</p>}
    <div class="row wrapx" style="gap:8px"><Botao onClick={() => addSet(idx)}><Icon id="plus" />série</Botao>
      {logs.length > 1 && !logs[logs.length - 1].done && <Botao v="texto" onClick={() => dropSet(idx)}>− série</Botao>}</div></div>;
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
const stat = (it: ItemSessao) => { const logs = S.session.logs[it.exerciseId] ?? [], d = logs.filter((l: { done: boolean }) => l.done).length, n = Math.max(it.sets, logs.length); return { d, n, skipped: S.session.skipped[it.exerciseId] }; };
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

// ---------- sheets: Trocar e Sair ----------
function Trocar({ idx }: { idx: number }) {
  const items: ItemSessao[] = S.session.plan.items;
  return <><SheetHead kicker="Trocar" title="Ir para outro exercício" />
    <ul class="tr-lista">{items.map((x, i) => { const st = stat(x); return <li key={x.exerciseId + i}><button type="button" class={`tr-b${i === idx ? " atual" : ""}`} aria-current={i === idx ? "true" : undefined}
      onClick={() => { closeSheet(); goEx(i); }}><b>{x.nm}</b><span class="sub small num">{st.d} de {st.n} séries{i === idx ? " · agora" : ""}</span></button></li>; })}</ul>
    {items[idx]?.alts.length > 0 && <Botao cheio style="margin-top:12px" onClick={() => openSwap(idx)}><Ic n="trocar" />Substituir {items[idx].nm}</Botao>}</>;
}
function Sair() {
  const [conf, setConf] = useState(false);
  const p = progress();
  if (conf) return <><SheetHead kicker="Sair do treino" title="Descartar este treino?" />
    <p class="small sub" style="margin:6px 0 14px">{p.setsDone ? `As ${p.setsDone} séries registradas saem do histórico e do volume da semana.` : "Nada foi registrado ainda."} O dia volta a pendente.</p>
    <div class="row" style="gap:8px"><Botao style="flex:1" onClick={() => setConf(false)}>Voltar</Botao>
      <Botao v="perigo" style="flex:1" onClick={() => { closeSheet(); void cancelarTreino(); }}>Sim, descartar</Botao></div></>;
  return <><SheetHead kicker="Sair do treino" title="Sair do treino?" />
    <p class="small sub" style="margin:6px 0 14px">Você fez {p.setsDone} de {p.setsTotal} séries. O que já fez fica salvo.</p>
    <div class="stack" style="gap:8px"><Botao v="pri" cheio onClick={closeSheet}>Continuar treino</Botao>
      <Botao cheio onClick={() => { closeSheet(); go("#treino"); toast("Salvo no aparelho · volte pela barra do treino"); }}>Salvar e sair</Botao>
      <Botao v="perigo" cheio onClick={() => setConf(true)}>Descartar este treino</Botao></div></>;
}
const sair = () => openSheet(() => <Sair />);
const trocar = (idx: number) => openSheet(() => <Trocar idx={idx} />);

// ---------- registro: stepper com o fantasma do último treino ----------
function Campo({ rot, val, un, fant, passo, rotPasso, aoMudar }: { rot: string; val: number; un: string; fant: boolean; passo: number; rotPasso: string; aoMudar: (v: number) => void }) {
  const [txt, setTxt] = useState<string | null>(null);
  const arr = useRef<{ x: number; v: number; moveu: boolean } | null>(null);
  const mostra = dtxt(val);
  const ok = () => { const n = parseFloat(String(txt).replace(",", ".")); setTxt(null); if (Number.isFinite(n) && n >= 0 && n !== val) aoMudar(n); };
  return <div class={`passo${fant ? " fantasma" : ""}`}>
    <button type="button" class="pb" onClick={() => aoMudar(Math.max(0, val - passo))} aria-label={`Menos ${rotPasso}`}><Ic n="menos" /></button>
    {txt != null
      ? <div class="pv"><span class="kicker">{rot}</span><input class="pv-in num" inputMode="decimal" autoFocus aria-label={rot} value={txt} onInput={(e) => setTxt(e.currentTarget.value)} onBlur={ok}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") setTxt(null); }} /></div>
      : <button type="button" class="pv" aria-label={`${rot}: ${mostra}${un}${fant ? ", igual ao último treino" : ""}. Toque para digitar; arraste para os lados para mudar`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); arr.current = { x: e.clientX, v: val, moveu: false }; }}
        onPointerMove={(e) => { const a = arr.current; if (!a) return; const n = Math.trunc((e.clientX - a.x) / 18); if (!n) return; a.x += n * 18; a.v = Math.max(0, a.v + n * passo); a.moveu = true; aoMudar(a.v); }}
        onPointerUp={() => { const a = arr.current; arr.current = null; if (a && !a.moveu) setTxt(mostra); }} onPointerCancel={() => { arr.current = null; }}>
        <span class="kicker">{rot}</span><b class="num">{mostra}{un && <small>{un}</small>}</b>
        {fant && <span class="pv-ant"><Ic n="historico" />como no último</span>}</button>}
    <button type="button" class="pb" onClick={() => aoMudar(val + passo)} aria-label={`Mais ${rotPasso}`}><Ic n="mais" /></button></div>;
}
function Passos({ it, idx, k }: { it: ItemSessao; idx: number; k: number }) {
  const v = valoresSerie(it, k), inc = EXB[it.exerciseId]?.inc ?? 2.5, feita = ensureLogs(it)[k].done;
  const grava = (c: "kg" | "reps") => (x: number) => { mexerSerie(idx, k, c, x); if (feita) toast(`Série ${k + 1} corrigida`); };
  const semCarga = v.kg === 0 && v.kgFantasma; // peso do corpo no último treino: não mostra "0 kg, como no último"
  return <div class={`passos${semCarga ? " so-reps" : ""}`}>{!semCarga && <Campo rot="Carga" val={v.kg} un=" kg" fant={v.kgFantasma} passo={inc} rotPasso={`${dtxt(inc)} kg`} aoMudar={grava("kg")} />}
    <Campo rot="Reps · sobrar 1–2" val={v.reps} un="" fant={v.repsFantasma} passo={1} rotPasso="1 repetição" aoMudar={grava("reps")} /></div>;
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

function Trilha({ it, idx, k, set }: { it: ItemSessao; idx: number; k: number; set: (i: number | null) => void }) {
  const logs = ensureLogs(it), cur = logs.findIndex((l) => !l.done), nf = logs.filter((l) => l.done).length;
  const pct = logs.length > 1 ? Math.round((Math.max(0, nf - 0.5) / (logs.length - 1)) * 100) : 0;
  return <div class="s-trilha" role="group" aria-label={`Séries: ${nf} de ${logs.length} feitas`}><span class="s-hifa" aria-hidden="true"><i style={`width:${nf ? pct : 0}%`} /></span>
    {logs.map((l, i) => <button type="button" key={i} class={`s-chip${l.done ? " feita" : ""}${i === cur ? " atual" : ""}`} aria-pressed={i === k} onClick={() => set(i)}
      aria-label={`Série ${i + 1}: ${l.done ? `feita, ${valoresSerie(it, i).kg} kg × ${valoresSerie(it, i).reps}. Toque para corrigir` : i === cur ? "agora" : "falta"}`}><b class="num">{i + 1}</b>{l.done ? <Ic n="check" /> : i === cur ? <Esporo /> : null}</button>)}
    {logs.length < 12 && <button type="button" class="s-chip s-mais" aria-label="Adicionar uma série" onClick={() => { addSet(idx); set(logs.length); }}><Ic n="mais" /></button>}</div>;
}

function Aberto({ it, idx, desk }: { it: ItemSessao; idx: number; desk: boolean }) {
  const logs = ensureLogs(it), skipped = S.session.skipped[it.exerciseId], items: ItemSessao[] = S.session.plan.items;
  const tempo = usaLinhas(it.exerciseId);
  useEffect(() => { dispensarToast(); }, []); // abrir o exercício tira o aviso "Começou…" de cima dos botões
  const [sel, setSel] = useState<number | null>(null), [vai, setVai] = useState(false), [volta, setVolta] = useState(false);
  const cur = logs.findIndex((l) => !l.done), k = Math.min(sel ?? (cur < 0 ? logs.length - 1 : cur), logs.length - 1), editando = sel != null && !!logs[k]?.done; // sem série escolhida não há edição ("Pronto" sai dela)
  const pend = C.nextPending(items.map((x) => ({ exerciseId: x.exerciseId, sets: ensureLogs(x).length })), S.session.logs, S.session.skipped, idx, true);
  const p = progress(), ex = EXB[it.exerciseId], cat = C.CATALOG_BY_ID[it.exerciseId];
  const linha = skipped ? <>Não feito</> : editando ? <><b>Editando a série {k + 1}</b> · feita</> : <><b>Série {k + 1} de {logs.length}</b> · meta {it.reps[0]}–{it.reps[1]}</>;
  // #421 descanso no palco: só quando há próxima série neste exercício (senão a faixa pequena segue, mais abaixo)
  const rest = S.session.rest, descanso = C.restDe(rest, it.exerciseId) && cur >= 0 && !skipped && !editando;
  const acabou = descanso && rest!.pausa == null && C.restLeftMs(rest, Date.now()) <= 0;
  const nSerie = cur + 1, totalSeries = logs.length;
  useEffect(() => {
    if (!acabou) return;
    setVai(true);
    const reduz = matchMedia("(prefers-reduced-motion:reduce)").matches;
    const t = setTimeout(() => {
      fimRest(); setVai(false);
      if (!reduz) { setVolta(true); setTimeout(() => setVolta(false), 850); }
      toast(`Vai! · série ${nSerie} de ${totalSeries}`); focarFeito();
    }, reduz ? 400 : 700);
    return () => { clearTimeout(t); setVai(false); };
  }, [acabou]);
  let acoes;
  if (skipped) acoes = null;
  else if (descanso) acoes = <div class="b-acoes tres"><Botao cls="mini" disabled={acabou} onClick={() => adjustRest(-15000)} aria-label="Menos 15 segundos">−15</Botao>
    <Botao v="pri" grande cheio onClick={() => { skipRest(); focarFeito(); }}>Começar série {nSerie}</Botao>
    <Botao cls="mini" disabled={acabou} onClick={() => adjustRest(15000)} aria-label="Mais 15 segundos">+15</Botao></div>;
  else if (tempo) acoes = null;
  else if (editando) acoes = <div class="b-acoes dois"><Botao v="perigo" grande cheio onClick={() => { toggleSet(idx, k); setSel(null); }}><Ic n="repetir" /><span>Desfazer</span></Botao>
    <Botao v="pri" grande cheio onClick={() => setSel(cur < 0 ? null : cur)}>{cur < 0 ? "Pronto" : `Ir à série ${cur + 1}`}</Botao></div>;
  else if (cur < 0 && pend >= 0) acoes = <div class="b-acoes"><Botao v="pri" grande cheio onClick={(e) => abrir(pend, e.currentTarget)}>Próximo exercício<Ic n="voltar" /></Botao></div>;
  else if (cur < 0) acoes = <div class="b-acoes"><Botao v="pri" grande cheio onClick={openFinish}><Ic n="check" /><span>Terminar treino ({p.setsDone} séries)</span></Botao></div>;
  else acoes = <div class="b-acoes"><Botao v="pri" grande cheio data-feito onClick={(e) => { const antes = logs[k].done; toggleSet(idx, k); setSel(null); if (!antes && logs[k].done) pulsar(e.currentTarget); }}><Ic n="check" /><span>Feito</span></Botao></div>;
  return <article class={`b-aberto vidro${desk ? " no-lado" : ""}${volta ? " volta" : ""}`} role="dialog" aria-label={it.nm}>
    <header class="b-cab">{!desk && <BotaoIcone rotulo="Voltar à lista do treino" onClick={() => fechar(idx)}><Ic n="voltar" /></BotaoIcone>}
      <div class="b-tit"><h2>{it.nm}</h2><p class="num">{linha}</p></div>
      <BotaoIcone rotulo="Trocar exercício" onClick={() => trocar(idx)}><Ic n="trocar" /></BotaoIcone>
      <BotaoIcone aria-pressed={apoiado} rotulo="Celular apoiado: fonte grande e tela acesa" onClick={alternarApoiado}><Ic n="apoiado" /></BotaoIcone></header>
    {skipped ? <p class="small" style="color:var(--warn)">Não {REASON_TXT[skipped] ?? skipped} <Botao v="texto" onClick={() => { delete S.session.skipped[it.exerciseId]; commit(); }}>desfazer</Botao></p> : <>
      <figure class={`ex-palco${descanso ? " em-desc" : ""}`}>{!descanso && <SemFoto size={96} />}{descanso && <div class="ex-desc"><AnelDescanso n={nSerie} vai={vai} plan={it.rest} /></div>}<figcaption class="ex-leg"><span class="mus"><i aria-hidden="true" />{mName(it.muscle)}</span>{it.trocado && <span class="mus aj">trocado</span>}{it.manual && <span class="mus aj">seu · em revisão</span>}{it.personalizado && <SeloPersonalizado />}</figcaption></figure>
      {tempo ? <div class="mt-tempo"><Refs exId={it.exerciseId} /><SetRows idx={idx} it={it} /></div>
        : <><Trilha it={it} idx={idx} k={k} set={setSel} /><UltimoTreino it={it} k={k} /><Passos it={it} idx={idx} k={k} /></>}</>}
    {!descanso && <Descanso />}
    {acoes}
    <div class="mt-mais">
      {!tempo && !skipped && ultimoTreino(it.exerciseId).sets && <Refs exId={it.exerciseId} />}
      {it.personalizado && <InfoPersonalizado id={it.exerciseId} />}
      {sg0(it)}
      <div class="mt-sec">{cat && !it.personalizado && <Botao onClick={() => openComoFazer(it.exerciseId)}><Ic n="historico" />Ver como fazer</Botao>}
        {!it.trocado && <Botao onClick={() => openEdit(idx)}>Editar</Botao>}
        {!skipped && <Botao onClick={() => openSkip(idx)}>Não fiz</Botao>}
        {!tempo && logs.length > 1 && !logs[logs.length - 1].done && <Botao onClick={() => dropSet(idx)}>Tirar última série</Botao>}</div>
      <MediaBox exId={it.exerciseId} /></div>
  </article>;
}
/** O foco volta ao "Feito" da série que vem (o botão troca de lugar com "Começar série N" no mesmo render). */
const focarFeito = () => { setTimeout(() => document.querySelector<HTMLElement>("[data-feito]")?.focus(), 60); };
const sg0 = (it: ItemSessao) => { const sg = suggestFor(it); return sg.note && modoDe(it.exerciseId) !== "tempo" ? <p class="tiny sub">{sg.note}</p> : null; };
function alternarApoiado() {
  apoiado = !apoiado;
  if (apoiado) { void keepAwake(); if (!("wakeLock" in navigator)) toast("Este aparelho não segura a tela acesa: deixe-a ligada nos ajustes"); }
  commit();
}

// ---------- lista da sessão ----------
function Cartao({ it, idx, cur }: { it: ItemSessao; idx: number; cur: number }) {
  const { d, n, skipped } = stat(it), feito = d >= n && n > 0, logs = ensureLogs(it), k = Math.min(Math.max(logs.findIndex((l) => !l.done), 0), logs.length - 1), v = valoresSerie(it, k);
  const est = feito ? <Dica estado="feito" as="span">feito</Dica> : skipped ? <Dica estado="atencao" as="span">não fiz</Dica> : idx === cur ? <Dica estado="falta" as="span">agora</Dica> : null;
  return <li><CartaoBase cls={`b-card${idx === cur ? " atual" : ""}${feito ? " feito" : ""}${skipped ? " skipped" : ""}`} data-i={idx} onClick={(e) => abrir(idx, e.currentTarget as HTMLElement)} aria-label={`${it.nm}: ${d} de ${n} séries. Abrir`}>
    <span class="b-mini"><SemFoto size={40} /></span>
    <span class="b-txt"><b>{it.nm}</b><span class="sub small num">{d} de {n} séries{!skipped && v.kg ? ` · ${kgReps(v.kg, v.reps)}` : ""}</span>{est}</span></CartaoBase></li>;
}

function Fim({ revendo, desk }: { revendo: () => void; desk: boolean }) {
  const p = progress(), vol = Object.values(currentSets()).flat().reduce((a, x) => a + x.kg * x.reps, 0);
  return <div class="mt-fim"><div class="fim-ok"><Ic n="check" /></div><h1>Treino feito</h1><p class="sub">{S.session.plan.name}</p>
    <dl class="fim-n"><div><dt>Séries</dt><dd class="num">{p.setsDone}</dd></div><div><dt>Volume</dt><dd class="num">{fmt(vol)} kg</dd></div><div><dt>Tempo</dt><dd class="num"><Relogio /></dd></div></dl>
    {desk && <Botao v="pri" onClick={openFinish}><Ic n="check" /><span>Terminar treino ({p.setsDone} séries)</span></Botao>}
    <Botao v="texto" onClick={revendo}>Rever os exercícios</Botao></div>;
}

export function Timeline({ idx }: { idx: number | null }) {
  useTick();
  const desk = useDesk(), [revendo, setRevendo] = useState(false);
  useEffect(() => { document.documentElement.classList.add("modo-on"); return () => document.documentElement.classList.remove("modo-on"); }, []);
  const cur = idx != null && S.session ? Math.min(Math.max(idx, 0), S.session.plan.items.length - 1) : curIdx();
  useEffect(() => { if (running()) setCur(cur); }, [cur]);
  useEffect(() => { document.documentElement.style.setProperty("--modo-foot", "112px"); return () => { document.documentElement.style.removeProperty("--modo-foot"); }; }, []);
  if (!running()) return <CartaoBase style="margin-top:12px"><h1>Treino encerrado</h1><p class="small sub" style="margin:6px 0 12px">Não há treino em andamento.</p><Botao v="pri" href="#treino">Ver o treino de hoje</Botao></CartaoBase>;
  const s = S.session, items: ItemSessao[] = s.plan.items, p = progress();
  const tudo = p.setsDone > 0 && C.nextPending(items.map((x) => ({ exerciseId: x.exerciseId, sets: ensureLogs(x).length })), s.logs, s.skipped, 0) < 0;
  const fim = tudo && idx == null && !revendo;
  const aberto = idx != null ? cur : desk && !fim ? cur : null;
  const vs = C.sessionVolumeVsAvg(currentSets(), pastAll()), vol = Object.values(currentSets()).flat().reduce((a, x) => a + x.kg * x.reps, 0);
  const pct = p.setsTotal ? Math.round((p.setsDone / p.setsTotal) * 100) : 0;
  const topo = <><header class="mt-topo"><BotaoIcone rotulo="Sair do treino" onClick={sair}><Ic n="fechar" /></BotaoIcone>
      <div class="mt-prog"><h1 class="b-sess">{s.plan.name}</h1><p class="sub small num"><span>{p.setsDone} de {p.setsTotal} séries</span> · <Relogio /></p>
        {vol > 0 && <p class="tiny sub num">{fmt(vol)} kg{vs.pct != null && <> ({vs.pct >= 0 ? "+" : ""}{vs.pct}% vs média)</>}</p>}</div>
      <Botao onClick={openFinish}>Terminar</Botao><BotaoMenu /></header>
    <Barra pct={pct} rotulo="Séries feitas" fina />
    {S.ui.avisoSessao && <div class="note tl-aviso" role="status"><Icon id="info" /><span>{S.ui.avisoSessao}</span><Botao onClick={() => { S.ui.avisoSessao = null; commit(); }}>Ok</Botao></div>}</>;
  const lista = <ol class="b-lista">{items.map((it, i) => <Cartao key={it.exerciseId + i} it={it} idx={i} cur={cur} />)}</ol>;
  const proximo = items[cur];
  const barra = <div class="mt-barra vidro um">{tudo
    ? <Botao v="pri" grande cheio onClick={openFinish}><Ic n="check" /><span>Terminar treino ({p.setsDone} séries)</span></Botao>
    : <Botao v="pri" grande cheio onClick={(e) => abrir(cur, e.currentTarget)}>Abrir {proximo?.nm}</Botao>}</div>;
  return <div class={`modo mt-modo${desk ? " desk" : ""}${apoiado ? " apoiado" : ""}`} role="region" aria-label="Modo treino">
    {desk ? <div class="mt-desk"><aside class="mt-side vidro">{topo}{lista}</aside>
      <div class="mt-col">{aberto != null ? <Aberto key={items[aberto].exerciseId + aberto} it={items[aberto]} idx={aberto} desk /> : <Fim desk={desk} revendo={() => setRevendo(true)} />}</div></div>
      : <><div class="mt mt-b">{topo}{fim ? <Fim desk={desk} revendo={() => setRevendo(true)} /> : <>{lista}<Descanso /><p class="sub small b-dica">Toque no exercício: a imagem, as séries e o registro abrem juntos.</p></>}</div>
        {aberto == null && barra}
        {aberto != null && <><div class="b-fundo" onClick={() => fechar(aberto)} /><Aberto key={items[aberto].exerciseId + aberto} it={items[aberto]} idx={aberto} desk={false} /></>}</>}
  </div>;
}
