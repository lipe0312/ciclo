// #638 O app chama a regra do core (`planoQueVence`) ao sincronizar a sessão aberta, com a store e a troca de verdade e o servidor
// de mentira: a troca de outro aparelho aparece, a troca local ainda sendo salva não é desfeita pelo sync e a recusada volta ao
// plano do servidor com aviso. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const { loc } = instalarNavegador("#treino/ativo/0");
(document as any).querySelector = () => null;
const si = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = si(f, ms); (t as any).unref?.(); return t; };

const SID = "b1f2c3d4-2222-4333-8444-955566677788";
/** Servidor de mentira: o plano dele, o que responde ao PUT do plano e os PUT recebidos. */
const srv = { plan: null as any, put: "ok" as "ok" | "409" | "pendurado", soltar: null as null | (() => void), puts: [] as any[] };
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  const method = init.method ?? "GET", body = init.body ? JSON.parse(String(init.body)) : null;
  if (method === "GET" && path === `/api/sessions/${SID}`)
    return Response.json({ id: SID, date: "2026-11-16", gymId: "g1", plan: structuredClone(srv.plan), startedAt: Date.now() - 6e5, finishedAt: null, sets: [], skips: [], rest: null });
  if (method === "PUT" && path === `/api/sessions/${SID}/plan`) {
    srv.puts.push(body);
    if (srv.put === "409") return Response.json({ error: "O treino foi alterado em outro aparelho.", code: "plano_mudou" }, { status: 409 });
    if (srv.put === "pendurado") await new Promise<void>((r) => { srv.soltar = r; });
    srv.plan = body.plan;
    return Response.json({ ok: true, saved: true });
  }
  return Response.json({ ok: true, history: {} });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-638-")), out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { Swap } from "./src/screens/treino/troca.tsx";
        export { S, C, restoreSession } from "./src/lib/store/index.ts";
        export { setHttpErrorHandler } from "./src/lib/api/index.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 60));
const SUPINO = "Barbell_Bench_Press_-_Medium_Grip", LATERAL = "Side_Lateral_Raise", MARTELO = "Hammer_Curls";
const item = (id: string) => { const e = M.C.EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, kind: e.kind, sets: 2, reps: e.r, rest: 60, alts: [] }; };
const plano = (ids: string[], versao?: string) => ({ name: "Teste", groups: ["sup"], items: ids.map(item), setsTotal: ids.length * 2, ...(versao ? { versao } : {}) });
const ids = () => M.S.session.plan.items.map((i: any) => i.exerciseId);
/** Aparelho com a sessão aberta em dia com o servidor. */
function abrir(versao?: string) {
  M.S.past = {}; M.S.history = {}; M.S.historyGym = {}; M.S.historyRecent = {}; M.S.pains = []; M.S.ui.avisoSessao = null;
  M.S.gyms = [{ id: "g1", name: "Academia fictícia", equipment: M.C.EQUIPMENT.map((e: any) => e.id) }]; M.S.ui.gymId = "g1";
  srv.plan = plano([SUPINO, LATERAL, MARTELO], versao); srv.put = "ok"; srv.puts = [];
  M.S.session = { id: SID, date: "2026-11-16", startedAt: Date.now(), finishedAt: null, gymId: "g1", plan: structuredClone(srv.plan), planVisto: versao ?? null,
    logs: {}, skipped: {}, rest: null, cur: 0 };
}
/** Toca "Trocar" na 1ª alternativa do exercício 1 (o lateral) com o treino rodando. */
async function trocarLateral() {
  loc.hash = "#treino/ativo/1";
  const r = document.createElement("div") as unknown as No; M.render(M.h(M.Swap, { idx: 1 }), r);
  r.todos().find((e) => e.localName === "button" && texto(e) === "Trocar")!.click();
  await tick();
}

test("troca feita em outro aparelho: o sync traz o plano do servidor (versão nova)", async () => {
  abrir("v0");
  srv.plan = { ...plano([SUPINO, MARTELO, LATERAL]), versao: "v-outro" }; // o outro aparelho trocou a ordem
  await M.restoreSession(SID);
  assert.deepEqual(ids(), [SUPINO, MARTELO, LATERAL]);
  assert.equal(M.S.session.planVisto, "v-outro");
  assert.equal(M.S.ui.avisoSessao, null);
});

test("troca local ainda sendo salva: o sync não a desfaz; gravada, vira a versão do servidor", async () => {
  abrir();
  srv.put = "pendurado";
  await trocarLateral();
  const trocado = ids()[1];
  assert.notEqual(trocado, LATERAL);
  const put = srv.puts.at(-1);
  assert.equal(put.base, null, "a 1ª edição se baseia na versão de antes (sem versão)");
  assert.equal(put.plan.versao, M.S.session.plan.versao);
  await M.restoreSession(SID); // o sync chega com o PUT em voo: o servidor ainda tem o plano antigo
  assert.equal(ids()[1], trocado, "a troca ficou");
  srv.soltar!(); await tick();
  assert.equal(M.S.session.planVisto, put.plan.versao);
  await M.restoreSession(SID);
  assert.equal(ids()[1], trocado);
});

test("troca recusada pelo servidor (o plano mudou lá): volta ao plano do servidor com um aviso só, o do treino", async () => {
  abrir();
  const toasts: string[] = [];
  M.setHttpErrorHandler((msg: string) => toasts.push(msg));
  srv.put = "409";
  await trocarLateral();
  await tick();
  assert.deepEqual(ids(), [SUPINO, LATERAL, MARTELO], "voltou ao do servidor");
  assert.match(M.S.ui.avisoSessao ?? "", /não foi salva/);
  assert.deepEqual(toasts, [], "sem o toast global do 409: o aviso fica no treino");
  M.setHttpErrorHandler(() => {});
});
