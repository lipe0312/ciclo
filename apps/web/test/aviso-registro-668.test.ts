// #668 O aviso leve de registro (lib/aviso/aviso-registro.tsx) e o "Ontem era <treino>. Não deu?" que o usa; #614 itens 1 ("Gerando…" no
// Hoje) e 4 (link das ações passa pelo hrefSeguro). Dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const ler = (p: string) => readFileSync(join(WEB, p), "utf8");
instalarNavegador("#hoje");

let M: any;
const dir = mkdtempSync(join(tmpdir(), "ciclo-668-"));
before(async () => {
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { AvisoRegistro } from "./src/lib/aviso/aviso-registro.tsx";
      export { Faixa } from "./src/lib/aviso/faixa-aviso.tsx";
      export { AvisoFalta } from "./src/screens/semana/aviso.tsx";
      export { Hero } from "./src/screens/hoje/topo.tsx";
      export { pontes, getSemana } from "./src/screens/semana/estado.ts";
      export { today, S } from "./src/lib/store/index.ts";
      export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
    define: { "import.meta.env.DEV": "false", "import.meta.env.PROD": "true" },
  });
  M = await import(pathToFileURL(out).href);
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); rmSync(dir, { recursive: true, force: true }); });
function montar(C: string, props: Record<string, unknown> = {}) {
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(M[C], props), r);
  return r;
}
const botoes = (r: No) => r.porClasse("avr-a")[0].todos().filter((n) => n.localName === "button" || n.localName === "a");

test("AvisoRegistro: ícone solto, título, apoio, respostas e o × com nome acessível; dispensa grava no toque e sai como a faixa", () => {
  let n = 0;
  const r = montar("AvisoRegistro", { icone: "cal", titulo: "Ontem era Superior. Não deu?", apoio: "Responder reorganiza.", respostas: [{ rotulo: "A", onClick() {} }, { rotulo: "B", href: "#diario" }, { rotulo: "C", onClick() {} }], dispensar: { rotulo: "Dispensar este aviso", fn: () => { n++; } } });
  const cartao = r.porClasse("avr")[0];
  assert.equal(cartao.attrs.role, "status");
  assert.ok(cartao.className.split(/\s+/).includes("cartao"), "usa o Cartao");
  assert.equal(texto(r.porClasse("avr-tit")[0]), "Ontem era Superior. Não deu?");
  assert.equal(texto(r.porClasse("avr-sub")[0]), "Responder reorganiza.");
  assert.deepEqual(botoes(r).map(texto), ["A", "B", "C"]);
  assert.deepEqual(botoes(r).map((b) => b.className.includes("avr-sec")), [false, false, true]);
  assert.ok(botoes(r).every((b) => !/\bpri\b/.test(b.className)), "nunca compete com o treino do dia");
  const x = r.porClasse("avr-x")[0];
  assert.equal(x.attrs["aria-label"], "Dispensar este aviso");
  x.click(); x.click();
  assert.equal(n, 1);
  assert.equal(r.porClasse("fav-fantasma").length, 1, "mesma saída da faixa");
  assert.equal(montar("AvisoRegistro", { icone: "cal", titulo: "t", apoio: "a", respostas: [] }).porClasse("avr-x").length, 0, "sem dispensar não há ×");
});

test("CSS do aviso: respostas na coluna do texto, alvo de 44 px, só tokens, sem tom de alerta, com a entrada e o fade da faixa", () => {
  const css = ler("src/lib/aviso/aviso-registro.css").replace(/\/\*[^]*?\*\//g, "");
  assert.match(css, /grid-template-columns:20px minmax\(0,1fr\)/);
  assert.match(css, /\.avr-a\{grid-column:2;/);
  assert.match(css, /\.avr-a \.botao\{min-width:var\(--alvo\);padding-inline:0;/);
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|--st-|--warn|--bad/);
  const mov = ler("src/lib/aviso/faixa-aviso.css");
  assert.match(mov, /\.avr\{animation:fav-entra /);
  assert.match(mov, /prefers-reduced-motion:reduce\)\{[^]*\.fav,\.avr\{animation:fav-fade/);
});

test("#614 item 4: href perigoso numa ação não vira link (faixa e aviso de registro)", () => {
  for (const r of [
    montar("Faixa", { icone: "info", texto: "x", acoes: [{ rotulo: "Ver", href: "javascript:alert(1)" }] }),
    montar("AvisoRegistro", { icone: "cal", titulo: "t", apoio: "a", respostas: [{ rotulo: "Ver", href: "javascript:alert(1)" }] }),
  ]) assert.ok(r.todos().filter((n) => n.localName === "a").every((a) => !a.attrs.href), "sem href");
});

/** Semana fictícia: os dias de `misses` ficaram sem resposta; hoje é dia livre. */
const semana = (misses: string[]) => ({
  weekStart: "2000-01-03", version: 1, versions: [], targets: {}, closePct: 0, misses,
  progression: { changes: [], deload: { on: false, reason: null } },
  days: [...misses.map((date) => ({ date, status: "pendente", kind: "treino", plan: { name: "Superior de teste" }, opts: {} })),
    { date: M.today, status: "livre", kind: "folga", plan: null, opts: {} }],
});

test("AvisoFalta: as três respostas; dispensar no Hoje cala aquele dia sem gravar nada; a Semana continua perguntando", () => {
  localStorage.clear();
  M.pontes.adotar(semana(["2000-01-03", "2000-01-04"]));
  const hoje = montar("AvisoFalta");
  assert.match(texto(hoje.porClasse("avr-tit")[0]), /era Superior de teste\. Não deu\?$/);
  assert.equal(texto(hoje.porClasse("avr-sub")[0]), "Mais 1 dia sem resposta. Responder reorganiza o resto da semana.");
  assert.deepEqual(botoes(hoje).map(texto), ["Fui e esqueci de marcar", "Não fui · reorganizar", "Folga planejada"]);
  const presencaAntes = JSON.stringify(M.S.week.attendance);
  hoje.porClasse("avr-x")[0].click();
  assert.equal(montar("AvisoFalta").porClasse("avr").length, 0, "dispensado no Hoje (e o dia anterior não pula no lugar)");
  assert.equal(JSON.stringify(M.S.week.attendance), presencaAntes, "sem presença nem falta");
  assert.deepEqual(M.getSemana().misses, ["2000-01-03", "2000-01-04"]);
  const naSemana = montar("AvisoFalta", { semana: true });
  assert.equal(botoes(naSemana).length, 3);
  assert.equal(naSemana.porClasse("avr-x").length, 0);
  M.pontes.adotar(semana(["2000-01-03", "2000-01-04", "2000-01-05"]));
  assert.equal(montar("AvisoFalta").porClasse("avr").length, 1, "um dia novo volta a avisar");
});

test("#614 item 1: enquanto o treino de hoje está sendo gerado, o botão do Hoje diz Gerando…", () => {
  M.pontes.adotar(semana([]));
  const botao = () => montar("Hero", { view: {} }).todos().find((n) => n.localName === "button" && /Gera/.test(texto(n)))!;
  assert.equal(texto(botao()), "Gerar treino");
  M.pontes.pendente(M.today, true);
  assert.equal(texto(botao()), "Gerando…");
  M.pontes.pendente(M.today, false);
  assert.equal(texto(botao()), "Gerar treino");
});
