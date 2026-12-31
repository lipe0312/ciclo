// #765 Séries e exercícios no treino em andamento, e #657 o campo do modo treino, com a tela de verdade (Preact + DOM mínimo).
// Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { assentar } from "./ate.ts";

const WEB = join(import.meta.dirname, "..");
const { loc } = instalarNavegador("#treino/ativo/0");
(document as any).querySelector = () => null;
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
const si = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = si(f, ms); (t as any).unref?.(); return t; };
const enviados: { path: string; method: string; body: any }[] = [];
let sessaoSalva: any = null;
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  const method = init.method ?? "GET";
  enviados.push({ path, method, body: init.body ? JSON.parse(String(init.body)) : null });
  if (method === "GET" && path.startsWith("/api/sessions/")) return Response.json(sessaoSalva);
  return Response.json({ ok: true, saved: true, history: {} });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-765-")), out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { Timeline } from "./src/screens/treino/timeline.tsx";
        export { openEdit } from "./src/screens/treino/folhas.tsx";
        export * as ajustar from "./src/screens/treino/ajustar.tsx";
        export { abrirCorrigir } from "./src/screens/treino/corrigir.tsx";
        export { Folha, setSheetRerender, closeSheet } from "./src/lib/folha/index.tsx";
        export { S, C } from "./src/lib/store/index.ts";
        export { Toast } from "./src/lib/aviso/toast.tsx";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => assentar(40);
const SUPINO = "Barbell_Bench_Press_-_Medium_Grip", LATERAL = "Side_Lateral_Raise", MARTELO = "Hammer_Curls";
const item = (id: string) => { const e = M.C.EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, kind: e.kind, sets: 3, reps: e.r, rest: 60, alts: [] }; };
const serie = (done: boolean, kg = "40") => ({ kg, reps: "8", done });
function sessao(logs: Record<string, unknown[]> = {}, ids = [SUPINO, LATERAL]) {
  M.closeSheet(); enviados.length = 0;
  M.S.past = {}; M.S.history = {}; M.S.historyGym = {}; M.S.historyRecent = {}; M.S.pains = []; M.S.personalizados = {}; M.S.edits = [];
  M.S.gyms = [{ id: "g1", name: "Academia fictícia", equipment: M.C.EQUIPMENT.map((e: any) => e.id) }]; M.S.ui.gymId = "g1";
  M.S.plan = null; M.S.ui.treinoVisto = null;
  M.S.session = { id: "a0f1c2d3-1111-4222-8333-944455566677", date: "2026-11-16", startedAt: Date.now(), finishedAt: null, gymId: "g1",
    plan: { name: "Teste", groups: ["sup"], items: ids.map(item), setsTotal: ids.length * 3 }, logs, skipped: {}, rest: null, cur: 0 };
  return M.S.session;
}
const montar = async (comp: unknown, props: Record<string, unknown> = {}) => {
  const r = document.createElement("div") as unknown as No; M.render(M.h(comp, props), r); await tick(); return r;
};
const botao = (r: No, rotulo: string) => r.todos().find((e) => e.localName === "button" && (texto(e) === rotulo || e.getAttribute("aria-label") === rotulo))!;
const tocar = async (r: No, rotulo: string) => { botao(r, rotulo).click(); await tick(); };
let folha: No;
const abrirFolha = async (f: () => void) => { M.setSheetRerender(() => { if (folha) M.render(M.h(M.Folha, { tick: Math.random() }), folha); }); f(); folha = await montar(M.Folha, { tick: 0 }); return folha; };
const planosEnviados = () => enviados.filter((x) => x.method === "PUT" && x.path.endsWith("/plan"));
const ids = () => M.S.session.plan.items.map((i: any) => i.exerciseId);

test("#765 com 3 séries abertas, Editar → 4 → Aplicar cria a 4ª pendente e manda o plano da sessão", async () => {
  sessao({ [SUPINO]: [serie(false), serie(false), serie(false)] });
  const r = await abrirFolha(() => M.openEdit(0));
  // o rótulo antigo ("mais") fica aqui para o teste reproduzir o defeito no código de antes
  await tocar(r, botao(r, "Aumentar séries") ? "Aumentar séries" : "mais");
  await tocar(r, "Aplicar");
  assert.equal(M.S.session.logs[SUPINO].length, 4);
  assert.equal(M.S.session.logs[SUPINO][3].done, false);
  assert.equal(M.S.session.plan.items[0].sets, 4);
  assert.equal(planosEnviados().at(-1)!.body.plan.items[0].sets, 4);
});

test("#765 Aplicar 2 com 3 feitas não tira nenhuma; com 1 feita tira só as pendentes", async () => {
  for (const [feitas, sobra] of [[3, 3], [1, 2]]) {
    sessao({ [SUPINO]: [0, 1, 2].map((k) => serie(k < feitas)) });
    const r = await abrirFolha(() => M.openEdit(0));
    await tocar(r, "Diminuir séries"); await tocar(r, "Aplicar");
    assert.equal(M.S.session.logs[SUPINO].length, sobra);
    assert.equal(M.S.session.logs[SUPINO].filter((l: any) => l.done).length, feitas);
  }
});

test("#765 plano que pede mais séries que a lista (treino do dia que mudou): as que faltam aparecem pendentes", async () => {
  sessao({ [SUPINO]: [serie(true), serie(true)] });
  await montar(M.Timeline, { idx: null });
  assert.equal(M.S.session.logs[SUPINO].length, 3);
  assert.equal(M.S.session.logs[SUPINO][2].done, false);
});

test("#765 mudar a ordem: as séries feitas vão com o exercício e o servidor recebe a ordem nova", async () => {
  const s = sessao({ [SUPINO]: [serie(true), serie(false), serie(false)] });
  const antes = s.logs[SUPINO];
  const r = await abrirFolha(() => M.ajustar.openOrdem());
  await tocar(r, `Descer ${item(SUPINO).nm}`);
  assert.deepEqual(ids(), [LATERAL, SUPINO]);
  assert.equal(M.S.session.logs[SUPINO], antes);
  assert.equal(M.S.session.cur, 1, "o exercício da vez segue o mesmo");
  assert.deepEqual(planosEnviados().at(-1)!.body.plan.items.map((i: any) => i.exerciseId), [LATERAL, SUPINO]);
  M.closeSheet();
  const de_novo = await abrirFolha(() => M.ajustar.openOrdem());
  assert.ok(botao(de_novo, `Subir ${item(LATERAL).nm}`).hasAttribute("disabled"), "no topo não sobe mais");
});

test("#765 acrescentar pela busca: entra no fim com 3 séries, sem repetir o que já está", async () => {
  sessao();
  const r = await abrirFolha(() => M.ajustar.openAcrescentar());
  const busca = r.todos().find((e) => e.getAttribute("aria-label") === "Buscar exercício")!;
  busca.value = item(MARTELO).nm; busca.dispatch("input"); await tick();
  r.todos().find((e) => e.localName === "button" && texto(e).includes(item(MARTELO).nm))!.click(); await tick();
  assert.deepEqual(ids(), [SUPINO, LATERAL, MARTELO]);
  assert.equal(M.S.session.plan.items[2].sets, 3);
  assert.equal(planosEnviados().at(-1)!.body.plan.items.length, 3);
});

test("#657 carga do modo treino: de 62,5 o passo segue de 62,5, e o digitado vale com vírgula", async () => {
  sessao({ [SUPINO]: [{ ...serie(false, "62.5"), mk: true }, serie(false), serie(false)] });
  loc.hash = "#treino/ativo/0";
  let r = await montar(M.Timeline, { idx: 0 });
  const kg = () => M.S.session.logs[SUPINO][0].kg; // sem a assinatura do app, cada passo remonta a tela
  const passo = M.C.EXERCISE_BY_ID[SUPINO].inc ?? 2.5, dito = String(passo).replace(".", ",");
  await tocar(r, `Mais ${dito} kg`); assert.equal(kg(), String(62.5 + passo));
  r = await montar(M.Timeline, { idx: 0 });
  await tocar(r, `Menos ${dito} kg`); assert.equal(kg(), "62.5");
  r = await montar(M.Timeline, { idx: 0 });
  const valor = () => r.todos().find((e) => e.getAttribute("aria-label")?.startsWith("Carga:"))!;
  assert.match(valor().getAttribute("aria-label")!, /^Carga: 62,5 kg\. Toque para digitar/);
  valor().click(); await tick();
  const inp = r.porClasse("pv-in")[0];
  inp.value = "900"; inp.dispatch("input"); await tick();
  botao(r, "Feito").click(); await tick();
  assert.equal(M.S.session.logs[SUPINO][0].done, false, "fora da faixa não registra o valor antigo calado");
  assert.equal(texto(r.porClasse("campo-n-erro")[0]), "De 0 a 600 kg");
  inp.value = "41,25"; inp.dispatch("input"); await tick();
  botao(r, "Feito").click(); await tick();
  assert.deepEqual([kg(), M.S.session.logs[SUPINO][0].done], ["41.25", true]);
});

test("#765 série esquecida num treino passado: entra com o próximo número e os valores da última", async () => {
  sessao(); M.S.session = null;
  sessaoSalva = { id: "s1", date: "2026-11-10", plan: { name: "Antigo", items: [{ exerciseId: SUPINO, nm: "Supino", muscle: "peito" }] },
    sets: [{ exerciseId: SUPINO, setNo: 1, kg: 62.5, reps: 8, segundos: null }] };
  const r = await abrirFolha(() => M.abrirCorrigir("s1"));
  await tick();
  await tocar(r, "Acrescentar série");
  const post = enviados.find((x) => x.method === "POST" && x.path === "/api/sessions/s1/sets")!;
  assert.deepEqual(post.body, { corrigir: true, exerciseId: SUPINO, muscle: "peito", setNo: 2, kg: 62.5, reps: 8 });
});

test("#765 mudar a ordem pelo teclado: o foco fica no botão do mesmo exercício; na ponta, vai para o oposto", async () => {
  sessao({}, [SUPINO, LATERAL, MARTELO]);
  let focado = "";
  const antes = No.prototype.focus;
  // só botão com nome: no mini-DOM `contains` é sempre falso e a folha ainda focaliza a si mesma (no navegador, não)
  No.prototype.focus = function (this: No) { focado = this.getAttribute("aria-label") ?? focado; };
  try {
    const r = await abrirFolha(() => M.ajustar.openOrdem());
    const mover = async (rotulo: string) => { focado = ""; botao(r, rotulo).click(); M.render(M.h(M.Folha, { tick: Math.random() }), r); await tick(); };
    const nm = item(SUPINO).nm;
    await mover(`Descer ${nm}`);
    assert.equal(focado, `Descer ${nm}`);
    await mover(`Descer ${nm}`); // chegou ao fim: o Descer desliga
    assert.equal(focado, `Subir ${nm}`);
    await mover(`Subir ${nm}`);
    assert.equal(focado, `Subir ${nm}`);
    await mover(`Subir ${nm}`); // chegou ao topo
    assert.equal(focado, `Descer ${nm}`);
  } finally { No.prototype.focus = antes; }
});

test("#765 trocar um exercício já completo diz o motivo certo e o próximo passo", async () => {
  sessao({ [SUPINO]: [serie(true), serie(true), serie(true)] });
  const aviso = await montar(M.Toast);
  const r = await abrirFolha(() => M.openEdit(0));
  const sel = r.todos().find((e) => e.getAttribute("id") === "edEx")!;
  sel.value = "Incline_Dumbbell_Press"; sel.dispatch("change"); await tick();
  M.render(M.h(M.Folha, { tick: Math.random() }), r); await tick();
  await tocar(r, "Aplicar");
  assert.equal(texto(aviso.porClasse("toast-txt")[0] ?? aviso), "Todas as séries deste exercício já foram feitas. Para fazer outro, use Acrescentar exercício, no fim da lista.");
  assert.deepEqual(ids(), [SUPINO, LATERAL]);
});

test("#765 o nome do chip feito diz a carga com vírgula", async () => {
  sessao({ [SUPINO]: [serie(true, "62.5"), serie(false), serie(false)] });
  const r = await montar(M.Timeline, { idx: 0 });
  assert.ok(r.todos().some((e) => e.getAttribute("aria-label") === "Série 1: feita, 62,5 kg × 8. Toque para corrigir"));
});
