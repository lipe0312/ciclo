// Modo treino: timeline em tela cheia. O exercício atual em destaque (imagem grande, séries, carga, médias), os próximos em
// miniatura, descanso e "Concluir série" no rodapé (alcance do polegar). Sair (X) não encerra: a mini-barra leva de volta.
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
import { BotaoMenu, openEdit, openComoFazer, openFinish, openSkip, openSwap } from "./folhas.tsx";
import { MediaBox } from "./midia.tsx";
import { InfoPersonalizado, SeloPersonalizado } from "./personalizado.tsx";
import { REASON_TXT, addSet, adjustRest, currentSets, curIdx, doneSets, dropSet, editedSet, ensureLogs, goEx, modoDe, nextSetOf, onTick, outraAcademiaDe, pastAll, pastOf, progress, refsOf, restFor, running, setCur, setModo, skipRest, toggleSet } from "./sessao.ts";

const kgReps = (kg: number, reps: number) => `${fmt(kg, kg % 1 ? 1 : 0)} kg × ${fmt(reps, reps % 1 ? 1 : 0)}`;


/** Contagem do descanso: grande, +15/−15 e pular. */
function Descanso() {
  useTick();
  const r = S.session.rest, left = r ? Math.ceil((r.until - Date.now()) / 1000) : 0;
  if (!r) return null;
  return <div class={`tl-rest ${left <= 0 ? "done" : ""}`} role="group" aria-label="Descanso">
    <span class="tl-rest-t num" role="timer" aria-live="off">{left > 0 ? C.fmtClock(left * 1000) : "Vai!"}</span>
    <button type="button" class="btn" onClick={() => adjustRest(-15000)} aria-label="Menos 15 segundos">−15</button>
    <button type="button" class="btn" onClick={() => adjustRest(15000)} aria-label="Mais 15 segundos">+15</button>
    <button type="button" class="btn" onClick={skipRest}>Pular</button></div>;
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
      <button type="button" class="ck" aria-pressed={l.done} onClick={(e) => { const antes = l.done; toggleSet(idx, k); if (!antes && l.done) pulsar(e.currentTarget); }} aria-label={l.done ? `Desfazer série ${k + 1}` : `Concluir série ${k + 1}`}><Icon id="check" /></button></div>)}
    {algumTempo && <p class="tiny sub tl-dica">Tempo em segundos (ex.: 45 ou 90).</p>}
    <div class="row wrapx" style="gap:8px"><button type="button" class="btn" onClick={() => addSet(idx)}><Icon id="plus" />série</button>
      {logs.length > 1 && !logs[logs.length - 1].done && <button type="button" class="btn ghost" onClick={() => dropSet(idx)}>− série</button>}</div></div>;
}

function Atual({ it, idx }: { it: ItemSessao; idx: number }) {
  const cat = C.CATALOG_BY_ID[it.exerciseId], sg = suggestFor(it), skipped: string | undefined = S.session.skipped[it.exerciseId], ex = EXB[it.exerciseId];
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [idx]);
  return <article class={`tl-cur ${skipped ? "skipped" : ""}`} ref={ref} aria-current="step" aria-label={`Exercício atual: ${it.nm}`}>
        <div class="row between start" style="margin-top:10px"><h2 style="font-size:20px">{it.nm}</h2>
      <div class="row" style="gap:4px">{it.trocado && <span class="badge">trocado</span>}{ex?.stretch && <span class="badge">alongado</span>}{it.manual && <span class="badge warn">seu · em revisão</span>}{it.personalizado && <SeloPersonalizado />}</div></div>
    <p class="meta num"><b style="color:var(--txt)">{alvoTxt(it)}</b> · {mName(it.muscle)} · descanso {restFor(S.session.plan, idx)}s{sg.kg && modoDe(it.exerciseId) !== "tempo" ? <> · sugestão <b style="color:var(--txt)">{fmt(sg.kg, 1)} kg × {sg.reps}</b></> : null}</p>
    {sg.note && modoDe(it.exerciseId) !== "tempo" && <p class="tiny sub" style="margin-top:2px">{sg.note}</p>}
    {it.personalizado && <InfoPersonalizado id={it.exerciseId} />}
    {skipped ? <p class="small" style="margin-top:8px;color:var(--warn)">Não feito · {REASON_TXT[skipped] ?? skipped} <button type="button" class="btn sm ghost" onClick={() => { delete S.session.skipped[it.exerciseId]; commit(); }}>desfazer</button></p>
      : <><Refs exId={it.exerciseId} /><SetRows idx={idx} it={it} /></>}
    {!it.trocado && <div class="acts">{!it.personalizado && <button type="button" class="btn" onClick={() => openComoFazer(it.exerciseId)}><Icon id="info" />Ver como fazer</button>}
      {it.alts.length > 0 && <button type="button" class="btn" onClick={() => openSwap(idx)}><Icon id="swap" />Trocar</button>}
      <button type="button" class="btn" onClick={() => openEdit(idx)}><Icon id="edit" />Editar</button>
      {!skipped && <button type="button" class="btn" onClick={() => openSkip(idx)}><Icon id="skip" />Não fiz</button>}</div>}
    <MediaBox exId={it.exerciseId} />
  </article>;
}

function Mini({ it, idx, cur }: { it: ItemSessao; idx: number; cur: number }) {
  const logs = S.session.logs[it.exerciseId] ?? [], d = logs.filter((l: { done: boolean }) => l.done).length, n = Math.max(it.sets, logs.length), skipped = S.session.skipped[it.exerciseId];
  const state = it.trocado ? "trocado" : skipped ? "não fiz" : d >= n && n > 0 ? "feito" : d > 0 ? `${d}/${n}` : alvoTxt({ ...it, sets: n });
  return <button type="button" class={`tl-mini ${skipped ? "skipped" : ""} ${d >= n && n > 0 ? "feito" : ""}`} onClick={() => goEx(idx)} aria-label={`${it.nm}, ${state}. Abrir`}>
    <SemFoto />
    <span class="tl-mini-t"><b>{it.nm}</b><span class="tiny sub num">{mName(it.muscle)} · {state}</span></span>
    {d >= n && n > 0 ? <Icon id="check" cls="ok" /> : <span class="tiny sub num">{idx < cur ? "voltar" : idx - cur === 1 ? "próximo" : ""}</span>}</button>;
}

/** Rodapé: descanso + ação principal ao alcance do polegar. */
function Rodape({ cur }: { cur: number }) {
  const foot = useRef<HTMLElement>(null);
  // o toast sobe acima do rodapé (descanso + botão), seja qual for a altura dele
  useEffect(() => { const h = foot.current?.offsetHeight ?? 0; document.documentElement.style.setProperty("--modo-foot", `${h}px`); });
  useEffect(() => () => document.documentElement.style.removeProperty("--modo-foot"), []);
  const s = S.session, items: C.PlanItem[] = s.plan.items, p = progress();
  const k = s.skipped[items[cur]?.exerciseId] ? -1 : nextSetOf(cur);
  const logs = items[cur] ? ensureLogs(items[cur]) : [];
  const pend = C.nextPending(items.map((x) => ({ exerciseId: x.exerciseId, sets: ensureLogs(x).length })), s.logs, s.skipped, cur);
  let main;
  if (k >= 0) { const l = logs[k]; main = <button type="button" class="btn pri lg full" onClick={(e) => { toggleSet(cur, k); if (l.done) pulsar(e.currentTarget); }}><Icon id="check" />Concluir série {k + 1}{l.modo === "tempo" ? ` · ${C.lerSegundos(l.seg ?? "") ?? l.seg ?? ""}` : String(l.kg) ? ` · ${l.kg} kg × ${l.reps}` : ` · ${l.reps} reps`}</button>; }
  else if (pend >= 0) main = <button type="button" class="btn pri lg full" onClick={() => goEx(pend)}>Próximo exercício <Icon id="arrow" /></button>;
  else main = <button type="button" class="btn pri lg full" onClick={openFinish}><Icon id="check" />Terminar treino ({p.setsDone} séries)</button>;
  return <footer class="modo-foot" ref={foot}><Descanso />{main}</footer>;
}

export function Timeline({ idx }: { idx: number | null }) {
  useTick();
  useEffect(() => { document.documentElement.classList.add("modo-on"); return () => document.documentElement.classList.remove("modo-on"); }, []);
  const cur = idx != null && S.session ? Math.min(Math.max(idx, 0), S.session.plan.items.length - 1) : curIdx();
  useEffect(() => { if (running()) setCur(cur); }, [cur]);
  if (!running()) return <div class="card" style="margin-top:12px"><h1>Treino encerrado</h1><p class="small sub" style="margin:6px 0 12px">Não há treino em andamento.</p><a class="btn pri" href="#treino">Ver o treino de hoje</a></div>;
  const s = S.session, items: ItemSessao[] = s.plan.items, p = progress();
  const vs = C.sessionVolumeVsAvg(currentSets(), pastAll());
  const vol = Object.values(currentSets()).flat().reduce((a, x) => a + x.kg * x.reps, 0);
  const pct = p.setsTotal ? Math.round((p.setsDone / p.setsTotal) * 100) : 0;
  return <div class="modo" role="region" aria-label="Modo treino">
    <header class="modo-top">
      <a class="iconbtn" href="#treino" aria-label="Sair do modo treino (o treino continua)"><Icon id="x" /></a>
      <div class="modo-prog"><b class="num">{p.setsDone}/{p.setsTotal} séries</b>
        <span class="tiny sub num">{p.exDone} de {p.exTotal} exercícios · <Relogio /></span>
        {vol > 0 && <span class="tiny sub num">volume {fmt(vol)} kg{vs.pct != null && <> ({vs.pct >= 0 ? "+" : ""}{vs.pct}% vs média)</>}</span>}</div>
      <button type="button" class="btn" onClick={openFinish}>Terminar</button><BotaoMenu /></header>
    <div class="modo-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Séries concluídas"><i style={`width:${pct}%`} /></div>
    {S.ui.avisoSessao && <div class="note warn tl-aviso" role="status"><Icon id="info" /><span>{S.ui.avisoSessao}</span>
      <button type="button" class="btn sm ghost" onClick={() => { S.ui.avisoSessao = null; commit(); }}>Ok</button></div>}
    <div class="modo-list">{items.map((it, i) => i === cur ? <Atual key={it.exerciseId + i} it={it} idx={i} /> : <Mini key={it.exerciseId + i} it={it} idx={i} cur={cur} />)}</div>
    <Rodape cur={cur} />
  </div>;
}
