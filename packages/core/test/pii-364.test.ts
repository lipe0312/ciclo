// #364 Acompanhamento da #355: nome próprio seguido de dois-pontos ("almocei com Maria Silva: arroz", "Sra. Zuleica
// Quintanilha: ligou") sai inteiro, sem cortar rótulo legítimo ("Treino A: peito", "Supino Reto: 3x10") nem rótulo de laudo
// desconhecido ("Dr. Fulano Leito: 3"); "Dr. X" no meio de resposta longa sem pontuação tira só o nome; "LIMA, LIMÃO" em
// caixa alta fica (alimento não é prenome). Cada caso positivo falhava no código da #355. Todos os nomes são INVENTADOS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarPii, filtrarPiiIa, suspeitaPii } from "../src/pii.ts";

const f = (s: string) => filtrarPii(s).texto;
/** O filtro (e o da IA) tira `proibidos`, deixa `ficam`, não sobra suspeita e é idempotente. */
const tira = (s: string, proibidos: string[], ficam: string[]) => {
  for (const [onde, t] of [["filtro", f(s)], ["IA", filtrarPiiIa(s).texto]] as const) {
    for (const p of proibidos) assert.ok(!t.includes(p), `${onde}: "${s}" → "${t}" (sobrou ${p})`);
    for (const k of ficam) assert.ok(t.includes(k), `${onde}: "${s}" → "${t}" (sumiu ${k})`);
  }
  assert.equal(suspeitaPii(f(s)), false, `ainda suspeito: "${s}" → "${f(s)}"`);
  assert.equal(filtrarPii(f(s)).total, 0, `idempotente: ${s}`);
};
/** Nem corta nem dá suspeita, também no caminho da IA. */
const fica = (s: string) => {
  assert.equal(f(s), s, s); assert.equal(suspeitaPii(s), false, `suspeito: ${s}`); assert.equal(filtrarPiiIa(s).texto, s, `IA: ${s}`);
};

test("item 1: nome solto seguido de dois-pontos sai inteiro (com e sem espaço depois)", () => {
  tira("almocei com Maria Silva: arroz e feijão", ["Maria", "Silva"], ["almocei com [nome removido]: arroz e feijão"]);
  tira("almocei com Maria Silva:arroz", ["Maria", "Silva"], ["almocei com [nome removido]:arroz"]);
  tira("Recado de Marcos Quintanilha: treinar perna", ["Marcos", "Quintanilha"], [": treinar perna"]);
  tira("Ana Paula: 3x10 no supino", ["Ana", "Paula"], ["[nome removido]: 3x10 no supino"]);
});

/** Texto da IA: o nome sai inteiro e o resto fica; texto da pessoa: sai ou fica suspeito (o Worker recusa com 422). */
const iaTira = (s: string, proibidos: string[], resto: string) => {
  const t = filtrarPiiIa(s).texto, p = f(s);
  for (const w of proibidos) {
    assert.ok(!t.includes(w), `IA: "${s}" → "${t}" (sobrou ${w})`);
    assert.ok(!p.includes(w) || suspeitaPii(p), `filtro: "${s}" → "${p}" passou sem corte nem suspeita`);
  }
  assert.ok(t.endsWith(`removido]${resto}`), `IA: "${s}" → "${t}"`);
  assert.equal(suspeitaPii(t), false, `IA ainda suspeita: "${t}"`);
};

test("item 1: depois de tratamento, o sobrenome comum antes dos dois-pontos também sai", () => {
  iaTira("Sra. Zuleica Quintanilha: ligou ontem", ["Zuleica", "Quintanilha"], ": ligou ontem");
  iaTira("Dr. Odalino Silva: retorno em 30 dias", ["Odalino", "Silva"], ": retorno em 30 dias");
  iaTira("Dra. Zuleica Souza:volta na sexta", ["Zuleica", "Souza"], ":volta na sexta");
  iaTira("a senhora Zuleica Quintanilha: disse que volta", ["Zuleica", "Quintanilha"], ": disse que volta");
});

test("item 1: rótulos legítimos com dois-pontos ficam (treino, exame, uma palavra só)", () => {
  for (const s of ["Treino A: peito e tríceps", "Supino Reto: 3x10", "Elevação Lateral: 3x12", "Leg Press: 4x10 com 80 kg",
    "Hemoglobina Glicada: 5,4 %", "Pressão Arterial: 12x8", "Treino de Segunda: costas", "Maria: arroz", "Obs: dormi mal",
    "Hora: 10:30", "Rosca Direta: 3x12 e Rosca Martelo: 3x10"]) fica(s);
});

test("item 1: no laudo, rótulo desconhecido depois do médico continua rótulo (só o nome sai)", () => {
  tira("Dr. Fulano Beltrano Leito: 12", ["Fulano", "Beltrano"], ["Leito: 12"]);
  tira("Paciente: Fulano de Tal Quarto: 3", ["Fulano"], ["Quarto: 3"]);
  tira("Paciente: João Pedro Silva: 12 anos", ["João", "Pedro", "Silva"], ["Paciente: [dado pessoal removido]: 12 anos"]);
  tira("Dr. Odalino Convênio: Unimed", ["Odalino", "Unimed"], ["Convênio:"]);
});

test("item 3: \"Dr. X\" no meio de resposta longa sem pontuação tira só o nome", () => {
  const resto = " sobre o treino e ele disse que posso voltar a fazer agachamento livre com carga moderada desde que eu aqueça bem "
    + "antes e pare se sentir dor no joelho direito durante a execução e depois siga com leg press e cadeira extensora sem pressa";
  for (const [trat, nome] of [["Dr. ", "Odalino Quintanilha"], ["Dr ", "Odalino Quintanilha"], ["dr. ", "odalino quintanilha"], ["Dra. ", "Zuleica"]]) {
    const s = `Falei com o ${trat}${nome}${resto}`;
    const r = filtrarPiiIa(s);
    for (const w of nome.split(" ")) assert.ok(!r.texto.includes(w), `"${s}" → "${r.texto}"`);
    assert.ok(r.texto.startsWith(`Falei com o ${trat}[`), r.texto);
    assert.ok(r.texto.endsWith(`removido]${resto}`), `o resto inteiro ficou: "${r.texto}"`);
    assert.equal(r.total, 1, `um marcador só: "${r.texto}"`);
  }
});

test("item 4: \"LIMA, LIMÃO\" em caixa alta é alimento (fica); laudo em caixa alta continua saindo", () => {
  for (const s of ["LIMA, LIMÃO", "SUCO: LIMA, LIMÃO E LARANJA", "COSTA, FEIJÃO E ARROZ"]) fica(s);
  tira("QUINTANILHA, ZULEICA\tGlicose 92 mg/dL", ["QUINTANILHA", "ZULEICA"], ["Glicose 92 mg/dL"]);
  tira("SILVA, ODALINO", ["SILVA", "ODALINO"], ["[nome removido]"]);
});
