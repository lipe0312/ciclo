// #398 #400 Preferência de aparência no app: primeira pintura pelo aparelho, repintar ao escolher, gravar parcial por /api/preferencias,
// ler a da conta, fila offline, "Pular" sem gravar, e o seletor e a tela do passo 2 por leitura de código. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { medirContraste, TEMA_IDS } from "@ciclo/core";
import { instalarNavegador } from "./mini-dom.ts";

const nav = instalarNavegador("#conta");
const html = (document as any).documentElement;
html.classList = { add() {}, remove() {} };
const chamadas: { path: string; method?: string; body: any }[] = [];
let resposta: (m: string | undefined, body: any) => Response = () => Response.json({}, { status: 404 });
(globalThis as any).fetch = async (path: string, init?: { method?: string; body?: string }) => {
  const body = init?.body ? JSON.parse(init.body) : null;
  if (String(path) === "/api/account") return Response.json({ account: { id: "u-ficticia-1" } }); // a conta de origem do PUT (a tela do cadastro ainda não a tem)
  chamadas.push({ path: String(path), method: init?.method, body });
  return resposta(init?.method, body);
};
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, serviceWorker: undefined, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1", maxTouchPoints: 5, hardwareConcurrency: 6 } });

// requestAnimationFrame controlado: cada quadro avança `passoMs` (16,7 = 60 fps; 50 = 20 fps); o teste de 2 s termina quando o relógio passa da janela
let passoMs = 1000 / 60, relogio = 0;
(globalThis as any).requestAnimationFrame = (f: (t: number) => void) => { relogio += passoMs; setImmediate(() => f(relogio)); return 1; };
const esperarMedicao = () => new Promise((r) => setTimeout(r, 120));
let A: any, P: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-398-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export * as A from "./src/lib/aparencia/index.ts"; export * as P from "./src/lib/aparencia/aplicar.ts";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  ({ A, P } = await import(pathToFileURL(out).href)); rmSync(dir, { recursive: true, force: true });
});
const attr = (k: string) => html.getAttribute(k);
const limpar = () => { nav.mem.clear(); chamadas.length = 0; for (const k of ["data-tema", "data-modo", "data-vidro", "data-graf"]) html.removeAttribute(k); };

test("primeira pintura (pacote inicial): sem nada guardado não mexe em tema nem em gráficos; com o guardado, aplica os 4 atributos", () => {
  limpar();
  P.aplicarDoAparelho();
  assert.deepEqual([attr("data-tema"), attr("data-modo"), attr("data-vidro"), attr("data-graf")], ["reishi", "escuro", "padrao", null], "padrão: Reishi escuro, vidro padrão; o nível só o detector decide");
  nav.mem.set("ciclo:aparencia", JSON.stringify({ tema: "musgo", modo: "claro", vidro: "solido", graf: "eco", nivel: "eco" }));
  P.aplicarDoAparelho();
  assert.deepEqual([attr("data-tema"), attr("data-modo"), attr("data-vidro"), attr("data-graf")], ["musgo", "claro", "solido", "eco"]);
});

test("primeira pintura: valor estranho guardado vira o padrão (nada de HTML nem de 'auto' no atributo)", () => {
  limpar();
  nav.mem.set("ciclo:aparencia", JSON.stringify({ tema: "<img src=x>", modo: 7, vidro: "x y", graf: "auto", nivel: "auto" }));
  P.aplicarDoAparelho();
  assert.deepEqual([attr("data-tema"), attr("data-modo"), attr("data-vidro"), attr("data-graf")], ["reishi", "escuro", "padrao", null]);
});

test("escolha de antes da #398 ('ciclo:theme' = light) segue valendo na primeira pintura", () => {
  limpar(); nav.mem.set("ciclo:theme", JSON.stringify("light"));
  P.aplicarDoAparelho();
  assert.equal(attr("data-modo"), "claro");
});

test("iniciar: lê o aparelho, resolve o nível (iPhone = alto; Android = eco) e nunca deixa 'auto' no DOM", () => {
  limpar(); A.iniciar();
  assert.equal(attr("data-graf"), "alto", "iPhone com 6 núcleos");
  assert.notEqual(attr("data-graf"), "auto");
  assert.equal(A.razaoGraficos(), "Automático: Alto (iPhone)");
  nav.mem.set("ciclo:aparencia", JSON.stringify({ tema: "lume", modo: "claro", vidro: "padrao", graf: "eco" }));
  A.iniciar();
  assert.deepEqual([attr("data-tema"), attr("data-modo"), attr("data-graf")], ["lume", "claro", "eco"], "a escolha manual vence a detecção");
  assert.match(A.razaoGraficos(), /^Você escolheu Econômico\. O automático seria Alto \(iPhone\)\.$/);
});

test("teste de fps do automático (D-01 §3.4h passo 4): 60 fps mantém Alto; 20 fps cai para Econômico; 30 fps (pouca energia do iPhone) mantém", async () => {
  for (const [fps, nivel] of [[60, "alto"], [20, "eco"], [30, "alto"]] as const) {
    limpar(); A.zerarMedicaoDeFps(); passoMs = 1000 / fps; relogio = 0;
    A.iniciar(); await esperarMedicao();
    assert.equal(attr("data-graf"), nivel, `${fps} fps`);
    if (nivel === "eco") assert.match(A.razaoGraficos(), /abaixo de 28 quadros por segundo/);
  }
  A.zerarMedicaoDeFps(); passoMs = 1000 / 60;
  limpar(); nav.mem.set("ciclo:aparencia", JSON.stringify({ tema: "reishi", modo: "escuro", vidro: "padrao", graf: "alto" }));
  A.iniciar(); passoMs = 1000 / 10; await esperarMedicao();
  assert.equal(attr("data-graf"), "alto", "escolha manual: o fps nem é medido");
});

test("escolher repinta ao vivo e guarda no aparelho; Automático segue o sistema", () => {
  limpar(); A.iniciar();
  A.escolher({ tema: "enoki" }); assert.equal(attr("data-tema"), "enoki");
  A.escolher({ vidro: "solido" }); assert.equal(attr("data-vidro"), "solido");
  A.escolher({ modo: "sistema" }); assert.equal(attr("data-modo"), "escuro", "sistema escuro (mini DOM)");
  assert.equal(JSON.parse(nav.mem.get("ciclo:aparencia")!).tema, "enoki");
  assert.equal(chamadas.length, 0, "escolher não grava na conta sozinho");
});

test("Pular: volta ao padrão (Reishi escuro, vidro padrão, gráficos automático) e não chama o servidor", () => {
  limpar(); A.iniciar(); A.escolher({ tema: "musgo", modo: "claro", graf: "eco" });
  A.voltarAoPadrao();
  assert.deepEqual(A.preferencia(), { tema: "reishi", modo: "escuro", vidro: "padrao", graf: "auto" });
  assert.deepEqual([attr("data-tema"), attr("data-modo"), attr("data-graf")], ["reishi", "escuro", "alto"]);
  assert.equal(chamadas.length, 0);
});

test("gravar: PUT /api/preferencias só com o que foi pedido; devolve ok", async () => {
  limpar(); resposta = (m, b) => (m === "PUT" ? Response.json({ ok: true, preferencias: b }) : Response.json({}));
  assert.equal(await A.gravar({ tema: "lume", graf: "eco" }), "ok");
  const c = chamadas.find((x) => x.path === "/api/preferencias")!;
  assert.equal(c.method, "PUT"); assert.deepEqual(c.body, { tema: "lume", graf: "eco" });
  chamadas.length = 0;
  assert.equal(await A.gravar({}), "ok"); assert.equal(chamadas.length, 0, "nada a gravar, nada enviado");
});

test("gravar: recusa do servidor sobe para a tela (texto humano e tentar de novo); sem rede entra na fila", async () => {
  limpar(); resposta = () => Response.json({ error: "faça o Face ID de novo", code: "faceid" }, { status: 403 });
  await assert.rejects(() => A.gravar({ tema: "trufa" }));
  const antes = (globalThis as any).fetch;
  (globalThis as any).fetch = async (path: string) => { if (String(path) === "/api/account") return Response.json({ account: { id: "u-ficticia-1" } }); throw new TypeError("Failed to fetch"); };
  assert.equal(await A.gravar({ tema: "trufa" }), "fila");
  (globalThis as any).fetch = antes;
});

test("sincronizar: a preferência da conta vence a do aparelho e é guardada; falha deixa o que já estava", async () => {
  limpar(); A.iniciar();
  resposta = () => Response.json({ preferencias: { tema: "trufa", modo: "claro", vidro: "solido", graf: "alto" } });
  await A.sincronizar();
  assert.deepEqual([attr("data-tema"), attr("data-modo"), attr("data-vidro"), attr("data-graf")], ["trufa", "claro", "solido", "alto"]);
  assert.equal(JSON.parse(nav.mem.get("ciclo:aparencia")!).tema, "trufa");
  resposta = () => Response.json({ error: "x" }, { status: 500 });
  await A.sincronizar();
  assert.equal(attr("data-tema"), "trufa", "erro não desfaz");
  resposta = () => Response.json({ preferencias: { tema: "piano", modo: "sepia", vidro: "x", graf: "max" } });
  await A.sincronizar();
  assert.deepEqual(A.preferencia(), { tema: "reishi", modo: "escuro", vidro: "padrao", graf: "auto" }, "valor que saiu da lista volta ao padrão");
});

// ---- leitura do código: peças da tela ----
const ler = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");

test("seletor: 5 temas do core, Reishi 'padrão', 3 modos, Vidro de 2 e Gráficos de 3 opções, razão escrita, esc por JSX (sem innerHTML)", () => {
  const s = ler("lib/aparencia/seletor.tsx");
  assert.match(s, /TEMAS\.map/); assert.match(s, /t\.id === "reishi" && <em>padrão<\/em>/);
  for (const n of ["Automático", "Claro", "Escuro", "Padrão", "Sólido", "Alto", "Eco", "Econômico"]) assert.ok(s.includes(`"${n}"`), n);
  assert.match(s, /razaoGraficos\(\)/);
  assert.doesNotMatch(s, /dangerouslySetInnerHTML|innerHTML/);
  assert.match(s, /aria-pressed/);
});

test("passo 2: 'Passo 2 de 3', Pular, um .pri só (Continuar com <tema>), rodapé de vidro no terço de baixo", () => {
  const t = ler("screens/entrar/tema.tsx");
  assert.match(t, /Passo 2 de 3/); assert.match(t, />Pular</); assert.match(t, /Continuar com \$\{nome\}/);
  assert.equal((t.match(/btn pri/g) ?? []).length, 1, "só um botão principal");
  assert.match(t, /tm-rodape vidro/); assert.match(t, /voltarAoPadrao\(\)/);
  const c = ler("lib/aparencia/aparencia.css");
  assert.match(c, /\.tm-rodape\{position:sticky;bottom:0/); assert.match(c, /env\(safe-area-inset-bottom\)/);
});

test("CSS: sem :hover, esporos soltos (sem fundo), param no Econômico e com reduzir movimento, toque ≥ 44 px, minis pintadas pelo próprio tema", () => {
  const c = ler("lib/aparencia/aparencia.css");
  assert.doesNotMatch(c, /:hover/);
  const esporos = c.split("\n").find((l) => l.startsWith(".tm-esporos{"))!;
  assert.doesNotMatch(esporos, /background|border-radius/, "D-02 §2.8: sem caixinha");
  assert.match(c, /:root\[data-graf="eco"\] \.tm-e,:root\[data-graf="eco"\] \.tm-hifa\{animation:none\}/);
  assert.match(c, /@media \(prefers-reduced-motion:reduce\)\{\.tm-e,\.tm-hifa\{animation:none\}/);
  assert.match(c, /\.tm-op\{[^}]*min-height:76px/); assert.match(c, /\.tm-mini\{width:44px;height:58px;border-radius:12px/);
  assert.match(c, /respira 3\.2s ease-in-out infinite/); assert.match(c, /hifa 1\.4s/);
  assert.match(c, /\.tm-modo button\{min-height:var\(--alvo\)/); assert.match(c, /\.tm-seg button\{[^}]*min-height:var\(--alvo\)/);
  assert.match(c, /\.tm-mini\{[^}]*var\(--m-bg\)/);
});

test("níveis gráficos no app.css: Alto 30 px e 175%; Econômico 12 px, sem borda cromática; sólido e 'reduzir transparência' continuam vencendo", () => {
  const c = ler("app.css");
  assert.match(c, /:root\[data-graf="alto"\]\{--glass-blur:30px; --glass-sat:175%\}/);
  assert.match(c, /:root\[data-graf="eco"\]\{--glass-blur:12px;/);
  assert.match(c, /:root\[data-graf="eco"\]\[data-modo="claro"\] \[data-destaque\]\{background:var\(--glass-bg\); border:1px solid/);
});

test("contraste (#396): a marca vazia das opções (--borda-ctrl) contra o cartão (--sup) é ≥ 3:1 nos 5 temas, claro e escuro", () => {
  const css = ler("app.css");
  const lidos = new Map<string, { borda?: string; sup?: string }>();
  for (const m of css.matchAll(/^(:root[^{\n]*)\{([^}]*)\}/gm)) {
    const [, sel, corpo] = m;
    if (!corpo.includes("--borda-ctrl:")) continue;
    const tema = /data-tema="(\w+)"/.exec(sel)?.[1] ?? "reishi", modo = sel.includes('data-modo="claro"') ? "claro" : "escuro";
    lidos.set(`${tema}-${modo}`, { borda: /--borda-ctrl:\s*(#[0-9A-Fa-f]{6})/.exec(corpo)?.[1], sup: /--sup:\s*(#[0-9A-Fa-f]{6})/.exec(corpo)?.[1] });
  }
  for (const t of TEMA_IDS) for (const modo of ["escuro", "claro"]) {
    const v = lidos.get(`${t}-${modo}`);
    assert.ok(v?.borda && v.sup, `${t}-${modo}: cores não lidas`);
    assert.ok(medirContraste(v!.borda!, v!.sup!) >= 3, `${t}-${modo}: ${medirContraste(v!.borda!, v!.sup!).toFixed(2)}:1 < 3:1`);
  }
  assert.match(ler("lib/aparencia/aparencia.css"), /\.tm-ok\{[^}]*border:1\.5px solid var\(--borda-ctrl\)/);
});

test("gravar: o PUT leva a conta de origem (X-Ciclo-Conta), mesmo sem a conta carregada na tela (cadastro)", async () => {
  limpar();
  const cab: Record<string, string>[] = [];
  const antes = (globalThis as any).fetch;
  (globalThis as any).fetch = async (path: string, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
    cab.push({ path: String(path), method: String(init?.method), conta: init?.headers?.["X-Ciclo-Conta"] ?? "" });
    return String(path) === "/api/account" ? Response.json({ account: { id: "u-ficticia-1" } }) : Response.json({ ok: true });
  };
  assert.equal(await A.gravar({ tema: "lume" }), "ok");
  assert.equal(cab.find((c) => c.method === "PUT")?.conta, "u-ficticia-1");
  (globalThis as any).fetch = async (path: string) => (String(path) === "/api/account" ? Response.json({ account: {} }) : Response.json({ ok: true }));
  await assert.rejects(() => A.gravar({ tema: "lume" }), /conta desconhecida/);
  (globalThis as any).fetch = antes;
});

test("sincronizar: resposta de um GET que saiu antes de uma escolha local não a sobrescreve", async () => {
  limpar(); A.iniciar();
  let soltar!: () => void;
  const antes = (globalThis as any).fetch;
  (globalThis as any).fetch = () => new Promise((r) => { soltar = () => r(Response.json({ preferencias: { tema: "trufa", modo: "claro", vidro: "solido", graf: "eco" } })); });
  const p = A.sincronizar();
  A.escolher({ tema: "enoki" });
  soltar(); await p;
  assert.equal(A.preferencia().tema, "enoki"); assert.equal(attr("data-tema"), "enoki");
  (globalThis as any).fetch = antes;
});

test("convite abre em Reishi escuro e ignora o cache do aparelho (primeira pintura e iniciar)", () => {
  limpar(); nav.loc.hash = "#convite/ABCD";
  nav.mem.set("ciclo:aparencia", JSON.stringify({ tema: "musgo", modo: "claro", vidro: "solido", graf: "eco", nivel: "eco" }));
  P.aplicarDoAparelho();
  assert.deepEqual([attr("data-tema"), attr("data-modo"), attr("data-vidro")], ["reishi", "escuro", "padrao"]);
  A.iniciar();
  assert.deepEqual([attr("data-tema"), attr("data-modo")], ["reishi", "escuro"]);
  nav.loc.hash = "#conta";
});
