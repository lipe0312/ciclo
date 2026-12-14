// #420 Fantasma do modo treino (D-02 §2.6): a série N começa com a carga e as reps da série N do último treino, em tom
// secundário, até a pessoa mexer. Carga nova segue nas séries não mexidas; sem histórico, vazio; só vale o recorte da academia.
import { test } from "node:test";
import assert from "node:assert/strict";
import { escolherHistorico, fantasmaDoHistorico, fantasmaSerie } from "../src/index.ts";
import type { SessaoLugar } from "../src/index.ts";

// último treino fictício: 60×8 · 60×8 · 62,5×6 · 60×7
const ULTIMO = [{ kg: 60, reps: 8 }, { kg: 60, reps: 8 }, { kg: 62.5, reps: 6 }, { kg: 60, reps: 7 }];
const nada = [{}, {}, {}, {}];

test("1) série N pega a série N do último treino (carga e reps), ainda fantasma", () => {
  assert.deepEqual(fantasmaSerie(ULTIMO, 0, nada), { kg: 60, reps: 8, kgFantasma: true, repsFantasma: true });
  assert.deepEqual(fantasmaSerie(ULTIMO, 2, nada), { kg: 62.5, reps: 6, kgFantasma: true, repsFantasma: true });
  assert.deepEqual(fantasmaSerie(ULTIMO, 3, []), { kg: 60, reps: 7, kgFantasma: true, repsFantasma: true }, "sem lista de mexidas");
});

test("2) série além das do último treino (adicionada hoje): sem fantasma", () => {
  assert.equal(fantasmaSerie(ULTIMO, 4, nada), null);
  assert.equal(fantasmaSerie(ULTIMO, -1, nada), null);
});

test("3) carga nova segue nas séries não mexidas; as reps continuam as do último treino", () => {
  const mexidas = [{ kg: 65 }, {}, {}, {}];
  assert.deepEqual(fantasmaSerie(ULTIMO, 1, mexidas), { kg: 65, reps: 8, kgFantasma: true, repsFantasma: true });
  assert.deepEqual(fantasmaSerie(ULTIMO, 2, mexidas), { kg: 65, reps: 6, kgFantasma: true, repsFantasma: true }, "a 62,5 do último treino cede à carga nova");
  // vale a carga mexida mais recente antes da série N
  assert.equal(fantasmaSerie(ULTIMO, 3, [{ kg: 65 }, { kg: 67.5 }, {}, {}])!.kg, 67.5);
  // mexer numa série à frente não muda as de trás
  assert.equal(fantasmaSerie(ULTIMO, 0, [{}, { kg: 70 }, {}, {}])!.kg, 60);
});

test("4) a série que a pessoa mexeu vem sólida; mexer só nas reps não propaga carga", () => {
  assert.deepEqual(fantasmaSerie(ULTIMO, 1, [{}, { kg: 62.5 }, {}, {}]), { kg: 62.5, reps: 8, kgFantasma: false, repsFantasma: true });
  assert.deepEqual(fantasmaSerie(ULTIMO, 1, [{}, { reps: 10 }, {}, {}]), { kg: 60, reps: 10, kgFantasma: true, repsFantasma: false });
  assert.equal(fantasmaSerie(ULTIMO, 2, [{}, { reps: 10 }, {}, {}])!.kg, 62.5, "reps mexidas não mexem na carga das outras");
  assert.deepEqual(fantasmaSerie(ULTIMO, 0, [{ kg: 0, reps: 0 }]), { kg: 0, reps: 0, kgFantasma: false, repsFantasma: false }, "zero digitado também é valor da pessoa");
});

test("5) 1ª vez (sem histórico) ou sem série que valha: vazio", () => {
  assert.equal(fantasmaSerie(null, 0, nada), null);
  assert.equal(fantasmaSerie(undefined, 0, nada), null);
  assert.equal(fantasmaSerie([], 0, nada), null);
  assert.equal(fantasmaSerie([{ kg: 0, reps: 0, segundos: 45 }], 0, nada), null, "série por tempo não vira fantasma de kg e reps");
  assert.deepEqual(fantasmaSerie([{ kg: 0, reps: 12 }], 0, nada), { kg: 0, reps: 12, kgFantasma: true, repsFantasma: true }, "peso do corpo: carga 0, reps valem");
});

const EXTENSORA = "Leg_Extensions", HALTER = "Dumbbell_Bicep_Curl";
const sess = (gymId: string | null, startedAt: number, kg: number): SessaoLugar => ({ gymId, startedAt, sets: [{ kg, reps: 12 }, { kg, reps: 10 }] });

test("6) máquina: só o último treino da MESMA academia vira fantasma; de outra academia, nunca", () => {
  const sessoes = [sess("bairro", 400, 35), sess("centro", 300, 50)];
  const aqui = escolherHistorico(EXTENSORA, sessoes, "centro");
  assert.deepEqual(fantasmaDoHistorico(aqui, 1, nada), { kg: 50, reps: 10, kgFantasma: true, repsFantasma: true });
  const soOutra = escolherHistorico(EXTENSORA, [sess("bairro", 400, 35)], "centro");
  assert.equal(soOutra.origem, "outra");
  assert.equal(fantasmaDoHistorico(soOutra, 0, nada), null, "a carga de lá só avisa (AVISO_OUTRA_ACADEMIA), não preenche");
  assert.equal(fantasmaDoHistorico(escolherHistorico(EXTENSORA, [], "centro"), 0, nada), null);
});

test("7) halter, barra e peso do corpo valem em qualquer academia", () => {
  const h = escolherHistorico(HALTER, [sess("bairro", 400, 14)], "centro");
  assert.deepEqual(fantasmaDoHistorico(h, 0, nada), { kg: 14, reps: 12, kgFantasma: true, repsFantasma: true });
});

test("8) o número real da série vale: lacuna no último treino (só a série 2 foi feita) não desloca o fantasma", () => {
  const lacuna = [{ kg: 62.5, reps: 6, n: 2 }, { kg: 60, reps: 7, n: 4 }]; // séries 1 e 3 ficaram sem registro
  assert.equal(fantasmaSerie(lacuna, 0, nada), null, "a série 1 não tem o que repetir (não repete a 2)");
  assert.deepEqual(fantasmaSerie(lacuna, 1, nada), { kg: 62.5, reps: 6, kgFantasma: true, repsFantasma: true });
  assert.equal(fantasmaSerie(lacuna, 2, nada), null);
  assert.deepEqual(fantasmaSerie(lacuna, 3, nada), { kg: 60, reps: 7, kgFantasma: true, repsFantasma: true });
  // sem número (histórico do servidor, contíguo): vale a posição, como antes
  assert.deepEqual(fantasmaSerie([{ kg: 50, reps: 10 }], 0, nada), { kg: 50, reps: 10, kgFantasma: true, repsFantasma: true });
});

test("9) peso do corpo (carga 0): sem carga para mostrar, só as reps", () => {
  assert.deepEqual(fantasmaSerie([{ kg: 0, reps: 12 }], 0, nada), { kg: 0, reps: 12, kgFantasma: true, repsFantasma: true });
});
