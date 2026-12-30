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
import { CENA_MS, RITMO_ECO, RITMO_PECA, TEMPO, dadosFoco, dadosLugar, dadosSemana, juntar } from "../src/lib/cenas/dados.ts";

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
const titulo = (raiz: No) => texto(raiz.porClasse("kicker")[0]);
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

  test(`${nome}: reduzir movimento mostra o quadro final e chama onFim uma vez na 1ª vez, sem botão nem rodapé`, () => {
    movimento(true);
    let n = 0;
    const c = monta(nome, { onFim: () => n++ });
    assert.equal(c.estado(), "final"); assert.equal(n, 1); assert.equal(c.botao(), undefined);
    assert.equal(c.raiz.porClasse("cena-pe").length, 0);
    c.fecha();
    const depois = monta(nome, { onFim: () => n++ });
    assert.equal(n, 1, "já vista: não empurra para a frente");
    depois.fecha();
  });
}

const IDS = { CenaSuaIa: "sua-ia", CenaSuaSemana: "sua-semana", CenaEmCasa: "em-casa", CenaSeuFoco: "seu-foco" };

test("vista só quando termina ou é pulada: sair no meio faz tocar de novo", () => {
  for (const [nome, id] of Object.entries(IDS)) {
    const um = monta(nome);
    assert.equal(M.cenaVista(id), false, "montar não conta");
    um.fecha();
    const dois = monta(nome);
    assert.equal(dois.estado(), "tocando");
    dois.fecha();
  }
});

for (const como of ["termina", "é pulada"]) test(`já vista (quando ${como}): abre no quadro final, sem onFim, e cenaVista avisa`, async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let visto: boolean | null = null, n = 0;
    const um = monta("CenaSuaIa", { onFim: () => { visto = M.cenaVista("sua-ia"); } });
    if (como === "termina") mock.timers.tick(CENA_MS.alto); else um.palco().click();
    await redesenha();
    assert.equal(visto, true, "já conta dentro do onFim");
    um.fecha();
    const dois = monta("CenaSuaIa", { onFim: () => n++ });
    assert.equal(dois.estado(), "final"); assert.equal(n, 0);
    assert.equal(M.cenaVista("sua-ia"), true); assert.equal(M.cenaVista("sua-semana"), false);
    dois.botao()!.click(); await redesenha();
    mock.timers.tick(CENA_MS.alto); await redesenha();
    assert.equal(n, 0, "rever também não dispara");
    dois.fecha();
  } finally { mock.timers.reset(); }
});

test("o botão tem nome próprio por cena para o leitor de tela, contendo o texto visível", async () => {
  const nomes = new Set<string>();
  for (const nome of CENAS) {
    const c = monta(nome);
    for (const estado of ["Pular", "Ver de novo"]) {
      const rotulo = c.botao()!.attrs["aria-label"];
      assert.equal(texto(c.botao()!), estado);
      assert.ok(rotulo.startsWith(`${estado} a cena `), rotulo);
      nomes.add(rotulo);
      c.palco().click(); await redesenha();
    }
    c.fecha();
  }
  assert.equal(nomes.size, 8);
});

test("sem resposta, o título e a frase dizem que é exemplo; com resposta, falam da pessoa", () => {
  const casos: [string, Record<string, unknown>, string, string][] = [
    ["CenaSuaSemana", { dias: ["seg"], minutos: 60 }, "Exemplo de semana", "Sua semana"],
    ["CenaEmCasa", { lugares: ["casa"] }, "Exemplo · onde você treina", "Onde você treina"],
    ["CenaSeuFoco", { grupos: ["peito"] }, "Exemplo de foco", "Seu foco"],
  ];
  for (const [nome, resposta, exemplo, real] of casos) {
    M.esquecerVisita();
    const sem = monta(nome);
    assert.equal(titulo(sem.raiz), exemplo);
    assert.match(sem.palco().attrs["aria-label"], /^Exemplo/);
    assert.doesNotMatch(texto(sem.raiz), /você mais quer|você marcou/);
    sem.fecha();
    const com = monta(nome, resposta);
    assert.equal(titulo(com.raiz), real);
    assert.doesNotMatch(com.palco().attrs["aria-label"], /Exemplo/);
    com.fecha();
  }
  const meia = monta("CenaSuaSemana", { dias: ["seg"] });
  assert.equal(titulo(meia.raiz), "Exemplo de semana", "duração inventada: ainda é exemplo");
  meia.fecha();
});

test("foco: não promete ordem no treino (a ênfase do dia passa na frente no planejador)", () => {
  const c = monta("CenaSeuFoco", { grupos: ["peito", "costas"] });
  const tudo = texto(c.raiz) + c.palco().attrs["aria-label"];
  assert.match(tudo, /O que você marcou ganha prioridade no treino/);
  assert.doesNotMatch(tudo, /[Pp]rimeiro|No treino/);
  c.fecha();
});

test("Sua IA: é exemplo com a IA conectada, e o cartão de 60 min entra depois do balão da pessoa", () => {
  const c = monta("CenaSuaIa");
  assert.equal(titulo(c.raiz), "Exemplo: com a sua IA conectada");
  assert.match(texto(c.raiz), /Treino de exemplo/);
  assert.doesNotMatch(texto(c.raiz) + c.palco().attrs["aria-label"], /Treino de hoje|treino de hoje/);
  assert.ok(TEMPO.ia.cartao >= 525 && TEMPO.ia.cartao <= 750);
  assert.ok(TEMPO.ia.cartao > TEMPO.ia.eu && TEMPO.ia.cartao < TEMPO.ia.digitando);
  c.fecha();
});

test("em casa: se o supino com barra cabe, não diz que adaptou", () => {
  const c = monta("CenaEmCasa", { lugares: ["casa"], equipamentos: ["barra", "banco", "rack"] });
  const tudo = texto(c.raiz) + c.palco().attrs["aria-label"];
  assert.doesNotMatch(tudo, /Adaptado|dá lugar|Flexão|flexão/);
  assert.match(tudo, /Já serve/);
  c.fecha();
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

test("a linha do tempo cabe: nenhuma peça termina depois do fim e nenhuma cena passa de 3,6 s", () => {
  const molas = readFileSync(join(SRC, "lib", "onda", "molas.css"), "utf8");
  const [alto, eco] = [...molas.matchAll(/--t-press:(\d+)ms/g)].map((m) => Number(m[1]));
  const maior = Math.max(...Object.values(TEMPO).flatMap((t) => Object.values(t)));
  // o que soma atrasos (blocos da semana, lista do foco) no pior caso: 7 dias × 12 blocos e 5 grupos
  const semana = TEMPO.semana.blocos + 6 * TEMPO.semana.porColuna + 11 * TEMPO.semana.porBloco;
  const foco = TEMPO.foco.primeiro + (C.MAX_PRIORITIES - 1) * TEMPO.foco.porGrupo;
  const ultimo = Math.max(maior, semana, foco);
  assert.ok(CENA_MS.alto <= 3600 && CENA_MS.eco < CENA_MS.alto);
  assert.ok(ultimo + alto * RITMO_PECA <= CENA_MS.alto, `${ultimo} + ${alto * RITMO_PECA} passa de ${CENA_MS.alto}`);
  assert.ok(ultimo * RITMO_ECO + eco * RITMO_PECA <= CENA_MS.eco);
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

test("semana: cada pilha sobe na própria coluna e o resumo vem cedo", () => {
  const [, quadro] = css.match(/@keyframes cn-empilha\{from\{([^}]*)\}\}/)!;
  assert.match(quadro, /translateY\(/);
  assert.doesNotMatch(css, /--dx|translateX|translate\(/);
  assert.ok(TEMPO.semana.resumo >= 1650 && TEMPO.semana.resumo <= 1950);
});

test("semana: ordena os dias, ignora o que não é dia e cai no exemplo quando falta", () => {
  assert.deepEqual(dadosSemana(["sex", "seg", "xx", "seg"], 60), { exemplo: false, dias: ["seg", "sex"], minutos: 60, series: 20, blocos: 10 });
  assert.deepEqual(dadosSemana(), { exemplo: true, dias: ["seg", "qua", "sex"], minutos: 45, series: 15, blocos: 8 });
  assert.deepEqual(dadosSemana([], Number.NaN).minutos, 45);
  for (const min of [20, 45, 150, 180]) assert.equal(dadosSemana(["seg"], min).series, C.capDeSeries(min), "a conta do planejador, sem teto");
  assert.equal(dadosSemana(["seg"], 180).blocos, 12, "só o desenho tem limite");
  assert.ok(dadosSemana(["seg"], 90).blocos > dadosSemana(["seg"], 30).blocos, "a altura acompanha a duração");
});

test("lugar: o exercício mostrado cabe no que a pessoa marcou, e só diz que mudou se mudou", () => {
  const nm = (id: string) => C.EXERCISE_BY_ID[id].nm, barra = nm("Barbell_Bench_Press_-_Medium_Grip");
  const casos: [string[], string, boolean][] = [
    [[], nm("Pushups"), true],
    [["halteres"], nm("Pushups"), true],
    [["halteres", "banco", "nao-existe", "constructor"], nm("Dumbbell_Bench_Press"), true],
    [["barra", "banco"], nm("Pushups"), true],
    [["barra", "banco", "rack"], barra, false],
    [["barra", "banco", "rack", "halteres"], barra, false],
  ];
  for (const [equip, depois, mudou] of casos) {
    const d = dadosLugar(["casa"], equip);
    assert.equal(d.depois, depois, equip.join());
    assert.equal(d.mudou, mudou, equip.join());
    const ex = C.EXERCISES.find((e) => e.nm === d.depois)!;
    assert.ok(ex.eq.every((q) => equip.includes(q)), `${ex.nm} não cabe em ${equip}`);
  }
  const academia = dadosLugar(["academia"]);
  assert.deepEqual([academia.casa, academia.depois, academia.mudou, academia.exemplo], [false, barra, false, false]);
  const dois = dadosLugar(["academia", "casa"]);
  assert.ok(dois.casa && dois.academia);
  assert.equal(dadosLugar().exemplo, true);
});

test("lugar: com nomes longos a lista encurta e o resto é contado, nunca cortado", () => {
  const ids = [...C.EQUIPMENT].sort((a, b) => b.nm.length - a.nm.length).slice(0, 9).map((e) => e.id);
  for (const lista of [ids, ["halteres", "banco", "barrafixa", "elastico", "kettle", "paralela", "miniband", "anilhas", "trx"]]) {
    const d = dadosLugar(["casa"], lista);
    assert.ok(d.itens.length >= 1 && d.itens.length <= 3);
    assert.equal(d.itens.length + d.mais, 9);
    assert.ok(d.itens.length === 1 || d.itens.join(", ").length <= 40, d.itens.join(", "));
    const c = monta("CenaEmCasa", { lugares: ["casa"], equipamentos: lista });
    assert.equal(texto(c.raiz.porClasse("cn-mais")[0]), `e mais ${d.mais}`);
    c.fecha(); M.esquecerVisita();
  }
  assert.doesNotMatch(css, /line-clamp|text-overflow/);
});

test("foco: a ordem das respostas, a do objetivo ou o exemplo", () => {
  assert.deepEqual(dadosFoco(["peito", "ombro", "peito", "nada"]), { exemplo: false, grupos: ["peito", "ombro"] });
  assert.deepEqual(dadosFoco([], "bracos_ombros").grupos, C.groupsOfSubs(C.goalPreset("bracos_ombros")).slice(0, 5));
  assert.equal(dadosFoco([], "bracos_ombros").exemplo, false, "o objetivo respondido é resposta real");
  assert.deepEqual(dadosFoco(undefined, "constructor"), { exemplo: true, grupos: ["peito", "costas", "pernas"] });
  assert.equal(dadosFoco([...C.PRIORITY_GROUP_IDS]).grupos.length, C.MAX_PRIORITIES);
  assert.equal(juntar(["a", "b", "c"]), "a, b e c");
});

test("cenas fora do JS inicial: só os Primeiros passos (sob demanda) usam lib/cenas", () => {
  const arquivos = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.startsWith(join("lib", "cenas")));
  const quem = arquivos.filter((f) => /from\s+"[^"]*\/cenas\/|import\("[^"]*\/cenas\//.test(readFileSync(join(SRC, f), "utf8")));
  assert.deepEqual(quem.sort(), [join("screens", "primeiros-passos", "ritmo.tsx")]);
  const ritmo = readFileSync(join(SRC, "screens", "primeiros-passos", "ritmo.tsx"), "utf8");
  assert.doesNotMatch(ritmo, /^import\s+(?!type)[^;]*"[^"]*\/cenas\//m, "import estático puxaria as cenas junto com a tela");
  assert.match(ritmo, /import\("\.\.\/\.\.\/lib\/cenas\/index\.ts"\)/);
  const inicial = readFileSync(join(SRC, "app.tsx"), "utf8");
  assert.match(inicial, /telaLenta<P>\(\(\) => import\("\.\/screens\/catalogo\/index\.tsx"\)\)/);
  assert.match(inicial, /telaLenta<P>\(\(\) => import\("\.\/screens\/primeiros-passos\/index\.tsx"\)\)/);
});

test("#662 catálogo só em localhost: endereço publicado não abre, nem com ?demo", () => {
  const app = readFileSync(join(SRC, "app.tsx"), "utf8"), regra = app.split("\n").filter((l) => l.includes("catalogo: Catalogo"));
  assert.equal(regra.length, 1);
  assert.match(regra[0], /^\s*\.\.\.\(ehLocalhost\(location\.hostname\) \? \{ catalogo: Catalogo \} : \{\}\),$/);
  assert.match(app, /telaLenta<P>\(\(\) => import\("\.\/screens\/catalogo\/index\.tsx"\)\)/, "segue fora do JS inicial");
});

test("semana: diz 'até cerca de N séries' (teto, não promessa), na tela e no texto alternativo", () => {
  const c = monta("CenaSuaSemana", { dias: ["seg", "qua"], minutos: 60 });
  assert.match(texto(c.raiz), /Até cerca de 20 séries por treino/);
  assert.match(c.palco().attrs["aria-label"], /com até cerca de 20 séries em cada treino\./);
  c.fecha();
});
