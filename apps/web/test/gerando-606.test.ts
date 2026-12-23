// #606 Modal "Gerando seu treino": etapas reais em ordem, tempo mínimo por etapa, fechar não cancela, toast "Seu treino está pronto"
// com "Ver", erro do servidor (503 gerar_falhou) em pt-BR com "Tentar de novo", e a variação simples (reduzir movimento/Econômico).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#hoje");
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-606-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export * from "./src/screens/treino/gerando-fluxo.ts"; export { VistaGerando, Central } from "./src/screens/treino/gerando.tsx"; export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href); rmSync(dir, { recursive: true, force: true });
});
const WEB = join(import.meta.dirname, "..");
const css = () => readFileSync(join(WEB, "src/screens/treino/gerando.css"), "utf8");
const IDS = ["rotina", "historico", "volume", "cuidados", "escolha", "pronto"];
const RESPOSTA = { week: { version: 7 }, etapas: IDS.map((id, i) => ({ id, titulo: "ignorado", achado: `Achado ${i + 1}` })) };

/** Relógio de mentira: guarda as esperas pedidas (ms) e deixa o teste disparar uma a uma. */
function montar(pedir: () => Promise<any>) {
  const esperas: { ms: number; f: () => void }[] = [], log: string[] = [], toasts: any[] = [];
  const ui = { abrir: () => log.push("abrir"), fechar: () => log.push("fechar"), mudou: () => {}, toast: (t: string, o: any) => toasts.push({ t, o }), ver: () => log.push("ver") };
  const deps = { pedir, adotar: (w: any) => log.push(`adotar:${w.version}`), pendente: (on: boolean) => log.push(`pendente:${on}`), cascata: () => log.push("cascata") };
  const ger = M.criarGeracao(deps, ui, (ms: number, f: () => void) => { const e = { ms, f }; esperas.push(e); return () => { esperas.splice(esperas.indexOf(e), 1); }; });
  const dispara = () => { const e = esperas.shift(); assert.ok(e, "havia uma espera agendada"); e.f(); return e.ms; };
  return { ger, esperas, log, toasts, dispara };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("sem resposta a etapa de agora segue viva: nada agendado, nenhuma etapa adiantada, nenhum achado inventado", async () => {
  const t = montar(() => new Promise(() => {}));
  t.ger.iniciar(); await tick();
  assert.equal(t.esperas.length, 0, "sem resposta não corre relógio de etapa");
  assert.deepEqual([t.ger.estado.atual, t.ger.estado.feitas, t.ger.estado.achados], [0, 0, false]);
  assert.ok(t.ger.estado.etapas.every((e: any) => e.achado === ""));
});

test("as 6 etapas saem em ordem, cada uma fica o mínimo (0,8 s; 0,6 s a última; Tudo pronto fica 0,9 s) e a folha só sai depois do check final", async () => {
  const t = montar(() => Promise.resolve(RESPOSTA));
  t.ger.iniciar(); await tick();
  assert.deepEqual(t.ger.estado.etapas.map((e: any) => e.id), IDS);
  assert.deepEqual(t.ger.estado.etapas.map((e: any) => e.titulo), ["Vendo sua rotina", "Observando o que você já treina", "Conferindo o volume por músculo", "Respeitando seus cuidados", "Escolhendo os exercícios", "Tudo pronto"], "título fixo do core, não o do servidor");
  assert.equal(t.ger.estado.etapas[2].achado, "Achado 3");
  const tempos: number[] = [], vistas: number[] = [];
  while (t.esperas.length) { tempos.push(t.dispara()); vistas.push(t.ger.estado.feitas); }
  assert.deepEqual(tempos, [800, 800, 800, 800, 800, 600, 900]);
  assert.deepEqual(vistas, [1, 2, 3, 4, 5, 6, 6], "uma etapa por vez, na ordem");
  assert.ok(tempos.reduce((a, b) => a + b, 0) >= 4800, "com a resposta na hora, leva ~5 s para ler");
  assert.deepEqual(t.log, ["pendente:true", "adotar:7", "pendente:false", "fechar", "cascata"], "a semana nova só entra no fim; a folha fecha e o treino entra em cascata");
  assert.equal(t.toasts.length, 0, "com a folha aberta não há toast");
});

test("fechar a folha não cancela: a geração termina e avisa com o toast \"Seu treino está pronto\" + Ver", async () => {
  const t = montar(() => Promise.resolve(RESPOSTA));
  t.ger.iniciar(); await tick();
  t.ger.fecharFolha(); // × / "Continuar usando o app" / toque fora
  assert.equal(t.esperas.length, 1, "o relógio segue depois de fechar");
  while (t.esperas.length) t.dispara();
  assert.equal(t.ger.estado.fase, "pronto");
  assert.ok(t.log.includes("adotar:7"));
  assert.ok(!t.log.includes("fechar") && !t.log.includes("cascata"), "a folha já estava fechada");
  assert.equal(t.toasts.length, 1);
  assert.equal(t.toasts[0].t, "Seu treino está pronto");
  assert.equal(t.toasts[0].o.acao.rotulo, "Ver");
  t.toasts[0].o.acao.fn(); assert.ok(t.log.includes("ver"));
});

test("503 gerar_falhou: mostra a frase em pt-BR na folha; fechada vira toast com \"Tentar de novo\"; tentar de novo refaz o pedido", async () => {
  const erro = Object.assign(new Error("O servidor não respondeu agora. Tente de novo em instantes."), { status: 503, data: { code: "gerar_falhou" } });
  let n = 0;
  const t = montar(() => (++n === 1 ? Promise.reject(erro) : Promise.resolve(RESPOSTA)));
  t.ger.iniciar(); await tick();
  assert.equal(t.ger.estado.fase, "erro");
  assert.equal(t.ger.estado.erro, "Não deu para gerar agora. Tente de novo.");
  assert.ok(t.log.includes("pendente:false"), "o dia deixa de ficar \"gerando\"");
  t.ger.tentarDeNovo(); await tick();
  assert.equal(t.ger.estado.fase, "gerando"); assert.equal(n, 2);
  assert.ok(t.esperas.length === 1, "a segunda tentativa roda as etapas");
  // com a folha fechada, o erro vira toast
  const f = montar(() => Promise.reject(erro));
  f.ger.iniciar(); f.ger.fecharFolha(); await tick();
  assert.equal(f.toasts[0].t, "Não deu para gerar agora. Tente de novo.");
  assert.equal(f.toasts[0].o.tom, "erro"); assert.equal(f.toasts[0].o.acao.rotulo, "Tentar de novo");
});

test("a folha desenha as etapas em ordem, a de agora viva sem resposta, e o erro com \"Tentar de novo\" (a folha nunca trava)", () => {
  const e = { fase: "gerando", atual: 0, feitas: 0, etapas: M.normalizarEtapas([]), achados: false, erro: null, aberto: true };
  const r = instalarNavegador("#hoje") && (globalThis as any).document.createElement("div");
  const pinta = (est: any, extra: any = {}) => { M.render(M.h(M.VistaGerando, { e: est, simples: false, onContinuar() {}, onTentar() {}, ...extra }), r); return r; };
  let v = pinta(e);
  const li = () => v.porClasse("gd-et");
  assert.deepEqual(li().map((x: any) => texto(x).replace(/ · .*/, "")), e.etapas.map((x: any) => x.titulo));
  assert.match(li()[0].className, /\bagora\b.*\bviva\b/, "a etapa de agora está viva enquanto o servidor não respondeu");
  assert.match(texto(v), /Continuar usando o app/);
  assert.equal(v.porClasse("gd-a").length, 0, "nenhum achado inventado");
  const com = { ...e, achados: true, atual: 2, feitas: 2, etapas: M.normalizarEtapas(RESPOSTA.etapas) };
  v = pinta(com);
  assert.deepEqual(li().map((x: any) => x.getAttribute("data-estado")), ["feito", "feito", "agora", "espera", "espera", "espera"]);
  assert.deepEqual(v.porClasse("gd-a").map(texto), ["Achado 1", "Achado 2", "Achado 3"], "achado aparece da etapa de agora para trás");
  assert.doesNotMatch(li()[2].className, /viva/, "com o achado na tela a etapa não fica mais em espera animada");
  v = pinta({ ...e, fase: "erro", erro: M.ERRO_GERAR });
  assert.match(texto(v), /Não deu para gerar agora\. Tente de novo\./);
  assert.match(texto(v), /Tentar de novo/);
  assert.ok(v.todos().some((x: any) => x.getAttribute("aria-label") === "Fechar"), "× sempre visível");
});

test("as 2 variações do elemento central existem e a simples (reduzir movimento/Econômico) troca a animação por esmaecer", () => {
  const e = { fase: "gerando", atual: 1, feitas: 1, etapas: M.normalizarEtapas([]), achados: false, erro: null, aberto: true };
  const r = (globalThis as any).document.createElement("div");
  for (const [variacao, marca] of [["anel", "gd-arco"], ["orbe", "gd-orbe"]] as const) {
    M.render(M.h(M.Central, { e, variacao }), r);
    assert.equal(r.porClasse("gd-central")[0].getAttribute("data-variacao"), variacao);
    assert.ok(r.porClasse(marca).length >= 1, marca);
  }
  M.render(M.h(M.VistaGerando, { e, simples: true, onContinuar() {}, onTentar() {} }), r);
  assert.match(r.porClasse("gd-folha")[0].className, /gd-simples/);
  const c = css().replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(c, /@media \(prefers-reduced-motion:reduce\)\{\s*\.gd-folha \*,\.gd-folha\{animation:none!important\}/);
  assert.match(c, /:root\[data-graf="eco"\] \.gd-folha \*,\.gd-simples \*\{animation:none!important\}/);
  // só transform/opacity: os keyframes não mexem em tamanho, posição ou filtro
  for (const k of c.matchAll(/@keyframes [\w-]+\{([\s\S]*?\}\s*)\}?(?=\n|$)/g)) assert.ok(!/\b(width|height|top|left|right|bottom|margin|padding|filter|backdrop-filter|stroke-dashoffset)\s*:/.test(k[0]), k[0]);
  assert.ok(!/backdrop-filter/.test(c), "vidro só na camada de controle (a folha), nunca no elemento central");
});

test("#655 barrada: a nova tentativa nem chega a pedir; fecha a folha, avisa o motivo e leva à pergunta", async () => {
  let n = 0, idas = 0, barra = false;
  const t = montar(() => { n++; return Promise.reject(new Error("rede")); });
  const g = M.criarGeracao({ pedir: () => { n++; return Promise.reject(new Error("rede")); }, adotar: () => {}, pendente: () => {}, cascata: () => {},
    impedimento: () => (barra ? { motivo: "Falta responder: objetivo.", ir: () => { idas++; } } : null) },
    { abrir: () => t.log.push("abrir"), fechar: () => t.log.push("fechar"), mudou: () => {}, toast: (x: string, o: any) => t.toasts.push({ t: x, o }), ver: () => {} });
  g.iniciar(); await tick();
  assert.equal(n, 1);
  barra = true; t.log.length = 0; g.fecharFolha(); g.tentarDeNovo(); await tick();
  assert.equal(n, 1, "não pediu"); assert.equal(idas, 1);
  assert.deepEqual(t.log, [], "a folha nem abre");
  assert.equal(t.toasts.at(-1).t, "Falta responder: objetivo.");
  assert.equal(g.estado.fase, "erro");
});

test("#655 títulos próprios e título do erro: a folha do Treino não muda", async () => {
  assert.equal(M.normalizarEtapas([], { historico: "Vendo sua experiência" })[1].titulo, "Vendo sua experiência");
  assert.equal(M.normalizarEtapas([])[1].titulo, "Observando o que você já treina");
  const r = instalarNavegador("#hoje") && (globalThis as any).document.createElement("div");
  const e = { fase: "erro", atual: 0, feitas: 0, etapas: M.normalizarEtapas([]), achados: false, erro: "A semana foi salva e falta carregar. Tente de novo.", tituloErro: "Semana salva", aberto: true };
  const focados: string[] = [], focar = No.prototype.focus;
  No.prototype.focus = function (this: No) { focados.push(texto(this)); };
  try {
    M.render(M.h(M.VistaGerando, { e, simples: true, onContinuar() {}, onTentar() {} }), r);
    assert.match(texto(r), /Semana salva/); assert.doesNotMatch(texto(r), /Não deu para gerar/);
    // o efeito do Preact roda quando dá: espera o foco acontecer, não um tempo fixo
    for (let i = 0; i < 100 && !focados.length; i++) await new Promise((f) => setTimeout(f, 20));
    assert.ok(focados.length && focados.every((x) => x === "Tentar de novo"), `o foco vai ao Tentar de novo: ${focados}`);
  } finally { No.prototype.focus = focar; M.render(null, r); }
});
