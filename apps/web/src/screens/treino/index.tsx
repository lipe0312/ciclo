// Espaço Treino. Abas: Hoje · Semana (tela própria) · Exercícios · Histórico · Cardio; e o modo treino em tela cheia.
// Rotas: #treino · #treino/ativo[/<i>] · #treino/exercicios?q=&m=&eq=&t= · #treino/exercicio/<id> · #treino/historico · #treino/resumo[?j=12] · #treino/cardio
import { FaixaAneis } from "../../lib/aneis/index.tsx";
import { useEffect, useState } from "preact/hooks";
import { C, S, commit, today } from "../../lib/store/index.ts";
import { EXB, activePlan, gymById, mName, suggestFor } from "../../lib/store/regras.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { PUSH_TEXT, enablePush, pushState } from "../../lib/notificacao/index.ts";
import type { PushState } from "../../lib/notificacao/index.ts";
import { registerMiniBar } from "../../lib/mini-barra/index.tsx";
import { href, parse } from "../../lib/roteador/index.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { fmt } from "../../lib/util.ts";
import { OUTCOME_TXT, REASON_TXT, curIdx, running, startSession } from "./sessao.ts";
import { BotaoMenu, abrirCorrigir, openEdit, openPares, openSwap } from "./abrir.tsx";
import { SemFoto } from "../../lib/sem-foto/index.tsx";
import { Biblioteca } from "./biblioteca.tsx";
import { InfoPersonalizado, SeloPersonalizado } from "./personalizado.tsx";
import { Cardio } from "./cardio.tsx"; // fluxo de escrita offline: fica no pacote inicial
import { abrirGerarOutro } from "./gerar.tsx";
import { diaDe, garantirSemana } from "../semana/estado.ts";
import { AvisoSemAcademia } from "../semana/aviso-sem-academia.tsx";
import { Relogio, useTick } from "./relogio.tsx";
import { AbasTreino } from "../../lib/abas-treino/index.tsx";
import { telaLenta } from "../../lib/tela-lenta/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { classeBotao } from "../../lib/ui/botao.tsx";

export { MediaBox } from "./midia.tsx";

// #159 Detalhe do treino (#treino/resumo): os gráficos baixam só ao abrir (ou no ócio, via app.tsx) para o JS inicial não crescer
export const ResumoLento = telaLenta<{ route: Route }>(() => import("../treino-resumo/index.tsx"));
// #245 Detalhe do exercício e Histórico (só leitura) também baixam ao abrir (ou no ócio, via app.tsx) e saem do JS inicial
const Detalhe = telaLenta<{ id: string }>(() => import("./detalhe.tsx").then((m) => ({ default: m.Detalhe })));
const Historico = telaLenta<object>(() => import("./historico.tsx").then((m) => ({ default: m.Historico })));
export const TreinoLentas = [ResumoLento, Detalhe, Historico];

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

// mini-barra global: treino em andamento visto de qualquer tela (menos do próprio modo treino)
registerMiniBar("treino", () => {
  if (!running()) return null;
  const r = parse(); if (r.screen === "treino" && r.parts[0] === "ativo") return null;
  return <a class="minibar-in" href={href("treino", ["ativo", String(curIdx())])} aria-label="Treino em andamento: voltar ao exercício atual"><Icon id="dumb" /><span class="minibar-t"><b>Treino em andamento</b><MiniTempo /></span><span class={classeBotao({ v: "pri" })}>Voltar</span></a>;
});
function MiniTempo() {
  useTick();
  const s = S.session, left = s?.rest ? Math.ceil((s.rest.until - Date.now()) / 1000) : 0;
  return <span class="num tiny">{C.fmtClock(Date.now() - s.startedAt)}{left > 0 ? ` · descanso ${C.fmtClock(left * 1000)}` : ""}</span>;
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
    return <><FaixaAneis /><div class="row between start"><div><p class="kicker">Treino de hoje · encerrado {s.closedBy === "auto" ? "automaticamente (2 h)" : ""}</p><h1>{plan.name}</h1></div><BotaoMenu /></div>
      <p class="small sub" style="margin-top:6px">{s.feedback ? "Feedback salvo. O Chat usa na revisão de domingo." : "Sem feedback (fechado sozinho)."}</p>
      <Resumo s={s} />
      <div class="row wrapx" style="gap:8px;margin-top:12px"><Botao onClick={() => abrirCorrigir(s.id)}><Icon id="edit" />Corrigir séries</Botao>
        <Botao onClick={() => { S.session = null; commit(); }}>Treinar de novo hoje</Botao></div></>;
  }
  const pend = S.edits.filter((e) => e.review === "pendente");
  const lugar = S.gyms.length ? gymById(s?.gymId ?? S.ui.gymId)?.name : "peso corporal";
  return <>
    <AvisoSemAcademia />
    <FaixaAneis />
    <div class="row between wrapx start" style="margin-bottom:12px"><div><p class="kicker">Treino de hoje · {lugar}</p><h1>{plan.name}</h1>
      <p class="small sub num" style="margin-top:4px">{plan.setsTotal} séries · ~{plan.estMinutes} min · dupla progressão, sobrar 1–2 reps</p></div>
      <div class="row" style="gap:8px">{run ? <Botao v="pri" grande href={href("treino", ["ativo", String(curIdx())])}><Icon id="play" />Continuar<span class="num"> · <Relogio /></span></Botao>
        : <Botao v="pri" grande onClick={startSession} disabled={!plan.items.length}><Icon id="play" />Começar</Botao>}<BotaoMenu /></div></div>
    <div class="row wrapx" style="gap:8px;margin-bottom:12px"><Botao onClick={() => abrirGerarOutro()}><Icon id="cycle" />Gerar outro treino</Botao></div>
    {plan.leve && <Dica estado="atencao" cls="dica-bloco">mais leve hoje <span class="sub">· sobrando 3 repetições em cada série.</span></Dica>}
    {!run && <Dica estado="info" texto role="note" cls="dica-bloco">O treino abre em tela cheia: dá para sair, ver a comida ou falar com o Chat e voltar ao mesmo ponto. O dia conta como <b>feito</b> quando você toca em <b>Terminar</b>; começou sem querer? Cancele no <b>⋯</b>. Esqueceu de terminar? Fecha sozinho em <b>2 h</b> com o que foi registrado.</Dica>}
    <div class="grid dash"><div class="stack">
      {plan.prehab.length > 0 && <Cartao><p class="kicker">Aquecimento · fortalecimento pela dor marcada</p>{plan.prehab.map((p) => <div class="row" key={p.exerciseId} style="margin-top:8px"><SemFoto size={48} /><div><b>{p.nm}</b><p class="small sub">2 × {p.reps[0]}–{p.reps[1]}, leve</p></div></div>)}</Cartao>}
      {plan.items.length ? plan.items.map((it, i) => <CardDia key={it.exerciseId + i} it={it} idx={i} run={run} />) : <Cartao><p class="sub">Nada para hoje com esses aparelhos.</p></Cartao>}</div>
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

/** Card grande do exercício do dia: imagem, séries × reps, carga sugerida; antes de começar dá para trocar/editar. */
function CardDia({ it, idx, run }: { it: C.PlanItem; idx: number; run: boolean }) {
  const cat = C.CATALOG_BY_ID[it.exerciseId], sg = suggestFor(it), skipped = S.session?.skipped?.[it.exerciseId];
  const logs = S.session?.logs?.[it.exerciseId] ?? [], d = logs.filter((l: { done: boolean }) => l.done).length;
  return <Cartao cls={skipped ? "skipped" : ""}>
        <div class="row between start" style="margin-top:10px"><h3 style="font-size:17px">{it.nm}</h3>{cat && <a class="small" style="display:inline-flex;align-items:center;min-height:44px;margin:-10px 0 -10px auto" href={href("treino", ["exercicio", it.exerciseId])} aria-label={`Como fazer: ${it.nm}`}>Como fazer</a>}{it.par && <span class="badge acc num" title="supersérie">{it.par}</span>}{it.manual && <span class="badge warn">seu · em revisão</span>}{it.personalizado && <SeloPersonalizado />}</div>
    <p class="meta num small" style="margin-top:2px"><b style="color:var(--txt)">{it.sets} × {it.reps[0]}–{it.reps[1]}</b> · {mName(it.muscle)}{sg.kg ? <> · sugestão <b style="color:var(--txt)">{fmt(sg.kg, 1)} kg × {sg.reps}</b></> : null}</p>
    {sg.note && <p class="tiny sub" style="margin-top:2px">{sg.note}</p>}
    {it.personalizado && <InfoPersonalizado id={it.exerciseId} />}
    {run && <p class="small num" style="margin-top:6px">{skipped ? `Não feito · ${REASON_TXT[String(skipped)] ?? skipped}` : `${d}/${Math.max(it.sets, logs.length)} séries`}</p>}
    {!run && <div class="acts card-acts">{it.alts.length > 0 && <Botao onClick={() => openSwap(idx)}><Icon id="swap" />Trocar</Botao>}<Botao onClick={() => openEdit(idx)}><Icon id="edit" />Editar</Botao><Botao onClick={() => openPares(idx)}><Icon id="cycle" />{it.par ? "Par" : "Fazer junto"}</Botao></div>}
  </Cartao>;
}

export default function Treino({ route }: { route: Route }) {
  const sub = route.parts[0];
  const tab = sub === "exercicios" || sub === "exercicio" ? "ex" : sub === "historico" || sub === "resumo" ? "hist" : sub === "cardio" ? "cardio" : "hoje";
  if (sub === "ativo") return <ModoTreino idx={route.parts[1] != null && /^\d+$/.test(route.parts[1]) ? Number(route.parts[1]) : null} />;
  return <>
    {sub !== "exercicio" && <AbasTreino atual={tab} />}
    {sub === "exercicio" ? <Detalhe id={route.parts[1] ?? ""} /> : tab === "ex" ? <Biblioteca query={route.query} /> : sub === "resumo" ? <ResumoLento route={route} /> : tab === "hist" ? <Historico /> : tab === "cardio" ? <Cardio /> : <Hoje />}
  </>;
}
