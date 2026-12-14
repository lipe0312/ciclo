// #404 Boxes de métrica da Hoje: o que o box mostra (preenchimento e dica) vem do core; os pares de contraste novos (texto,
// destaque, nível da água, dicas sobre o vidro do box) passam nos 5 temas × claro/escuro (D-02 §7.2: texto ≥ 4,5:1, peça ≥ 3:1).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boxDaMedia, mediasSemana, TEMAS, MINIMOS_CONTRASTE, linhasBoxMetrica } from "../src/index.ts";
import type { MediaCard } from "../src/index.ts";

const dias = (vs: (number | null)[]) => vs.map((v, i) => ({ date: `2026-11-${String(6 + i).padStart(2, "0")}`, v }));
const base = (o: Partial<MediaCard>): MediaCard => ({
  id: "prot", nome: "Proteína", unidade: "g/dia", media: 96, meta: 140, anterior: 90, variacao: "sobe",
  dias: dias([72, 85, 64, 90, 78, 81, 96]), vazio: { texto: "x", cta: "Registrar comida", href: "#comida" }, ...o,
});

test("box: sem média não há box de valor (o vazio é outra peça)", () => {
  assert.equal(boxDaMedia(base({ media: null })), null);
});

test("box com meta: preenchimento = média / meta (0 a 100) e dica 'falta' diz quanto falta", () => {
  const b = boxDaMedia(base({ media: 96, meta: 140 }))!;
  assert.equal(b.escala, "meta");
  assert.equal(b.pct, 69);
  assert.deepEqual(b.dica, { estado: "falta", texto: "Faltam 44 g por dia" });
});

test("box com meta batida: 100% e dica 'feito'; acima da meta não passa de 100%", () => {
  const b = boxDaMedia(base({ media: 152, meta: 140 }))!;
  assert.equal(b.pct, 100);
  assert.equal(b.dica.estado, "feito");
  assert.equal(b.dica.texto, "Meta batida");
});

test("box sem meta (água e sono): preenchimento relativo ao melhor dia dos 7, dica diz a variação com palavra", () => {
  const agua = boxDaMedia(base({ id: "agua", nome: "Água", unidade: "L/dia", media: 1.6, meta: null, anterior: 1.3, variacao: "sobe", dias: dias([1.2, 2, null, 1.8, 1.5, 1.4, 1.6]) }))!;
  assert.equal(agua.escala, "melhor-dia");
  assert.equal(agua.pct, 80);
  assert.deepEqual(agua.dica, { estado: "info", texto: "Subiu 0,3 L na semana" });
  const sono = boxDaMedia(base({ id: "sono", nome: "Sono", unidade: "h/noite", media: 7.2, meta: null, anterior: 7.6, variacao: "desce", dias: dias([7, 8, 7.2, null, null, 6.5, 7.9]) }))!;
  assert.equal(sono.dica.texto, "Caiu 0,4 h na semana");
  assert.equal(boxDaMedia(base({ id: "sono", media: 7, meta: null, anterior: 7, variacao: "igual", dias: dias([7]) }))!.dica.texto, "Igual à semana passada");
  assert.equal(boxDaMedia(base({ id: "sono", media: 7, meta: null, anterior: null, variacao: null, dias: dias([7]) }))!.dica.texto, "Sem dado da semana passada");
});

test("box: números sem registro nos 7 dias não quebram a escala (teto 0 → 0%)", () => {
  const b = boxDaMedia(base({ id: "agua", media: 0, meta: null, anterior: null, variacao: null, dias: dias([null, null, null]) }))!;
  assert.equal(b.pct, 0);
});

test("box: 7 dias vêm do core (mediasSemana) e o box lê direto o cartão da média", () => {
  const raw = { comida: [{ date: "2026-11-12", kcal: 2000, prot: 120 }], agua: [], sono: [] };
  const cards = mediasSemana(raw, "2026-11-12", 140);
  const b = boxDaMedia(cards.find((c) => c.id === "prot")!)!;
  assert.equal(b.pct, 86);
  assert.equal(boxDaMedia(cards.find((c) => c.id === "agua")!), null);
});

test("box de métrica: texto ≥ 4,5:1 e peça ≥ 3:1 sobre o vidro do box, 5 temas × claro/escuro", () => {
  for (const t of TEMAS) for (const modo of ["escuro", "claro"] as const) {
    const linhas = linhasBoxMetrica(t, modo);
    assert.ok(linhas.some((l) => l.minimo === MINIMOS_CONTRASTE.peca) && linhas.some((l) => l.minimo === MINIMOS_CONTRASTE.texto));
    assert.ok(linhas.some((l) => l.nome.includes("Vidro sólido")), "o box sólido também é medido");
    for (const l of linhas) assert.ok(l.ok && l.razao >= l.minimo, `${t.id}-${modo} ${l.nome}: ${l.razao.toFixed(2)} < ${l.minimo}`);
  }
});

test("box de métrica: trilho do anel e da barra (--borda-ctrl do app.css) ≥ 3:1 sobre o box, 5 temas × claro/escuro", () => {
  const css = readFileSync(new URL("../../../apps/web/src/app.css", import.meta.url), "utf8");
  for (const t of TEMAS) for (const modo of ["escuro", "claro"] as const) {
    const sel = modo === "escuro" ? [`:root[data-tema="${t.id}"]{`, t.id === "reishi" ? ":root,:root[data-tema=\"reishi\"]{" : ""] : [`:root[data-tema="${t.id}"][data-modo="claro"]{`, t.id === "reishi" ? ":root[data-modo=\"claro\"]:not([data-tema]),:root[data-tema=\"reishi\"][data-modo=\"claro\"]{" : ""];
    const linha = css.split("\n").find((l) => sel.some((s) => s && l.startsWith(s)));
    assert.ok(linha, `${t.id}-${modo}: linha de tokens`);
    const ctrl = /--borda-ctrl:\s*(#[0-9A-Fa-f]{6})/.exec(linha!)?.[1];
    assert.ok(ctrl, `${t.id}-${modo}: --borda-ctrl`);
    const trilhos = linhasBoxMetrica(t, modo, ctrl).filter((l) => l.nome.startsWith("Box: trilho"));
    assert.ok(trilhos.length >= 2, `${t.id}-${modo}: trilho medido sobre o vidro e sobre o sólido`);
    for (const l of trilhos) assert.ok(l.ok && l.razao >= MINIMOS_CONTRASTE.peca, `${t.id}-${modo} ${l.nome}: ${l.razao.toFixed(2)}`);
  }
});
