// #313 Acompanhamento da #239: sobrenome antes do prenome, 5+ espaços, rótulo de nome com valor minúsculo, "Senhora:",
// e as mensagens da prévia do exame. Cada caso abaixo falhava no código da #239. Todos os nomes são INVENTADOS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarPii, previaPiiExame, reduzirLaudo, suspeitaPii } from "../src/pii.ts";

const f = (s: string) => filtrarPii(s).texto;
/** Pego = cortado pelo filtro OU, se algo sobrou, marcado como suspeito (o Worker recusa com 422). */
const pego = (s: string, proibido: string) => {
  const t = f(s);
  assert.ok(!t.toLowerCase().includes(proibido.toLowerCase()) || suspeitaPii(t), `"${s}" → "${t}" passou sem corte nem suspeita`);
};
const idem = (s: string) => assert.equal(filtrarPii(f(s)).total, 0, `idempotente: ${s}`);
const CPF = "529.982.247-25"; // CPF de exemplo (dígitos válidos, de ninguém)

// ---- item 1: sobrenome antes do prenome, separado por tabulação ou espaço duplo ----
test("item 1: Silva\\tMaria e Silva  Maria saem inteiros", () => {
  assert.equal(f("Silva\tMaria"), "[nome removido]");
  assert.equal(f("Silva  Maria"), "[nome removido]");
  assert.equal(f("Glicose 92 mg/dL\tSilva\tMaria"), "Glicose 92 mg/dL\t[nome removido]");
  assert.equal(f("Glicose 92 mg/dL  Pereira  Odete Lima"), "Glicose 92 mg/dL  [nome removido]");
  for (const s of ["Silva\tMaria", "Silva  Maria", "Glicose 92 mg/dL\tSilva\tMaria"]) { pego(s, "Silva"); idem(s); }
});
test("item 1: termo seguido de prenome com separador mole continua fora do nome", () => {
  assert.equal(f("Teste  Ergométrico  Maria  Silva"), "Teste  Ergométrico  [nome removido]");
  for (const s of ["Teste  Ergométrico  Maria", "Vitamina D  Maria", "Silva  Glicose 92 mg/dL", "Costa\tTreino"]) {
    assert.equal(f(s), s, s); assert.equal(suspeitaPii(s), false, `suspeito: ${s}`);
  }
});

// ---- item 2: 5 ou mais espaços ou tabulações entre nome e sobrenome ----
test("item 2: 5+ espaços ou tabulações não deixam o sobrenome", () => {
  assert.equal(f("Paciente: Maria     Silva"), "Paciente: [dado pessoal removido]");
  assert.equal(f("Maria\t\t\t\t\tSilva"), "[nome removido]");
  assert.equal(f("Glicose 92 mg/dL Maria          Silva"), "Glicose 92 mg/dL [nome removido]");
  assert.equal(f("Dra. Odete\t\t\t\t\t\tPereira"), "Dra. [dado pessoal removido]");
  for (const [s, w] of [["Paciente: Maria     Silva", "Silva"], ["Maria\t\t\t\t\tSilva", "Silva"], ["Dra. Odete\t\t\t\t\t\tPereira", "Pereira"]]) { pego(s, w); idem(s); }
});
test("item 2: marcador de nome seguido de palavra capitalizada é suspeito; termo, analito e rótulo não", () => {
  assert.equal(suspeitaPii("[nome removido]       Silva"), true);
  assert.equal(suspeitaPii("Paciente: [dado pessoal removido]       Silva"), true);
  assert.equal(suspeitaPii("Glicose 92 mg/dL\t[nome removido]\t\t\t\t\tSouza"), true);
  for (const s of ["Paciente: [dado pessoal removido]\tSexo\tF", "Paciente: [dado pessoal removido]  Glicose 92 mg/dL",
    "Paciente: [dado pessoal removido]       Sexo: F", "Glicose 92 mg/dL\t[nome removido]", "[nome removido]     CPF [CPF removido]",
    "Convênio: [dado pessoal removido] Saúde", "Paciente: [dado pessoal removido]\tLaboratório Central"])
    assert.equal(suspeitaPii(s), false, s);
});

// ---- item 3: rótulo de nome com valor minúsculo que não foi cortado ----
test("item 3: paciente: zuleica quintanilha é suspeito", () => {
  pego("paciente: zuleica quintanilha", "zuleica");
  assert.equal(suspeitaPii(f("paciente: zuleica quintanilha")), true);
  assert.equal(suspeitaPii(f("Nome:\tzuleica de quintanilha")), true);
  for (const s of ["paciente: em jejum de 8 horas", "paciente: [dado pessoal removido]", "Nome: treino de perna", "a paciente relatou dor"])
    assert.equal(suspeitaPii(f(s)), false, s);
});

// ---- item 4: Senhora: Ana ----
test("item 4: Senhora: Ana e Sr.: João Pereira saem", () => {
  assert.equal(f("Senhora: Ana"), "Senhora: [dado pessoal removido]");
  assert.equal(f("Sr.: João Pereira"), "Sr.: [dado pessoal removido]");
  assert.equal(f("Sra:\tOdete Lima\tGlicose 92 mg/dL"), "Sra:\t[dado pessoal removido]\tGlicose 92 mg/dL");
  for (const [s, w] of [["Senhora: Ana", "Ana"], ["Sr.: João Pereira", "João"], ["senhora: ana", "ana"]]) { pego(s, w); idem(s); }
  assert.equal(f("Sr 0,5 mg/dL"), "Sr 0,5 mg/dL");
});

// ---- itens 8 e 9: linha descartada com suspeita; CPF sozinho ----
test("item 8: linha com CPF e nome suspeito, descartada, não apaga o aviso", () => {
  const r = reduzirLaudo(`CPF ${CPF} Sr. joão`);
  assert.equal(r.texto, ""); assert.equal(r.resultados, 0);
  assert.equal(r.suspeito, false, "nada vai: não há o que bloquear por suspeita");
  assert.equal(r.suspeitoFora, true);
  const t = previaPiiExame({ total: 1, tipos: ["cpf"] }, { suspeitoFora: true, semResultado: true });
  assert.match(t, /nome de uma pessoa/); assert.match(t, /não vai/);
  const ok = reduzirLaudo(`Glicose 92 mg/dL 70 a 99\nobs: falar com Sr. joão`);
  assert.equal(ok.suspeito, false); assert.equal(ok.suspeitoFora, true);
  assert.match(previaPiiExame({ total: 0, tipos: [] }, { suspeitoFora: true }), /linha que ficou de fora/);
  assert.equal(reduzirLaudo("Glicose 92 mg/dL 70 a 99\nLaboratório Modelo").suspeitoFora, false);
});
test("item 9: CPF sozinho não diz \"Confira\" e explica o bloqueio", () => {
  const r = reduzirLaudo(`CPF ${CPF}`);
  assert.equal(r.resultados, 0); assert.equal(r.pii.total, 1);
  const t = previaPiiExame({ total: 1, tipos: ["cpf"] }, { semResultado: true });
  assert.ok(!/Confira/.test(t), t);
  assert.match(t, /^Removemos 1 dado pessoal do seu exame \(CPF\), mas não achamos linhas de resultado/);
  assert.match(t, /Cancele e cole o trecho dos resultados/);
  assert.equal(previaPiiExame({ total: 0, tipos: [] }, { semResultado: true }),
    "Não achamos linhas de resultado (analito, valor e unidade). Cancele e cole o trecho dos resultados do laudo.");
});

// ---- item 7: um aviso só na prévia ----
test("item 7: com suspeita, um texto só diz o que saiu, o que sobrou e o que fazer", () => {
  const t0 = previaPiiExame({ total: 0, tipos: [] }, { suspeito: true }), t1 = previaPiiExame({ total: 2, tipos: ["cpf", "nome"] }, { suspeito: true });
  for (const t of [t0, t1]) { assert.ok(!/Não encontramos|Confira\./.test(t), t); assert.match(t, /nome de uma pessoa/); assert.match(t, /Cancele, tire o nome/); }
  assert.match(t1, /^Removemos 2 dados pessoais do seu exame \(CPF, nome\), mas/);
  assert.equal(previaPiiExame({ total: 0, tipos: [] }, true), t0, "boolean continua valendo");
  assert.equal(previaPiiExame({ total: 1, tipos: ["nome"] }), "Removemos 1 dado pessoal do seu exame (nome). Confira.");
});
