// #166 S-02 Filtro de dado pessoal na entrada (D14). Corpus de laudos INVENTADOS em fixtures/laudos/ (nomes "Fulano de
// Tal"); CPF e CNS válidos são GERADOS aqui pelo algoritmo (nunca de pessoa real). Para cada laudo: nenhum identificador
// sobra e todos os valores de resultado continuam lá. Mais casos de borda, falsos positivos de treino, idempotência,
// desempenho (linearidade e tetos frouxos; ms reais no console) e entradas patológicas (ReDoS).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { textoDosItens } from "../src/pdf-texto.ts";
import { avisoPii, campoPii, cortarPii, descreverPii, filtrarPii, juntarPii, partesPii, previaPiiExame, resumoPii } from "../src/pii.ts";
import type { TipoPii } from "../src/pii.ts";

// ---- geradores (algoritmo público dos dígitos verificadores) ----
function cpfDe(base9: string): string {
  const d = base9.split("").map(Number);
  const dv = (arr: number[]) => { const p0 = arr.length + 1; const s = arr.reduce((a, x, i) => a + x * (p0 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(d), d2 = dv([...d, d1]);
  return base9 + d1 + d2;
}
const mascara = (c: string) => `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;
/** CNS provisório (começa com 7, 8 ou 9) com soma ponderada (pesos 15…1) múltipla de 11. */
function cnsDe(prefixo: string): string {
  for (let k = 0; k < 10; k++) {
    const p = prefixo.slice(0, 13) + k;
    const s = p.split("").reduce((a, x, i) => a + Number(x) * (15 - i), 0);
    const d = (11 - (s % 11)) % 11;
    if (d < 10) return p + d;
  }
  throw new Error("sem dígito");
}
const espacado = (c: string) => `${c.slice(0, 3)} ${c.slice(3, 7)} ${c.slice(7, 11)} ${c.slice(11)}`;

const CPF_A = cpfDe("529982247"), CPF_B = cpfDe("111444777"), CPF_C = cpfDe("390533447");
const CNS_A = cnsDe("70000000000001"), CNS_B = cnsDe("89800100000964");
const errado = (c: string) => c.slice(0, -1) + ((Number(c.at(-1)) + 1) % 10);

const LAUDOS_DIR = new URL("./fixtures/laudos/", import.meta.url);
const ler = (nome: string) => readFileSync(new URL(nome, LAUDOS_DIR), "utf8")
  .replaceAll("{{CPF_MASC}}", mascara(CPF_A)).replaceAll("{{CPF}}", CPF_B)
  .replaceAll("{{CNS_ESP}}", espacado(CNS_A)).replaceAll("{{CNS}}", CNS_B);

/** Para cada laudo: o que NÃO pode sobrar e o que TEM de continuar (valores de resultado, datas de coleta, referências). */
const CORPUS: { arq: string; some: string[]; fica: string[] }[] = [
  {
    arq: "1-hemograma.txt",
    some: ["FULANO", "01/02/1990", mascara(CPF_A), "00.000.000-0", "Beltrano", "12345", "UNIMED-FICTICIA", "0001 2345 6789 0123", "20261127001", "3000-0000"],
    fica: ["HEMOGRAMA COMPLETO", "Hemácias 5,12 milhões/mm³ 4,50 a 5,90", "Hemoglobina 15,3 g/dL 13,5 a 17,5", "Hematócrito 45,1 % 41,0 a 53,0", "VCM 88,1 fL 80,0 a 100,0",
      "Leucócitos 6.800 /mm³ 4.000 a 11.000", "Plaquetas 250.000 /mm³ 150.000 a 450.000", "Data da coleta: 20/11/2026", "Sexo: Masculino"],
  },
  {
    arq: "2-lipidograma.txt",
    some: ["Beltrana", "Ciclana", espacado(CNS_A), "Rua Inventada", "Centro", "40000-000", "exemplo.com", "9999-0000", "998877"],
    fica: ["Idade: 34 anos", "Colesterol total 182 mg/dL Desejável: < 190", "HDL 52 mg/dL > 40", "LDL 108 mg/dL < 130", "Triglicerídeos 110 mg/dL < 150", "Colesterol não-HDL 130 mg/dL"],
  },
  {
    arq: "3-glicemia.txt",
    some: ["Fulano", CPF_B, "71988887777", "98888-7777", "00012345", "778899"],
    fica: ["GLICEMIA DE JEJUM", "Resultado: 92 mg/dL", "Valores de referência: 70 a 99 mg/dL", "Resultado: 5,4 %", "Glicose média estimada: 108 mg/dL",
      "INSULINA BASAL 6,2 µUI/mL 2,6 a 24,9", "Coleta: 21/11/2026 07:15", "CNPJ 00.000.000/0001-00"],
  },
  {
    arq: "4-tsh.txt",
    some: ["Ciclana", "03/04/1985", "445566", "99887766", "Fulana", "54321", "3333-4444"],
    fica: ["TSH - HORMÔNIO TIREOESTIMULANTE", "Resultado 2,15 µUI/mL", "Referência: 0,40 a 4,50 µUI/mL", "T4 LIVRE 1,21 ng/dL 0,70 a 1,80", "Método: Quimioluminescência"],
  },
  {
    arq: "5-vitamina-d.txt",
    some: ["Fulano", "15/06/1992", "1234567890", CNS_B, "Av. Exemplo", "41000000", "BELTRANO", "123456", "556677"],
    fica: ["Hemoglobina 13,5 g/dL", "25-HIDROXIVITAMINA D", "Resultado: 32,4 ng/mL", "População saudável: > 20 ng/mL; Grupos de risco: 30 a 60 ng/mL",
      "VITAMINA B12 450 pg/mL 197 a 771", "FERRITINA 120 ng/mL 30 a 400", "Data de liberação: 22/11/2026"],
  },
];

test("geradores de teste: CPF e CNS válidos pelo algoritmo (sanidade)", () => {
  assert.equal(CPF_A, "52998224725");
  assert.equal(CNS_A.length, 15); assert.equal(CNS_B.length, 15);
});

for (const c of CORPUS) {
  test(`corpus ${c.arq}: nenhum identificador sobra e todos os valores de resultado ficam`, () => {
    const orig = ler(c.arq);
    for (const s of c.some) assert.ok(orig.includes(s), `fixture tem ${s}`);
    const r = filtrarPii(orig);
    for (const s of c.some) assert.ok(!r.texto.includes(s), `sobrou "${s}" em:\n${r.texto}`);
    for (const s of c.fica) assert.ok(r.texto.includes(s), `sumiu valor "${s}" em:\n${r.texto}`);
    assert.ok(r.total >= c.some.length - 3, `${r.total} removidos`);
    assert.ok(!orig.includes("  "), "fixture como sai do PDF, sem espaço duplo");
    assert.equal(r.total, Object.values(r.removidos).reduce((a, b) => a + b, 0));
    assert.deepEqual(filtrarPii(r.texto).texto, r.texto, "idempotente");
    assert.equal(filtrarPii(r.texto).total, 0, "marcadores nunca são pegos de novo");
  });
}

test("corpus 1: tipos contados e marcadores no lugar certo (rótulo fica, valor sai)", () => {
  const r = filtrarPii(ler("1-hemograma.txt"));
  assert.match(r.texto, /^Paciente: \[dado pessoal removido\] Data de Nascimento: \[dado pessoal removido\] Sexo: Masculino$/m);
  assert.match(r.texto, /^Médico Solicitante: Dr\. \[dado pessoal removido\] \[CRM removido\]$/m);
  assert.match(r.texto, /Tel: \[telefone removido\]/);
  assert.equal(r.removidos.nome, 1); assert.equal(r.removidos.cpf, 1); assert.equal(r.removidos.crm, 1); assert.equal(r.removidos.medico, 1);
  assert.equal(r.removidos.telefone, 1); assert.equal(r.removidos.nascimento, 1); assert.equal(r.removidos.rg, 1); assert.equal(r.removidos.convenio, 2);
  assert.equal(r.removidos.protocolo, 1);
});

// ---- casos de borda ----
const f = (s: string) => filtrarPii(s).texto;
const tipos = (s: string) => Object.entries(filtrarPii(s).removidos).filter(([, n]) => n > 0).map(([t]) => t).sort();

test("CPF: válido com e sem máscara sai; DV errado e sequência repetida ficam", () => {
  assert.equal(f(`meu cpf ${CPF_C} ok`), "meu cpf [CPF removido] ok");
  assert.equal(f(`doc ${mascara(CPF_C)}.`), "doc [CPF removido].");
  assert.equal(f(`x ${errado(CPF_C)} y`), `x ${errado(CPF_C)} y`);
  assert.equal(f(`x ${mascara(errado(CPF_C))} y`), `x ${mascara(errado(CPF_C))} y`);
  assert.equal(f("x 111.111.111-11 y"), "x 111.111.111-11 y");
  assert.equal(f("00000000000"), "00000000000");
  assert.equal(f(`CPF: ${errado(CPF_C)}`), "CPF: [dado pessoal removido]", "com rótulo sai mesmo com DV errado");
});

test("pedido de 11 dígitos que não é CPF fica; 11 dígitos soltos sem rótulo ficam (não viram telefone)", () => {
  const ped = "20261127001"; // DV não bate
  assert.notEqual(cpfDe(ped.slice(0, 9)), ped);
  assert.equal(f(`nº ${ped} coleta`), `nº ${ped} coleta`);
  const cel = "71999990001"; assert.notEqual(cpfDe(cel.slice(0, 9)), cel);
  assert.equal(f(`ligue ${cel}`), `ligue ${cel}`);
  assert.equal(f(`Tel: ${cel}`), "Tel: [telefone removido]");
  assert.equal(f(`WhatsApp ${cel}`), "WhatsApp [telefone removido]");
  assert.equal(f(`dentro de número maior 1${CPF_C}2`), `dentro de número maior 1${CPF_C}2`);
});

test("CNS: válido (com e sem espaços) sai; inválido e começo fora de 1/2/7/8/9 ficam", () => {
  assert.equal(f(`SUS ${CNS_B}`), "SUS [CNS removido]");
  assert.equal(f(`SUS ${espacado(CNS_A)} fim`), "SUS [CNS removido] fim");
  assert.equal(f(`x ${errado(CNS_B)}`), `x ${errado(CNS_B)}`);
  assert.equal(f("x 300000000000000"), "x 300000000000000");
});

test("telefone formatado com DDD válido sai; DDD inválido e valores de exame ficam", () => {
  for (const t of ["(71) 99999-0000", "71 9 9999-0000", "+55 71 99999-0000", "(11) 3333-4444", "(21)98888-1111", "71 99999 0000"])
    assert.equal(f(`fone ${t} fim`), "fone [telefone removido] fim", t);
  assert.equal(f("x (10) 99999-0000"), "x (10) 99999-0000", "DDD 10 não existe");
  assert.deepEqual(tipos("Contato: (71) 99999-0000"), ["telefone"]);
});

test("e-mail e CEP", () => {
  assert.equal(f("escreva para fulano.tal+x@exemplo.com.br."), "escreva para [e-mail removido].");
  assert.equal(f("CEP 40000-000"), "CEP [CEP removido]");
  assert.equal(f("mora no 41000-123 ali"), "mora no [CEP removido] ali");
  assert.equal(f("CEP: 41000000"), "CEP: [CEP removido]");
  assert.equal(f("passos 41000000"), "passos 41000000", "8 dígitos sem rótulo ficam");
  assert.equal(f("sem arroba @ aqui e a@b"), "sem arroba @ aqui e a@b");
});

test("CRM nas ordens comuns", () => {
  for (const t of ["CRM-BA 12345", "CRM: 12345/BA", "CRM/SP 1234567", "CRM 54321-SP", "crm ba 9876", "CRM 123456"])
    assert.equal(f(`médico ${t} fim`), "médico [CRM removido] fim", t);
  assert.equal(f("CRM 123 x"), "CRM 123 x", "menos de 4 dígitos");
});

test('rótulos: "Paciente: Fulano  Hemoglobina 13,5 g/dL" tira o nome e mantém a hemoglobina', () => {
  assert.equal(f("Paciente: Fulano  Hemoglobina 13,5 g/dL"), "Paciente: [dado pessoal removido]  Hemoglobina 13,5 g/dL");
  assert.equal(f("Paciente: Fulano de Tal Hemoglobina 13,5 g/dL"), "Paciente: [dado pessoal removido] Hemoglobina 13,5 g/dL", "sem separador, o analito e o resultado ficam");
  assert.equal(f("PACIENTE: FULANO\tGlicose 90"), "PACIENTE: [dado pessoal removido]\tGlicose 90");
  assert.equal(f("Nome: Fulano RG: 12.345 Nasc.: 01/01/1990"), "Nome: [dado pessoal removido] RG: [dado pessoal removido] Nasc.: [dado pessoal removido]");
  assert.equal(f("Mae: Ciclana | Convenio: Exemplo"), "Mae: [dado pessoal removido] | Convenio: [dado pessoal removido]", "sem acento");
  assert.equal(f("Sobrenome: Tal"), "Sobrenome: Tal", "rótulo só no começo da palavra");
  assert.equal(f("Paciente:\nHemoglobina 13,5"), "Paciente:\nHemoglobina 13,5", "não pula de linha");
  assert.equal(f("o Dr. Fulano de Tal mandou parar o agachamento"), "o Dr. [dado pessoal removido] mandou parar o agachamento");
  assert.deepEqual(tipos("Solicitante: Dra. Fulana CRM 1234"), ["crm", "medico"]);
});

test("rótulos de número (pedido, protocolo, plano, OS…) só saem com um código de 4+ dígitos", () => {
  assert.equal(f("Pedido: 778899"), "Pedido: [dado pessoal removido]");
  assert.equal(f("Pedido: troca o supino por crucifixo"), "Pedido: troca o supino por crucifixo");
  assert.equal(f("Plano: 4x por semana, 3x10"), "Plano: 4x por semana, 3x10");
  for (const s of ["Pedido: aumentar carga para 2000 g", "Plano: 3x12 com 1000 reps", "Cliente: quer treinar perna", "Mãe: ligou hoje", "Atendimento: rápido, 2000 kcal"])
    assert.equal(f(s), s, "nota de treino fica");
  assert.equal(f("Plano: Enfermaria Glicose 92"), "Plano: [dado pessoal removido] Glicose 92");
  assert.equal(f("OS: 123456  Glicose 90"), "OS: [dado pessoal removido]  Glicose 90");
});

test("falsos positivos: séries, cargas, datas, horários e valores de exame passam idênticos", () => {
  const livres = [
    "Supino 3x10 com 20 kg, depois 4 séries de 12 no crucifixo (60kg)", "agachamento 5x5 100 kg 1RM 140", "peso 82,5 kg, cintura 84 cm",
    "treinei dia 27/11/2026 das 18:30 às 19:45", "2026-11-27", "corri 5 km em 25:30, 10.000 passos", "dormi 7h, FC 62 bpm, PA 12x8",
    "Plaquetas 250.000 /mm³ 150.000 a 450.000", "Leucócitos 4.000 a 11.000", "Glicemia 92 mg/dL (70 a 99)", "Vitamina D 32,4 ng/mL; B12 450 pg/mL",
    "TSH 2,15 µUI/mL 0,40 a 4,50", "Hemácias 4,50 a 5,90 milhões/mm³", "Colesterol total 182 mg/dL", "elevação lateral 3x12-15 com 8 kg", "",
    "Referência: 70 a 99 mg/dL | Resultado: 92 | Método: enzimático", "texto sem nada pessoal, só treino de ombro e bíceps",
  ];
  for (const s of livres) { const r = filtrarPii(s); assert.equal(r.texto, s, s); assert.equal(r.total, 0, s); }
});

test("idempotência em todo o corpus e casos com marcadores digitados", () => {
  const casos = [...CORPUS.map((c) => ler(c.arq)), "Paciente: [CPF removido] Fulano", "Nome: [dado pessoal removido]", "[telefone removido] (71) 99999-0000"];
  for (const s of casos) { const a = filtrarPii(s).texto; assert.equal(filtrarPii(a).texto, a); assert.equal(filtrarPii(a).total, 0); }
  assert.equal(f("Paciente: [CPF removido] Fulano"), "Paciente: [CPF removido] [dado pessoal removido]");
});

test("resumo, descrição e aviso para a tela, sem o valor achado", () => {
  const r = filtrarPii(`Paciente: Fulano CPF ${CPF_C} Tel: (71) 99999-0000 Médico: Fulana`);
  assert.equal(r.total, 4);
  assert.deepEqual(resumoPii(r), { total: 4, tipos: ["cpf", "telefone", "nome", "medico"] });
  assert.equal(descreverPii(resumoPii(r).tipos), "CPF, telefone, nome, médico");
  assert.equal(avisoPii(resumoPii(r)), "Removemos 4 dados pessoais: CPF, telefone, nome, médico");
  assert.equal(avisoPii({ total: 1, tipos: ["telefone"] }), "Removemos 1 dado pessoal: telefone");
  assert.equal(avisoPii({ total: 0, tipos: [] }), "");
  assert.ok(!JSON.stringify(resumoPii(r)).includes(CPF_C));
  assert.deepEqual(campoPii(filtrarPii("nada")), {}, "sem nada removido, a resposta não muda");
  assert.deepEqual(campoPii(filtrarPii("Tel: (71) 99999-0000"), filtrarPii("e a@exemplo.com")), { pii: { total: 2, tipos: ["telefone", "email"] } });
  assert.deepEqual(juntarPii(filtrarPii("Paciente: Fulano"), r).tipos, ["cpf", "telefone", "nome", "medico"]);
  assert.equal(previaPiiExame(resumoPii(r)), "Removemos 4 dados pessoais do seu exame (CPF, telefone, nome, médico). Confira.");
  assert.equal(previaPiiExame({ total: 0, tipos: [] }), "Não encontramos dado pessoal. Confira antes de enviar.");
});

test("partesPii separa os marcadores para destacar na prévia", () => {
  assert.deepEqual(partesPii("a [CPF removido] b [dado pessoal removido]"), [
    { t: "a ", marca: false }, { t: "[CPF removido]", marca: true }, { t: " b ", marca: false }, { t: "[dado pessoal removido]", marca: true },
  ]);
  assert.deepEqual(partesPii("sem nada"), [{ t: "sem nada", marca: false }]);
  assert.deepEqual(partesPii("[x removido]"), [{ t: "[x removido]", marca: false }], "só os marcadores conhecidos");
});

// ---- desempenho e ReDoS ----
// A CI confere só o que não depende da máquina: crescimento LINEAR (sem backtracking catastrófico/quadrático) e tetos
// frouxos contra explosão. O orçamento real (10 ms de CPU do Worker grátis para 60 mil caracteres; ~3 ms no Mac) é
// conferido à mão/por benchmark local; os tempos medidos saem no console.log, sem assert apertado.
const EXAME_MAX = 60_000; // EXAM_MAX_TEXT
const encher = (base: string, n: number) => { let s = ""; while (s.length < n) s += base; return s.slice(0, n); };
const laudos = (n: number) => encher(CORPUS.map((c) => ler(c.arq)).join("\n\n") + "\n\n", n);

/** #275 mede as entradas intercaladas (o pico de carga de fundo pega todas, não só uma) e fica com o melhor tempo de cada. */
const medirJuntos = (xs: string[], vezes = 5) => {
  for (let i = 0; i < 3; i++) for (const x of xs) filtrarPii(x); // aquece o JIT
  const best = xs.map(() => Infinity);
  for (let i = 0; i < vezes; i++) xs.forEach((x, k) => { const a = performance.now(); filtrarPii(x); best[k] = Math.min(best[k], performance.now() - a); });
  return best;
};
/** #275 sob carga (vários checks em paralelo) uma rodada pode pegar um pico: 3 rodadas, mínimo acumulado de cada medida.
 * Não afrouxa o que prova: crescimento quadrático dá razão ~16 em toda rodada; linear dá ~4. */
const RODADAS = 3;

test("desempenho: tempo linear (256 KB / 64 KB < 8) e tetos frouxos contra explosão", () => {
  const xs = [laudos(64 * 1024), laudos(256 * 1024), laudos(EXAME_MAX), encher("Supino 3x10 com 20 kg, hemoglobina 13,5 g/dL. ", EXAME_MAX)];
  let [ms64, ms256, ms60, sem] = xs.map(() => Infinity);
  // #364 (item 6 da #339) sempre as 3 rodadas, sem parar na 1ª aprovada: um pico só no 64 KB baixava a razão e deixava
  // passar uma regressão quadrática; com o mínimo de cada medida em 3 rodadas, o pico precisa se repetir em todas
  for (let r = 0; r < RODADAS; r++) {
    const m = medirJuntos(xs);
    [ms64, ms256, ms60, sem] = [Math.min(ms64, m[0]), Math.min(ms256, m[1]), Math.min(ms60, m[2]), Math.min(sem, m[3])];
  }
  console.log(`pii: 60 mil caracteres ${ms60.toFixed(2)} ms (sem PII ${sem.toFixed(2)} ms) · 64 KB ${ms64.toFixed(2)} ms · 256 KB ${ms256.toFixed(2)} ms · razão ${(ms256 / ms64).toFixed(1)}`);
  assert.ok(ms256 / ms64 < 8, `razão ${(ms256 / ms64).toFixed(1)} (esperado ~4): crescimento não linear`);
  assert.ok(ms60 < 200 && sem < 200, `60 mil caracteres: ${ms60.toFixed(1)} ms`);
  assert.ok(ms256 < 800, `256 KB: ${ms256.toFixed(1)} ms`);
});

test("entradas patológicas não travam (tetos frouxos: 60 mil < 200 ms, 256 KB < 800 ms)", () => {
  const pat: Record<string, string> = {
    digitos: "1", arrobas: "@", letras: "a", letrasArroba: "a".repeat(60) + "@", espacos: " ", pontos: "1.", rotulos: "Paciente: ", dr: "Dr. A ",
    crm: "CRM ", tel: "(71) ", colchete: "[", nomes: "Dr. " + "Fulano ".repeat(5000),
  };
  const linhas: string[] = [];
  for (const [k, base] of Object.entries(pat)) {
    const xs = [encher(base, EXAME_MAX), encher(base, 256 * 1024)];
    let [ms60, ms256] = [Infinity, Infinity];
    // só tetos absolutos: um pico só pode reprovar (nunca esconder regressão), então parar na 1ª rodada aprovada é seguro
    for (let r = 0; r < RODADAS && !(r && ms60 < 200 && ms256 < 800); r++) { const m = medirJuntos(xs, 3); ms60 = Math.min(ms60, m[0]); ms256 = Math.min(ms256, m[1]); }
    linhas.push(`${k} ${ms60.toFixed(1)}/${ms256.toFixed(1)}`);
    assert.ok(ms60 < 200, `${k}: ${ms60.toFixed(1)} ms para 60 mil caracteres`);
    assert.ok(ms256 < 800, `${k}: ${ms256.toFixed(1)} ms para 256 KB`);
  }
  console.log(`pii patológicos (ms 60 mil/256 KB): ${linhas.join(" · ")}`);
});

test("tipos de saída: removidos tem todas as chaves e total confere", () => {
  const r = filtrarPii("nada");
  const chaves: TipoPii[] = ["cpf", "cns", "crm", "telefone", "email", "cep", "nome", "rg", "nascimento", "endereco", "convenio", "medico", "protocolo"];
  assert.deepEqual(Object.keys(r.removidos).sort(), [...chaves].sort());
  assert.equal(r.total, 0); assert.equal(r.texto, "nada");
});

test("ponta a ponta: itens do pdf.js em colunas → textoDosItens → filtrarPii; resultados ficam, identificadores saem", () => {
  const L = (a: string, b: string) => [{ str: a, hasEOL: false }, { str: b, hasEOL: true }];
  const linhas: [string, string][] = [
    ["Data de Nascimento: 01/02/1990", "Glicose 92 mg/dL"], ["Convênio: Unimed", "TSH 2,15 µUI/mL"], ["RG: 12.345.678-9", "Ferritina 120 ng/mL"],
    ["Paciente: Fulano", "Hemoglobina 13,5 g/dL"], ["Nome: Fulano", "Glicemia: 92"], [`CPF: ${mascara(CPF_C)}`, "Plaquetas 250.000 /mm³"],
  ];
  const ids = ["01/02/1990", "Unimed", "12.345.678-9", "Fulano", mascara(CPF_C)];
  const resultados = ["Glicose 92 mg/dL", "TSH 2,15 µUI/mL", "Ferritina 120 ng/mL", "Hemoglobina 13,5 g/dL", "Glicemia: 92", "Plaquetas 250.000 /mm³"];
  for (const [modo, texto] of [["colunas", textoDosItens(linhas.flatMap(([a, b]) => L(a, b)))], ["uma linha só", textoDosItens(linhas.map(([a, b]) => ({ str: `${a} ${b}`, hasEOL: true })))]]) {
    const r = filtrarPii(texto);
    for (const s of ids) assert.ok(!r.texto.includes(s), `${modo}: sobrou ${s}\n${r.texto}`);
    for (const s of resultados) assert.ok(r.texto.includes(s), `${modo}: sumiu ${s}\n${r.texto}`);
  }
});

test("CPF com espaços, NBSP no CRM e corte no limite sem partir marcador", () => {
  assert.equal(f(`doc ${CPF_C.slice(0, 3)} ${CPF_C.slice(3, 6)} ${CPF_C.slice(6, 9)} ${CPF_C.slice(9)} ok`), "doc [CPF removido] ok");
  assert.equal(f("CRM\u00a0BA\u00a012345 x"), "[CRM removido] x");
  assert.equal(cortarPii("curto", 80), "curto");
  const t = "Dr. [dado pessoal removido] e mais";
  assert.equal(cortarPii(t, 10), "Dr.", "não parte o marcador");
  assert.equal(cortarPii(t, 27), "Dr. [dado pessoal removido]");
  const longo = filtrarPii("a@b.co ".repeat(30)).texto;
  assert.ok(longo.length > 160 && cortarPii(longo, 160).length <= 160 && /removido\]$/.test(cortarPii(longo, 160)));
});

test("idempotente nos campos por rótulo: a prévia do app e o filtro do Worker dão o mesmo texto (coluna, linha, colado)", () => {
  const pares: [string, string][] = [
    ["Data de Nascimento: 01/02/1990", "Glicose 92 mg/dL"], ["RG: 12.345.678-9", "Ferritina 120 ng/mL"], ["Paciente: Fulano", "Hemoglobina 13,5 g/dL"],
    ["Nome: Fulano", "Glicemia: 92"], ["Convênio: Unimed", "TSH 2,15 µUI/mL"], ["Plano: Amil", "Ferritina 120"], ["Convênio: Bradesco Saúde", "LDL 100"],
  ];
  for (const [a, b] of pares) for (const s of [`${a}\t${b}`, `${a} ${b}`, `${a}  ${b}`, `${a}|${b}`, textoDosItens([{ str: a, hasEOL: false }, { str: b, hasEOL: true }])]) {
    const um = filtrarPii(s).texto, dois = filtrarPii(um).texto, tres = filtrarPii(dois).texto;
    assert.equal(dois, um, s); assert.equal(tres, um, s);
    assert.ok(um.includes(b.split(" ")[0]), `${s} → ${um}`);
  }
  assert.equal(f("Paciente: [CPF removido] Fulano"), "Paciente: [CPF removido] [dado pessoal removido]", "marcador de padrão ainda é pulado");
});
