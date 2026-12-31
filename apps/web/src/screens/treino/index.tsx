// Espaço Treino. Abas: Hoje · Semana (tela própria) · Exercícios · Histórico · Cardio; e o modo treino em tela cheia.
// Rotas: #treino · #treino/ativo[/<i>] · #treino/exercicios?q=&m=&eq=&t= · #treino/exercicio/<id> · #treino/historico · #treino/resumo[?j=12] · #treino/cardio
import { FaixaAneis } from "../../lib/aneis/index.tsx";
import { useEffect, useRef, useState } from "preact/hooks";
import { C, S, commit, today } from "../../lib/store/index.ts";
import { EXB, activePlan, gymById, mName, suggestFor } from "../../lib/store/regras.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { PUSH_TEXT, enablePush, pushState } from "../../lib/notificacao/index.ts";
import type { PushState } from "../../lib/notificacao/index.ts";
import { campoEmFoco, registerMiniBar } from "../../lib/mini-barra/index.tsx";
import { href, parse } from "../../lib/roteador/index.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { fmt } from "../../lib/util.ts";
import { OUTCOME_TXT, REASON_TXT, curIdx, running, startSession } from "./sessao.ts";
import { BotaoMenu, abrirCorrigir, openAcrescentar, openOpcoesDia, openOrdem } from "./abrir.tsx";
import { MiniClipe, carregarClipes } from "../../lib/clipe/index.tsx";
import { SeloPersonalizado } from "./selo-personalizado.tsx";
import { diaDe, garantirSemana } from "../semana/estado.ts";
import { AvisoSemAcademia } from "../semana/aviso-sem-academia.tsx";
import { Relogio, useTick } from "./relogio.tsx";
import { AbasTreino } from "../../lib/abas-treino/index.tsx";
import { telaLenta } from "../../lib/tela-lenta/index.tsx";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import "./hoje.css";
import { Cartao } from "../../lib/ui/cartao.tsx";

export { MediaBox } from "./midia.tsx";

// #159 Detalhe do treino (#treino/resumo): os gráficos baixam só ao abrir (ou no ócio, via app.tsx) para o JS inicial não crescer
export const ResumoLento = telaLenta<{ route: Route }>(() => import("../treino-resumo/index.tsx"));
// #245 Detalhe do exercício e Histórico (só leitura) também baixam ao abrir (ou no ócio, via app.tsx) e saem do JS inicial
const Detalhe = telaLenta<{ id: string }>(() => import("./detalhe.tsx").then((m) => ({ default: m.Detalhe })));
const Historico = telaLenta<object>(() => import("./historico.tsx").then((m) => ({ default: m.Historico })));
// #430 Biblioteca e Cardio também: baixam no ócio depois do primeiro desenho (app.tsx) e ficam no cache do service worker, então o
// registro de cardio segue abrindo sem sinal; o "Gerar outro treino" baixa com o ⋯ (menu.tsx)
const Biblioteca = telaLenta<{ query: Record<string, string> }>(() => import("./biblioteca.tsx").then((m) => ({ default: m.Biblioteca })));
const Cardio = telaLenta<object>(() => import("./cardio.tsx").then((m) => ({ default: m.Cardio })));
export const TreinoLentas = [ResumoLento, Detalhe, Historico, Biblioteca, Cardio];

// #122 o modo treino (timeline) baixa à parte, já no boot e em segundo plano: fica no cache para abrir sem sinal na academia
type TL = typeof import("./timeline.tsx");
let TLmod: TL | null = null;
const carregarTL = () => import("./timeline.tsx").then((m) => { TLmod = m; return m; });
void carregarTL().catch(() => {});
function ModoTreino({ idx }: { idx: number | null }) {
  const [m, set] = useState(TLmod);
  useEffect(() => { if (!m) carregarTL().then(set).catch(() => {}); }, []);
  return m ? <m.Timeline idx={idx} /> : <p class="sub" style="margin-top:12px" role="status">Abrindo o treino…</p>;
}

// #522 mini-barra global: o treino em segundo plano visto de qualquer tela (menos do próprio modo treino). Pílula de vidro acima da
// navegação com o exercício de agora, o tempo e o descanso (tudo dos carimbos, regra do core); o descanso pulsa ao acabar (dica 1).
// Um toque volta ao mesmo ponto e o modo treino nasce dela (dica 2).
registerMiniBar("treino", () => {
  if (!running()) return null;
  const r = parse(); if (r.screen === "treino" && r.parts[0] === "ativo") return null;
  return <MiniTreino />;
});
const volta = () => { const v = S.session?.volta; return typeof v === "string" && /^#treino\/ativo(\/\d+)?$/.test(v) ? v : href("treino", ["ativo", String(curIdx())]); };
/** #522 O modo treino nasce da mini-barra: entra do retângulo dela, na proporção (sem View Transition, que esticava o snapshot), com a
 *  mola de abrir e sem quique. Reduzir movimento ou Econômico: troca seca. */
function crescerDaBarra(de: DOMRect) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.getAttribute("data-graf") === "eco") return;
  const ini = performance.now();
  const tenta = () => {
    const m = document.querySelector<HTMLElement>(".mt-modo");
    if (!m) { if (performance.now() - ini < 600) requestAnimationFrame(tenta); return; }
    const dy = de.top + de.height / 2 - innerHeight / 2;
    try { m.animate([{ transform: `translateY(${dy}px) scale(.86)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 360, easing: "cubic-bezier(.2,.8,.2,1)" }); } catch { /* troca seca */ }
  };
  requestAnimationFrame(tenta);
}
function MiniTreino() {
  useTick();
  const ref = useRef<HTMLAnchorElement>(null), acabou = useRef(false);
  const f = C.resumoFundo(S.session, Date.now());
  useEffect(() => {
    const el = ref.current; if (!el) return;
    campoEmFoco(); // a cada segundo também (o foco programático nem sempre avisa)
    if (f.descansoAcabou && !acabou.current) void import("../../lib/dicas/index.ts").then((d) => d.pulsa(el)).catch(() => {});
    acabou.current = f.descansoAcabou;
    // a Comida e o Chat têm a caixa de escrever fixa no mesmo lugar: a mini-barra sobe para cima dela
    const caixa = document.querySelector(".cv-rodape"), pai = el.parentElement;
    if (!pai) return;
    if (caixa && getComputedStyle(caixa).position === "fixed") pai.style.setProperty("--mb-y", `${Math.round(innerHeight - caixa.getBoundingClientRect().top + 8)}px`);
    else pai.style.removeProperty("--mb-y");
    // #522 o que a mini-barra ocupa do pé da tela (ela + o que fica embaixo dela): o conteúdo reserva esse espaço no fim (a Comida também)
    const topo = pai.getBoundingClientRect().top;
    if (topo > 0) document.documentElement.style.setProperty("--mini-barra-h", `${Math.round(innerHeight - topo + 12)}px`);
  });
  useEffect(() => () => { document.documentElement.style.setProperty("--mini-barra-h", "0px"); }, []); // sem mini-barra: nada reservado
  const desc = f.descansoMs == null ? "" : f.pausado ? ` · descanso pausado ${C.fmtClock(f.descansoMs)}` : f.descansoAcabou ? " · Descanso acabou" : ` · descanso ${C.fmtClock(Math.ceil(f.descansoMs / 1000) * 1000)}`;
  const serie = f.serie ? ` · série ${f.serie} de ${f.series}` : "";
  const ir = (e: Event) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement, de = el.getBoundingClientRect();
    location.hash = volta();
    crescerDaBarra(de);
  };
  return <a ref={ref} class={`minibar-in vidro${f.descansoAcabou ? " vai" : ""}`} href={volta()} onClick={ir} aria-label={`Treino em andamento: ${f.exercicio}${serie}, ${C.fmtClock(f.tempoMs)}${desc}. Voltar ao treino`}>
    <Icon id="dumb" /><span class="minibar-t"><b>{f.exercicio || "Treino em andamento"}<span class="sub num">{serie}</span></b>
      <span class="num tiny" role="timer" aria-live="off">{C.fmtClock(f.tempoMs)}<span class={f.descansoAcabou ? "mb-vai" : ""}>{desc}</span></span></span>
    <span class="mb-volta" aria-hidden="true"><Icon id="arrow" /></span></a>;
}

function AvisoPush() {
  const [st, setSt] = useState<PushState | null>(null);
  useEffect(() => { pushState().then(setSt).catch(() => setSt("indisponivel")); }, []);
  if (!st || st === "ativo") return null;
  return <div class="note" style="margin-top:12px"><Icon id="info" /><span style="flex:1">{PUSH_TEXT[st]}
    {st === "pedir" && <> <Botao onClick={() => enablePush().then(setSt)}>Ligar aviso</Botao></>}</span></div>;
}

/** " (+2,0 kg, −1,5 reps)": só o que mudou; sem mudança nenhuma = sem parênteses. */
const sgn = (n: number) => (n > 0 ? "+" : "") + fmt(n, 1);
const deltaTxt = (kg: number, reps: number) => { const p = [kg ? `${sgn(kg)} kg` : "", reps ? `${sgn(reps)} reps` : ""].filter(Boolean); return p.length ? ` (${p.join(", ")})` : " (igual)"; };

/** Resumo do treino encerrado: duração, séries, volume (vs média), PRs e médias vs última vez. */
function Resumo({ s }: { s: any }) {
  const sm: C.SessionSummary | undefined = s.summary;
  const plan = activePlan();
  const out = plan.items.map((it) => ({ it, o: C.exerciseOutcome(it.sets, (s.logs[it.exerciseId] ?? []).filter((l: any) => l.done).length, !!s.skipped[it.exerciseId]) }));
  const kind: Record<string, string> = { e1rm: "e1RM", carga: "carga", reps: "reps", tempo: "tempo" };
  return <>
    <div class="grid g3" style="margin-top:14px"><Cartao><p class="kicker">Duração</p><p class="big num">{C.fmtClock(s.finishedAt - s.startedAt)}</p></Cartao>
      <Cartao><p class="kicker">Séries feitas</p><p class="big num">{sm?.sets ?? Object.values(s.logs).flat().filter((l: any) => l.done).length}<span class="small sub">/{plan.setsTotal}</span></p></Cartao>
      <Cartao><p class="kicker">Volume</p><p class="big num">{fmt(sm?.volume ?? 0)}<span class="small sub"> kg</span></p>
        {sm?.vs.pct != null && <p class="small num" style={`margin-top:4px;color:var(--${sm.vs.pct >= 0 ? "ok" : "warn"})`}>{sm.vs.pct >= 0 ? "+" : ""}{sm.vs.pct}% vs média das últimas 4</p>}</Cartao></div>
    {sm && sm.prs.length > 0 && <Cartao style="margin-top:12px"><h2>{sm.prs.every((p) => p.kind === "e1rm") ? "Recordes de hoje (e1RM)" : "Recordes de hoje"}</h2><div class="row wrapx" style="gap:6px;margin-top:8px">{sm.prs.map((p, i) => <span class="badge ok num" key={i}>PR {kind[p.kind]} · {EXB[p.exerciseId]?.nm ?? p.exerciseId} {C.fmtPrValor(p.kind, p.value)} (antes {C.fmtPrValor(p.kind, p.prev)})</span>)}</div></Cartao>}
    {sm && sm.perExercise.length > 0 && <Cartao style="margin-top:12px"><h2>Médias vs última vez</h2>{sm.perExercise.map((e) => <div class="row between wrapx" key={e.exerciseId} style="padding:8px 0;border-top:1px solid var(--borda)">
      <span style="min-width:0">{EXB[e.exerciseId]?.nm ?? e.exerciseId}</span>
      <span class="num small">{fmt(e.avgKg, 1)} kg × {fmt(e.avgReps, 1)}{e.deltaReps != null ? <span class="sub"> · antes {fmt(e.lastAvgKg!, 1)} × {fmt(e.lastAvgReps!, 1)}{deltaTxt(e.deltaKg!, e.deltaReps)}</span> : <span class="sub"> · 1ª vez</span>}</span></div>)}</Cartao>}
    <Cartao style="margin-top:12px">{out.map(({ it, o }, i) => <div class="row between" key={i} style="padding:6px 0"><span>{it.nm}</span><Dica estado={o === "feito" ? "feito" : o === "parcial" || o === "nao_fiz" ? "atencao" : "info"} as="span">{OUTCOME_TXT[o] ?? o}</Dica></div>)}</Cartao></>;
}

/** Cardio previsto para hoje pela dose do objetivo (some se um esporte já abateu). */
function CardioHoje() {
  const c = diaDe(today)?.cardio;
  if (!c) return null;
  const m = C.MODALIDADES.find((x) => x.id === c.type);
  return <Cartao><p class="kicker">Cardio previsto hoje</p>
    <div class="cd-plan" style="margin-top:8px">{m && <Icon id={m.icon} />}<div><b>{C.CARDIO_BY_ID[c.type]?.nm ?? c.type} · {c.minutes} min · {C.INTENSITIES[c.intensity].nm.toLowerCase()}</b><p class="tiny sub">{c.why}</p></div></div>
    <Botao cheio style="margin-top:10px" href="#treino/cardio"><Icon id="plus" />Registrar cardio</Botao></Cartao>;
}

function Hoje() {
  useEffect(() => { void garantirSemana(); }, []);
  const s = S.session, run = running();
  const plan = activePlan();
  if (s?.finishedAt && s.date === today) {
    return <><FaixaAneis /><div class="row between start"><div><p class="kicker">Treino de hoje · encerrado {s.closedBy === "auto" ? "automaticamente (2 h)" : ""}</p><h2 class="tr-nome">{plan.name}</h2></div><BotaoMenu /></div>
      <p class="small sub" style="margin-top:6px">{s.feedback ? "Feedback salvo. O Chat usa na revisão de domingo." : "Sem feedback (fechado sozinho)."}</p>
      <Resumo s={s} />
      <div class="row wrapx" style="gap:8px;margin-top:12px"><Botao onClick={() => abrirCorrigir(s.id)}><Icon id="edit" />Corrigir séries</Botao>
        <Botao onClick={() => { S.session = null; commit(); }}>Treinar de novo hoje</Botao></div></>;
  }
  const vez = run ? C.nextPending(plan.items, s.logs, s.skipped, curIdx()) : -1; // #636 "vai"
  const pend = S.edits.filter((e) => e.review === "pendente");
  const lugar = S.gyms.length ? gymById(s?.gymId ?? S.ui.gymId)?.name : "peso corporal";
  return <>
    <AvisoSemAcademia />
    <FaixaAneis />
    <div class="row between wrapx start" style="margin-bottom:12px"><div><p class="kicker">Treino de hoje · {lugar}</p><h2 class="tr-nome">{plan.name}</h2>
      <p class="small sub num" style="margin-top:4px">{plan.setsTotal} séries · ~{plan.estMinutes} min · dupla progressão, sobrar 1–2 reps</p></div>
      <div class="row" style="gap:8px">{run && s.date === today ? <Botao v="pri" grande href={href("treino", ["ativo", String(curIdx())])}><Icon id="play" />Continuar<span class="num"> · <Relogio /></span></Botao>
        : <Botao v="pri" grande data-uso="iniciar_treino" onClick={startSession} disabled={!plan.items.length}><Icon id="play" />Começar</Botao>}<BotaoMenu /></div></div>
    {plan.leve && <Dica estado="atencao" cls="dica-bloco">mais leve hoje <span class="sub">· sobrando 3 repetições em cada série.</span></Dica>}
    {!run && <Dica estado="info" texto role="note" cls="dica-bloco">O treino abre em tela cheia: dá para sair, ver a comida ou falar com o Chat e voltar ao mesmo ponto. O dia conta como <b>feito</b> quando você toca em <b>Terminar</b>; começou sem querer? Cancele no <b>⋯</b>. Esqueceu de terminar? Fecha sozinho em <b>2 h</b> com o que foi registrado.</Dica>}
    <div class="grid dash"><div class="stack">
      {plan.prehab.length > 0 && <Cartao><p class="kicker">Aquecimento · fortalecimento pela dor marcada</p>{plan.prehab.map((p) => <div class="row" key={p.exerciseId} style="margin-top:8px"><MiniClipe id={p.exerciseId} size={48} anima /><div><b>{p.nm}</b><p class="small sub">2 × {p.reps[0]}–{p.reps[1]}, leve</p></div></div>)}</Cartao>}
      {plan.items.length ? plan.items.map((it, i) => <CardDia key={it.exerciseId + i} it={it} idx={i} run={run} vai={i === vez} />) : <Cartao><p class="sub">{C.avisoTreinoVazio(plan) ?? "Nada para hoje com esses aparelhos."}</p></Cartao>}
      <div class="cd-ajustar"><Botao onClick={openAcrescentar}><Icon id="plus" />Acrescentar exercício</Botao>{plan.items.length > 1 && <Botao v="texto" onClick={openOrdem}>Mudar a ordem</Botao>}</div></div>
      <div class="stack"><CardioHoje /><MeuTreinoAtual /><Cartao><h2>Como foi montado</h2><ul class="small" style="padding-left:18px;margin:10px 0 0;display:grid;gap:6px">{plan.why.map((w, i) => <li key={i}>{w}</li>)}
        <li>Só aparelhos de {lugar}; trocas já vêm calculadas (sem gastar o Chat).</li></ul></Cartao>
        {C.MIDIA_APARELHO_ATIVA && <Cartao><h2>Mídia da sua academia</h2><p class="small sub" style="margin-top:4px">Grave 10–15 s mostrando a regulagem (pino, banco, pegada). Fica ligada ao exercício e ao aparelho; aparece nas próximas vezes e nas trocas.</p></Cartao>}
        <Cartao><h2>Descanso com a tela bloqueada</h2><AvisoPush /></Cartao>
        {pend.length > 0 && <Cartao><h2>Edições em revisão</h2>{pend.map((e) => <div key={e.id}><p class="small" style="margin-top:6px">{e.label}</p>{e.issues.map((x: any, i: number) => <p key={i} class="tiny" style={`color:var(--${x.severity === "erro" ? "bad" : "warn"})`}>{x.msg}</p>)}</div>)}</Cartao>}
      </div></div></>;
}

/** #74 Atalho discreto para o "Meu treino atual" (opcional: sem ele, a geração é a de sempre). */
function MeuTreinoAtual() {
  const t = S.profile.treinoAtual, n = t?.divisoes.reduce((a, d) => a + d.exercicios.length, 0) ?? 0;
  if (t && t.divisoes.length) return <Cartao><p class="kicker">Meu treino atual</p>
    <p class="small" style="margin-top:4px">{t.divisoes.length} treino{t.divisoes.length > 1 ? "s" : ""} · {n} exercício{n === 1 ? "" : "s"}: o treino gerado prioriza esses.</p>
    <a class="link44 small" href="#perfil/treino-atual">Editar meu treino atual<Icon id="arrow" /></a></Cartao>;
  // #93 Quem já respondeu nos Primeiros passos: sem a pergunta. "Começando" não precisa de cadastro; quem já treina só completa os treinos.
  const r = C.jaTreinaRespondido(S.profile);
  if (r === "nao") return null;
  if (r === "sim") return <Cartao><p class="kicker">Meu treino atual</p><p class="small" style="margin-top:4px">Conte os treinos que você já faz e o treino gerado passa a priorizá-los. É opcional.</p>
    <Botao style="margin-top:10px" href="#perfil/treino-atual"><Icon id="dumb" />Registrar meu treino atual</Botao></Cartao>;
  return <Cartao><p class="kicker">Já treina?</p><p class="small" style="margin-top:4px">Cadastre os exercícios que você já faz e o treino gerado passa a priorizá-los. É opcional.</p>
    <Botao style="margin-top:10px" href="#perfil/treino-atual"><Icon id="dumb" />Registrar meu treino atual</Botao></Cartao>;
}

/** #429 Cartão do exercício do dia (D-02 §6): o cartão inteiro é o toque (com o treino rodando, abre o exercício no modo treino; antes,
 *  o "Como fazer"); Trocar, Editar, Fazer junto e Como fazer ficam no ⋯ do cartão. Selos (supersérie, seu, personalizado) como dica. */
function CardDia({ it, idx, run, vai }: { it: C.PlanItem; idx: number; run: boolean; vai: boolean }) {
  const cat = C.CATALOG_BY_ID[it.exerciseId], sg = suggestFor(it), skipped = S.session?.skipped?.[it.exerciseId];
  const logs = S.session?.logs?.[it.exerciseId] ?? [], d = logs.filter((l: { done: boolean }) => l.done).length;
  const alvo = run ? href("treino", ["ativo", String(idx)]) : cat ? href("treino", ["exercicio", it.exerciseId]) : undefined;
  const estado = run ? (skipped ? `não feito · ${REASON_TXT[String(skipped)] ?? skipped}` : `${d} de ${Math.max(it.sets, logs.length)} séries`) : null;
  return <div class="cd-dia">
    <Cartao cls={`cd-card${skipped ? " skipped" : ""}`} href={alvo} aria-label={`${it.nm}: ${it.sets} × ${it.reps[0]}–${it.reps[1]}${estado ? `, ${estado}` : ""}. ${run ? "Abrir no treino" : "Como fazer"}`}>
      <MiniClipe key={it.exerciseId} cls="cd-mini" id={it.exerciseId} size={36} anima />
      <span class="cd-txt"><b>{it.nm}</b>
        <span class="small sub num">{it.sets} × {it.reps[0]}–{it.reps[1]} · {mName(it.muscle)}{sg.kg ? <> · <b class="cd-kg">{fmt(sg.kg, 1)} kg × {sg.reps}</b></> : null}</span>
        {estado && <span class="small num">{estado}{vai && <> <Dica estado="falta" as="span" cls="b-vai">vai</Dica></>}</span>}
        {(it.par || it.manual || it.personalizado) && <span class="cd-selos">{it.par && <Dica estado="info" as="span">supersérie {it.par}</Dica>}{it.manual && <Dica estado="atencao" as="span">seu · em revisão</Dica>}{it.personalizado && <SeloPersonalizado />}</span>}</span>
    </Cartao>
    <BotaoIcone cls="cd-mais" rotulo={`Opções de ${it.nm}`} icone="more" onClick={() => openOpcoesDia(idx)} /></div>;
}

export default function Treino({ route }: { route: Route }) {
  const sub = route.parts[0];
  const tab = sub === "exercicios" || sub === "exercicio" ? "ex" : sub === "historico" || sub === "resumo" ? "hist" : sub === "cardio" ? "cardio" : "hoje";
  useEffect(() => { void carregarClipes(); }, []); // #679 a lista já chega antes de alguém abrir um exercício
  if (sub === "ativo") return <ModoTreino idx={route.parts[1] != null && /^\d+$/.test(route.parts[1]) ? Number(route.parts[1]) : null} />;
  return <>
    {sub !== "exercicio" && <AbasTreino atual={tab} />}
    {sub === "exercicio" ? <Detalhe id={route.parts[1] ?? ""} /> : tab === "ex" ? <Biblioteca query={route.query} /> : sub === "resumo" ? <ResumoLento route={route} /> : tab === "hist" ? <Historico /> : tab === "cardio" ? <Cardio /> : <Hoje />}
  </>;
}
