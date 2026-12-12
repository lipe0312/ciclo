// #414 Recorde de força por e1RM: a série vale (≥ 2,5 kg, 1 a 12 reps, sem tempo), há base no recorte da academia e o
// e1RM arredondado a 0,1 kg passa o recorde arredondado. Carga bruta nunca decide. Exemplos do §2.5 da D-02. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bateRecorde, detectPrs, e1rmBateRecorde, epley, recordeE1rm, serieValeRecorde } from "../src/index.ts";
import type { SessaoLugar, SetLog } from "../src/index.ts";

const MAQ = "Leg_Extensions", BARRA = "Barbell_Curl";
const sess = (gymId: string | null, startedAt: number, ...sets: [number, number][]): SessaoLugar<SetLog[]> => ({ gymId, startedAt, sets: sets.map(([kg, reps]) => ({ kg, reps })) });

test("série que vale: carga ≥ 2,5 kg, reps inteiro de 1 a 12, sem tempo", () => {
  assert.equal(serieValeRecorde({ kg: 60, reps: 8 }), true);
  assert.equal(serieValeRecorde({ kg: 2.5, reps: 1 }), true);
  assert.equal(serieValeRecorde({ kg: 2.5, reps: 12 }), true);
  assert.equal(serieValeRecorde({ kg: 1, reps: 1 }), false, "1 kg × 1 não vale");
  assert.equal(serieValeRecorde({ kg: 0.5, reps: 8 }), false);
  assert.equal(serieValeRecorde({ kg: 2.49, reps: 8 }), false);
  assert.equal(serieValeRecorde({ kg: 60, reps: 13 }), false, "13 reps não vale");
  assert.equal(serieValeRecorde({ kg: 60, reps: 0 }), false);
  assert.equal(serieValeRecorde({ kg: 60, reps: 8.5 }), false);
  assert.equal(serieValeRecorde({ kg: 60, reps: Number.NaN }), false);
  assert.equal(serieValeRecorde({ kg: Number.NaN, reps: 8 }), false);
  assert.equal(serieValeRecorde({ kg: 60, reps: 8, tempo: true }), false, "série por tempo não vale");
  assert.equal(serieValeRecorde({ kg: 60, reps: 8, segundos: 45 }), false);
  assert.equal(serieValeRecorde({ kg: 60, reps: 8, segundos: null }), true);
});

test("62,5 × 4 (70,8) não bate 60 × 8 (76,0); 60 → 62,5 × 8 (79,2) bate 76,0", () => {
  const base = recordeE1rm([sess("a", 1, [60, 8])], { exerciseId: BARRA, gymId: "a" });
  assert.equal(base, 76);
  assert.equal(Math.round(epley(62.5, 4) * 10) / 10, 70.8);
  assert.equal(bateRecorde({ kg: 62.5, reps: 4 }, base), false, "mais carga, menos e1RM");
  assert.equal(Math.round(epley(62.5, 8) * 10) / 10, 79.2);
  assert.equal(bateRecorde({ kg: 62.5, reps: 8 }, base), true);
  assert.equal(bateRecorde({ kg: 60, reps: 8 }, base), false, "voltar a 60 kg tira o selo");
});

test("1 kg × 1 não vale; histórico só de 0,5 kg × 8 não é base", () => {
  assert.equal(bateRecorde({ kg: 1, reps: 1 }, 0.5), false);
  const base = recordeE1rm([sess("a", 1, [0.5, 8])], { exerciseId: BARRA, gymId: "a" });
  assert.equal(base, null, "série que não vale não vira base");
  assert.equal(bateRecorde({ kg: 1, reps: 1 }, base), false);
  assert.equal(bateRecorde({ kg: 20, reps: 10 }, base), false, "sem base não há selo: 1ª vez só cria a base");
  assert.equal(recordeE1rm([], { exerciseId: BARRA, gymId: "a" }), null);
});

test("13 reps e série por tempo não entram na base nem ganham selo", () => {
  const base = recordeE1rm([{ gymId: null, startedAt: 1, sets: [{ kg: 60, reps: 13 }, { kg: 80, reps: 0, segundos: 60 }, { kg: 50, reps: 10 }] }], { exerciseId: BARRA, gymId: null });
  assert.equal(base, 66.7, "só o 50 × 10 vale: 50 × (1 + 10/30)");
  assert.equal(bateRecorde({ kg: 100, reps: 13 }, base), false);
  assert.equal(bateRecorde({ kg: 100, reps: 8, tempo: true }, base), false);
});

test("arredondamento a 0,1 kg dos dois lados: 76,04 contra 76,0 não bate; 76,06 bate", () => {
  assert.equal(e1rmBateRecorde(76.04, 76), false);
  assert.equal(e1rmBateRecorde(76.06, 76), true);
  assert.equal(e1rmBateRecorde(76.04, 75.96), false, "recorde 75,96 vira 76,0");
  assert.equal(e1rmBateRecorde(76.1, 76.04), true);
  assert.equal(e1rmBateRecorde(76, null), false, "sem base");
  assert.equal(e1rmBateRecorde(Number.NaN, 70), false);
});

test("recorte: máquina feita só em outra academia não é base; barra na academia B usa o histórico da A", () => {
  const maq = [sess("a", 1, [50, 10])];
  assert.equal(recordeE1rm(maq, { exerciseId: MAQ, gymId: "b" }), null, "máquina só da A não vale na B");
  assert.equal(recordeE1rm(maq, { exerciseId: MAQ, gymId: "a" }), 66.7);
  const barra = [sess("a", 1, [60, 8])];
  assert.equal(recordeE1rm(barra, { exerciseId: BARRA, gymId: "b" }), 76, "barra: qualquer academia");
  assert.equal(bateRecorde({ kg: 62.5, reps: 8 }, recordeE1rm(barra, { exerciseId: BARRA, gymId: "b" })), true);
  // máquina com sessões das duas: na B só conta a da B
  const duas = [sess("a", 2, [80, 10]), sess("b", 1, [40, 10])];
  assert.equal(recordeE1rm(duas, { exerciseId: MAQ, gymId: "b" }), 53.3);
  assert.equal(recordeE1rm(duas, { exerciseId: MAQ, gymId: "a" }), 106.7);
  // exercício personalizado segue o aparelho
  assert.equal(recordeE1rm(duas, { exerciseId: "cus_maq00000001", gymId: "b", personalizados: { cus_maq00000001: { aparelho: "extensora" } } }), 53.3);
});

test("detectPrs (Recordes de hoje) usa a mesma regra: série que vale, base e arredondamento", () => {
  const S = (kg: number, reps: number): SetLog => ({ kg, reps });
  const e1 = (p: SetLog[][], c: SetLog[]) => detectPrs(p, c).filter((x) => x.kind === "e1rm");
  assert.deepEqual(e1([[S(60, 8)]], [S(62.5, 4)]), [], "62,5 × 4 não bate 60 × 8");
  assert.deepEqual(e1([[S(60, 8)]], [S(62.5, 8)]), [{ kind: "e1rm", value: 79.2, prev: 76 }]);
  assert.deepEqual(e1([[S(0.5, 8)]], [S(1, 1)]), [], "base de 0,5 kg × 8 não vale");
  assert.deepEqual(e1([[S(60, 8)]], [S(1, 1)]), []);
  assert.deepEqual(e1([[S(60, 8)]], [S(80, 13)]), [], "13 reps não vale");
  assert.deepEqual(e1([[S(60, 13)]], [S(40, 8)]), [], "13 reps no histórico não vale como base");
  assert.deepEqual(e1([], [S(60, 8)]), [], "1ª vez cria a base sem selo");
  assert.deepEqual(detectPrs([[S(0.5, 8)]], [S(1, 1)]), [], "nem carga nem e1RM: 1 kg × 1 é brincadeira");
  assert.deepEqual(detectPrs([[S(1, 1)]], [S(2, 1)]), []);
});
