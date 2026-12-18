// #517 Passos 2 e 6 do vídeo de motion: segurar para confirmar (soltou antes, volta tudo; toque curto vai para a alternativa) e
// botão que vira progresso (só com fração real; sem total conhecido, nada de porcentagem inventada).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PROGRESSO, SEGURAR, fracaoHonesta, podeSegurar, soltouSegurar } from "../src/index.ts";

const ALTO = { nivel: "alto" as const, reduzir: false }, ECO = { nivel: "eco" as const, reduzir: false }, SECO = { nivel: "alto" as const, reduzir: true };

test("segurar: os valores (tempo de segurar maior que o toque, Pronto curto)", () => {
  assert.equal(SEGURAR.ms, 800);
  assert.equal(SEGURAR.toqueMs, 250);
  assert.ok(SEGURAR.toqueMs < SEGURAR.ms);
  assert.equal(PROGRESSO.prontoMs, 1200);
  assert.equal(PROGRESSO.seguirMs, 600);
  assert.ok(PROGRESSO.seguirMs < PROGRESSO.prontoMs);
});

test("segurar: soltou cedo é toque (alternativa), no meio volta tudo, até o fim confirma", () => {
  assert.equal(soltouSegurar(0), "toque");
  assert.equal(soltouSegurar(SEGURAR.toqueMs - 1), "toque");
  assert.equal(soltouSegurar(SEGURAR.toqueMs), "volta");
  assert.equal(soltouSegurar(SEGURAR.ms - 1), "volta");
  assert.equal(soltouSegurar(SEGURAR.ms), "confirma");
  assert.equal(soltouSegurar(5000), "confirma");
  assert.equal(soltouSegurar(Number.NaN), "toque", "medida inválida nunca confirma");
  assert.equal(soltouSegurar(-10), "toque");
});

test("segurar: reduzir movimento desliga o gesto (fica só o toque); o Econômico mantém (é tempo de segurança, não animação)", () => {
  assert.equal(podeSegurar(ALTO), true);
  assert.equal(podeSegurar(ECO), true);
  assert.equal(podeSegurar(SECO), false);
});

test("progresso honesto: fração só com total conhecido, presa entre 0 e 1", () => {
  assert.equal(fracaoHonesta(2, 5), 0.4);
  assert.equal(fracaoHonesta(0, 3), 0);
  assert.equal(fracaoHonesta(7, 5), 1);
  assert.equal(fracaoHonesta(-1, 5), 0);
  for (const t of [0, -3, Number.NaN, Infinity, undefined, null]) assert.equal(fracaoHonesta(1, t as number), null, `total ${String(t)}`);
  assert.equal(fracaoHonesta(Number.NaN, 4), null);
});
