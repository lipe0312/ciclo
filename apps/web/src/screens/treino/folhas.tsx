// Folhas do Treino: trocar, editar (manual, o Chat revisa), "não fiz" e terminar (feedback).
import { C, S, commit, today } from "../../lib/store/index.ts";
import { EXB, activePlan, dayInput, gymById, mName, profileChanged, registrarHistorico } from "../../lib/store/regras.ts";
import { SERVER, send } from "../../lib/api/index.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Chip, Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { go } from "../../lib/roteador/index.ts";
import { uid } from "../../lib/util.ts";
import { useTexto } from "../../lib/texto/index.ts";
import { MediaBox } from "./midia.tsx";
import { OUTCOME_TXT, buildSummary, doneSets, pastOf } from "./sessao.ts";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { href } from "../../lib/roteador/index.ts";
import { suggestFor } from "../../lib/store/regras.ts";
import { InfoPersonalizado } from "./personalizado.tsx";
import { fmt } from "../../lib/util.ts";

/** #74 A folha Trocar baixa só quando abre (fora do JS inicial). */
export const openSwap = (idx: number) => { void import("./troca.tsx").then(({ Swap }) => openSheet(() => <Swap idx={idx} />)); };
/** #123 Menu ⋯ (cancelar treino, retirar o de hoje, corrigir séries) e Corrigir treino: baixam só quando abrem. */
export const abrirMenuTreino = () => { void import("./menu.tsx").then((m) => m.abrirMenuTreino()); };
export const abrirCorrigir = (id: string) => { void import("./corrigir.tsx").then((m) => m.abrirCorrigir(id)); };
export const BotaoMenu = () => <BotaoIcone rotulo="Mais opções do treino" icone="more" onClick={abrirMenuTreino} />;
/** #125 "Fazer junto com…" (supersérie à mão): baixa só quando abre. */
export const openPares = (idx: number) => { void import("./pares.tsx").then(({ Pares }) => openSheet(() => <Pares idx={idx} />)); };

const editOf = (d: any) => ({ index: d.index, sets: d.sets, reps: d.reps, ...(d.exerciseId === "__proprio" ? { exerciseId: "proprio_" + (d.nm || "x").toLowerCase().replace(/\W+/g, "_"), nm: d.nm || "Exercício meu" } : { exerciseId: d.exerciseId }) });
export function openEdit(idx: number) {
  const it = activePlan().items[idx];
  S.ui.editDraft = { index: idx, exerciseId: it.exerciseId, sets: it.sets, reps: it.reps, nm: "" };
  openSheet(() => <Edit />);
}
async function saveEdit(remove: boolean) {
  const d = S.ui.editDraft, plan = activePlan(), it = plan.items[d.index];
  const edit = remove ? { index: d.index, remove: true } : editOf(d);
  const res = C.applyManualEdit(plan, edit as C.ManualEdit, dayInput());
  if (S.session && !S.session.finishedAt) S.session.plan = res.plan; else { S.plan = res.plan; S.ui.locked = true; S.ui.planSource = "manual"; }
  S.edits.push({ id: uid(), date: today, label: remove ? `Tirou ${it.nm}` : `${it.nm} → ${res.plan.items[d.index]?.nm} ${d.sets}×${d.reps.join("–")}`, issues: res.issues, review: "pendente" });
  closeSheet(); commit(); toast("Aplicado · o Chat revisa na próxima leitura");
  if (SERVER) { await send("PUT", `/api/day-plan/${today}`, { plan, gymId: S.ui.gymId, source: "core" }).catch(() => {}); await send("POST", "/api/plan-edits", { date: today, edit, daysLeft: S.ui.daysLeft }).catch(() => {}); }
}
function Edit() {
  const d = S.ui.editDraft, plan = activePlan(), it = plan.items[d?.index];
  if (!d || !it) return null;
  const res = C.applyManualEdit(plan, editOf(d) as C.ManualEdit, dayInput());
  const set = (k: string, v: any) => { S.ui.editDraft = { ...d, [k]: v }; commit(); };
  return <><SheetHead kicker={`Editar · ${mName(it.muscle)}`} title={it.nm} />
    <p class="small sub" style="margin:8px 0">Você conhece seu corpo: a mudança vale na hora e o Chat revisa depois (só aponta riscos).</p>
    <label class="f" for="edEx">Exercício</label>
    <select class="input" id="edEx" value={d.exerciseId} onChange={(e) => set("exerciseId", e.currentTarget.value)}>
      {C.EXERCISES.filter((e) => e.m === it.muscle).map((e) => <option key={e.id} value={e.id}>{e.nm}</option>)}<option value="__proprio">Outro (meu exercício)…</option></select>
    {d.exerciseId === "__proprio" && <input class="input" style="margin-top:8px" aria-label="Nome do exercício" maxLength={60} placeholder="nome do exercício" value={d.nm} onInput={(e) => { d.nm = e.currentTarget.value; }} onBlur={() => commit()} />}
    <div class="row wrapx" style="gap:16px;margin-top:12px"><div><span class="f">Séries</span><span class="stepper"><button type="button" aria-label="menos" onClick={() => set("sets", Math.max(1, d.sets - 1))}>−</button><span class="num">{d.sets}</span><button type="button" aria-label="mais" onClick={() => set("sets", Math.min(8, d.sets + 1))}>+</button></span></div>
      <div><span class="f">Repetições</span><Seg opts={[[6, 10], [8, 12], [10, 15], [12, 20]].map((r) => [r.join("-"), r.join("–")] as [string, string])} value={d.reps.join("-")} onPick={(v) => set("reps", v.split("-").map(Number))} label="Repetições" /></div></div>
    <div style="margin-top:12px">{res.issues.length ? res.issues.map((x, i) => <div class="list-issue" key={i}><b style={`color:var(--${x.severity === "erro" ? "bad" : x.severity === "aviso" ? "warn" : "info"})`}>{x.severity}</b><span>{x.msg}</span></div>) : <p class="small" style="color:var(--ok)">Sem problemas encontrados.</p>}</div>
    <div class="row" style="gap:8px;margin-top:12px"><Botao v="perigo" onClick={() => saveEdit(true)}>Tirar do treino</Botao><Botao v="pri" style="flex:1" onClick={() => saveEdit(false)} disabled={res.issues.some((x) => x.severity === "erro")}>Aplicar</Botao></div></>;
}

export const SKIP_REASONS: [string, string][] = [["ocupado", "Aparelho ocupado"], ["dor", "Dor"], ["sem_tempo", "Sem tempo"], ["nao_quis", "Não quis"], ["outro", "Outro"]];
export function doSkip(idx: number, reason: string, fromFinish = false) {
  const it = activePlan().items[idx];
  if (!S.session) return toast("Comece o treino para registrar");
  S.session.skipped[it.exerciseId] = reason;
  send("POST", `/api/sessions/${S.session.id}/skip`, { exerciseId: it.exerciseId, reason }).catch(() => {});
  if (fromFinish) { commit(); return; }
  closeSheet(); commit(); if (reason === "dor") { go("#corpo"); toast("Marque onde doeu"); }
}
export const openSkip = (idx: number) => openSheet(() => <Skip idx={idx} />);
function Skip({ idx }: { idx: number }) {
  const it = activePlan().items[idx];
  if (!it) return null;
  return <><SheetHead kicker="Não fiz" title={it.nm} />
    <p class="small sub" style="margin:8px 0 12px">Por quê? Ajuda o Chat a ajustar (ocupado sempre → trocar; dor → mapa de dor).</p>
    <div class="chips">{SKIP_REASONS.map(([v, l]) => <Chip key={v} onClick={() => doSkip(idx, v)}>{l}</Chip>)}</div>
    {it.alts.length > 0 && <Botao cheio style="margin-top:14px" onClick={() => openSwap(idx)}><Icon id="swap" />Prefiro trocar por outro</Botao>}</>;
}

export function openFinish() { S.ui.fb = S.ui.fb ?? { pump: {}, effort: 2, joint: false }; openSheet(() => <Finish />); }
/** Fecha a sessão aberta com o que foi registrado (o Terminar e o "Encerrar" da folha de uma sessão só, #522). */
export async function fecharSessao(feedback: unknown) {
  const s = S.session; s.finishedAt = Date.now(); s.closedBy = "usuario"; s.feedback = feedback; s.rest = null;
  S.week.attendance[s.date] = "fui"; // #123 só o Terminar marca o dia como feito
  // #122 terminada não volta a contar: a lista do dia sabe disso já (o "Treinar de novo" abre a 2ª, não retoma esta)
  for (const w of S.week.sessions) if (w.id === s.id) w.finished_at = s.finishedAt;
  s.summary = buildSummary(s.finishedAt); // antes de atualizar o histórico: compara com a "última vez" de verdade
  for (const it of s.plan.items) {
    const done = doneSets(it.exerciseId); // #249 a mesma conta do resumo: série por tempo guarda os segundos, sem as reps pré-preenchidas
    if (done.length) { const antes = pastOf(it.exerciseId); registrarHistorico(it.exerciseId, s.gymId ?? null, s.startedAt, done, s.date); S.past[it.exerciseId] = [done, ...antes].slice(0, 5); }
  }
  commit();
  await send("POST", `/api/sessions/${s.id}/finish`, { feedback: s.feedback }).catch(() => {});
  if (SERVER) void import("../semana/estado.ts").then((m) => m.garantirSemana(true)).catch(() => {}); // o dia vira "feito" na semana
}
async function doFinish() {
  const joint = S.ui.fb.joint, fb = S.ui.fb; S.ui.fb = null; closeSheet();
  go(joint ? "#corpo" : "#treino"); toast("Treino salvo");
  await fecharSessao(fb);
}
function Finish() {
  const s = S.session; if (!s || !S.ui.fb) return null;
  const plan: C.DayPlan = s.plan, f = S.ui.fb;
  const ms = [...new Set(plan.items.map((i) => i.muscle))];
  const out = plan.items.map((it) => ({ it, o: C.exerciseOutcome(it.sets, (s.logs[it.exerciseId] ?? []).filter((l: any) => l.done).length, !!s.skipped[it.exerciseId]) }));
  return <><SheetHead kicker={`Terminar · ${C.fmtClock(Date.now() - s.startedAt)}`} title="Como foi?" />
    <p class="small sub" style="margin:6px 0 12px">15 s. É o que decide séries e cargas da próxima semana.</p>
    <span class="f">Pump por músculo</span>{ms.map((m) => <div class="prefrow" key={m}><span class="small">{mName(m)}</span><Seg cls="pump" opts={C.PUMP_NIVEIS.map((n) => [n.valor, n.rotulo] as [number, string])} value={f.pump[m]} onPick={(v) => { f.pump[m] = v; commit(); }} label={`Pump ${mName(m)}`} /></div>)}
    <div class="row wrapx" style="gap:16px;margin-top:12px"><div><span class="f">Esforço geral</span><Seg opts={[[1, "fácil"], [2, "certo"], [3, "pesado"]]} value={f.effort} onPick={(v) => { f.effort = v; commit(); }} label="Esforço" /></div>
      <div><span class="f">Dor articular?</span><Seg opts={[[false, "não"], [true, "sim → mapa"]]} value={f.joint} onPick={(v) => { f.joint = v; commit(); if (v) toast("Depois de salvar, marque no mapa de dor"); }} label="Dor articular" /></div></div>
    <div style="margin-top:12px"><span class="f">Exercícios</span>{out.map(({ it, o }, i) => <div class="row between small fin-ex" key={i}><span>{it.nm}</span>
      {o === "nao_registrado" ? <span class="row"><span class="badge">sem registro</span><Botao onClick={() => doSkip(i, "outro", true)}>não fiz</Botao></span>
        : <span class={`badge ${o === "feito" ? "ok" : o === "parcial" ? "warn" : "bad"}`}>{OUTCOME_TXT[o] ?? o}</span>}</div>)}</div>
    <Botao v="pri" cheio style="margin-top:14px" onClick={doFinish}><Icon id="check" />Salvar e encerrar</Botao></>;
}

/** "Ver como fazer": detalhe do exercício numa folha (sem sair do modo treino): 2 imagens, passo a passo e a mídia do seu aparelho. */
export const openComoFazer = (exId: string) => openSheet(() => <ComoFazer exId={exId} />);
function ComoFazer({ exId }: { exId: string }) {
  const it = C.CATALOG_BY_ID[exId], tx = useTexto(exId);
  if (!it) return <><SheetHead kicker="Como fazer" title="Exercício seu" /><p class="small sub" style="margin:10px 0">Exercício fora do catálogo: sem passo a passo. Mantenha o movimento controlado e sobre 1–2 repetições.</p><MediaBox exId={exId} /></>;
  return <><SheetHead kicker={it.type === "forca" ? `${C.MUSCLES[it.m].nm} · ${it.kind}` : "Cardio"} title={it.nm} />
        <h3 style="margin:14px 0 4px">Passo a passo</h3>
    {tx?.howTo.length ? <ol class="steps">{tx.howTo.map((t, i) => <li key={i}>{t}</li>)}</ol> : tx === undefined ? null : <p class="small sub">Movimento controlado, amplitude completa e sobrar 1–2 repetições.</p>}
    {tx?.tips.length ? <><h3 style="margin:14px 0 4px">Dicas</h3><ol class="steps">{tx.tips.map((t, i) => <li key={i}>{t}</li>)}</ol></> : null}
    <h3 style="margin:14px 0 4px">Seu aparelho</h3><MediaBox exId={exId} /></>;
}

/** #429 Aba Hoje: o cartão inteiro abre; Trocar, Editar, Fazer junto e Como fazer vêm no ⋯ do cartão (D-02 §6), como linhas do padrão. */
export const openOpcoesDia = (idx: number) => openSheet(() => <OpcoesDia idx={idx} />);
function OpcoesDia({ idx }: { idx: number }) {
  const it: C.PlanItem | undefined = activePlan().items[idx];
  if (!it) return null;
  const run = !!(S.session && !S.session.finishedAt), sg = suggestFor(it), cat = C.CATALOG_BY_ID[it.exerciseId];
  return <><SheetHead kicker={`${it.sets} × ${it.reps[0]}–${it.reps[1]} · ${mName(it.muscle)}`} title={it.nm} />
    {sg.kg ? <p class="small num" style="margin-top:4px">Sugestão <b>{fmt(sg.kg, 1)} kg × {sg.reps}</b></p> : null}
    {sg.note && <p class="tiny sub" style="margin-top:2px">{sg.note}</p>}
    {it.personalizado && <InfoPersonalizado id={it.exerciseId} />}
    <Cartao tag="nav" cls="linhas" style="margin-top:12px" aria-label={`Opções de ${it.nm}`}>
      {cat && <Linha icone="book" titulo="Como fazer" sub="Passo a passo e a mídia do seu aparelho" onClick={() => { closeSheet(); go(href("treino", ["exercicio", it.exerciseId])); }} />}
      {!run && it.alts.length > 0 && <Linha icone="swap" titulo="Trocar" sub="Outro exercício para o mesmo músculo" onClick={() => openSwap(idx)} />}
      {!run && <Linha icone="edit" titulo="Editar" sub="Séries, faixa de reps ou tirar do treino" onClick={() => openEdit(idx)} />}
      {!run && <Linha icone="cycle" titulo={it.par ? `Par ${it.par}` : "Fazer junto"} sub="Supersérie com outro exercício" onClick={() => openPares(idx)} />}
    </Cartao>
    {run && <p class="tiny sub" style="margin-top:8px">Com o treino rodando, troque ou edite pelo próprio exercício no modo treino.</p>}</>;
}
