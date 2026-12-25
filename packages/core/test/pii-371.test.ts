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

test("revisão: prenome em minúscula no campo de nome sai (filtro e IA)", () => {
  tira("Paciente: ana: 34 anos", ["ana"], [": 34 anos"]);
  tira("Cliente: marcos: 3 sessões", ["marcos"], [": 3 sessões"]);
  assert.equal(f("Paciente: obs: dormiu mal"), "Paciente: obs: dormiu mal");
});

test("revisão: espaço duplo ou tab antes de Rosa/Glória não escondem o nome", () => {
  tira("Dr. Fulano  Glória: 3", ["Glória"], [": 3"]);
  tira("Paciente: Fulano  Rosa: 12", ["Rosa"], [": 12"]);
  tira("Paciente: Fulano Rosa : 12", ["Rosa"], []);
});

test("revisão: tab (ou quebra de linha) encerra o campo de nome: o rótulo depois fica, como antes", () => {
  assert.equal(f("Paciente: Ana\tRosa: faixa elástica").includes("Rosa: faixa elástica"), true, f("Paciente: Ana\tRosa: faixa elástica"));
  assert.equal(f("Paciente: Ana\nRosa: faixa elástica").includes("Rosa: faixa elástica"), true);
});

test("revisão: 'Dr. Rosa: 3' não quebra e não deixa suspeita", () => {
  const t = f("Dr. Rosa: 3");
  assert.equal(suspeitaPii(t), false, t);
  assert.equal(filtrarPii(t).total, 0, "idempotente");
});

test("revisão: desempenho do ramo novo é linear (campo enorme e milhares de rótulos)", () => {
  const med = (s: string) => { const t = process.hrtime.bigint(); filtrarPii(s); return Number(process.hrtime.bigint() - t) / 1e6; };
  const a = med("Paciente: " + "A".repeat(50_000) + ":");
  const b = med("Paciente:Ana:".repeat(5_000));
  const c = med("Paciente:Ana:".repeat(10_000));
  assert.ok(a < 1500, `campo grande ${a} ms`);
  assert.ok(b < 1500 && c < 4000 && c < b * 6 + 50, `milhares de rótulos: ${b} ms → ${c} ms`);
});

// ---- item 1: lugar ou alimento antes do nome ----
/** Nem corta nem dá suspeita, também no caminho da IA. */
const fica = (s: string, conta?: { nome: string }) => {
  for (const [onde, t] of [["filtro", filtrarPii(s, { conta }).texto], ["IA", filtrarPiiIa(s, { conta }).texto]] as const) assert.equal(t, s, `${onde}: ${s}`);
  assert.equal(suspeitaPii(s), false, `suspeito: ${s}`);
};

test("item 1: lugar ou alimento com um prenome só, antes de dois-pontos, fica", () => {
  for (const s of ["Clínica Santa Maria: fisioterapia", "Hospital Santa Rita: consulta", "Bolo Maria: 1 fatia", "São Paulo: chuva",
    "CLÍNICA SANTA MARIA: FISIOTERAPIA", "Fui na padaria.\nTorta Maria:2 pedaços", "Santa Maria: viagem", "Academia Paulo: aberta até tarde"]) fica(s);
});

test("item 1: na dúvida corta (sobrenome, mais de um nome, palavra antes do lugar, hífen, sem dois-pontos)", () => {
  tira("Clínica Maria Silva: retorno", ["Maria", "Silva"], [": retorno"]);
  tira("Clínica Santa Maria Silva: retorno", ["Maria", "Silva"], [": retorno"]);
  tira("Bolo Maria Paula: 1 fatia", ["Maria", "Paula"], [": 1 fatia"]);
  tira("Maria Clínica Paulo: ok", ["Maria", "Paulo"], [": ok"]);
  tira("Fulano Santa Maria: ok", ["Fulano", "Maria"], [": ok"]);
  tira("Bolo Maria-Silva: 1 fatia", ["Maria", "Silva"], [": 1 fatia"]);
  tira("comi Bolo Maria hoje", ["Maria"], ["hoje"]);
  tira("Santa Maria Quintanilha: ligou", ["Maria", "Quintanilha"], [": ligou"]);
  tira("Paciente: Santa Maria: 34 anos", ["Santa", "Maria"], [": 34 anos"]);
  tira("Dr. Bolo Maria: 3", ["Maria"], [": 3"]);
});

test("item 1: o nome da própria conta sai mesmo depois de palavra de lugar", () => {
  const r = filtrarPii("Bolo Maria: 1 fatia", { conta: { nome: "Maria" } }).texto;
  assert.equal(r, "Bolo [nome removido]: 1 fatia");
});

test("item 4: \"Professor Pardal\" é limite (Pardal também é sobrenome): texto da pessoa fica suspeito (422), o da IA perde o nome", () => {
  const s = "o Professor Pardal veio";
  assert.equal(f(s), s); assert.equal(suspeitaPii(s), true);
  assert.equal(filtrarPiiIa(s).texto, "o Professor [nome removido] veio");
});

test("revisão de segurança: depois de rótulo de pessoa, de um nome ou de palavra na mesma linha, a exceção de lugar não vale", () => {
  for (const antes of ["Nome completo: ", "Acompanhante: ", "Responsável: ", "Ana Souza, ", "Ana Souza; ", "Ana Souza. ", "acompanhante ", "Nome\t", "Acompanhante:\n", "Ana Souza,\n"]) {
    const s = `${antes}Santa Maria: retorno`;
    tira(s, ["Maria"], [": retorno"]);
  }
  tira("Nome completo: Bolo Maria: 1", ["Maria"], [": 1"]);
  tira("Mãe: Santa Maria: 60 anos", ["Maria"], [": 60 anos"]);
});
