// #524 A faixa de anéis renderizada de verdade (Preact + DOM mínimo): cada dia leva a forma e o tom no SVG, embaixo do anel fica só a
// letra (a palavra do estado vai no aria-label e na legenda única, sempre visível) e hoje é um arco aberto mesmo a 0%. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#treino");
let semana: unknown = null;
(globalThis as any).fetch = async (path: string) => Response.json(path.startsWith("/api/week") ? { week: semana } : { ok: true });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-524-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { FaixaAneis, Anel } from "./src/lib/aneis/faixa.tsx";
        export { garantirSemana } from "./src/screens/semana/estado.ts";
        export { C, today, monday } from "./src/lib/store/index.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 5));
const montar = (comp: unknown, props: Record<string, unknown> = {}) => { const r = document.createElement("div") as unknown as No; M.render(M.h(comp, props), r); return r; };
const cls = (n: No) => (n.getAttribute("class") ?? n.className ?? "").split(/\s+/);

/** Semana fictícia com um dia de cada estado: feito, pendente (sem resposta), descanso, hoje, a fazer, falta e livre. */
function semanaFicticia() {
  const C = M.C, dates = C.weekDates(M.monday) as string[];
  const ESTADOS = ["feito", "pendente", "folga", "hoje", "planejado", "faltou", "livre"];
  const i = dates.indexOf(M.today);
  const st = ESTADOS.filter((e) => e !== "hoje"); st.splice(i, 0, "hoje");
  const profile = { daysUsual: [], daysTarget: 3, minutes: 60, priorities: [], dayGym: {}, gyms: [] };
  const base = { weekStart: M.monday, today: M.today, sets: {}, attendance: {}, profile, targets: C.weeklyTargets(1, []) };
  const v = C.weekView(base, C.planWeek(base));
  return { ...v, days: v.days.map((d: any, k: number) => ({ ...d, status: st[k] })), version: 1, versions: [], progression: { changes: [], deload: { on: false, reason: null } } };
}

test("cada dia leva forma e tom no SVG; embaixo do anel só a letra; a legenda única aparece", async () => {
  semana = semanaFicticia();
  await M.garantirSemana(true); await tick();
  const r = montar(M.FaixaAneis); await tick();
  const dias = r.porClasse("fx-d");
  assert.equal(dias.length, 7);
  const esperado: Record<string, [string, string]> = { feito: ["an-cheio", "an-feito"], pendente: ["an-tracejado", "an-atencao"], faltou: ["an-tracejado", "an-atencao"], planejado: ["an-tracejado", "an-atencao"], folga: ["an-traco", "an-neutro"], hoje: ["an-aberto", "an-hoje"], livre: ["an-vazio", "an-neutro"] };
  for (const [k, d] of dias.entries()) {
    const status = (semana as any).days[k].status as string;
    const svg = d.todos().find((n) => n.tagName.toLowerCase() === "svg")!;
    assert.ok(svg, `dia ${k} sem SVG`);
    for (const c of esperado[status]) assert.ok(cls(svg).includes(c), `${status}: o SVG perdeu a classe ${c} (${cls(svg).join(" ")})`);
    // embaixo do anel só a letra (nada de "feito", "descanso", "falta"…): a palavra fica no aria-label
    assert.match(texto(d).trim(), /^[STQD]$/, `${status}: texto sob o anel = "${texto(d)}"`);
    assert.equal(d.porClasse("fx-p").length, 0, "a palavra voltou para baixo do anel");
    assert.ok((d.getAttribute("aria-label") ?? "").includes(":"), "o dia perdeu o aria-label com o estado");
  }
  const leg = r.porClasse("fx-leg");
  assert.equal(leg.length, 1, "legenda única");
  assert.deepEqual(leg[0].childNodes.map((s) => texto(s).trim()), ["feito", "hoje", "descanso", "pendente", "livre"]);
});

test("hoje é sempre um arco aberto, mesmo a 0%; descanso e livre não têm arco", () => {
  const arcos = (forma: string, tom: string, pct: number) => montar(M.Anel, { forma, tom, pct }).porClasse("an-arco").length;
  assert.equal(arcos("aberto", "hoje", 0), 1);
  assert.equal(arcos("cheio", "feito", 100), 1);
  assert.equal(arcos("traco", "neutro", 0), 0);
  assert.equal(arcos("vazio", "neutro", 0), 0);
  assert.equal(arcos("tracejado", "atencao", 0), 0);
});
