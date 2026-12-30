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
import { Clipe, OQueMuda } from "../../lib/clipe/index.tsx";
import { OUTCOME_TXT, REASON_TXT, buildSummary, doneSets, ensureLogs, goEx, modoDe, novoLog, pastOf, running } from "./sessao.ts";
import { editarNaSessao } from "@ciclo/core/sessao-dia";
import { guardarPlanoEditado } from "./plano-servidor.ts";
import { CampoNumero, conferirCampos } from "../../lib/ui/campo-numero.tsx";
import { replace } from "../../lib/roteador/index.ts";
import { desfazerNaoFiz, dropSet, marcarNaoFiz } from "./sessao-tirar.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import "./folhas.css";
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
  const erro = conferirCampos(true); if (erro) return toast(erro, "erro");
  const d = S.ui.editDraft, it = activePlan().items[d.index];
  const edit = (remove ? { index: d.index, remove: true } : editOf(d)) as C.ManualEdit;
  if (running()) return saveEditNaSessao(edit);
  const plan = activePlan(), res = C.applyManualEdit(plan, edit, dayInput());
  S.plan = res.plan; S.ui.locked = true; S.ui.planSource = "manual";
  anotarEdicao(remove ? `Tirou ${it.nm}` : `${it.nm} → ${res.plan.items[d.index]?.nm} ${d.sets}×${d.reps.join("–")}`, res.issues);
  closeSheet(); commit(); toast("Aplicado · o Chat revisa na próxima leitura");
  await enviarEdicao(plan, edit);
}
const anotarEdicao = (label: string, issues: C.Issue[]) => S.edits.push({ id: uid(), date: today, label, issues, review: "pendente" });
async function enviarEdicao(antes: C.DayPlan, edit: C.ManualEdit) {
  if (!SERVER) return;
  await send("PUT", `/api/day-plan/${today}`, { plan: antes, gymId: S.ui.gymId, source: "core" }).catch(() => {});
  await send("POST", "/api/plan-edits", { date: today, edit, daysLeft: S.ui.daysLeft }).catch(() => {});
}
/** #765 Com o treino rodando a edição entra na sessão (regra no core): as séries acompanham o número pedido e o feito não some. O treino
 *  do dia só muda junto quando é dele que a sessão veio; senão ele desfaria o que foi acrescentado ou reordenado aqui. */
async function saveEditNaSessao(edit: C.ManualEdit) {
  const s = S.session, it: C.PlanItem = s.plan.items[edit.index];
  const res = C.applyManualEdit(s.plan, edit, dayInput());
  s.plan.doDia ??= S.ui.treinoVisto ?? C.assinaturaTreino(s.plan);
  const r = editarNaSessao(s, edit.index, edit.remove ? null : res.plan.items[edit.index], (u) => novoLog(it, u as Parameters<typeof novoLog>[1]));
  if (!r) return toast(s.plan.items.some((x: C.PlanItem) => x !== it && x.exerciseId === edit.exerciseId) ? "Esse exercício já está no treino"
    : "Todas as séries deste exercício já foram feitas. Para fazer outro, use Acrescentar exercício, no fim da lista.", "erro");
  r.sessao.plan = C.resumirDia({ ...r.sessao.plan, items: C.normalizarPares(r.sessao.plan.items) });
  const dia: C.DayPlan | null = S.plan, j = dia && C.assinaturaTreino(dia) === s.plan.doDia ? dia.items.findIndex((x) => x.exerciseId === it.exerciseId) : -1;
  const noDia = j >= 0 ? C.applyManualEdit(dia!, { ...edit, index: j }, dayInput()) : null;
  if (noDia && !noDia.issues.some((x) => x.severity === "erro")) {
    S.plan = noDia.plan; S.ui.treinoVisto = r.sessao.plan.doDia = C.assinaturaTreino(noDia.plan);
  }
  anotarEdicao(edit.remove ? `Tirou ${it.nm}` : `${it.nm} → ${res.plan.items[edit.index]?.nm} ${S.ui.editDraft.sets}×${S.ui.editDraft.reps.join("–")}`, res.issues);
  guardarPlanoEditado(r.sessao);
  closeSheet(); commit(); toast(noDia ? "Aplicado · o Chat revisa na próxima leitura" : "Aplicado neste treino");
  if (location.hash.startsWith("#treino/ativo/")) { if (edit.remove) replace(href("treino", ["ativo"])); else goEx(r.idx); }
  if (noDia && S.plan !== dia) await enviarEdicao(dia!, { ...edit, index: j });
}
function Edit() {
  const d = S.ui.editDraft, plan = activePlan(), it = plan.items[d?.index];
  if (!d || !it) return null;
  const res = C.applyManualEdit(plan, editOf(d) as C.ManualEdit, dayInput());
  const set = (k: string, v: any) => { S.ui.editDraft = { ...S.ui.editDraft, [k]: v }; commit(); };
  return <><SheetHead kicker={`Editar · ${mName(it.muscle)}`} title={it.nm} />
    <p class="small sub" style="margin:8px 0">Você conhece seu corpo: a mudança vale na hora e o Chat revisa depois (só aponta riscos).</p>
    <label class="f" for="edEx">Exercício</label>
    <select class="input" id="edEx" value={d.exerciseId} onChange={(e) => set("exerciseId", e.currentTarget.value)}>
      {C.EXERCISES.filter((e) => e.m === it.muscle).map((e) => <option key={e.id} value={e.id}>{e.nm}</option>)}<option value="__proprio">Outro (meu exercício)…</option></select>
    {d.exerciseId === "__proprio" && <input class="input" style="margin-top:8px" aria-label="Nome do exercício" maxLength={60} placeholder="nome do exercício" value={d.nm} onInput={(e) => { d.nm = e.currentTarget.value; }} onBlur={() => commit()} />}
    <div class="row wrapx" style="gap:16px;margin-top:12px"><div><span class="f">Séries</span><CampoNumero tipo="series" rotulo="Séries" valor={d.sets} onMuda={(v) => set("sets", v)} /></div>
      <div><span class="f">Repetições</span><Seg opts={[[6, 10], [8, 12], [10, 15], [12, 20]].map((r) => [r.join("-"), r.join("–")] as [string, string])} value={d.reps.join("-")} onPick={(v) => set("reps", v.split("-").map(Number))} label="Repetições" /></div></div>
    <div style="margin-top:12px">{res.issues.length ? res.issues.map((x, i) => <div class="list-issue" key={i}><b style={`color:var(--${x.severity === "erro" ? "bad" : x.severity === "aviso" ? "warn" : "info"})`}>{x.severity}</b><span>{x.msg}</span></div>) : <p class="small" style="color:var(--ok)">Sem problemas encontrados.</p>}</div>
    <div class="row" style="gap:8px;margin-top:12px"><Botao v="perigo" onClick={() => saveEdit(true)}>Tirar do treino</Botao><Botao v="pri" style="flex:1" onClick={() => saveEdit(false)} disabled={res.issues.some((x) => x.severity === "erro")}>Aplicar</Botao></div></>;
}

export const SKIP_REASONS: [string, string][] = [["ocupado", "Aparelho ocupado"], ["dor", "Dor"], ["sem_tempo", "Sem tempo"], ["nao_quis", "Não quis"], ["outro", "Outro"]];
/** #429 "Não fiz": grava o motivo e avisa com "Desfazer" por 5 s (em vez de confirmar antes). Dor leva ao mapa; dentro do Terminar, a própria linha traz o Desfazer. */
export function doSkip(idx: number, reason: string, fromFinish = false) {
  const it = activePlan().items[idx];
  if (!S.session) return toast("Comece o treino para registrar");
  S.session.skipped[it.exerciseId] = reason;
  marcarNaoFiz(it.exerciseId, reason);
  if (fromFinish) { commit(); return; }
  closeSheet(); commit();
  const acao = { rotulo: "Desfazer", fn: () => desfazerNaoFiz(it.exerciseId) };
  if (reason === "dor") { go("#corpo"); toast("Não fiz por dor · marque onde doeu", { acao }); } else toast(`Não fiz · ${REASON_TXT[reason] ?? reason}`, { acao });
}
export const openSkip = (idx: number) => openSheet(() => <Skip idx={idx} />);
function Skip({ idx }: { idx: number }) {
  const it = activePlan().items[idx];
  if (!it) return null;
  return <><SheetHead kicker="Não fiz" title={it.nm} />
    <Dica estado="info" texto cls="dica-bloco">Por quê? Ajuda o Chat a ajustar (ocupado sempre → trocar; dor → mapa de dor). Dá para desfazer logo depois.</Dica>
    <div class="chips" role="group" aria-label="Motivo" data-uso="pular_exercicio">{SKIP_REASONS.map(([v, l]) => <Chip key={v} onClick={() => doSkip(idx, v)}>{l}</Chip>)}</div>
    <Botao cheio style="margin-top:14px" onClick={() => openSwap(idx)}><Icon id="swap" />Prefiro trocar por outro</Botao></>;
}

export function openFinish() { S.ui.fb = S.ui.fb ?? { pump: {}, effort: 2, joint: false }; openSheet(() => <Finish />, undefined, { grande: true }); }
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
  const joint = S.ui.fb.joint, fb = S.ui.fb, ms = musculosPerguntados(S.session); S.ui.fb = null; closeSheet();
  fb.pump = Object.fromEntries(Object.entries(fb.pump).filter(([m]) => ms.includes(m as C.MuscleId))); // #692 escolhido e depois tirado da folha não vai
  go(joint ? "#corpo" : "#treino"); toast("Treino salvo");
  await fecharSessao(fb);
}
/** #704 Os músculos da pergunta do pump: só os com série registrada, do plano ou não (punho pelo Chat na sessão aberta, #692). */
function musculosPerguntados(s: any): C.MuscleId[] {
  const itens: C.PlanItem[] = s.plan.items, feitos: C.Sets = {};
  for (const [id, ls] of Object.entries(s.logs as Record<string, any[]>)) {
    const m = EXB[id]?.m ?? S.personalizados[id]?.musculo ?? itens.find((i) => i.exerciseId === id)?.muscle, n = ls.filter((l) => l.done).length;
    if (m && n) feitos[m] = (feitos[m] ?? 0) + n;
  }
  return C.musculosDoPump(feitos);
}
/** #429 Terminar: a folha cresce do botão e tudo é segmentado (pump em 5 níveis por músculo, esforço, dor articular); o "Salvar e encerrar" fica
 *  preso embaixo, no terço do polegar. Cada exercício mostra a situação como dica (ícone + palavra); sem registro, dá para marcar "Não fiz". */
function Finish() {
  const s = S.session; if (!s || !S.ui.fb) return null;
  const plan: C.DayPlan = s.plan, f = S.ui.fb;
  const ms = musculosPerguntados(s);
  const out = plan.items.map((it) => ({ it, o: C.exerciseOutcome(it.sets, (s.logs[it.exerciseId] ?? []).filter((l: any) => l.done).length, !!s.skipped[it.exerciseId]) }));
  return <><SheetHead kicker={`Terminar · ${C.fmtClock(Date.now() - s.startedAt)}`} title="Como foi?" />
    <Dica estado="info" texto cls="dica-bloco">15 s. É o que decide séries e cargas da próxima semana.</Dica>
    {ms.length > 0 && <h3 class="kicker fin-sec">Pump por músculo</h3>}
    {ms.map((m) => <div class="fin-linha" key={m}><span class="small fin-rot">{mName(m)}</span><Seg cls="pump fin-seg" opts={C.PUMP_NIVEIS.map((n) => [n.valor, n.rotulo] as [number, string])} value={f.pump[m]} onPick={(v) => { f.pump[m] = v; commit(); }} label={`Pump ${mName(m)}`} /></div>)}
    <h3 class="kicker fin-sec">Esforço geral</h3>
    <Seg cls="fin-seg n3" opts={[[1, "fácil"], [2, "certo"], [3, "pesado"]]} value={f.effort} onPick={(v) => { f.effort = v; commit(); }} label="Esforço geral" />
    <h3 class="kicker fin-sec">Dor articular?</h3>
    <Seg cls="fin-seg n2" opts={[[false, "não"], [true, "sim → mapa"]]} value={f.joint} onPick={(v) => { f.joint = v; commit(); }} label="Dor articular" />
    {f.joint && <Dica estado="atencao" texto role="status" cls="dica-bloco">Depois de salvar, o mapa de dores abre para marcar onde doeu.</Dica>}
    <h3 class="kicker fin-sec">Exercícios</h3>
    <ul class="fin-lista">{out.map(({ it, o }, i) => <li class="fin-ex" key={it.exerciseId + i}><span class="fin-nm">{it.nm}</span>
      {o === "nao_registrado" ? <><Dica estado="falta" as="span">sem registro</Dica><Botao cls="mini" onClick={() => doSkip(i, "outro", true)}>Não fiz</Botao></>
        : o === "nao_fiz" ? <><Dica estado="atencao" as="span">não fiz</Dica><Botao v="texto" cls="mini" onClick={() => desfazerNaoFiz(it.exerciseId)}>Desfazer</Botao></>
        : <Dica estado={o === "feito" ? "feito" : "atencao"} as="span">{OUTCOME_TXT[o] ?? o}</Dica>}</li>)}</ul>
    <div class="fin-acao"><Botao v="pri" grande cheio data-uso="concluir_treino" onClick={doFinish}><Icon id="check" />Salvar e encerrar</Botao></div></>;
}

/** "Ver como fazer": detalhe do exercício numa folha (sem sair do modo treino): 2 imagens, passo a passo e a mídia do seu aparelho. */
export const openComoFazer = (exId: string) => openSheet(() => <ComoFazer exId={exId} />);
function ComoFazer({ exId }: { exId: string }) {
  const it = C.CATALOG_BY_ID[exId], tx = useTexto(exId);
  if (!it) return <><SheetHead kicker="Como fazer" title={S.personalizados?.[exId]?.nome ?? "Exercício seu"} />
    {exId.startsWith("cus_") && <InfoPersonalizado id={exId} />}
    <p class="small sub" style="margin:10px 0">Exercício fora do catálogo: sem passo a passo. Mantenha o movimento controlado e sobre 1–2 repetições.</p><MediaBox exId={exId} /></>;
  return <><SheetHead kicker={it.type === "forca" ? `${C.MUSCLES[it.m].nm} · ${it.kind}` : "Cardio"} title={it.nm} />
        <Clipe key={exId} id={exId} legenda />

    <h3 style="margin:14px 0 4px">Passo a passo</h3>

    <OQueMuda frase={tx?.muda} />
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
      <Linha icone="swap" titulo="Trocar" sub="Outro exercício para o mesmo músculo" onClick={() => openSwap(idx)} />
      {!run && <Linha icone="edit" titulo="Editar" sub="Séries, faixa de reps ou tirar do treino" onClick={() => openEdit(idx)} />}
      {!run && <Linha icone="cycle" titulo={it.par ? `Par ${it.par}` : "Fazer junto"} sub="Supersérie com outro exercício" onClick={() => openPares(idx)} />}
    </Cartao>
    {run && <p class="tiny sub" style="margin-top:8px">Com o treino rodando, edite pelo próprio exercício no modo treino.</p>}</>;
}

/** #422/#429 O que ficava embaixo do cartão aberto (como fazer, editar, par, não fiz, tirar série, mídia) mora no ⋯ do exercício, como linhas do padrão. */
export const openMaisExercicio = (idx: number) => openSheet(() => <MaisDoExercicio idx={idx} />);
function MaisDoExercicio({ idx }: { idx: number }) {
  const it = S.session?.plan.items[idx] as (C.PlanItem & { trocado?: boolean }) | undefined;
  if (!it) return null;
  const logs = ensureLogs(it), skipped = S.session.skipped[it.exerciseId], cat = C.CATALOG_BY_ID[it.exerciseId], sg = suggestFor(it);
  const tiraSerie = C.serieRemovivel(logs.map((l) => l.done)) >= 0;
  return <><SheetHead kicker="Exercício" title={it.nm} />
    {it.personalizado && <InfoPersonalizado id={it.exerciseId} />}
    {sg.note && modoDe(it.exerciseId) !== "tempo" && <p class="tiny sub">{sg.note}</p>}
    <Cartao tag="nav" cls="linhas" style="margin-top:12px" aria-label={`Opções de ${it.nm}`}>
      {(cat || it.personalizado) && <Linha icone="book" titulo="Ver como fazer" sub="Passo a passo e a mídia do seu aparelho" onClick={() => openComoFazer(it.exerciseId)} />}
      {!it.trocado && <Linha icone="edit" titulo="Editar séries e reps" sub="Ou tirar do treino" onClick={() => openEdit(idx)} />}
      {!it.trocado && <Linha icone="cycle" titulo={it.par ? `Par ${it.par}` : "Fazer junto"} sub="Supersérie com outro exercício" onClick={() => openPares(idx)} />}
      {!skipped && <Linha icone="skip" titulo="Não fiz" sub="Com o motivo; dá para desfazer" onClick={() => openSkip(idx)} />}
      {tiraSerie && <Linha icone="x" titulo="Tirar a última série" sub="Só a que ainda não foi feita" onClick={() => { dropSet(idx); closeSheet(); }} />}
    </Cartao>
    <div style="margin-top:12px"><MediaBox exId={it.exerciseId} /></div></>;
}
