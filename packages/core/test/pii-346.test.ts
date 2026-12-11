// #346 Acompanhamento da #313: "SOBRENOME, PRENOME", espaço Unicode como separador, "Sra. zuleica" minúsculo, o caminho
// da IA também passa pela suspeita e a meta de desempenho reconciliada. Cada caso positivo falhava no código da #313.
// Todos os nomes são INVENTADOS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarPii, filtrarPiiIa, reduzirLaudo, suspeitaPii } from "../src/pii.ts";

const f = (s: string) => filtrarPii(s).texto;
/** Pego = cortado pelo filtro OU, se algo sobrou, marcado como suspeito (o Worker recusa com 422). */
const pego = (s: string, proibido: string) => {
  const t = f(s);
  assert.ok(!t.toLowerCase().includes(proibido.toLowerCase()) || suspeitaPii(t), `"${s}" → "${t}" passou sem corte nem suspeita`);
};
const idem = (s: string) => assert.equal(filtrarPii(f(s)).total, 0, `idempotente: ${s}`);
/** Nem corta nem dá suspeita (nota comum fica como está). */
const fica = (s: string) => { assert.equal(f(s), s, s); assert.equal(suspeitaPii(s), false, `suspeito: ${s}`); };

// ---- item 1: SOBRENOME, PRENOME ----
test("item 1: SILVA, MARIA e Silva, Maria Souza saem inteiros", () => {
  assert.equal(f("SILVA, MARIA"), "[nome removido]");
  assert.equal(f("Silva, Maria Souza"), "[nome removido]");
  assert.equal(f("Glicose 92 mg/dL SILVA, MARIA"), "Glicose 92 mg/dL [nome removido]");
  for (const [s, w] of [["SILVA, MARIA", "SILVA"], ["Silva, Maria Souza", "Silva"], ["Paciente: Silva, Maria", "Maria"], ["Paciente: SILVA, MARIA", "MARIA"],
    ["Dra. Pereira, Odete", "Odete"]]) { pego(s, w); idem(s); }
  assert.equal(f("Paciente: Silva, Maria"), "Paciente: [dado pessoal removido]");
});
test("item 1: frase comum com vírgula não vira nome", () => {
  for (const s of ["Supino, máquina", "Supino, Maria", "Obrigado, Maria", "Hoje, Maria e eu treinamos", "Ok, Ana", "OK, ANA",
    "Peito, Ombro, Tríceps", "Glicose, Colesterol Total, TSH", "Rosca Scott, Supino Reto", "Bom, Ana disse que sim", "GLICOSE, ANA", "OBRIGADO, MARIA", "ATENÇÃO, MARIA",
    "Paciente: Fulano, CPF [CPF removido]".replace("Fulano", "[dado pessoal removido]")]) fica(s);
  assert.equal(f("Silva, Glicose 92 mg/dL"), "Silva, Glicose 92 mg/dL");
});

// ---- item 2: espaço Unicode ----
test("item 2: espaço Unicode (U+2002, U+2003, fino, NBSP, ideográfico) separa as palavras do nome", () => {
  assert.equal(f("Maria\u2003Silva"), "[nome removido]");
  assert.equal(f("Maria\u2002Silva"), "[nome removido]");
  assert.equal(f("Paciente:\u2003Maria\u2003Silva"), "Paciente: [dado pessoal removido]");
  assert.equal(f("Glicose 92 mg/dL\u3000Maria\u205fSilva"), "Glicose 92 mg/dL [nome removido]");
  assert.equal(f("Dra.\u2009Odete Pereira"), "Dra. [dado pessoal removido]");
  for (const [s, w] of [["Maria\u2003Silva", "Silva"], ["Sra.\u00a0Zuleica", "Zuleica"], ["Sra.\u202fzuleica", "zuleica"], ["SILVA,\u2003MARIA", "MARIA"]]) { pego(s, w); idem(s); }
  assert.equal(suspeitaPii("Sra.\u00a0Zuleica"), true, "suspeita direta, sem passar pelo filtro");
});
test("item 2: termo de treino com espaço Unicode continua fora do nome", () => {
  assert.equal(f("Supino\u2003Reto 3x10"), "Supino Reto 3x10");
  assert.equal(suspeitaPii("Supino\u2003Reto 3x10"), false);
  assert.equal(f("Hemoglobina\u2003\u200313,5 g/dL"), "Hemoglobina  13,5 g/dL");
});

// ---- item 3: tratamento + nome minúsculo ----
test("item 3: Sra. zuleica e senhora zuleica (minúsculas) são suspeitos", () => {
  for (const s of ["Sra. zuleica", "senhora zuleica", "Srta. zuleica quintanilha", "falei com a sra. zuleica hoje", "Sr. zacarias", "SENHORA zuleica"])
    assert.equal(suspeitaPii(f(s)), true, s);
});
test("item 3: tratamento seguido de verbo, adjetivo ou artigo não é suspeito", () => {
  for (const s of ["a senhora disse que estava bem", "Senhora disse que sim", "senhora da academia", "uma senhora simpática me ajudou",
    "o senhor pediu o aparelho", "Sr. está?", "o dr. disse para descansar", "dr disse ok", "a paciente relatou dor", "essa senhora treina cedo", "Senhora sente dor no ombro", "a senhora consegue fazer",
    "Se a senhora sentir dor, pare", "a senhora usa o banco",
    "senhora idosa no leg press", "Senhora: ótima aula", "a senhora chegou cedo", "o senhor saiu antes"])
    assert.equal(suspeitaPii(f(s)), false, s);
});

// ---- item 5: caminho da IA ----
test("item 5: texto da IA com nome de terceiro sai limpo, sem lançar", () => {
  for (const [s, w] of [["Fale com a Sra. zuleica amanhã", "zuleica"], ["Dr Zuleica Quintanilha pediu repouso", "Quintanilha"], ["senhora zuleica ligou", "zuleica"],
    ["Combine com Sra.\u00a0Zuleica Brandão", "Brandão"], ["Paciente: Maria\t\t\t\t\tSilva", "Silva"]]) {
    const r = filtrarPiiIa(s);
    assert.ok(!r.texto.toLowerCase().includes(w.toLowerCase()), `${s} → ${r.texto}`);
    assert.equal(suspeitaPii(r.texto), false, `${s} → ${r.texto}`);
    assert.ok(r.removidos.nome + r.removidos.medico >= 1, s);
  }
  assert.equal(filtrarPiiIa("Dr Zuleica Quintanilha pediu repouso").texto, "Dr [nome removido] pediu repouso");
  assert.equal(filtrarPiiIa("[nome removido]   Silva   Souza").texto, "[nome removido]   [nome removido]");
});
test("item 5: texto da IA sem nome passa igual (e com a conta, os dados dela saem)", () => {
  for (const s of ["Supino 3x10 com 20 kg", "o dr. disse para descansar", "Hoje, Maria e eu treinamos", "a senhora disse que estava bem"])
    assert.equal(filtrarPiiIa(s).texto, s, s);
  const r = filtrarPiiIa("Bom treino, Joélia! A Sra. zuleica volta amanhã.", { conta: { nome: "Joélia" } });
  assert.equal(r.texto, "Bom treino, [nome removido]! A Sra. [nome removido] volta amanhã.");
});

// ---- revisão dupla da #346 ----
test("revisão 1: conta chamada Maria não quebra a inversão (Silva, Maria Souza sai inteiro)", () => {
  const conta = { nome: "Maria" };
  for (const s of ["Silva, Maria Souza", "Silva, Maria", "SILVA, MARIA"]) {
    const t = filtrarPii(s, { conta }).texto;
    assert.equal(t, "[nome removido]", `${s} → ${t}`); assert.equal(filtrarPii(t, { conta }).total, 0);
  }
});
test("revisão 2: dois espaços depois da vírgula ligam; caixa alta fora da lista de sobrenomes não liga", () => {
  assert.equal(f("SILVA,  MARIA"), "[nome removido]");
  assert.equal(f("Silva,  Maria Souza"), "[nome removido]");
  assert.equal(f("Silva,\tMaria"), "Silva,\tMaria", "tabulação é outra coluna");
});
test("revisão 3: artigo antes de senhora não esconde o nome; verbo no presente não é nome", () => {
  for (const s of ["Fale com a senhora zuleica amanhã", "a senhora zuleica ligou", "essa senhora zuleica"]) assert.equal(suspeitaPii(f(s)), true, s);
});
test("revisão 4 e 5: o trecho removido pega o nome inteiro e só ele (não corta letra nem atravessa a frase)", () => {
  assert.equal(filtrarPiiIa("Sra. zuleica  quintanilha veio").texto, "Sra. [nome removido] veio");
  assert.equal(filtrarPiiIa("Sra. zuleica\tquintanilha veio").texto, "Sra. [nome removido] veio");
  assert.equal(filtrarPiiIa("Dr Odalina: retorno").texto, "Dr [nome removido]: retorno");
  assert.equal(filtrarPiiIa("Dr Odalina. Supino Reto 3x10").texto, "Dr [nome removido]. Supino Reto 3x10");
  assert.equal(filtrarPiiIa("Dr Odalina Vasconcelos, Supino Reto").texto, "Dr [nome removido], Supino Reto");
  assert.equal(f("Dr. Odalina Pereira. Supino Reto 3x10"), "Dr. [dado pessoal removido]. Supino Reto 3x10");
  assert.equal(f("Dr. J. Pereira"), "Dr. [dado pessoal removido]", "inicial com ponto continua no nome");
});
test("revisão 6: nome achado pela suspeita também leva a data antiga da mesma linha", () => {
  const r = filtrarPiiIa("Sra. zuleica 12/04/1980", { hoje: Date.UTC(2026, 11, 11) });
  assert.equal(r.texto, "Sra. [nome removido] [nascimento removido]");
  assert.equal(r.removidos.nascimento, 1);
  assert.equal(filtrarPiiIa("Glicose 92 mg/dL em 12/04/2026", { hoje: Date.UTC(2026, 11, 11) }).texto, "Glicose 92 mg/dL em 12/04/2026");
});
test("revisão 8: caractere invisível (U+200B, U+2060, U+00AD, U+FEFF) não esconde o nome", () => {
  for (const z of ["​", "⁠", "­", "﻿"]) {
    pego(`Sra.${z}Zuleica`, "Zuleica");
    assert.equal(suspeitaPii(`Sra.${z}Zuleica`), true, `suspeita direta: ${JSON.stringify(z)}`);
    assert.equal(f(`Ma${z}ria Silva`), "[nome removido]", JSON.stringify(z));
  }
});
test("revisão 9: palavra comum depois de Sr./Sra. na resposta da IA fica", () => {
  for (const s of ["Sra. mais leve no leg", "Sr. menos carga", "senhora consegue", "Sr. obrigado", "Sra. bem melhor hoje", "Sr. sobre o treino", "senhor entende"])
    assert.equal(filtrarPiiIa(s).texto, s, s);
});

// ---- item 7: meta de desempenho reconciliada ----
// A meta "< 5 ms" do brief da #231 vale para filtrarPii em 60 mil caracteres (EXAM_MAX_TEXT, o maior texto que o Worker
// aceita; ~2 ms no Mac). O pior caso de ~45 ms é reduzirLaudo (filtro + lista de permitidos + suspeita duas vezes) em
// 256 KB, que só serve para provar o crescimento linear: nenhuma entrada real chega a esse tamanho. Meta realista,
// medida à mão no Mac (M-series): filtrarPii 60 mil ≤ 5 ms; reduzirLaudo 60 mil ≤ 15 ms; reduzirLaudo 256 KB ≤ 60 ms.
// Medido na #346 (melhor de 3 rodadas, antes → depois): filtrarPii 60 mil ~1,9 → ~1,9 ms; reduzirLaudo 256 KB oscila entre
// 18 e 46 ms nos dois lados (a carga de fundo domina: sem piora mensurável); reduzirLaudo 60 mil ~5 ms; filtrarPiiIa 60 mil ~5 ms (com suspeita
// roda o filtro 2 vezes). Nome que engloba nome da conta é linear (mapa por início, sem varrer a lista).
// A CI só confere tetos frouxos (carga de fundo); os tempos reais saem no console.
const encher = (base: string, n: number) => { let s = ""; while (s.length < n) s += base; return s.slice(0, n); };
const melhor = (fn: () => unknown, vezes = 5) => { for (let i = 0; i < 2; i++) fn(); let m = Infinity; for (let i = 0; i < vezes; i++) { const a = performance.now(); fn(); m = Math.min(m, performance.now() - a); } return m; };
test("item 7: tempos com as regras novas (tetos frouxos; meta realista no comentário)", () => {
  const base = "Paciente: Maria Silva\tSexo: F\nGlicose 92 mg/dL 70 a 99\nSILVA, MARIA\tHemoglobina 13,5 g/dL\nSra. zuleica\u2003Dr. Odete Pereira\n"
    + "Supino, máquina 3x10 com 20 kg\nColesterol Total 180 mg/dL\n";
  const s60 = encher(base, 60_000), s256 = encher(base, 256 * 1024);
  const filtro60 = melhor(() => filtrarPii(s60)), laudo60 = melhor(() => reduzirLaudo(s60)), laudo256 = melhor(() => reduzirLaudo(s256), 3);
  const ia60 = melhor(() => filtrarPiiIa(s60));
  console.log(`pii-346: filtrarPii 60 mil ${filtro60.toFixed(1)} ms · reduzirLaudo 60 mil ${laudo60.toFixed(1)} ms · 256 KB ${laudo256.toFixed(1)} ms · filtrarPiiIa 60 mil ${ia60.toFixed(1)} ms`);
  assert.ok(filtro60 < 200 && laudo60 < 300 && ia60 < 400, `60 mil: ${filtro60.toFixed(1)}/${laudo60.toFixed(1)}/${ia60.toFixed(1)} ms`);
  assert.ok(laudo256 < 1500, `256 KB: ${laudo256.toFixed(1)} ms`);
  for (const p of ["Sra. a ", "SILVA, ", "Silva, Maria, ", "\u2003", "senhora ", "[nome removido] Silva ", "Silva, Maria ", "Ana Maria\n", "\u200b"]) {
    const conta = { nome: "Maria" };
    const ms = melhor(() => { const t = encher(p, 60_000); filtrarPii(t, { conta }); suspeitaPii(t); filtrarPiiIa(t, { conta }); }, 2);
    assert.ok(ms < 600, `"${p}": ${ms.toFixed(1)} ms`);
  }
  // revisão: nome solto que engloba o nome da conta não pode varrer a lista de trechos (quadrático: razão ~16)
  const conta = { nome: "Maria" }, a64 = encher("Ana Maria\n", 64 * 1024), a256 = encher("Ana Maria\n", 256 * 1024);
  let razao = Infinity;
  for (let r = 0; r < 3 && razao >= 8; r++) razao = Math.min(razao, melhor(() => filtrarPii(a256, { conta }), 3) / melhor(() => filtrarPii(a64, { conta }), 3));
  assert.ok(razao < 8, `nome da conta englobado: razão ${razao.toFixed(1)} (linear ~4)`);
});
