// #652 O campo − valor + único (Preact + DOM mínimo): digitar, Enter, Esc, inválido e "—"; e a trava contra versões à mão.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#perfil");

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-652-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export * from "./src/lib/ui/campo-numero.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 50));
function montar(props: Record<string, unknown>) {
  const raiz = new No(1, "div"), mudou: number[] = [];
  let valor = (props.valor ?? null) as number | null;
  const desenhar = () => M.render(M.h(M.CampoNumero, { tipo: "duracao", rotulo: "Duração do treino", ...props, valor,
    onMuda: (v: number) => { mudou.push(v); valor = v; desenhar(); } }), raiz);
  desenhar();
  const um = (cls: string) => raiz.porClasse(cls)[0];
  const botao = (rotulo: string) => raiz.todos().find((e) => e.getAttribute("aria-label") === rotulo)!;
  return { raiz, mudou, um, botao, sair: () => M.render(null, raiz),
    async tocar(rotulo: string) { const e = botao(rotulo).dispatch("MouseDown"); /* mini-dom sem `onmousedown`: o Preact escuta "MouseDown" */ botao(rotulo).click(); await tick(); return e; },
    async abrir() { um("campo-n-v").click(); await tick(); return um("campo-n-in"); },
    async digitar(t: string) { const i = um("campo-n-in"); i.value = t; i.dispatch("input"); await tick(); },
    async tecla(key: string) { const e = um("campo-n-in").dispatch("keydown", { key }); await tick(); return e; },
  };
}

test("tocar em 60 min abre o teclado; 50 + Enter grava (o passo de 15 é só do − e +)", async () => {
  const c = montar({ valor: 60 });
  assert.equal(texto(c.um("campo-n-v")), "60 min");
  assert.equal(c.um("campo-n-v").getAttribute("aria-label"), "Duração do treino: 60 minutos. Toque para digitar");
  const inp = await c.abrir();
  assert.equal(inp.value, "60");
  assert.equal(inp.getAttribute("inputMode"), "numeric", "tipo inteiro: teclado numérico");
  assert.equal(inp.getAttribute("aria-label"), "Duração do treino em minutos");
  await c.digitar("50"); await c.tecla("Enter");
  assert.deepEqual(c.mudou, [50]);
  assert.equal(texto(c.um("campo-n-v")), "50 min");
  c.botao("Aumentar duração do treino").click(); await tick();
  assert.deepEqual(c.mudou, [50, 65]);
  assert.match(texto(c.raiz), /65 minutos/, "o leitor de tela ouve o valor novo");
});

test("sair do campo confirma; Esc cancela e não sobe para a folha", async () => {
  const c = montar({ valor: 60 });
  await c.abrir(); await c.digitar("45"); c.um("campo-n-in").dispatch("Blur"); await tick(); // mini-dom sem `onblur`: o Preact escuta "Blur"
  assert.deepEqual(c.mudou, [45]);
  await c.abrir(); await c.digitar("90");
  const e = await c.tecla("Escape");
  assert.equal(e.defaultPrevented, true);
  assert.deepEqual(c.mudou, [45]);
  assert.equal(texto(c.um("campo-n-v")), "45 min");
});

test("valor inválido fica aberto com a faixa e avisa a tela; corrigir libera", async () => {
  const c = montar({ valor: 60 });
  await c.abrir(); await c.digitar("500"); await c.tecla("Enter");
  assert.deepEqual(c.mudou, []);
  assert.ok(c.um("campo-n-in"), "continua aberto");
  assert.equal(texto(c.um("campo-n-erro")), "De 20 a 180 min");
  assert.equal(c.um("campo-n-in").getAttribute("aria-invalid"), "true");
  await c.digitar("100");
  assert.equal(c.um("campo-n-erro"), undefined, "corrigir o texto apaga o erro na hora");
  assert.equal(c.um("campo-n-in").getAttribute("aria-invalid"), null);
  await c.tecla("Enter");
  assert.deepEqual(c.mudou, [100]);
});

test("− e + com o campo aberto partem do digitado, sem depender do blur, gravam uma vez e o teclado fica", async () => {
  const c = montar({ valor: 60 });
  await c.abrir(); await c.digitar("50");
  const e = await c.tocar("Aumentar duração do treino");
  assert.equal(e.defaultPrevented, true, "o toque não tira o foco do campo");
  assert.deepEqual(c.mudou, [65]);
  assert.equal(c.um("campo-n-in").value, "65", "continua aberto, já com o valor novo");
  c.um("campo-n-in").dispatch("Blur"); await tick();
  assert.deepEqual(c.mudou, [65], "o blur depois não grava de novo");
});

test("− com o campo aberto e texto inválido parte do valor salvo", async () => {
  const c = montar({ valor: 60 });
  await c.abrir(); await c.digitar("999");
  await c.tocar("Diminuir duração do treino");
  assert.deepEqual(c.mudou, [45]);
  assert.equal(c.um("campo-n-in").value, "45");
});

test("aviso de limite compara com o ponto de partida: salvo 2, digitado 1,75, + volta a 2 sem aviso", async () => {
  let avisos = 0;
  const c = montar({ tipo: "comidaAgua", rotulo: "Água", valor: 2, onLimite: () => avisos++ });
  await c.abrir(); await c.digitar("1,75"); await c.tocar("Aumentar água");
  assert.deepEqual([c.mudou, avisos, c.um("campo-n-in").value], [[], 0, "2,00"]);
  await c.digitar("8"); await c.tocar("Aumentar água"); // no limite de verdade: avisa e grava o digitado
  assert.deepEqual([c.mudou, avisos], [[8], 1]);
  c.sair();
});

test("sumir da tela com o campo aberto grava o válido e descarta o inválido", async () => {
  const c = montar({ valor: 60 });
  await c.abrir(); await c.digitar("50"); c.sair(); await tick();
  assert.deepEqual(c.mudou, [50]);
  const d = montar({ valor: 60 });
  await d.abrir(); await d.digitar("200"); d.sair(); await tick();
  assert.deepEqual(d.mudou, []);
});

test("conferirCampos (antes de salvar ou avançar): grava o válido; o inválido fica aberto com a faixa", async () => {
  const c = montar({ valor: 60 });
  await c.abrir(); await c.digitar("200");
  assert.equal(M.conferirCampos(), "Duração do treino: de 20 a 180 min"); await tick();
  assert.equal(texto(c.um("campo-n-erro")), "De 20 a 180 min");
  assert.equal(M.conferirCampos(true), null, "a folha só confere os campos dela");
  const l = montar({ tipo: "litros", rotulo: "Água", valor: 2 });
  await l.abrir(); await l.digitar("20");
  assert.equal(M.conferirCampos(), "Água: de 0 a 10 L", "a unidade não vira minúscula"); await tick();
  l.sair();
  await c.digitar("75");
  assert.equal(M.conferirCampos(), null); await tick();
  assert.deepEqual(c.mudou, [75]);
  c.sair();
});

test("regra própria de − e + (hora que dá a volta) e aviso quando não há para onde ir", async () => {
  let avisos = 0;
  const c = montar({ tipo: "horaCheia", rotulo: "Abertura", valor: 23, somar: (de: number, dir: number) => (de + dir + 24) % 24, onLimite: () => avisos++ });
  await c.tocar("Aumentar abertura");
  assert.deepEqual(c.mudou, [0]);
  c.sair();
  const d = montar({ valor: 180, onLimite: () => avisos++ });
  await d.tocar("Aumentar duração do treino");
  assert.deepEqual([d.mudou, avisos], [[], 1]);
  d.sair();
});

test('sem resposta mostra "—": + começa no valor inicial, digitar vale, sair sem digitar não grava', async () => {
  const c = montar({ valor: null });
  assert.equal(texto(c.um("campo-n-v")), "—");
  assert.equal(c.um("campo-n-v").getAttribute("aria-label"), "Duração do treino: sem resposta. Toque para digitar");
  await c.abrir(); c.um("campo-n-in").dispatch("Blur"); await tick();
  assert.deepEqual(c.mudou, []);
  assert.equal(texto(c.um("campo-n-v")), "—");
  c.botao("Aumentar duração do treino").click(); await tick();
  assert.deepEqual(c.mudou, [60]);
});

test("valor sugerido na tela (água): sem resposta, + anda a partir da sugestão", async () => {
  const c = montar({ tipo: "litros", rotulo: "Água", valor: null, base: 2 });
  c.botao("Aumentar água").click(); await tick();
  assert.deepEqual(c.mudou, [2.25]);
});

// ---------- trava (#652): campo − valor + só existe no componente ----------
const SRC = join(WEB, "src");
const arquivos = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? arquivos(join(dir, e.name)) : /\.(tsx|css)$/.test(e.name) ? [join(dir, e.name)] : []);
/** Exceções com prazo. Quem migrar um arquivo tira daqui (o teste cobra). */
const EXCECOES = [
  "screens/treino/corrigir.tsx", "screens/treino/timeline.tsx", "screens/treino/folhas.tsx", // D-24 (#657): só estes três
];
const A_MAO = [
  /class=(?:"|\{`)[^"`]*(?<![\w-])stepper(?![\w-])/, // class="stepper"
  /<Stepper\b|StepperDigitar/,
  />\s*[−+-]\s*<\/button>/, // botão com − ou + escrito
  /aria-label=(?:"(?:menos|mais)"|\{`(?:Menos|Mais) )/,
  /nome="minus"|id="minus"|n="menos"/, // ícone de menos num botão
];

test("trava: nenhum campo − valor + feito à mão fora do componente", () => {
  const achados = arquivos(SRC).map((f) => ({ f: relative(SRC, f), s: readFileSync(f, "utf8") }))
    .filter(({ f, s }) => f.endsWith(".tsx") && f !== "lib/ui/campo-numero.tsx" && A_MAO.some((r) => r.test(s))).map((x) => x.f);
  assert.deepEqual(achados.filter((f) => !EXCECOES.includes(f)), [], "use lib/ui/campo-numero (CampoNumero)");
  assert.deepEqual(EXCECOES.filter((f) => !achados.includes(f)), [], "já migrou: tire da lista de exceções");
});

test("trava: nenhuma tela refaz o CSS do stepper (só o Treino até a D-24, #657)", () => {
  const css = arquivos(join(SRC, "screens")).filter((f) => f.endsWith(".css") && !relative(SRC, f).startsWith("screens/treino/"));
  assert.deepEqual(css.filter((f) => /\.stepper(?![\w-])/.test(readFileSync(f, "utf8"))).map((f) => relative(SRC, f)), []);
});
