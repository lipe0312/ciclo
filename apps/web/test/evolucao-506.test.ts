// #506 Evolução: erro de código não pode aparecer como "Sem conexão". Rede e servidor seguem com a frase de sempre; exceção do app
// (conta, render, dado fora do formato) mostra "Não consegui montar a Evolução" com a classe do erro e o ponto no código, e nunca
// a mensagem da exceção (pode citar dado de saúde ou nome). Tudo com dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const nav = instalarNavegador("#evolucao");
type Fn = (path: string) => Response | Promise<Response>;
let resposta: Fn = () => Response.json({ evolucao: { primeiro: null } });
(globalThis as any).fetch = async (path: string) => resposta(path);
const semRede: Fn = () => { throw new TypeError("Failed to fetch"); };
const CANARIO = "Maria Fictícia 82,5 kg braço 31 cm";

let M: any;
const dir = mkdtempSync(join(tmpdir(), "ciclo-506-"));
before(async () => {
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { default as Evolucao } from "./src/screens/evolucao/index.tsx";
        export { carregarEvolucao, vistas, marcarVistas } from "./src/screens/evolucao/estado.ts";
        export { LimiteErro } from "./src/screens/evolucao/limite.tsx";
        export { S, C } from "./src/lib/store/index.ts";
        export { h, render } from "preact";`,
      resolveDir: join(import.meta.dirname, ".."), loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"], define: { "import.meta.env.DEV": "false" },
  });
  M = await import(pathToFileURL(out).href);
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); rmSync(dir, { recursive: true, force: true }); });
const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 300 && !ok(); i++) await tick(); }
function montar() {
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(M.Evolucao, { route: { screen: "evolucao", parts: ["treino"], query: { p: "mes" } } }), r);
  return r;
}
const perfilQueQuebra = () => new Proxy({}, { get() { throw new TypeError(`Cannot read properties of undefined (reading '${CANARIO}')`); } });

test("exceção de código no carregamento: não é 'Sem conexão', traz a classe do erro e não vaza a mensagem", async () => {
  nav.loc.hash = "#evolucao";
  M.S.profile = perfilQueQuebra();
  const r = await M.carregarEvolucao("mes");
  assert.equal(r.ok, false);
  assert.ok(!r.rede, "erro de código não é falha de rede");
  assert.ok(r.interno, "erro de código é marcado");
  assert.doesNotMatch(r.erro, /Sem conexão|servidor não respondeu/);
  assert.match(r.erro, /TypeError/);
  assert.ok(!r.erro.includes("Maria") && !r.erro.includes("82,5") && !r.erro.includes("braço"), r.erro);
  M.S.profile = M.C.perfilVazio();
});

test("a tela mostra o erro de código com 'Tentar de novo' e sem a frase de rede nem o dado", async () => {
  M.S.profile = perfilQueQuebra();
  const tela = montar();
  await ate(() => /Tentar de novo/.test(texto(tela)));
  const t = texto(tela);
  assert.match(t, /Tentar de novo/); assert.match(t, /Não consegui montar a Evolução/);
  assert.doesNotMatch(t, /Sem conexão|servidor não respondeu/); assert.doesNotMatch(t, /Maria|82,5/);
  M.S.profile = M.C.perfilVazio();
});

test("rede caída e 500 seguem como erro de conexão (com o código do log no 5xx)", async () => {
  M.S.profile = M.C.perfilVazio();
  resposta = semRede;
  let r = await M.carregarEvolucao("6m"); // período ainda fora do cache de 2 min dos testes acima
  assert.ok(!r.ok && r.rede && !r.interno); assert.match(r.erro, /Sem conexão ou o servidor não respondeu/);
  resposta = () => Response.json({ error: "x", code: "interno", ref: "K7M2PQ" }, { status: 500 });
  r = await M.carregarEvolucao("1a");
  assert.ok(!r.ok && r.rede && !r.interno); assert.match(r.erro, /Código K7M2PQ/);
  resposta = () => Response.json({ evolucao: { primeiro: null } });
});

test("'vistas' guardado em formato antigo (não é lista) não derruba a tela", () => {
  const guardado = new Map<string, string>([["ciclo:v1:evolucao:vistas", JSON.stringify({ a: 1 })]]);
  const ant = (globalThis as any).localStorage;
  (globalThis as any).localStorage = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => { guardado.set(k, v); } };
  try {
    assert.deepEqual(M.vistas(), []);
    M.marcarVistas(["c1"]);
    assert.deepEqual(M.vistas(), ["c1"]);
  } finally { (globalThis as any).localStorage = ant; }
});

// ---------- chunk que sumiu num deploy: 1 recarga, sem laço ----------
test("falha de chunk recarrega uma vez por janela de 60 s; repetindo, não recarrega (vira erro com 'Tentar de novo')", async () => {
  const { recarregarPorChunk, setPodeRecarregar } = await import("../src/lib/tela-lenta/recarga.ts");
  const mem = new Map<string, string>(), armazem = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  let n = 0; const recarregar = () => { n++; };
  const go = (agora: number, extra: object = {}) => recarregarPorChunk({ agora, armazem, online: true, recarregar, doc: null, ...extra });
  assert.equal(go(1_000_000), true); assert.equal(n, 1);
  assert.equal(go(1_010_000), false, "2ª falha na janela: sem laço"); assert.equal(n, 1);
  assert.equal(go(1_061_000), true, "depois da janela volta a valer"); assert.equal(n, 2);
  mem.clear();
  assert.equal(go(5_000_000, { online: false }), false, "sem sinal não adianta recarregar"); assert.equal(n, 2);
  assert.equal(go(5_000_000, { armazem: null }), false, "sem como guardar a guarda, não recarrega"); assert.equal(n, 2);
  setPodeRecarregar(() => false);
  assert.equal(go(5_000_000), false, "treino em andamento não recarrega"); assert.equal(n, 2);
  setPodeRecarregar(() => true);
});

test("recarga por chunk: no máximo 2 por aba e, com texto sendo digitado, só avisa (não recarrega)", async () => {
  const { recarregarPorChunk, setAvisoRecarga, setPodeRecarregar } = await import("../src/lib/tela-lenta/recarga.ts");
  setPodeRecarregar(() => true);
  const mem = new Map<string, string>(), armazem = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  let n = 0, avisos = 0; setAvisoRecarga(() => { avisos++; });
  const doc = (campos: object[], ativo: object | null = null) => ({ activeElement: ativo, querySelectorAll: () => campos as any });
  const go = (agora: number, d: any = doc([])) => recarregarPorChunk({ agora, armazem, online: true, recarregar: () => { n++; }, doc: d });
  // campo com valor alterado: avisa uma vez, não recarrega nem gasta a cota
  const sujo = doc([{ localName: "textarea", value: "Texto fictício digitado", defaultValue: "" }]);
  assert.equal(go(1_000_000, sujo), false); assert.equal(go(1_000_001, sujo), false);
  assert.equal(n, 0); assert.equal(avisos, 1); assert.equal(mem.size, 0);
  // campo com foco também conta; botão e checkbox não
  assert.equal(go(1_000_002, doc([], { localName: "input", type: "text", value: "", defaultValue: "" })), false);
  assert.equal(go(1_000_003, doc([{ localName: "input", type: "checkbox", value: "on", defaultValue: "" }], { localName: "button" })), true);
  // 2 por aba, mesmo fora da janela de 60 s
  assert.equal(go(1_200_000), true); assert.equal(n, 2);
  assert.equal(go(1_400_000), false, "3ª na aba: não"); assert.equal(n, 2);
  setAvisoRecarga(() => {});
});

test("detalheDoErro: só arquivo do bundle em /assets/; qualquer outro ponto vira '?' e a mensagem nunca entra", async () => {
  const { detalheDoErro } = await import("../src/screens/evolucao/falha.ts");
  const e = (stack: string) => Object.assign(new TypeError(CANARIO), { stack });
  assert.equal(detalheDoErro(e(`TypeError: ${CANARIO}\n    at f (https://app.exemplo.test/assets/evolucao-gRx_h-Y.js:1:2345)`)), "TypeError · evolucao-gRx_h-Y.js:1:2345");
  assert.equal(detalheDoErro(e("f@https://app.exemplo.test/assets/solido-B09B.js:7:80")), "TypeError · solido-B09B.js:7:80");
  assert.equal(detalheDoErro(e("at f (https://outro.test/x/Maria.js:1:2)")), "TypeError · ?");
  assert.equal(detalheDoErro(e("at f (file:///Users/maria/m.mjs:1:2)")), "TypeError · ?");
  assert.equal(detalheDoErro("texto solto"), "Erro · ?");
  assert.ok(!detalheDoErro(e(`${CANARIO}`)).includes("Maria"));
});

test("erro ao desenhar a tela: o limite mostra o estado de erro interno com 'Tentar de novo' e não vaza a mensagem", async () => {
  const LimiteErro = M.LimiteErro;
  let quebra = true;
  const Filho = () => { if (quebra) throw new RangeError(`Invalid time value ${CANARIO}`); return M.h("p", {}, "tela ok"); };
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(LimiteErro, {}, M.h(Filho, {})), r);
  await ate(() => /Tentar de novo/.test(texto(r)));
  const t = texto(r);
  assert.match(t, /Não consegui montar a Evolução/); assert.match(t, /RangeError/);
  assert.doesNotMatch(t, /Sem conexão|servidor não respondeu|Maria|82,5|Invalid time/);
  quebra = false;
  const b = r.todos().find((n) => n.localName === "button" && /Tentar de novo/.test(texto(n)));
  assert.ok(b); b!.click(); await tick();
  assert.match(texto(r), /tela ok/);
});
