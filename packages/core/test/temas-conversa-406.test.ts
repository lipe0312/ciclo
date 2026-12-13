// #406 Pares de cor novos da conversa (Chat e Comida) nos 5 temas × claro/escuro: texto >= 4,5:1, peça >= 3:1.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { OPACIDADE_MIN_PONTOS, TEMAS, paresConversa } from "../src/temas.ts";

test("pares da conversa: 5 temas × 2 aparências, todos acima do mínimo", () => {
  let total = 0;
  for (const t of TEMAS) for (const modo of ["escuro", "claro"] as const) {
    const linhas = paresConversa(t, modo);
    assert.ok(linhas.length >= 8, `${t.id}-${modo}: poucos pares`);
    for (const l of linhas) assert.ok(l.razao >= l.minimo, `${t.id}-${modo} ${l.nome}: ${l.razao.toFixed(2)} < ${l.minimo}`);
    total += linhas.length;
  }
  assert.ok(total >= 80);
});

test("pares da conversa: os nomes são os da tela (bolhas, carimbo, chips, composer, gravação)", () => {
  const nomes = paresConversa(TEMAS[0], "escuro").map((l) => l.nome).join("|");
  for (const trecho of ["Minha bolha", "Bolha do Chat", "Carimbo", "chip em destaque", "Chip neutro", "Composer", "gravação"]) assert.ok(nomes.includes(trecho), trecho);
});

test("digitando…: a opacidade dos pontos no CSS (parada e na animação) nunca cai abaixo da que o par mede", () => {
  const css = readFileSync(new URL("../../../apps/web/src/screens/claude/chat.css", import.meta.url), "utf8");
  const base = /\.ch-pontos i\{[^}]*opacity:([\d.]+)/.exec(css);
  assert.ok(base, "sem opacity em .ch-pontos i");
  assert.ok(Number(base[1]) >= OPACIDADE_MIN_PONTOS, `base ${base[1]}`);
  const quadros = /@keyframes ch-pulsa\{(.*)\}\s*$/m.exec(css)?.[1] ?? "";
  const ops = [...quadros.matchAll(/opacity:([\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(ops.length >= 2, "sem opacity nos quadros");
  for (const o of ops) assert.ok(o >= OPACIDADE_MIN_PONTOS, `quadro ${o}`);
  assert.ok(paresConversa(TEMAS[0], "escuro").some((l) => l.nome.includes("opacidade mínima")));
});
