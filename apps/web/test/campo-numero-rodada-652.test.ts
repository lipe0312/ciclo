// #652 (revisão): nenhum número digitado se perde (recap pelo voltar, janela de jejum em seguida) e o descarte nas metas avisa.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#comida");
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
(document as any).querySelector = () => null;
const puts: any[] = [], presos: ((r: Response) => void)[] = [];
let segurar = false;
(globalThis as any).fetch = async (path: string, init: { method?: string; body?: string } = {}) => {
  if (String(path).startsWith("/api/food-metricas") && init.method === "PUT") {
    puts.push(JSON.parse(init.body!));
    if (segurar) return new Promise<Response>((r) => presos.push(r));
  }
  return String(path).startsWith("/api/food-metricas") ? Response.json({ ok: true }) : Response.json({ error: "fora do teste" }, { status: 404 });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-652r-")), out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { Metricas } from "./src/screens/comida/metricas.tsx";
        export { Passo } from "./src/screens/comida/metas.tsx";
        export { Recap } from "./src/screens/diario/recap.tsx";
        export { D } from "./src/lib/diario/estado.ts";
        export { DIET } from "./src/lib/store/regras.ts";
        export { Toast } from "./src/lib/aviso/toast.tsx";
        export { h, render } from "preact";`,
      resolveDir: join(import.meta.dirname, ".."), loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = (ms = 15) => new Promise((r) => setTimeout(r, ms));
const novo = () => document.createElement("div") as unknown as No;
const rotulo = (n: No, inicio: string) => n.todos().find((e) => String(e.getAttribute("aria-label") ?? "").startsWith(inicio))!;
const botao = (n: No, t: string) => n.todos().find((e) => e.localName === "button" && texto(e) === t)!;
const campoAberto = (n: No) => n.porClasse("campo-n-in")[0];
async function digitar(n: No, nome: string, v: string) {
  n.porClasse("campo-n-v").find((e) => String(e.getAttribute("aria-label")).startsWith(nome))!.click(); await tick();
  const c = campoAberto(n); c.value = v; c.dispatch("input"); await tick();
}

test("jejum: a Abertura digitada e o + do Fechamento em seguida gravam os dois, um depois do outro", async () => {
  M.DIET.medias = { ...M.DIET.medias, completar: {}, diaVazio: "fora", jejum: { ativo: true, abre: 12, fecha: 20 } };
  const raiz = novo();
  M.render(M.h(M.Metricas, {}), raiz);
  await digitar(raiz, "Abertura", "10");
  segurar = true;
  campoAberto(raiz).dispatch("Blur");
  rotulo(raiz, "Aumentar fechamento").click(); // antes de a tela redesenhar e de o 1º envio voltar
  await tick();
  assert.deepEqual(M.DIET.medias.jejum, { ativo: true, abre: 10, fecha: 21 }, "a tela já mostra os dois");
  rotulo(raiz, "Aumentar fechamento").click(); await tick(); // com o envio ainda preso
  assert.equal(M.DIET.medias.jejum.fecha, 22);
  assert.equal(puts.length, 1, "o 2º envio espera o 1º");
  segurar = false; presos.shift()!(Response.json({ ok: true })); await tick(40);
  assert.deepEqual(puts.map((p) => [p.jejum.abre, p.jejum.fecha]), [[10, 20], [10, 21], [10, 22]]);
  M.render(null, raiz);
});

test("jejum: recusados os dois envios, a janela volta à última que o servidor aceitou", async () => {
  M.DIET.medias = { ...M.DIET.medias, jejum: { ativo: true, abre: 12, fecha: 20 } };
  const raiz = novo(), antes = puts.length;
  M.render(M.h(M.Metricas, {}), raiz);
  segurar = true;
  rotulo(raiz, "Aumentar fechamento").click(); await tick();
  rotulo(raiz, "Aumentar fechamento").click(); await tick();
  assert.equal(M.DIET.medias.jejum.fecha, 22);
  const recusa = () => presos.shift()!(Response.json({ error: "recusado no teste" }, { status: 400 }));
  recusa(); await tick(40);
  segurar = false; recusa(); await tick(40);
  assert.equal(puts.length, antes + 2);
  assert.equal(M.DIET.medias.jejum.fecha, 20);
  M.render(null, raiz);
});

test("recap: minutos digitados e ainda abertos sobrevivem ao voltar do navegador", async () => {
  const dia = "2026-12-15";
  M.D.loaded = true;
  M.D.reminder = { ...M.D.reminder, recap: { from: dia, to: dia, kind: "semana" } };
  let raiz = novo();
  M.render(M.h(M.Recap, {}), raiz); await tick();
  const seletor = () => raiz.todos().find((e) => e.localName === "select");
  for (let i = 0; i < 8 && !seletor(); i++) { raiz.porClasse("rc-next")[0].click(); await tick(60); }
  const sel = seletor()!; sel.value = "esteira"; sel.dispatch("change"); await tick();
  await digitar(raiz, "Minutos de cardio", "45");
  M.render(null, raiz); await tick(); // saiu com o campo aberto
  raiz = novo();
  M.render(M.h(M.Recap, {}), raiz); await tick();
  assert.match(texto(raiz.porClasse("campo-n-v")[0]), /^45 min$/);
  M.render(null, raiz);
});

test("metas: fechar a folha com valor inválido aberto avisa que não mudou", async () => {
  const lugar = novo(), folha = novo(); folha.setAttribute("class", "sheet");
  M.render(M.h(M.Toast, {}), lugar);
  const raiz = novo(); folha.appendChild(raiz);
  M.render(M.h(M.Passo, { rotulo: "Calorias", detalhe: "", tipo: "comidaKcal", valor: 2000, muda: () => {} }), raiz);
  await tick();
  await digitar(raiz, "Calorias", "500");
  M.render(null, raiz); await tick(60);
  assert.match(texto(lugar), /Calorias não mudou: de 1\.200 a 6\.000 kcal/);
  M.render(null, lugar);
});
