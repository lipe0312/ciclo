import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

test("Comida abre a folha, grava as cinco partes e devolve o foco ao botão com Esc", async () => {
  // Relógio fixo às 16h30 de Brasília: nessa hora a tela mostra o chip "Ontem · Lanche" antes da folha.
  const DataReal = Date, desvio = DataReal.parse("2026-12-22T16:30:00-03:00") - DataReal.now();
  globalThis.Date = class extends DataReal {
    constructor(...a: any[]) { if (a.length) super(...(a as [number])); else super(DataReal.now() + desvio); }
    static now() { return DataReal.now() + desvio; }
  } as DateConstructor;
  const { loc } = instalarNavegador("#comida");
  loc.search = "?demo";
  const g = globalThis as any, doc = g.document;
  const teclas = new Set<(e: KeyboardEvent) => void>();
  g.window = g;
  g.addEventListener = (tipo: string, fn: (e: KeyboardEvent) => void) => { if (tipo === "keydown") teclas.add(fn); };
  g.removeEventListener = (tipo: string, fn: (e: KeyboardEvent) => void) => { if (tipo === "keydown") teclas.delete(fn); };
  g.getComputedStyle = () => ({ visibility: "visible" });
  Object.assign(No.prototype, {
    focus(this: No) { doc.activeElement = this; },
    contains(this: No, el: No) { return this.todos().includes(el); },
    querySelectorAll(this: No) { return this.todos().filter((el) => el.localName === "button"); },
    matches(this: No, seletor: string) { return seletor === ":disabled" && this.hasAttribute("disabled"); },
    getClientRects: () => [1], tabIndex: 0,
  });
  const dir = mkdtempSync(join(tmpdir(), "ciclo-427-")), out = join(dir, "m.mjs");
  const raiz = document.createElement("div") as unknown as No;
  doc.querySelector = (seletor: string) => seletor === ".sheet" ? raiz.porClasse("sheet")[0] : null;
  try {
    await build({
      stdin: { contents: `export { default as Comida } from "./src/screens/comida/index.tsx";
        export { S, calc, useStore } from "./src/lib/store/index.ts";
        export { DIET, loadDiet } from "./src/lib/store/regras.ts";
        export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
        export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
      bundle: true, outfile: out, format: "esm", platform: "neutral", mainFields: ["module", "main"],
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
    });
    const m = await import(pathToFileURL(out).href);
    const App = () => {
      m.useStore();
      return m.h("div", {}, m.h(m.Comida, {}), m.h(m.Folha, { tick: 0 }));
    };
    const redesenhar = () => m.render(m.h(App, {}), raiz);
    m.setSheetRerender(redesenhar);
    redesenhar();
    const tick = () => new Promise((r) => setTimeout(r, 12));
    for (let i = 0; i < 10 && !m.DIET.loaded; i++) await tick();
    assert.ok(m.DIET.loaded);
    const porRotulo = (rotulo: string) => raiz.todos().find((e) => e.getAttribute("aria-label") === rotulo);
    const chaveDe = (rotulo: string) => raiz.todos().find((e) => e.getAttribute("aria-label") === rotulo && e.hasAttribute("aria-checked"))!; // #652 o campo − + tem o mesmo nome
    // só dentro da folha: a tela atrás tem botões com o mesmo final de texto
    const botao = (rotulo: string) => raiz.porClasse("cm-metas-folha")[0].todos().find((e) => e.localName === "button" && texto(e).endsWith(rotulo));
    const origem = porRotulo("Metas e métricas")!;
    assert.doesNotMatch(texto(raiz), /O que entra na média/);
    origem.click(); await tick();
    assert.equal(doc.activeElement, porRotulo("Fechar"));
    const folha = raiz.porClasse("cm-metas-folha")[0];
    const antesDaMeta = m.calc().diet;
    assert.deepEqual(folha.todos().filter((e) => e.localName === "h3").map(texto), ["Metas", "Carboidrato e gordura", "Mostrar no resumo do dia", "Janela de alimentação", "O que entra na média", "Comida dita na conversa"]);
    // #573 carboidrato e gordura aparecem sem meta; a meta personalizada de cada um nasce desligada e liga com um toque
    assert.equal(chaveDe("Meta de carboidrato").getAttribute("aria-checked"), "false");
    assert.equal(chaveDe("Meta de gordura").getAttribute("aria-checked"), "false");
    assert.equal(porRotulo("Aumentar carboidrato"), undefined);
    chaveDe("Meta de carboidrato").click(); await tick();
    assert.equal(m.S.profile.diet.carbMeta, 200);
    porRotulo("Aumentar carboidrato")!.click(); await tick();
    assert.equal(m.S.profile.diet.carbMeta, 210);
    chaveDe("Meta de carboidrato").click(); await tick();
    assert.equal(m.S.profile.diet.carbMeta, 0);
    assert.equal(m.calc().diet.kcal, antesDaMeta.kcal); // a meta de carboidrato não mexe nas calorias
    assert.equal(chaveDe("Proteína").getAttribute("aria-checked"), "true");
    assert.ok(chaveDe("Proteína").hasAttribute("disabled"));

    const antes = m.calc().diet;
    porRotulo("Aumentar calorias")!.click(); await tick();
    assert.equal(m.calc().diet.kcal, antes.kcal + 50);
    porRotulo("Diminuir proteína")!.click(); await tick();
    assert.ok(m.calc().diet.protein < antes.protein);
    botao("Rápido")!.click(); await tick();
    assert.equal(m.calc().diet.pace, "rapido");
    porRotulo("Aumentar água")!.click(); await tick();
    assert.equal(m.calc().diet.waterMl, antes.waterMl + 250);

    for (const [rotulo, chave] of [["Calorias", "kcal"], ["Por refeição", "porRef"], ["Água", "agua"], ["Carboidrato e gordura", "macros"]]) {
      const alvo = chaveDe(rotulo);
      const ligado = alvo.getAttribute("aria-checked") === "true";
      alvo.click(); await tick();
      assert.equal(m.DIET.medias.mostrar[chave], !ligado);
    }
    // #576 o jejum nasce desligado (sem janela na tela); ligar mostra a janela e o resumo diz onde ela está
    assert.equal(m.DIET.medias.jejum, undefined);
    assert.equal(porRotulo("Aumentar abertura"), undefined);
    assert.doesNotMatch(texto(raiz), /Janela aberta|Em jejum|Janela abre/);
    porRotulo("Jejum")!.click(); await tick();
    assert.deepEqual(m.DIET.medias.jejum, { ativo: true, abre: 12, fecha: 20 });
    porRotulo("Aumentar abertura")!.click(); await tick();
    assert.equal(m.DIET.medias.jejum.abre, 13);
    assert.match(texto(raiz), /Janela aberta até 20h|Em jejum há|Janela abre às 13h/);
    porRotulo("Jejum")!.click(); await tick();
    assert.equal(m.DIET.medias.jejum.ativo, false);
    assert.doesNotMatch(texto(raiz), /Janela aberta|Em jejum|Janela abre/);
    botao("Lanche")!.click(); await tick();
    botao("Conta como 0")!.click(); await tick();
    botao("Só nas dúvidas")!.click(); await tick();
    await m.loadDiet();
    assert.equal(m.DIET.medias.completar.lanche, true);
    assert.equal(m.DIET.medias.diaVazio, "zero");
    assert.deepEqual(m.DIET.medias.mostrar, { kcal: false, porRef: false, agua: true, macros: false });
    assert.equal(m.DIET.aprovacao, "so_duvidas");

    for (const fn of teclas) fn({ key: "Escape", preventDefault() {} } as KeyboardEvent);
    await tick();
    assert.equal(raiz.porClasse("cm-metas-folha").length, 0);
    assert.equal(doc.activeElement, origem);
    m.render(null, raiz);
  } finally { globalThis.Date = DataReal; rmSync(dir, { recursive: true, force: true }); }
});
