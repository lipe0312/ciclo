// #654 Cenas dos Primeiros passos: onFim uma vez (inclusive ao pular), reduzir movimento = quadro final na hora, resposta vazia não
// quebra, nenhuma passa de 2,5 s, só transform e opacity animam, contraste ≥ 4,5:1 nos 5 temas e as cenas ficam fora do JS inicial.
import { test, before, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import * as C from "@ciclo/core";
import { TEMAS, VIDRO_ALFA, dicaCores, medirContraste, sobre, tomVidro } from "../../../packages/core/src/temas.ts";
import { instalarNavegador, No, texto } from "./mini-dom.ts";
import { CENA_MS, RITMO_ECO, TEMPO, dadosFoco, dadosLugar, dadosSemana, juntar } from "../src/lib/cenas/dados.ts";

const SRC = join(import.meta.dirname, "..", "src");
const css = readFileSync(join(SRC, "lib", "cenas", "cenas.css"), "utf8");
instalarNavegador("#catalogo");

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-654-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export * from "./src/lib/cenas/index.ts"; export { h, render } from "preact";`, resolveDir: join(SRC, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const g = globalThis as Record<string, any>;
const movimento = (reduzido: boolean) => { g.matchMedia = () => ({ matches: reduzido, addEventListener() {}, removeEventListener() {} }); };
const redesenha = () => new Promise((r) => setImmediate(r));
beforeEach(() => { movimento(false); g.document.documentElement.removeAttribute("data-graf"); M?.esquecerVisita(); });

const CENAS = ["CenaSuaIa", "CenaSuaSemana", "CenaEmCasa", "CenaSeuFoco"];
function monta(nome: string, props: Record<string, unknown> = {}) {
  const raiz = new No(1, "div");
  M.render(M.h(M[nome], props), raiz);
  const figura = () => raiz.porClasse("cena")[0];
  return {
    raiz, estado: () => figura().attrs["data-estado"], palco: () => raiz.porClasse("cena-palco")[0],
    botao: () => raiz.todos().find((e) => e.localName === "button"),
    fecha: () => M.render(null, raiz),
  };
}

for (const nome of CENAS) {
  test(`${nome}: sem resposta nenhuma desenha, é uma imagem com frase e o miolo fica fora do leitor de tela`, () => {
    const c = monta(nome);
    const p = c.palco();
    assert.equal(p.attrs.role, "img");
    assert.ok(p.attrs["aria-label"].length > 30 && !/undefined|NaN/.test(p.attrs["aria-label"]));
    assert.equal(c.raiz.porClasse("cena-tela")[0].attrs["aria-hidden"], "true");
    assert.ok(!/undefined|NaN|\[object/.test(texto(c.raiz)));
    c.fecha();
  });

  test(`${nome}: onFim dispara uma vez no fim do tempo, e "Ver de novo" não dispara outra`, async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      let n = 0;
      const c = monta(nome, { onFim: () => n++ });
      mock.timers.tick(CENA_MS.alto - 1); await redesenha();
      assert.equal(n, 0); assert.equal(c.estado(), "tocando");
      assert.equal(texto(c.botao()!), "Pular");
      mock.timers.tick(1); await redesenha();
      assert.equal(n, 1); assert.equal(c.estado(), "final");
      assert.equal(texto(c.botao()!), "Ver de novo");
      c.botao()!.click(); await redesenha();
      assert.equal(c.estado(), "tocando", "voltou a tocar");
      mock.timers.tick(CENA_MS.alto); await redesenha();
      assert.equal(c.estado(), "final"); assert.equal(n, 1);
      c.fecha();
    } finally { mock.timers.reset(); }
  });

  for (const alvo of ["palco", "botao"] as const) test(`${nome}: um toque no ${alvo} pula para o fim e onFim dispara uma vez`, async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      let n = 0;
      const c = monta(nome, { onFim: () => n++ });
      c[alvo]()!.click(); await redesenha();
      assert.equal(c.estado(), "final"); assert.equal(n, 1);
      c.palco().click(); mock.timers.tick(CENA_MS.alto * 2); await redesenha();
      assert.equal(n, 1);
      c.fecha();
    } finally { mock.timers.reset(); }
  });

  test(`${nome}: reduzir movimento mostra o quadro final e chama onFim na hora, sem botão`, () => {
    movimento(true);
    let n = 0;
    const c = monta(nome, { onFim: () => n++ });
    assert.equal(c.estado(), "final"); assert.equal(n, 1); assert.equal(c.botao(), undefined);
    c.fecha();
  });
}

test("toca uma vez por visita: ao montar de novo já vem no quadro final e avisa na hora", () => {
  let n = 0;
  const um = monta("CenaSuaIa");
  um.fecha();
  const dois = monta("CenaSuaIa", { onFim: () => n++ });
  assert.equal(dois.estado(), "final"); assert.equal(n, 1);
  dois.fecha();
});

test("Econômico usa a versão curta", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    g.document.documentElement.setAttribute("data-graf", "eco");
    let n = 0;
    const c = monta("CenaSuaIa", { onFim: () => n++ });
    mock.timers.tick(CENA_MS.eco); await redesenha();
    assert.equal(n, 1);
    c.fecha();
  } finally { mock.timers.reset(); }
});

test("a linha do tempo cabe: nenhuma peça termina depois do fim e nenhuma cena passa de 2,5 s", () => {
  const molas = readFileSync(join(SRC, "lib", "onda", "molas.css"), "utf8");
  const [alto, eco] = [...molas.matchAll(/--t-press:(\d+)ms/g)].map((m) => Number(m[1]));
  const maior = Math.max(...Object.values(TEMPO).flatMap((t) => Object.values(t)));
  // o que soma atrasos (blocos da semana, lista do foco) no pior caso: 7 dias × 12 blocos e 5 grupos
  const semana = TEMPO.semana.blocos + 6 * TEMPO.semana.porColuna + 11 * TEMPO.semana.porBloco;
  const foco = TEMPO.foco.primeiro + (C.MAX_PRIORITIES - 1) * TEMPO.foco.porGrupo;
  const ultimo = Math.max(maior, semana, foco);
  assert.ok(CENA_MS.alto <= 2500 && CENA_MS.eco < CENA_MS.alto);
  assert.ok(ultimo + alto <= CENA_MS.alto, `${ultimo} + ${alto} passa de ${CENA_MS.alto}`);
  assert.ok(ultimo * RITMO_ECO + eco <= CENA_MS.eco);
  assert.ok(css.includes(`--cn-ritmo:${String(RITMO_ECO).replace(/^0/, "")}`), "o CSS usa o mesmo ritmo do Econômico");
});

test("o CSS só anima transform e opacity, sem cor solta; reduzir movimento e o final desligam tudo", () => {
  const quadros = [...css.matchAll(/@keyframes [\w-]+\{((?:[^{}]*\{[^}]*\})*)\}/g)];
  assert.ok(quadros.length >= 8);
  for (const [tudo, corpo] of quadros) for (const [, decl] of corpo.matchAll(/\{([^}]*)\}/g))
    for (const d of decl.split(";").filter(Boolean)) assert.match(d.split(":")[0].trim(), /^(transform|opacity)$/, tudo);
  assert.doesNotMatch(css, /transition/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /#[0-9a-f]{3,8}\b|rgba?\(/i);
  assert.match(css, /data-estado="final"\] \.cena-tela \*\{animation:none\}/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.cena-tela \*\{animation:none\}/);
});

test("contraste dos textos das cenas ≥ 4,5:1 nos 5 temas, claro e escuro", () => {
  for (const t of TEMAS) for (const modo of ["escuro", "claro"] as const) {
    const v = t[modo], vidro = sobre(tomVidro(v, modo), VIDRO_ALFA[modo], v.bg);
    // o ponto mais forte das duas manchas de --lavagem, por cima do fundo do palco
    const luz = [sobre(v.croma[1], modo === "claro" ? 0.34 : 0.2, v.bg), sobre(v.croma[2], modo === "claro" ? 0.28 : 0.16, v.bg)];
    const pares: [string, string, string][] = [
      ...luz.flatMap((f): [string, string, string][] => [["texto na luz do palco", v.txt, f], ["apoio na luz do palco", v.sub, f]]),
      ["texto no palco", v.txt, v.bg], ["apoio no palco", v.sub, v.bg], ["texto no cartão", v.txt, v.sup], ["apoio no cartão", v.sub, v.sup],
      ["texto no vidro", v.txt, vidro], ["apoio no vidro", v.sub, vidro], ["número da ordem no vidro", v.acc, vidro],
      ["balão da pessoa", v.accTxt, v.accBg], ["Ajustado no vidro", dicaCores(v, modo).feito, vidro],
    ];
    for (const [nome, frente, fundo] of pares) assert.ok(medirContraste(frente, fundo) >= 4.5, `${t.id} ${modo}: ${nome} ${medirContraste(frente, fundo).toFixed(2)}`);
  }
});

test("semana: ordena os dias, ignora o que não é dia e cai no exemplo quando falta", () => {
  assert.deepEqual(dadosSemana(["sex", "seg", "xx", "seg"], 60), { dias: ["seg", "sex"], minutos: 60, series: 20, blocos: 10 });
  assert.deepEqual(dadosSemana(), { dias: ["seg", "qua", "sex"], minutos: 45, series: 15, blocos: 8 });
  assert.deepEqual(dadosSemana([], Number.NaN).minutos, 45);
  assert.equal(dadosSemana(["seg"], 180).series, 30);
  assert.ok(dadosSemana(["seg"], 90).blocos > dadosSemana(["seg"], 30).blocos, "a altura acompanha a duração");
});

test("lugar: o exercício cabe no que a pessoa tem, com nomes do catálogo", () => {
  const nm = (id: string) => C.EXERCISE_BY_ID[id].nm;
  assert.equal(dadosLugar().depois, nm("Pushups"));
  assert.equal(dadosLugar(["casa"], ["halteres"]).depois, nm("Pushups"), "halter sem banco não faz supino com halteres");
  assert.equal(dadosLugar(["casa"], ["halteres", "banco", "nao-existe", "constructor"]).depois, nm("Dumbbell_Bench_Press"));
  assert.equal(dadosLugar(["academia"]).depois, nm("Barbell_Bench_Press_-_Medium_Grip"));
  assert.equal(dadosLugar(["academia"]).casa, false);
  const dois = dadosLugar(["academia", "casa"], ["halteres", "banco", "elastico", "kettle"]);
  assert.ok(dois.casa && dois.academia);
  assert.equal(dois.itens.length, 3); assert.equal(dois.mais, 1);
});

test("foco: a ordem das respostas, a do objetivo ou o exemplo", () => {
  assert.deepEqual(dadosFoco(["peito", "ombro", "peito", "nada"]), ["peito", "ombro"]);
  assert.deepEqual(dadosFoco([], "bracos_ombros"), C.groupsOfSubs(C.goalPreset("bracos_ombros")).slice(0, 5));
  assert.deepEqual(dadosFoco(undefined, "constructor"), ["peito", "costas", "pernas"]);
  assert.equal(dadosFoco([...C.PRIORITY_GROUP_IDS]).length, C.MAX_PRIORITIES);
  assert.equal(juntar(["a", "b", "c"]), "a, b e c");
});

test("cenas fora do JS inicial: só o catálogo (tela lenta) importa lib/cenas", () => {
  const arquivos = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.startsWith(join("lib", "cenas")));
  const quem = arquivos.filter((f) => /from\s+"[^"]*\/cenas\/|import\("[^"]*\/cenas\//.test(readFileSync(join(SRC, f), "utf8")));
  assert.deepEqual(quem, [join("screens", "catalogo", "index.tsx")]);
  const inicial = readFileSync(join(SRC, "app.tsx"), "utf8");
  assert.match(inicial, /telaLenta<P>\(\(\) => import\("\.\/screens\/catalogo\/index\.tsx"\)\)/);
});
