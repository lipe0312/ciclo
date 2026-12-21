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

// ---- item 3: rótulo de nome com valor minúsculo que não foi cortado (só no laudo; revisão: em nota é falso positivo) ----
test("item 3: no laudo, paciente: zuleica quintanilha é suspeito (na linha que vai ou na que fica de fora)", () => {
  assert.equal(reduzirLaudo("Glicose 92 mg/dL paciente: zuleica quintanilha").suspeito, true);
  assert.equal(reduzirLaudo("Glicose 92 mg/dL Nome:\tzuleica de quintanilha").suspeito, true);
  const fora = reduzirLaudo("paciente: zuleica quintanilha\nGlicose 92 mg/dL 70 a 99");
  assert.equal(fora.suspeito, false); assert.equal(fora.suspeitoFora, true);
  for (const s of ["Glicose 92 mg/dL paciente: em jejum de 8 horas", "Glicose 92 mg/dL | paciente: afebril", "Glicose 92 mg/dL paciente: [dado pessoal removido]",
    "Glicose 92 mg/dL paciente: refere dor lombar"])
    assert.equal(reduzirLaudo(s).suspeito, false, s);
});
test("revisão item 1: rótulo de nome + texto minúsculo em nota comum NÃO dá 422", () => {
  for (const s of ["paciente: dormiu mal", "mãe: liguei pra ela hoje", "Senhora: ótima aula", "cliente: academia nova", "Convênio: PlanoX  Saúde",
    "paciente: zuleica quintanilha", "Nome: treino de perna", "a paciente relatou dor", "Médico: pediu exame de sangue"])
    assert.equal(suspeitaPii(f(s)), false, s);
});
test("revisão item 4: rótulo de médico e 4+ espaços depois do ':' também valem no laudo", () => {
  assert.equal(reduzirLaudo("Glicose 92 mg/dL Médico: zuleica quintanilha").suspeito, true);
  assert.equal(reduzirLaudo("Glicose 92 mg/dL paciente:      zuleica quintanilha").suspeito, true);
  assert.equal(reduzirLaudo("Glicose 92 mg/dL Solicitante: pediu jejum").suspeito, false);
});

test("revisão item 2: sobrenome minúsculo com conector e separador espaço + tabulação", () => {
  pego("Paciente: Maria     de quintanilha", "quintanilha");
  assert.equal(suspeitaPii("[nome removido] \t   Silva"), true);
  assert.equal(f("Paciente: Maria \t   Silva"), "Paciente: [dado pessoal removido]");
  assert.equal(suspeitaPii(f("Paciente: Maria de jejum")), false);
  assert.equal(suspeitaPii("Convênio: [dado pessoal removido]  Saúde"), false, "marcador de convênio não é nome");
});
test("revisão item 3: o nome para antes da coluna de analito (palavra seguida de número)", () => {
  assert.equal(f("Paciente: Maria     Transferrina 220 mg/dL"), "Paciente: [dado pessoal removido]     Transferrina 220 mg/dL");
  assert.equal(f("Paciente: Maria\tSilva\tTransferrina\t220 mg/dL"), "Paciente: [dado pessoal removido]\tTransferrina\t220 mg/dL");
  assert.equal(f("Glicose 92 mg/dL Maria Silva  Transferrina 220 mg/dL"), "Glicose 92 mg/dL [nome removido]  Transferrina 220 mg/dL");
  assert.equal(suspeitaPii(f("Paciente: Maria     Transferrina 220 mg/dL")), false);
  const r = reduzirLaudo("Paciente: Maria Silva     Transferrina 220 mg/dL 200 a 360");
  assert.ok(r.texto.includes("Transferrina 220 mg/dL"), r.texto); assert.ok(!r.texto.includes("Silva"), r.texto);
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
test("revisão item 5: com suspeita, o aviso único junta os outros motivos (linha de fora suspeita, sem resultado)", () => {
  const t = previaPiiExame({ total: 1, tipos: ["cpf"] }, { suspeito: true, suspeitoFora: true, semResultado: true });
  assert.match(t, /^Removemos 1 dado pessoal do seu exame \(CPF\), mas sobrou o que parece o nome de uma pessoa \(.*“Nome:”.*\)\./); // #355 cita os formatos
  assert.match(t, /Outra linha que ficou de fora também parecia ter um nome; ela não vai\./);
  assert.match(t, /Também não achamos linhas de resultado/); assert.match(t, /Cancele, tire o nome e cole o trecho dos resultados do laudo\.$/);
  assert.ok(!/Confira/.test(t), t);
});
