// #249 Só sugere mais carga quando o topo da faixa se repete (SESSOES_PARA_SUBIR treinos seguidos, na mesma carga e no mesmo local).
// Uma sessão boa não basta: a autoavaliação de RIR erra 1–2 reps (docs/09-base-cientifica.md#progressão). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SESSOES_PARA_SUBIR, escolherHistorico, maisRecente, nextTarget, sessaoNoTopo, sessaoPorTempo } from "../src/index.ts";
import type { SessaoCarga, SessaoLugar, SetLog } from "../src/index.ts";

const R: [number, number] = [8, 12], INC = 2.5;
/** Sessão de 3 séries na mesma carga; `reps` por série; `rir` opcional (igual em todas). */
const sess = (kg: number, reps: number[], rir?: number, deload?: boolean): SessaoCarga => ({ sets: reps.map((r): SetLog => ({ kg, reps: r, ...(rir != null ? { rir } : {}) })), ...(deload ? { deload } : {}) });
const TOPO = (kg = 40, rir?: number) => sess(kg, [12, 12, 12], rir);
const ABAIXO = (kg = 40) => sess(kg, [9, 8, 7]); // série de 7 está abaixo do fundo (8)

test("0) a constante vale 2 (trocar o número é trocar essa linha)", () => assert.equal(SESSOES_PARA_SUBIR, 2));

test("1) uma sessão no topo: mantém a carga e diz 'Topo 1 de 2'", () => {
  const t = nextTarget([TOPO()], R, INC)!;
  assert.equal(t.kg, 40);
  assert.equal(t.reps, 12);
  assert.equal(t.reason, "Topo 1 de 2: repita a carga para confirmar");
});

test("2) duas seguidas no topo, mesma carga: sobe", () => {
  const t = nextTarget([TOPO(), TOPO()], R, INC)!;
  assert.equal(t.kg, 42.5);
  assert.equal(t.reps, 8);
  assert.match(t.reason, /2 treinos seguidos/);
});

test("3) topo, abaixo, topo (da mais recente para trás): mantém; a abaixo do fundo zera", () => {
  const t = nextTarget([TOPO(), ABAIXO(), TOPO()], R, INC)!;
  assert.equal(t.kg, 40);
  assert.match(t.reason, /Topo 1 de 2/);
});

test("4) RIR 0 não conta como estável (nem a série única com RIR 0)", () => {
  assert.equal(sessaoNoTopo(TOPO(40, 0).sets, R), false);
  assert.equal(sessaoNoTopo([{ kg: 40, reps: 12, rir: 2 }, { kg: 40, reps: 12, rir: 0 }, { kg: 40, reps: 12, rir: 2 }], R), false);
  const t = nextTarget([TOPO(40, 0), TOPO(40, 1)], R, INC)!;
  assert.equal(t.kg, 40, "a mais recente foi até a falha: não é topo");
  assert.equal(t.reason, "Mesma carga, +1 rep na série mais fraca.", "sem topo nenhum, o texto é o de sempre");
  const u = nextTarget([TOPO(40, 1), TOPO(40, 0)], R, INC)!;
  assert.equal(u.kg, 40, "RIR 0 na anterior também impede");
  assert.match(u.reason, /Topo 1 de 2/);
  assert.equal(sessaoNoTopo(TOPO(40, 3).sets, R), false, "RIR 3 = sobrou muito: ainda não é a faixa de esforço");
  assert.equal(sessaoNoTopo(TOPO(40, 2).sets, R), true);
});

test("5) tolerância: uma série a 1 rep do topo vale; duas, não", () => {
  assert.equal(sessaoNoTopo([{ kg: 40, reps: 12 }, { kg: 40, reps: 12 }, { kg: 40, reps: 11 }], R), true);
  assert.equal(sessaoNoTopo([{ kg: 40, reps: 12 }, { kg: 40, reps: 11 }, { kg: 40, reps: 11 }], R), false);
  assert.equal(sessaoNoTopo([{ kg: 40, reps: 12 }, { kg: 40, reps: 12 }, { kg: 40, reps: 10 }], R), false);
  assert.equal(sessaoNoTopo([{ kg: 40, reps: 11 }], R), false, "sem nenhuma série no topo, não");
  assert.equal(sessaoNoTopo([], R), false);
});

test("6) a carga de trabalho é a maior: aquecimento mais leve não atrapalha", () => {
  const comAquecimento: SessaoCarga = { sets: [{ kg: 20, reps: 15 }, { kg: 40, reps: 12 }, { kg: 40, reps: 12 }] };
  assert.equal(nextTarget([comAquecimento, comAquecimento], R, INC)!.kg, 42.5);
});

test("7) troca de carga reinicia: só contam as seguidas na carga da mais recente", () => {
  assert.equal(nextTarget([TOPO(42.5), TOPO(40)], R, INC)!.kg, 42.5, "subiu faz pouco: 1 de 2 na nova carga");
  assert.match(nextTarget([TOPO(42.5), TOPO(40)], R, INC)!.reason, /Topo 1 de 2/);
  assert.equal(nextTarget([TOPO(40), TOPO(37.5), TOPO(40)], R, INC)!.kg, 40, "carga diferente no meio quebra a sequência");
});

test("8) deload zera: a sessão da semana de deload corta a contagem", () => {
  const deload = sess(40, [12, 12, 12], undefined, true);
  assert.match(nextTarget([TOPO(), deload, TOPO()], R, INC)!.reason, /Topo 1 de 2/);
  assert.equal(nextTarget([TOPO(), TOPO(), deload], R, INC)!.kg, 42.5, "o deload fica antes: as duas de depois contam");
  assert.equal(nextTarget([deload, TOPO()], R, INC)!.reason, "Mesma carga, +1 rep na série mais fraca.", "a mais recente é de deload: não é topo");
});

test("9) outra academia no meio não zera nem conta (aparelho por academia)", () => {
  const MAQ = "Leg_Extensions";
  const s = (gymId: string | null, startedAt: number, sets: SetLog[]): SessaoLugar => ({ gymId, startedAt, sets });
  const topo = (kg: number) => [{ kg, reps: 15 }, { kg, reps: 15 }, { kg, reps: 15 }];
  const r: [number, number] = [10, 15];
  // centro: topo (dia 1) e topo (dia 3); bairro no dia 2 com carga menor
  const aqui = escolherHistorico(MAQ, [s("centro", 3, topo(50)), s("bairro", 2, topo(30)), s("centro", 1, topo(50))], "centro");
  assert.equal(nextTarget(aqui.sessoes, r, INC)!.kg, 52.5, "as duas do centro valem, a do bairro nem aparece");
  const bairro = escolherHistorico(MAQ, [s("centro", 3, topo(50)), s("bairro", 2, topo(30)), s("centro", 1, topo(50))], "bairro");
  const t = nextTarget(bairro.sessoes, r, INC)!;
  assert.equal(t.kg, 30, "no bairro só há 1: não sobe, e a carga do centro não entra");
  assert.match(t.reason, /Topo 1 de 2/);
  // máquina que a pessoa nunca fez aqui: sem sessão, a regra nem roda (a estimativa é da F-07)
  assert.equal(nextTarget(escolherHistorico(MAQ, [s("centro", 3, topo(50))], "nova").sessoes, r, INC), null);
  // halter vale em qualquer lugar: as sessões de academias diferentes contam juntas
  const halter = escolherHistorico("Dumbbell_Bicep_Curl", [s("centro", 2, topo(14)), s("bairro", 1, topo(14))], "centro");
  assert.equal(nextTarget(halter.sessoes, [10, 15], 1)!.kg, 15);
});

test("10) trocar a constante para 3 exige 3 seguidas", () => {
  assert.match(nextTarget([TOPO(), TOPO()], R, INC, 3)!.reason, /Topo 2 de 3/);
  assert.equal(nextTarget([TOPO(), TOPO(), TOPO()], R, INC, 3)!.kg, 42.5);
  assert.equal(nextTarget([TOPO()], R, INC, 1)!.kg, 42.5, "com 1, volta ao comportamento antigo");
});

test("11) sem histórico: null; sem passo de carga (peso do corpo): mensagem do topo só quando confirmado", () => {
  assert.equal(nextTarget([], R, INC), null);
  assert.equal(nextTarget([{ sets: [] }], R, INC), null);
  const um = nextTarget([TOPO(0)], R, 0)!;
  assert.match(um.reason, /Topo 1 de 2/);
  const dois = nextTarget([TOPO(0), TOPO(0)], R, 0)!;
  assert.equal(dois.kg, 0);
  assert.match(dois.reason, /mais reps ou uma variação/);
});

test("12) série por tempo fica fora da progressão por reps (a última por tempo: null; no meio: quebra a contagem)", () => {
  const prancha: SessaoCarga = { sets: [{ kg: 0, reps: 0, segundos: 60 }, { kg: 0, reps: 0, segundos: 60 }] };
  assert.equal(nextTarget([prancha, prancha], [8, 12], 0), null);
  assert.equal(sessaoNoTopo(prancha.sets, [8, 12]), false);
  assert.equal(sessaoNoTopo([{ kg: 0, reps: 0 }], [8, 12]), false, "reps 0 não é topo");
  const misto: SessaoCarga = { sets: [{ kg: 40, reps: 12 }, { kg: 40, reps: 12, segundos: 30 }] };
  assert.match(nextTarget([TOPO(), misto, TOPO()], R, INC)!.reason, /Topo 1 de 2/, "a sessão com tempo quebra a sequência");
});

test("13) ordem pela data do treino: lançamento retroativo (started_at novo, dia antigo) não vira a mais recente", () => {
  const s = (dia: string, startedAt: number, kg: number): SessaoLugar => ({ gymId: null, startedAt, dia, sets: [{ kg, reps: 12 }] });
  // o treino do dia 10 foi lançado depois (started_at 900) do treino do dia 12 (started_at 500)
  const lista = [s("2026-11-10", 900, 40), s("2026-11-12", 500, 42), s("2026-11-08", 100, 40)];
  assert.deepEqual([...lista].sort(maisRecente).map((x) => x.dia), ["2026-11-12", "2026-11-10", "2026-11-08"]);
  const e = escolherHistorico("Dumbbell_Bicep_Curl", lista, null);
  assert.deepEqual(e.sessoes.map((x) => x.sets[0].kg), [42, 40, 40], "ultima = a do dia 12");
  assert.equal(e.ultima!.dia, "2026-11-12");
  // no mesmo dia, vale a que começou depois; sem `dia`, só o startedAt (como antes)
  assert.deepEqual([s("2026-11-12", 1, 1), s("2026-11-12", 2, 2)].sort(maisRecente).map((x) => x.startedAt), [2, 1]);
  assert.deepEqual([{ gymId: null, startedAt: 1, sets: [] }, { gymId: null, startedAt: 2, sets: [] }].sort(maisRecente).map((x) => x.startedAt), [2, 1]);
});

test("14) a tolerância de 1 rep nunca fica abaixo do fundo da faixa; com meta fixa não há tolerância", () => {
  const meta10: [number, number] = [10, 10];
  assert.equal(sessaoNoTopo([{ kg: 20, reps: 10 }, { kg: 20, reps: 10 }, { kg: 20, reps: 9 }], meta10), false, "10/10/9 com meta 10");
  assert.equal(sessaoNoTopo([{ kg: 20, reps: 10 }, { kg: 20, reps: 10 }, { kg: 20, reps: 10 }], meta10), true);
  assert.equal(sessaoNoTopo([{ kg: 20, reps: 12 }, { kg: 20, reps: 12 }, { kg: 20, reps: 11 }], [11, 12]), true, "11 é o fundo: pode");
  assert.equal(sessaoNoTopo([{ kg: 20, reps: 12 }, { kg: 20, reps: 12 }, { kg: 20, reps: 11 }], [12, 12]), false, "11 abaixo do fundo 12");
  assert.equal(nextTarget([{ sets: [{ kg: 20, reps: 10 }, { kg: 20, reps: 10 }, { kg: 20, reps: 9 }] }, TOPO(20)].map((x, i) => (i ? { sets: [10, 10, 10].map((r) => ({ kg: 20, reps: r })) } : x)), meta10, 2)!.kg, 20, "não sobe com 10/10/9");
});

test("15) 0 reps sem segundos não é exercício por tempo: é abaixo do fundo", () => {
  const zero: SetLog[] = [{ kg: 40, reps: 0 }, { kg: 40, reps: 0 }, { kg: 40, reps: 0 }];
  assert.equal(sessaoPorTempo(zero), false);
  assert.equal(sessaoPorTempo([{ kg: 0, reps: 0, segundos: 45 }]), true);
  assert.equal(sessaoNoTopo(zero, R), false);
  const t = nextTarget([{ sets: zero }, TOPO()], R, INC)!;
  assert.ok(t, "ainda sugere (não é por tempo)");
  assert.equal(t.kg, 40);
  assert.doesNotMatch(t.reason, /Topo \d de/, "0 reps zera a contagem");
});

test("16) carga em branco não vira 0 kg: sem carga de trabalho, não conta nem sugere subir", () => {
  assert.equal(nextTarget([TOPO(0), TOPO(0)], R, INC), null, "aparelho com passo de carga e sessão sem kg");
  assert.equal(nextTarget([TOPO(0), TOPO(40)], R, INC), null, "a mais recente sem carga");
  assert.match(nextTarget([TOPO(40), TOPO(0)], R, INC)!.reason, /Topo 1 de 2/, "a sem carga, mais antiga, não conta");
  assert.equal(nextTarget([TOPO(0), TOPO(0)], R, 0)!.kg, 0, "peso do corpo (passo 0): 0 kg é válido");
});

test("17) aquecimento não zera: a checagem de fundo e de segundos olha só as séries de trabalho", () => {
  const aquecimento: SetLog[] = [{ kg: 20, reps: 5 }, { kg: 30, reps: 3 }, { kg: 40, reps: 12 }, { kg: 40, reps: 12 }, { kg: 40, reps: 12 }];
  assert.equal(sessaoNoTopo(aquecimento, R), true, "5 e 3 reps a 20 e 30 kg estão abaixo do fundo, mas não são de trabalho");
  assert.equal(sessaoNoTopo([{ kg: 20, reps: 0 }, { kg: 40, reps: 12 }, { kg: 40, reps: 12 }], R), true);
  assert.equal(sessaoNoTopo([{ kg: 20, reps: 12, segundos: 30 }, { kg: 40, reps: 12 }, { kg: 40, reps: 12 }], R), true);
  assert.equal(sessaoNoTopo([{ kg: 20, reps: 15 }, { kg: 40, reps: 12 }, { kg: 40, reps: 7 }], R), false, "série de trabalho abaixo do fundo zera");
  assert.match(nextTarget([{ sets: aquecimento }, { sets: aquecimento }], R, INC)!.reason, /2 treinos seguidos/);
});
