// #608 A Faixa única dos avisos da Hoje (lib/aviso/faixa-aviso.tsx): ação, dispensar (recolhe e só depois chama), reduzir movimento (fade),
// os avisos migrados (IA, lembrete do Diário, checkup) e o CSS (mola só com transform/opacity, alvo ≥ 44 px, sem classes mortas). Dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const ler = (p: string) => readFileSync(join(WEB, p), "utf8");
instalarNavegador("#hoje");

let M: any;
const dir = mkdtempSync(join(tmpdir(), "ciclo-608-"));
before(async () => {
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Faixa, SAIDA_MS, SAIDA_REDUZIDA_MS } from "./src/lib/aviso/faixa-aviso.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); rmSync(dir, { recursive: true, force: true }); });
const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); }
function montar(props: Record<string, unknown>) {
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(M.Faixa, props), r);
  return r;
}
/** Captura só os timers de saída (300 ms / 150 ms); o resto do Preact segue normal. */
function espiar<T>(f: (timers: { f: () => void; ms: number }[]) => Promise<T>) {
  const timers: { f: () => void; ms: number }[] = [], st = globalThis.setTimeout;
  (globalThis as any).setTimeout = (fn: () => void, ms?: number) => { if (ms === M.SAIDA_MS || ms === M.SAIDA_REDUZIDA_MS) { timers.push({ f: fn, ms }); return 0 as any; } return st(fn, ms); };
  return f(timers).finally(() => { (globalThis as any).setTimeout = st; });
}

test("Faixa: role=status, ícone solto, texto como link e o × com nome acessível", async () => {
  const r = montar({ icone: "chat", texto: "Pegue sua chave grátis", href: "#perfil/ia", dispensar: { rotulo: "Dispensar o aviso por 7 dias", fn() {} } });
  const faixa = r.porClasse("fav")[0];
  assert.equal(faixa.attrs.role, "status");
  assert.ok(faixa.todos().some((n) => n.localName === "svg"), "ícone");
  assert.ok(!r.todos().some((n) => /fav-ic|caixa|circulo/.test(n.className)), "sem caixinha");
  const link = r.porClasse("fav-t")[0];
  assert.equal(link.localName, "a"); assert.equal(link.attrs.href, "#perfil/ia"); assert.equal(texto(link), "Pegue sua chave grátis");
  assert.equal(r.porClasse("fav-x")[0].attrs["aria-label"], "Dispensar o aviso por 7 dias");
  assert.equal(r.porClasse("fav-x")[0].localName, "button");
});

test("Faixa: ações em texto (Sim e Não) chamam o que recebem; link vira âncora", async () => {
  const cliques: string[] = [];
  const r = montar({ icone: "dumb", texto: "Vai treinar hoje?", acoes: [{ rotulo: "Sim", onClick: () => cliques.push("sim") }, { rotulo: "Não", onClick: () => cliques.push("nao") }] });
  const botoes = r.porClasse("fav-a")[0].todos().filter((n) => n.localName === "button");
  assert.deepEqual(botoes.map(texto), ["Sim", "Não"]);
  botoes[0].click(); botoes[1].click();
  assert.deepEqual(cliques, ["sim", "nao"]);
  assert.equal(r.porClasse("fav-x").length, 0, "sem dispensar não há ×");
  const c = montar({ icone: "target", texto: "Complete para aprofundar mais", acoes: [{ rotulo: "Completar Perfil de treino", href: "#perfil" }] });
  const a = c.porClasse("fav-a")[0].todos().find((n) => n.localName === "a")!;
  assert.equal(a.attrs.href, "#perfil"); assert.equal(texto(a), "Completar Perfil de treino");
});

test("Faixa: dispensar grava NA HORA do toque e recolhe num fantasma; o fantasma some sozinho (uma vez)", async () => {
  await espiar(async (timers) => {
    let n = 0;
    const r = montar({ icone: "book", texto: "Como foi o fim de semana?", href: "#diario", dispensar: { rotulo: "Mais tarde", fn: () => { n++; } } });
    assert.equal(r.porClasse("fav-w").length, 1);
    r.porClasse("fav-x")[0].click();
    assert.equal(n, 1, "a dispensa é gravada no toque, sem esperar a animação");
    const fantasmas = r.porClasse("fav-fantasma");
    assert.equal(fantasmas.length, 1, "a saída roda numa cópia no mesmo lugar");
    assert.ok(fantasmas[0].className.split(/\s+/).includes("sai") && fantasmas[0].attrs["aria-hidden"] === "true");
    assert.deepEqual(timers.map((t) => t.ms), [300]);
    r.porClasse("fav-x")[0].click(); // toque repetido não duplica
    assert.equal(n, 1); assert.equal(timers.length, 1);
    timers[0].f();
    assert.equal(r.porClasse("fav-fantasma").length, 0, "o fantasma sai ao fim da animação");
  });
});

test("Faixa: se a faixa desmontar logo depois do toque, a dispensa já foi gravada e o fantasma ainda anima", async () => {
  await espiar(async (timers) => {
    let n = 0, r: No;
    r = montar({ icone: "chat", texto: "Aviso", dispensar: { rotulo: "Dispensar", fn: () => { n++; M.render(null, r); } } });
    const pai = r.porClasse("fav-w")[0].parentNode as No;
    r.porClasse("fav-x")[0].click();
    assert.equal(n, 1);
    assert.equal(pai.porClasse("fav-fantasma").length, 1);
    timers[0].f();
    assert.equal(pai.porClasse("fav-fantasma").length, 0);
  });
});

test("Faixa: com reduzir movimento o fantasma dura um fade curto (150 ms)", async () => {
  const mm = (globalThis as any).matchMedia;
  (globalThis as any).matchMedia = (q: string) => ({ matches: /reduce/.test(q), addEventListener() {}, removeEventListener() {} });
  try {
    await espiar(async (timers) => {
      let n = 0;
      const r = montar({ icone: "chat", texto: "Aviso", dispensar: { rotulo: "Dispensar", fn: () => { n++; } } });
      r.porClasse("fav-x")[0].click();
      assert.equal(n, 1);
      assert.deepEqual(timers.map((t) => t.ms), [150]);
      timers[0].f();
      assert.equal(r.porClasse("fav-fantasma").length, 0);
    });
  } finally { (globalThis as any).matchMedia = mm; }
});

test("CSS: entrada por mola só com transform/opacity, saída mais curta, fade ao reduzir movimento, alvo de 44 px", () => {
  const css = ler("src/lib/aviso/faixa-aviso.css");
  const kf = /@keyframes fav-entra\{([^@]*?)\}\s*(?:\/\*|@|$)/.exec(css)?.[1] ?? css.slice(css.indexOf("@keyframes fav-entra"), css.indexOf("@keyframes fav-entra") + 120);
  const props = [...kf.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
  assert.ok(props.length && props.every((p) => p === "opacity" || p === "transform"), `keyframes só com opacity/transform: ${props}`);
  assert.match(css, /animation:fav-entra calc\(var\(--t-abre\) \* \.7\) var\(--mola-abre\)/);
  assert.match(css, /transition:grid-template-rows var\(--t-sai\) var\(--mola-sai\)/); // sai mais curto (300 ms) que entra (≈ 560 ms) e recolhe a altura
  assert.match(css, /prefers-reduced-motion:reduce\)\{[^]*animation:fav-fade 150ms linear both!important/);
  assert.match(css, /min-height:var\(--alvo\)/);
  assert.doesNotMatch(css, /box-shadow:[^;]*\brgba?\(/, "sem sombra pesada solta");
  assert.doesNotMatch(css.replace(/\/\*[^]*?\*\//g, ""), /#[0-9a-fA-F]{3,8}\b/, "só tokens, nunca hex");
});

test("migração: os três avisos usam a Faixa e o CSS antigo saiu", () => {
  const ia = ler("src/lib/sua-ia/aviso.tsx"), ld = ler("src/lib/lembrete-diario/index.tsx"), ck = ler("src/lib/faixa-checkup/index.tsx");
  for (const [nome, src] of [["AvisoIa", ia], ["LembreteDiario", ld], ["FaixaCheckup", ck]] as const) {
    assert.match(src, nome === "LembreteDiario" ? /from "\.\.\/aviso\/aviso-registro\.tsx"/ : /from "\.\.\/aviso\/faixa-aviso\.tsx"/, nome); // #668 o lembrete é aviso de registro
    assert.doesNotMatch(src, /class="note|class="lembrete-diario|<Cartao/, `${nome} sem o visual antigo`);
  }
  // as regras de quando aparece e os textos não mudaram
  assert.match(ia, /C\.mostrarAvisoIa\(a, dispensaAviso\(\), Date\.now\(\)\)/);
  assert.match(ia, /Dispensar o aviso por 7 dias/);
  assert.match(ld, /C\.entradaDoDia\(/); assert.match(ld, /rotulo: "Mais tarde"/);
  assert.match(ck, /C\.mostrarFaixaCheckup\(est, lsGet/); assert.match(ck, /Lembrar em 7 dias/); assert.match(ck, /Complete para aprofundar mais/);
  assert.ok(!existsSync(join(WEB, "src/lib/lembrete-diario/lembrete.css")) && !existsSync(join(WEB, "src/lib/sua-ia/aviso.css")));
  const todo = ler("src/app.css") + ler("src/screens/hoje/hoje.css");
  assert.doesNotMatch(todo, /\.lembrete-diario|\.aviso-ia|\.note-checkup|\.ld-link/);
});

test("Faixa: da 3ª ação em diante vira texto secundário (nunca 3 botões empilhados); ação com cor e peso de ação", () => {
  const r = montar({ icone: "warn", texto: "Ontem era Pernas A. Não deu?", acoes: [{ rotulo: "Fui e esqueci de marcar", onClick() {} }, { rotulo: "Não fui · reorganizar", onClick() {} }, { rotulo: "Folga planejada", onClick() {} }] });
  const bs = r.porClasse("fav-a")[0].todos().filter((n) => n.localName === "button");
  assert.deepEqual(bs.map((b) => b.className.includes("fav-sec")), [false, false, true]);
  const css = ler("src/lib/aviso/faixa-aviso.css");
  assert.match(css, /\.fav-a \.botao\{color:var\(--acc\);font-weight:700\}/);
});

test("migração (2): Compensa, CompletePerfil e AvisoSemAcademia usam a Faixa; o AvisoFalta é aviso de registro (#668), com os mesmos textos", () => {
  const falta = ler("src/screens/semana/aviso.tsx"), sa = ler("src/screens/semana/aviso-sem-academia.tsx"), av = ler("src/screens/hoje/avisos.tsx");
  assert.match(falta, /lib\/aviso\/aviso-registro\.tsx/, "AvisoFalta");
  for (const [nome, src] of [["AvisoSemAcademia", sa], ["Compensa/CompletePerfil", av]] as const) {
    assert.match(src, /lib\/aviso\/faixa-aviso\.tsx/, nome);
  }
  assert.doesNotMatch(falta, /cls="sem-aviso"/);
  for (const t of ["Fui e esqueci de marcar", "Não fui · reorganizar", "Folga planejada", "Não deu?", "Responder reorganiza o resto da semana"]) assert.ok(falta.includes(t), t);
  for (const t of ["Só sobrou hoje?", "ficam sem o 2º estímulo", "Ver as opções", "Complete o Perfil de treino", "Continuar de onde parei", "Lembrar depois"]) assert.ok(av.includes(t), t);
  for (const t of ["Cadastrar academia", "Refazer a semana", "Dispensar o aviso por 7 dias", "Falta algum aparelho?"]) assert.ok(sa.includes(t), t);
  assert.match(sa, /C\.faixaSemAcademia\(/); assert.match(sa, /fixa \? S\.gyms\.length > 0 : !visivel\(\)/);
  const css = ler("src/screens/semana/semana.css");
  assert.doesNotMatch(css, /\.sem-aviso|\.sem-academia/);
});
