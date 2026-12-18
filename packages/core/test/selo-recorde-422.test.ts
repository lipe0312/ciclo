// #422 e1RM ao vivo com recorde oculto (D-02 §2.5): o selo só aparece quando a série de agora (fantasma ou mexida) passa o maior
// e1RM antes dela: o do histórico que vale e o das outras séries já feitas hoje. Sem histórico que valha, nunca. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { seloRecorde } from "../src/index.ts";

const HIST = 76; // 60 × 8 no último treino

test("60 → 62,5 × 8 mostra o selo com e1RM 79,2; voltar a 60 tira", () => {
  assert.deepEqual(seloRecorde({ kg: 62.5, reps: 8 }, HIST, []), { bate: true, e1rm: 79.2, antes: 76 });
  assert.equal(seloRecorde({ kg: 60, reps: 8 }, HIST, []).bate, false);
});

test("1 kg × 1 nunca mostra; carga bruta não decide", () => {
  assert.equal(seloRecorde({ kg: 1, reps: 1 }, 0.5, []).bate, false);
  assert.equal(seloRecorde({ kg: 62.5, reps: 4 }, HIST, []).bate, false, "62,5 × 4 = 70,8 não bate 76");
  assert.equal(seloRecorde({ kg: 62.5, reps: 13 }, HIST, []).bate, false, "acima de 12 reps não vale");
  assert.equal(seloRecorde({ kg: 0, reps: 0, segundos: 45 }, HIST, []).bate, false, "série por tempo não vale");
});

test("sem histórico que valha: a 1ª vez só cria a base", () => {
  assert.equal(seloRecorde({ kg: 62.5, reps: 8 }, null, []).bate, false);
  assert.equal(seloRecorde({ kg: 62.5, reps: 8 }, null, [{ kg: 60, reps: 8 }]).bate, false);
});

test("a série feita hoje que bateu sobe a base: a seguinte igual não repete o selo", () => {
  const hoje = [{ kg: 62.5, reps: 8 }];
  assert.equal(seloRecorde({ kg: 62.5, reps: 8 }, HIST, hoje).bate, false);
  assert.deepEqual(seloRecorde({ kg: 65, reps: 8 }, HIST, hoje), { bate: true, e1rm: 82.3, antes: 79.2 });
  // série de hoje que não vale (1 kg × 1) não mexe na base
  assert.equal(seloRecorde({ kg: 62.5, reps: 8 }, HIST, [{ kg: 1, reps: 1 }]).bate, true);
});

// Correção do review: o recorde do selo vem de TODAS as fontes do aparelho no recorte do #414 (barra e halter: qualquer academia;
// máquina e polia: só a do treino), não só da última sessão desta academia.
import { recordeDoTreino } from "../src/index.ts";
test("halter: a marca feita em outra academia conta para o selo; máquina de outra academia não", () => {
  const halter = "Dumbbell_Bench_Press", maquina = "Leverage_Chest_Press";
  const lista = [
    { gymId: "B", startedAt: 2, sets: [{ kg: 30, reps: 10 }] }, // 40,0 em outra academia
    { gymId: "A", startedAt: 1, sets: [{ kg: 28, reps: 8 }] },  // 35,5 aqui
  ];
  assert.equal(recordeDoTreino(lista, [], { exerciseId: halter, gymId: "A" }), 40);
  assert.equal(recordeDoTreino(lista, [], { exerciseId: maquina, gymId: "A" }), 35.5);
  // o que o servidor mandou para a sessão (já no recorte) entra junto; sem nenhuma série que valha: null
  assert.equal(recordeDoTreino(undefined, [[{ kg: 60, reps: 8 }]], { exerciseId: maquina, gymId: "A" }), 76);
  assert.equal(recordeDoTreino(undefined, [[{ kg: 1, reps: 1 }]], { exerciseId: halter, gymId: "A" }), null);
});
