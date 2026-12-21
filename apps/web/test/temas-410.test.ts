// #410 Os valores dos 5 temas no app.css batem com packages/core/src/temas.ts (TEMAS, dicaCores), Reishi escuro é o padrão sem atributo,
// o verde-limão saiu e os pares novos (borda de controle, texto sobre cor de estado, luz de fundo) passam no contraste.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEMAS, TEMA_IDS, VIDRO_ALFA, dicaCores, medirContraste, tomVidro } from "@ciclo/core";
import type { Aparencia, Tema } from "@ciclo/core";

const css = readFileSync(new URL("../src/app.css", import.meta.url), "utf8");
const MODOS: readonly Aparencia[] = ["escuro", "claro"];

const seletor = (t: Tema, modo: Aparencia): string => modo === "escuro"
  ? (t.id === "reishi" ? ':root,:root[data-tema="reishi"]' : `:root[data-tema="${t.id}"]`)
  : (t.id === "reishi" ? ':root[data-modo="claro"]:not([data-tema]),:root[data-tema="reishi"][data-modo="claro"]' : `:root[data-tema="${t.id}"][data-modo="claro"]`);

function tokens(t: Tema, modo: Aparencia): Record<string, string> {
  const ini = css.indexOf(seletor(t, modo) + "{");
  assert.ok(ini >= 0, `bloco de ${t.id} ${modo} não achado`);
  const corpo = css.slice(ini + seletor(t, modo).length + 1, css.indexOf("}", ini));
  const out: Record<string, string> = {};
  for (const m of corpo.matchAll(/(?:^|[\s;])(--)?([\w-]+):([^;]+);/g)) out[m[2]] = m[3].trim();
  return out;
}
const rgba = (h: string, a: number): string => { const n = h.replace("#", ""); return `rgba(${parseInt(n.slice(0, 2), 16)},${parseInt(n.slice(2, 4), 16)},${parseInt(n.slice(4, 6), 16)},${a})`; };
const hexRgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const sobre = (cima: string, a: number, baixo: string): string => {
  const c = hexRgb(cima), b = hexRgb(baixo);
  return "#" + c.map((v, i) => Math.round(v * a + b[i] * (1 - a)).toString(16).padStart(2, "0")).join("").toUpperCase();
};

test("5 temas × 2 modos no app.css, Reishi padrão sem atributo", () => {
  assert.deepEqual([...TEMA_IDS], ["reishi", "trufa", "lume", "enoki", "musgo"]);
  for (const t of TEMAS) for (const modo of MODOS) assert.ok(Object.keys(tokens(t, modo)).length > 30, `${t.id} ${modo}`);
  assert.ok(css.includes(':root,:root[data-tema="reishi"]{'), "Reishi escuro precisa valer em :root");
});

test("cada token do tema tem o valor de temas.ts, nos 5 temas e 2 modos", () => {
  for (const t of TEMAS) for (const modo of MODOS) {
    const v = t[modo], d = dicaCores(v, modo), k = tokens(t, modo), onde = `${t.id} ${modo}`;
    const esperado: Record<string, string> = {
      bg: v.bg, sup: v.sup, "sup-2": v.sup2, txt: v.txt, sub: v.sub, borda: v.borda, acc: v.acc, "acc-bg": v.accBg, "acc-txt": v.accTxt,
      "acc-suave": rgba(v.accBg, modo === "escuro" ? 0.16 : 0.12), ok: v.ok, warn: v.warn, bad: v.bad, info: v.info,
      c1: v.croma[0], c2: v.croma[1], c3: v.croma[2], c4: v.croma[3],
      "st-feito": d.feito, "st-feito-f": d.feitoFundo, "st-atencao": d.atencao, "st-atencao-f": d.atencaoFundo, "st-falta": d.falta, "st-falta-f": d.faltaFundo,
      "glass-tom": rgba(tomVidro(v, modo), VIDRO_ALFA[modo]),
    };
    for (const [nome, valor] of Object.entries(esperado)) assert.equal(k[nome], valor, `--${nome} em ${onde}`);
    assert.equal(k["color-scheme"], modo === "escuro" ? "dark" : "light");
  }
});

test("vidro padrão: tom a 82% (escuro) e 84% (claro), borda, brilho, sombra, blur 24 px, saturação 160%", () => {
  assert.equal(VIDRO_ALFA.escuro, 0.82); assert.equal(VIDRO_ALFA.claro, 0.84);
  const e = tokens(TEMAS[0], "escuro"), c = tokens(TEMAS[0], "claro");
  assert.equal(e["glass-borda"], "rgba(255,255,255,.10)"); assert.equal(c["glass-borda"], "rgba(255,255,255,.7)");
  assert.equal(e["glass-brilho"], "rgba(255,255,255,.10)"); assert.equal(c["glass-brilho"], "rgba(255,255,255,.6)");
  assert.equal(e["glass-sombra"], "0 8px 28px rgba(0,0,0,.45)"); assert.equal(c["glass-sombra"], "0 8px 28px rgba(20,24,40,.12)");
  assert.match(css, /--glass-bg:var\(--glass-tom\); --glass-blur:24px; --glass-sat:160%;/);
  assert.match(css, /:root\[data-vidro="solido"\]\{--glass-bg:var\(--glass-solido-bg\)/);
});

test("sombras por aparência e brilho de 1 px no topo dos cartões", () => {
  for (const t of TEMAS) for (const modo of MODOS) {
    const k = tokens(t, modo);
    assert.ok(k["sombra-1"] && k["sombra-2"] && k["sombra-1"] !== k["sombra-2"], `${t.id} ${modo}`);
    assert.match(k["borda-luz"], /^inset 0 1px 0 rgba\(255,255,255,/);
  }
  assert.notEqual(tokens(TEMAS[0], "escuro")["sombra-1"], tokens(TEMAS[0], "claro")["sombra-1"]);
  assert.match(readFileSync(new URL("../src/lib/ui/ui.css", import.meta.url), "utf8"), /\.cartao:not\(\.vidro\)\{[^}]*box-shadow:var\(--borda-luz\),var\(--sombra-1\)/);
});

test("sem verde-limão (#C6F432) no app.css", () => {
  assert.ok(!/c6f432/i.test(css));
  assert.ok(!/data-theme|prefers-color-scheme/.test(css), "o modo é data-modo; o sistema só entra por escolha explícita");
});

test("contraste dos tokens novos: controle ≥ 3:1, texto sobre cor de estado ≥ 4,5:1, luz de fundo sob o texto", () => {
  for (const t of TEMAS) for (const modo of MODOS) {
    const v = t[modo], k = tokens(t, modo), onde = `${t.id} ${modo}`;
    for (const f of [v.sup, v.sup2, v.bg]) assert.ok(medirContraste(k["borda-ctrl"], f) >= 3, `--borda-ctrl sobre ${f} em ${onde}`);
    for (const c of [v.ok, v.bad]) assert.ok(medirContraste(k["on-cor"], c) >= 4.5, `--on-cor sobre ${c} em ${onde}`);
    assert.ok(medirContraste(k["foco"], v.bg) >= 3 && medirContraste(k["foco"], v.sup) >= 3, `--foco em ${onde}`);
    // a lavagem do fundo (c2 e c3 a 20% e 16% no escuro; 34% e 28% no claro) não tira o texto secundário do mínimo
    const [a2, a3] = modo === "escuro" ? [0.2, 0.16] : [0.34, 0.28];
    for (const fundo of [sobre(v.croma[1], a2, v.bg), sobre(v.croma[2], a3, v.bg)]) {
      assert.ok(medirContraste(v.txt, fundo) >= 4.5, `texto sobre a luz de fundo em ${onde}`);
      assert.ok(medirContraste(v.sub, fundo) >= 4.5, `secundário (${v.sub}) sobre a luz de fundo ${fundo} em ${onde}`);
    }
  }
});

test("pares de texto e contorno que o app usa: estado sobre --sup-2, silhueta do mapa, mapa de músculos", () => {
  for (const t of TEMAS) for (const modo of MODOS) {
    const v = t[modo], k = tokens(t, modo), onde = `${t.id} ${modo}`;
    const sup3 = k["sup-3"];
    // rótulos de estado sobre a pílula (--sup-2) e sobre o cartão: o texto "feito" usa --st-feito (o --ok do Reishi claro dá 4,48:1 sobre --sup-2)
    for (const nome of ["st-feito", "st-atencao", "st-falta", "warn", "bad", "info", "acc", "sub", "txt"])
      for (const [fn, f] of [["sup", v.sup], ["sup-2", v.sup2], ["bg", v.bg]] as const)
        assert.ok(medirContraste(k[nome], f) >= 4.5, `--${nome} sobre --${fn} em ${onde}: ${medirContraste(k[nome], f).toFixed(2)}`);
    assert.ok(medirContraste(k["ok"], v.sup) >= 4.5, `--ok sobre o cartão em ${onde}`);
    // contorno da silhueta e dos músculos (.sil, .mus path, .hot, .ck, .opt): peça ≥ 3:1 contra tudo em que encosta
    for (const f of [v.bg, v.sup, v.sup2, sup3]) assert.ok(medirContraste(k["borda-ctrl"], f) >= 3, `--borda-ctrl sobre ${f} em ${onde}: ${medirContraste(k["borda-ctrl"], f).toFixed(2)}`);
    assert.ok(medirContraste(k["acc-txt"], v.accBg) >= 3 && medirContraste(k["acc"], v.sup2) >= 3, `contorno do músculo principal e do secundário em ${onde}`);
    assert.ok(medirContraste(k["on-cor"], v.ok) >= 4.5 && medirContraste(k["on-cor"], v.bad) >= 4.5, `--on-cor em ${onde}`);
  }
});

// especificidade de classe: cada :root e cada [atributo] conta 1
const espec = (sel: string): number => (sel.match(/:root|\[[^\]]+\]|:not\([^)]*\)/g) ?? []).length;

test("vidro sólido e prefers-reduced-transparency vencem em qualquer tema e modo (especificidade maior que a dos blocos de tema)", () => {
  const maiorTema = Math.max(...TEMAS.flatMap((t) => MODOS.map((m) => Math.max(...seletor(t, m).split(",").map(espec)))));
  assert.equal(maiorTema, 3);
  const solido = css.match(/(:root(?::root)*\[data-vidro="solido"\])\{--glass-bg/)?.[1] ?? "";
  assert.ok(espec(solido) > maiorTema, `sólido (${solido}) precisa vencer os temas`);
  const reduzida = css.match(/@media \(prefers-reduced-transparency:reduce\)\{((?::root)+)\{--glass-bg/)?.[1] ?? "";
  assert.ok(espec(reduzida) > maiorTema, "reduced-transparency precisa vencer os temas");
  const destSolido = css.match(/(:root(?::root)*\[data-vidro="solido"\]) \[data-destaque\]\{/)?.[1] ?? "";
  const destClaro = css.match(/(:root\[data-modo="claro"\]) \[data-destaque\]\{/)?.[1] ?? "";
  assert.ok(espec(destSolido) > espec(destClaro), "o destaque sólido vence o destaque claro");
  const destReduzida = css.match(/prefers-reduced-transparency:reduce\)\{((?::root)+) \[data-destaque\]\{/)?.[1] ?? "";
  assert.ok(espec(destReduzida) > espec(destClaro), "reduced-transparency vence o destaque claro");
  // o sólido troca os 4 tokens que os temas definem
  const bloco = css.slice(css.indexOf(solido + "{"), css.indexOf("}", css.indexOf(solido + "{")));
  for (const n of ["--glass-bg", "--glass-blur", "--glass-sat", "--glass-borda", "--glass-brilho", "--glass-sombra"]) assert.ok(bloco.includes(n), n);
});

test("borda cromática do destaque claro a 30% (§3.4f) e nenhum :hover no app.css (só toque)", () => {
  assert.match(css, /color-mix\(in srgb,var\(--c1\) 30%,#fff\),#fff 45%,color-mix\(in srgb,var\(--c3\) 30%,#fff\)/);
  assert.ok(!/:hover/.test(css.replace(/\/\*[\s\S]*?\*\//g, "")), "use :active / :focus-visible");
});
