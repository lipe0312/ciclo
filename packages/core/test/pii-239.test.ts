// #239 Acompanhamento da #231: variações de nome que ainda escapavam do filtro e do suspeitaPii. Cada caso abaixo
// falhava no código da #231. Todos os nomes são INVENTADOS para o teste.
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

// ---- item 1: nome separado por tabulação ou dois espaços ----
test("item 1: nome separado por tabulação na linha de resultado sai inteiro", () => {
  assert.equal(f("Glicose 92 mg/dL\tMaria\tSilva"), "Glicose 92 mg/dL\t[nome removido]");
  idem("Glicose 92 mg/dL\tMaria\tSilva");
});
test("item 1: nome separado por dois espaços na linha de resultado sai inteiro", () => {
  assert.equal(f("Glicose 92 mg/dL  Maria  Silva"), "Glicose 92 mg/dL  [nome removido]");
  idem("Glicose 92 mg/dL  Maria  Silva");
});
test("item 1: espaço e tabulação misturados, e no laudo o resultado fica", () => {
  assert.equal(f("Ferritina 85 ng/mL \t Odete  Pereira Lima"), "Ferritina 85 ng/mL \t [nome removido]");
  const r = reduzirLaudo("Glicose 92 mg/dL 70 a 99\tMaria\tSilva\nData da coleta: 20/11/2026");
  assert.equal(r.texto, "Glicose 92 mg/dL 70 a 99\t[nome removido]\nData da coleta: 20/11/2026");
  assert.equal(r.suspeito, false);
});
test("item 1: quebra de linha continua separando (uma palavra por linha não vira nome)", () => {
  assert.equal(f("Maria\nSilva"), "Maria\nSilva");
});

// ---- item 2: tratamento + nome minúsculo; Dra. sem espaço; rótulo + nome minúsculo; nome com hífen ----
test("item 2: nome minúsculo depois de tratamento (Sr. joão) é suspeito", () => {
  pego("Sr. joão", "joão");
  pego("falei com o Sr. joão silva ontem", "joão");
  pego("a sra. maria ligou", "maria");
  pego("consulta com dr joao amanha", "joao");
  assert.equal(suspeitaPii(f("Sr. joão")), true);
});
test("item 2: Dra.Odete Pereira (sem espaço depois do ponto) é cortado", () => {
  assert.equal(f("Dra.Odete Pereira"), "Dra.[dado pessoal removido]");
  assert.equal(f("pedido da Dra.Odete Pereira Glicose 92 mg/dL"), "pedido da Dra.[dado pessoal removido] Glicose 92 mg/dL");
  assert.equal(suspeitaPii(f("Dra.Odete Pereira")), false);
  idem("Dra.Odete Pereira");
});
test("item 2: Sra.Odete e dra.odete (sem espaço) são suspeitos", () => {
  pego("Sra.Odete ligou", "odete");
  pego("dra.odete mandou parar", "odete");
  assert.equal(suspeitaPii("Sra.Odete ligou"), true);
});
test("item 2: rótulo + nome minúsculo (paciente: joao silva) é cortado", () => {
  assert.equal(f("paciente: joao silva"), "paciente: [dado pessoal removido]");
  assert.equal(f("Nome: maria da silva souza\nGlicose 92 mg/dL"), "Nome: [dado pessoal removido]\nGlicose 92 mg/dL");
  assert.equal(f("paciente: joao silva hemoglobina 13,5 g/dL"), "paciente: [dado pessoal removido] hemoglobina 13,5 g/dL");
  idem("paciente: joao silva");
});
test("item 2: nome com hífen (Maria-Silva Souza) é cortado", () => {
  assert.equal(f("Maria-Silva Souza"), "[nome removido]");
  assert.equal(f("consulta com Ana-Clara Souza amanhã"), "consulta com [nome removido] amanhã");
  assert.equal(f("Glicose 92 mg/dL Maria-Silva Souza"), "Glicose 92 mg/dL [nome removido]");
  idem("Maria-Silva Souza");
});

// ---- revisão do guarda: rótulo e "Dr." também atravessam tabulação e espaço duplo (o sobrenome não pode sobrar) ----
const VAZAVAM: [string, string][] = [
  ["Paciente: Maria  Silva", "Paciente: [dado pessoal removido]"],
  ["\tPaciente:\tMaria\tSilva", "\tPaciente:\t[dado pessoal removido]"],
  ["Dra. Odete  Pereira", "Dra. [dado pessoal removido]"],
  ["Dr.Odete\tPereira", "Dr.[dado pessoal removido]"],
  ["paciente: joao  silva", "paciente: [dado pessoal removido]"],
];
for (const [s, esperado] of VAZAVAM) {
  test(`revisão: "${s.replace(/\t/g, "\\t")}" sai inteiro em texto livre e na linha de resultado`, () => {
    assert.equal(f(s), esperado);
    idem(s);
    const linha = `Glicose 92 mg/dL 70 a 99  ${s.trim()}`;
    const r = reduzirLaudo(linha);
    for (const w of ["Silva", "silva", "Pereira"]) assert.ok(!r.texto.includes(w), `${linha} → ${r.texto}`);
    assert.ok(r.texto.startsWith("Glicose 92 mg/dL 70 a 99"), r.texto);
    assert.equal(r.suspeito, false, r.texto);
    assert.equal(reduzirLaudo(r.texto).pii.total, 0, "idempotente");
  });
}
test("revisão: o campo do rótulo para no próximo termo depois da tabulação (Sexo, Laboratório, analito, letra solta)", () => {
  assert.equal(f("Nome\tLuciana Ribeiro\tSexo\tF"), "Nome\t[dado pessoal removido]\tSexo\tF");
  assert.equal(f("Paciente: Maria Silva\tF\t45 anos"), "Paciente: [dado pessoal removido]\tF\t45 anos");
  assert.equal(f("Paciente: Maria Silva  Glicose 92 mg/dL"), "Paciente: [dado pessoal removido]  Glicose 92 mg/dL");
  assert.equal(f("Paciente: Maria Silva\tLaboratório Central"), "Paciente: [dado pessoal removido]\tLaboratório Central");
});
test("revisão: letra solta e analito com hífen ou capitalizado não entram no nome solto", () => {
  assert.equal(f("Vitamina D  Maria  Costa"), "Vitamina D  [nome removido]");
  assert.equal(f("Pró-BNP\tAna\tSouza"), "Pró-BNP\t[nome removido]");
  assert.equal(f("Teste  Ergométrico  Maria  Silva"), "Teste  Ergométrico  [nome removido]");
  assert.equal(f("Pró-BNP Ana Souza"), "Pró-BNP [nome removido]");
  assert.equal(f("Vitamina D Maria Costa"), "Vitamina D [nome removido]");
});

// ---- anti falso positivo ----
test("termos clínicos e de treino comuns NÃO são cortados nem viram suspeitos", () => {
  for (const s of [
    "Hemoglobina\t13,5\tg/dL\t12,0 a 15,5", "T4 Livre  1,2 ng/dL  0,7 a 1,8", "Proteína C Reativa\t0,3 mg/L", "Gama-GT\t30 U/L",
    "Anti-HBs  Reagente", "Pró-BNP  45 pg/mL", "Vitamina D\t32 ng/mL", "Glicose  Jejum  92 mg/dL", "Colesterol Total\tHDL\tLDL",
    "Supino Reto\tRosca Scott", "Leg Press  4x12", "Puxada Alta  Remada Baixa", "Elevação Lateral\tCrucifixo",
    "o dr. disse para descansar", "dr disse ok", "a paciente relatou dor", "paciente: em jejum de 8 horas", "Sr 0,5 mg/dL",
    "Dra.", "Sra. [dado pessoal removido]", "Dr.[dado pessoal removido]", "Ácido Úrico\t5,1 mg/dL", "Tempo de Protrombina  12 s",
    "Vitamina D  Maria", "Pró-BNP\tAna", "Teste  Ergométrico  Maria", "Anti-HBs\tAna", "Raio-X  Ana",
  ]) {
    assert.equal(f(s), s, s);
    assert.equal(suspeitaPii(s), false, `suspeito: ${s}`);
  }
  const r = reduzirLaudo("Hemoglobina\t13,5\tg/dL\t12,0 a 15,5\nT4 Livre  1,2 ng/dL  0,7 a 1,8\nGama-GT\t30 U/L");
  assert.equal(r.texto, "Hemoglobina\t13,5\tg/dL\t12,0 a 15,5\nT4 Livre  1,2 ng/dL  0,7 a 1,8\nGama-GT\t30 U/L");
  assert.equal(r.pii.total, 0); assert.equal(r.suspeito, false);
});

// ---- item 5: título da prévia no caso suspeito ----
test("item 5: com suspeita, o título da prévia não diz que não encontrou dado pessoal", () => {
  const t0 = previaPiiExame({ total: 0, tipos: [] }, true), t1 = previaPiiExame({ total: 1, tipos: ["nome"] }, true);
  for (const t of [t0, t1]) assert.ok(!/Não encontramos/.test(t), t);
  assert.match(t0, /nome de uma pessoa/); assert.match(t1, /^Removemos 1 dado pessoal do seu exame \(nome\)/);
  assert.equal(previaPiiExame({ total: 0, tipos: [] }), "Não encontramos dado pessoal. Confira antes de enviar.", "sem suspeita: igual à #166");
});
