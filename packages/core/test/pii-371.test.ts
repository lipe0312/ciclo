// #371 Acompanhamento da #364: prenome sozinho antes de ":" no campo de nome ("Paciente: Ana: 34 anos") sai; "Rosa"/"Glória" depois de
// outro nome saem; rótulos legítimos continuam. Todos os nomes são INVENTADOS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarPii, filtrarPiiIa, suspeitaPii } from "../src/pii.ts";

const f = (s: string) => filtrarPii(s).texto;
const tira = (s: string, proibidos: string[], ficam: string[]) => {
  for (const [onde, t] of [["filtro", f(s)], ["IA", filtrarPiiIa(s).texto]] as const) {
    for (const p of proibidos) assert.ok(!t.includes(p), `${onde}: "${s}" → "${t}" (sobrou ${p})`);
    for (const k of ficam) assert.ok(t.includes(k), `${onde}: "${s}" → "${t}" (sumiu ${k})`);
  }
  assert.equal(suspeitaPii(f(s)), false, `ainda suspeito: "${s}" → "${f(s)}"`);
  assert.equal(filtrarPii(f(s)).total, 0, `idempotente: ${s}`);
};

test("item 2: prenome sozinho entre o rótulo e os dois-pontos sai", () => {
  tira("Paciente: Ana: 34 anos", ["Ana"], [": 34 anos", "Paciente:"]);
  tira("Cliente: Marcos: 3 sessões", ["Marcos"], [": 3 sessões"]);
  tira("Nome: Beatriz:34 anos", ["Beatriz"], [":34 anos"]);
});

test("item 2: rótulo desconhecido depois do rótulo de nome continua rótulo", () => {
  tira("Paciente: Obs: dormiu mal", [], ["Obs: dormiu mal"]);
  tira("Paciente: Convênio: Unimed", [], ["Convênio:"]);
  assert.equal(f("Hora: 10:30"), "Hora: 10:30");
  assert.equal(f("Treino A: peito"), "Treino A: peito");
});

test("item 3: Rosa e Glória depois de outro nome saem; sozinhos como rótulo de treino não cortam", () => {
  tira("Paciente: Fulano Rosa: 12", ["Rosa"], [": 12"]);
  tira("Dr. Fulano Glória: 3", ["Glória"], [": 3"]);
  tira("Paciente: Fulano de Tal Rosa: 12 anos", ["Rosa", "Fulano"], [": 12 anos"]);
  assert.equal(f("Chá Rosa: 1 xícara"), "Chá Rosa: 1 xícara");
  assert.equal(f("Glória: 3x10"), "Glória: 3x10");
});
