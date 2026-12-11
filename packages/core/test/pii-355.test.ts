// #355 Acompanhamento da #346: outros tratamentos (Dona, prof., enfermeira, Mrs., srª, quebra de linha), "SOBRENOME, PRENOME"
// com prenome fora da lista e sem espaço, nomes longos sem sobra, a falha fechada da IA troca só o trecho, o texto da prévia
// cita os formatos e nome raro em -e/-ar/-er/-ir depois de "senhora". Cada caso positivo falhava no código da #346; cada
// regra nova tem casos negativos de frase de treino comum. Todos os nomes são INVENTADOS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ONDE_NOME_PII, filtrarPii, filtrarPiiIa, previaPiiExame, reduzirLaudo, suspeitaPii } from "../src/pii.ts";

const f = (s: string) => filtrarPii(s).texto;
/** Pego = cortado pelo filtro OU, se algo sobrou, marcado como suspeito (o Worker recusa com 422). */
const pego = (s: string, proibido: string) => {
  const t = f(s);
  assert.ok(!t.toLowerCase().includes(proibido.toLowerCase()) || suspeitaPii(t), `"${s}" → "${t}" passou sem corte nem suspeita`);
};
/** Na resposta da IA o nome sai (sem lançar, sem sobrar suspeita) e o resto fica. */
const iaTira = (s: string, proibido: string, fica?: string) => {
  const r = filtrarPiiIa(s);
  assert.ok(!r.texto.toLowerCase().includes(proibido.toLowerCase()), `IA: "${s}" → "${r.texto}"`);
  assert.equal(suspeitaPii(r.texto), false, `IA ainda suspeita: "${s}" → "${r.texto}"`);
  if (fica) assert.ok(r.texto.includes(fica), `IA levou "${fica}": "${s}" → "${r.texto}"`);
};
const idem = (s: string) => assert.equal(filtrarPii(f(s)).total, 0, `idempotente: ${s}`);
/** Nem corta nem dá suspeita (nota comum fica como está), também no caminho da IA. */
const fica = (s: string) => {
  assert.equal(f(s), s, s); assert.equal(suspeitaPii(s), false, `suspeito: ${s}`); assert.equal(filtrarPiiIa(s).texto, s, `IA: ${s}`);
};

// ---- item 1: outros tratamentos ----
test("item 1: Dona, prof., professora, enfermeira e Mrs. antes de nome capitalizado", () => {
  for (const [s, w] of [["Dona Zuleica", "Zuleica"], ["prof. Zacarias", "Zacarias"], ["enfermeira Zuleica", "Zuleica"], ["Mrs. Smith", "Smith"],
    ["a Profa. Zuleica passou o treino", "Zuleica"], ["professora Zuleica Brandão", "Brandão"], ["o enfermeiro Zacarias mediu", "Zacarias"],
    ["falei com a Dona Zuleica hoje", "Zuleica"], ["Prof Zacarias", "Zacarias"]]) { pego(s, w); idem(s); iaTira(s, w); }
  assert.equal(filtrarPiiIa("prof. Zacarias passou supino 3x10").texto, "prof. [nome removido] passou supino 3x10");
});
test("item 1: Dra. e paciente com nome minúsculo fora da lista de prenomes", () => {
  for (const [s, w] of [["Dra. zuleica", "zuleica"], ["dr. zacarias", "zacarias"], ["a dra. zuleica mandou descansar", "zuleica"],
    ["paciente zuleica quintanilha", "quintanilha"], ["Paciente zuleica quintanilha 45 anos", "zuleica"], ["dona maria", "maria"]]) {
    pego(s, w); idem(s); iaTira(s, w);
  }
  assert.equal(filtrarPiiIa("a dra. zuleica mandou descansar").texto, "a dra. [nome removido] mandou descansar");
});
test("item 1: srª, Sr.ª, Drª e tratamento com quebra de linha antes do nome", () => {
  for (const [s, w] of [["srª zuleica", "zuleica"], ["Sr.ª Zuleica", "Zuleica"], ["Srª Zuleica", "Zuleica"], ["Sra.\nzuleica", "zuleica"],
    ["Sra.\nZuleica", "Zuleica"], ["Dra.\r\nZuleica Quintanilha", "Quintanilha"], ["Drª Zuleica", "Zuleica"], ["Dr.\nzacarias", "zacarias"]]) {
    pego(s, w); idem(s); iaTira(s, w);
    assert.equal(suspeitaPii(s), true, `suspeita direta: ${JSON.stringify(s)}`);
  }
});
test("item 1: frases comuns com os mesmos tratamentos ficam", () => {
  for (const s of ["Dona de casa, treino 3x por semana", "a dona da academia trocou o leg", "a dona disse que abre cedo", "dona do box",
    "o dr. disse para descansar", "a dra. pediu exame de sangue", "a dra. nutricionista mandou mais proteína", "o dr. ortopedista liberou",
    "a dra. recomenda descanso", "dr. de plantão", "o dr. receita dipirona", "a dra. orienta alongar", "dr. clínico geral",
    "o professor mandou 3x10", "a professora passou supino", "professor de educação física", "o prof. disse ok", "prof. da academia",
    "a enfermeira mediu a pressão", "enfermeira chefe", "dona zuleica" /* revisão 7: Dona + minúscula só com prenome comum */, "Falei com o professor. Ele passou supino", "Falei com o professor. Amanhã volto",
    "paciente diabética", "paciente em jejum", "a paciente relatou dor", "paciente refere dor no ombro", "paciente hipertensa sedentária",
    "o professor Personal mandou", "enfermeira Chefe", "Professor de Educação Física", "assisti o Mr. Olympia", "Ms. Olympia 2026", "Obrigado, Dr.\nAmanhã treino", "Sr.\n\nSupino 3x10", "senhora\nzuleica"]) fica(s);
});

// ---- item 2: SOBRENOME, PRENOME ----
test("item 2: QUINTANILHA, ZULEICA (prenome fora da lista), Silva,Maria e SILVA , MARIA saem inteiros", () => {
  assert.equal(f("QUINTANILHA, ZULEICA"), "[nome removido]");
  assert.equal(f("Glicose 92 mg/dL QUINTANILHA, ZULEICA"), "Glicose 92 mg/dL [nome removido]");
  assert.equal(f("Silva,Maria"), "[nome removido]");
  assert.equal(f("Silva,Maria Souza"), "[nome removido]");
  assert.equal(f("SILVA , MARIA"), "[nome removido]");
  assert.equal(f("QUINTANILHA , ZULEICA"), "[nome removido]");
  assert.equal(f("Paciente: SILVA , MARIA"), "Paciente: [dado pessoal removido]");
  assert.equal(f("Paciente: QUINTANILHA, ZULEICA"), "Paciente: [dado pessoal removido]");
  for (const [s, w] of [["QUINTANILHA, ZULEICA", "ZULEICA"], ["Silva,Maria", "Maria"], ["SILVA , MARIA", "MARIA"], ["BRANDÃO,ZULEICA", "ZULEICA"]]) { pego(s, w); idem(s); iaTira(s, w); }
});
test("item 2: vírgula entre palavras comuns (sem espaço ou com espaço antes) não vira nome", () => {
  for (const s of ["Supino, máquina", "OBRIGADO, MARIA", "Obrigado, Maria", "Supino,máquina", "OBRIGADO,MARIA", "OBRIGADO , MARIA", "Peito,Ombro,Tríceps",
    "COSTA, OMBRO", "LIMA, GLICOSE 92 mg/dL", "SILVA , SUPINO", "SANTOS, SEGUNDA", "Lima, Hortelã e gengibre", "Silva, Zuleica", "ROCHA, TSH 2,1",
    "Glicose,Colesterol Total"]) fica(s);
  assert.equal(f("Silva,Glicose 92 mg/dL"), "Silva,Glicose 92 mg/dL");
});

// ---- item 3: nomes muito longos ----
const LONGO = "Zuleica Quintanilha Brandão Vasconcelos Siqueira Monteiro Cavalcanti Medeiros Azevedo Rezende Coelho Farias Cunha Miranda Borges";
test("item 3: depois da 12ª palavra e de 40 caracteres o nome continua saindo", () => {
  assert.equal(f(`Paciente: ${LONGO}`), "Paciente: [dado pessoal removido]");
  assert.equal(f(`Dr. ${LONGO}`), "Dr. [dado pessoal removido]");
  assert.equal(f(`Maria ${LONGO.replace("Zuleica ", "")}`), "[nome removido]");
  assert.equal(f(`Maria ${LONGO.replace("Zuleica ", "")}\nGlicose 92 mg/dL`), "[nome removido]\nGlicose 92 mg/dL");
  const comprida = "Quintanilha".repeat(5); // 55 letras numa palavra
  assert.equal(f(`Paciente: Zuleica ${comprida}`), "Paciente: [dado pessoal removido]");
  assert.equal(f(`Dr. Zuleica ${comprida} pediu`), "Dr. [dado pessoal removido] pediu");
  iaTira(`Sra. ${LONGO} pediu repouso`, "Borges", "pediu repouso");
  assert.equal(filtrarPiiIa(`Sra. ${LONGO} pediu repouso`).texto, "Sra. [nome removido] pediu repouso");
});
test("item 3: o nome longo para no mesmo lugar de antes (exame, número, vírgula, ponto)", () => {
  assert.equal(f(`Paciente: ${LONGO} Glicose 92 mg/dL`), "Paciente: [dado pessoal removido] Glicose 92 mg/dL");
  assert.equal(f(`Dr. ${LONGO}. Supino Reto 3x10`), "Dr. [dado pessoal removido]. Supino Reto 3x10");
  assert.equal(f(`Dr. ${LONGO}, CRM 12345`).startsWith("Dr. [dado pessoal removido], "), true);
});

// ---- item 4: falha fechada troca só o trecho ----
const ROTULADO = "[dado pessoal removido]";
test("item 4: cadeia longa de conectores e colunas na resposta da IA: sai só o nome, o resto fica", () => {
  const casos = [
    "Ótimo treino! Fale com a Sra. Zuleica de quintanilha de souza de brandao de melo de lima de rocha. Supino 3x10 amanhã.",
    "Ok. [nome removido]\tSilva\tSouza\tBrandão\tMelo\tLima\tRocha\tCunha\tBorges\tPires\tNunes\tMoura\tBarros. Supino 3x10.",
    `Sra. ${Array.from({ length: 30 }, (_, i) => `Zul${"abcdefghij"[i % 10]}eica`).join("\t")} pediu. Supino 3x10.`,
    "Paciente: Maria\t\t\tSilva de quintanilha de souza de brandao de melo de lima de rocha de cunha. Supino 3x10.",
  ];
  for (const s of casos) {
    const r = filtrarPiiIa(s);
    assert.notEqual(r.texto, ROTULADO, `trocou a resposta inteira: ${s}`);
    assert.ok(r.texto.includes("Supino 3x10"), `levou o resto: ${s} → ${r.texto}`);
    assert.equal(suspeitaPii(r.texto), false, `${s} → ${r.texto}`);
    for (const w of ["quintanilha", "rocha", "Barros", "Zulj", "cunha"]) assert.ok(!r.texto.includes(w), `${w}: ${r.texto}`);
  }
});
test("item 4: a falha fechada da resposta inteira é inalcançável (sorteio de entradas hostis)", () => {
  const pecas = ["Sra. ", "Dr ", "senhora ", "Dona ", "paciente ", "Zuleica", "zuleica", "Quintanilha", "quintanilha", " de ", " da ", "\t", "  ", " ", ", ",
    "SILVA, ", "[nome removido]", "[dado pessoal removido]", "Paciente: ", "Nome: ", "Maria", "Supino 3x10", ". ", "\n", "Sr.ª ", "prof. ", "Glicose 92 mg/dL"];
  let semente = 355;
  const sorte = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
  for (let k = 0; k < 400; k++) {
    let s = "Supino 3x10 ok. ";
    for (let j = 0, n = 6 + Math.floor(sorte() * 40); j < n; j++) s += pecas[Math.floor(sorte() * pecas.length)];
    const r = filtrarPiiIa(s);
    assert.ok(r.texto !== ROTULADO, `resposta inteira trocada: ${JSON.stringify(s)}`);
    assert.equal(suspeitaPii(r.texto), false, `${JSON.stringify(s)} → ${JSON.stringify(r.texto)}`);
    assert.ok(r.texto.startsWith("Supino 3x10 ok."), `levou o começo: ${JSON.stringify(s)} → ${JSON.stringify(r.texto)}`);
  }
});

// ---- item 6: texto da prévia ----
test("item 6: a prévia suspeita cita o rótulo Nome: e os formatos atuais, curta", () => {
  assert.match(ONDE_NOME_PII, /Nome:/); assert.match(ONDE_NOME_PII, /Dona/); assert.match(ONDE_NOME_PII, /sobrenome/); assert.match(ONDE_NOME_PII, /paciente/);
  const t = previaPiiExame({ total: 0, tipos: [] }, { suspeito: true });
  assert.ok(t.includes(ONDE_NOME_PII), t); assert.match(t, /Cancele, tire o nome/); assert.ok(t.length <= 220, `${t.length}: ${t}`);
  assert.ok(!previaPiiExame({ total: 1, tipos: ["nome"] }).includes(ONDE_NOME_PII), "sem suspeita não explica formatos");
  // o laudo com "Nome:" e valor minúsculo é suspeito (a prévia que cita o rótulo bate com a regra)
  assert.equal(reduzirLaudo("Nome: zuleica quintanilha\nGlicose 92 mg/dL 70 a 99").suspeitoFora, true);
});

// ---- item 7: nome raro em -e/-ar/-er/-ir depois de senhora ----
test("item 7: nome raro terminado em -e/-ar/-er/-ir depois de senhora/Sr. é pego pelo contexto", () => {
  for (const [s, w] of [["a senhora zuleide ligou", "zuleide"], ["senhora gislaine disse que vem", "gislaine"], ["o senhor valdemar quintanilha", "valdemar"],
    ["Sr. edgar silva", "edgar"], ["Sra. edite veio cedo", "edite"], ["a senhora zuleide saiu cedo", "zuleide"], ["senhor vilmar falou", "vilmar"]]) {
    pego(s, w); iaTira(s, w);
  }
});
test("item 7: verbo depois de senhora continua não sendo nome", () => {
  for (const s of ["Senhora sente dor no ombro", "Sra. mais leve no leg", "senhora consegue", "a senhora consegue fazer", "Se a senhora sentir dor, pare",
    "a senhora pode treinar amanhã", "o senhor quer descansar", "a senhora prefere supino", "a senhora deve alongar", "a senhora sente seu ombro?",
    "o senhor sabe que foi bom", "a senhora consegue esta carga?", "o senhor bebe água", "a senhora sobe escada", "a senhora pode vir amanhã",
    "o senhor entende", "Será que a senhora consegue?", "a senhora treinar hoje foi ótimo"]) fica(s);
});

// ---- desempenho (metas da #346; os tempos saem no console) ----
const encher = (base: string, n: number) => { let s = ""; while (s.length < n) s += base; return s.slice(0, n); };
const melhor = (fn: () => unknown, vezes = 5) => { for (let i = 0; i < 2; i++) fn(); let m = Infinity; for (let i = 0; i < vezes; i++) { const a = performance.now(); fn(); m = Math.min(m, performance.now() - a); } return m; };
test("desempenho: regras novas dentro das metas da #346 e linear em entrada hostil", () => {
  const base = "Paciente: Maria Silva\tSexo: F\nGlicose 92 mg/dL 70 a 99\nQUINTANILHA, ZULEICA\tHemoglobina 13,5 g/dL\nSra.\nzuleica Dona Zuleica prof. Zacarias\n"
    + "Supino, máquina 3x10 com 20 kg\nSILVA , MARIA Silva,Maria a senhora zuleide ligou\nColesterol Total 180 mg/dL\n";
  const s60 = encher(base, 60_000), s256 = encher(base, 256 * 1024);
  const filtro60 = melhor(() => filtrarPii(s60)), laudo60 = melhor(() => reduzirLaudo(s60)), laudo256 = melhor(() => reduzirLaudo(s256), 3);
  const ia60 = melhor(() => filtrarPiiIa(s60));
  console.log(`pii-355: filtrarPii 60 mil ${filtro60.toFixed(1)} ms · reduzirLaudo 60 mil ${laudo60.toFixed(1)} ms · 256 KB ${laudo256.toFixed(1)} ms · filtrarPiiIa 60 mil ${ia60.toFixed(1)} ms`);
  assert.ok(filtro60 < 200 && laudo60 < 300 && ia60 < 400, `60 mil: ${filtro60.toFixed(1)}/${laudo60.toFixed(1)}/${ia60.toFixed(1)} ms`);
  assert.ok(laudo256 < 1500, `256 KB: ${laudo256.toFixed(1)} ms`);
  for (const p of ["Sra. Ana ", "Sra Ana ", "Dona ", "Dona Zuleica ", "Sr.ª ", "Sra.\n", "SILVA , ", "Silva,", "QUINTANILHA, ", "Zuleica ", "Zuleica\t",
    "paciente zuleica ", "senhora zuleide ", "de quintanilha ", "Quintanilha", "Sra. Zuleica de quintanilha ", "[nome removido]\t"]) {
    const conta = { nome: "Maria" };
    const ms = melhor(() => { const t = encher(p, 60_000); filtrarPii(t, { conta }); suspeitaPii(t); filtrarPiiIa(t, { conta }); }, 2);
    assert.ok(ms < 600, `"${p}": ${ms.toFixed(1)} ms`);
  }
  // sem os tetos de 12 palavras/40 letras, uma sequência hostil de tratamentos + nome não pode ficar quadrática
  for (const p of ["Sra Zuleica ", "Dr. Zuleica ", "Paciente: Zuleica ", "Zuleica Quintanilha "]) {
    let razao = Infinity;
    for (let r = 0; r < 3 && razao >= 8; r++) razao = Math.min(razao, melhor(() => filtrarPiiIa(encher(p, 256 * 1024)), 2) / melhor(() => filtrarPiiIa(encher(p, 64 * 1024)), 2));
    assert.ok(razao < 8, `"${p}": razão ${razao.toFixed(1)} (linear ~4)`);
  }
});

// ---- revisão dupla da #355 ----
test("revisão A/B: entrada hostil de 256 KB (palavra sem espaço com Dr., vírgulas) segue linear", () => {
  const N = 256 * 1024;
  const casos: Record<string, string> = {
    dr_dig: "Dr.Dr1".repeat(Math.floor(N / 6)), virgulas: "Dr. A" + ",".repeat(N) + "x", pontos_virgula: "Sra. Zuleica" + ";".repeat(N) + "x",
    letras: "Sra. Z" + "a".repeat(N) + "1", letras_dr: ("Dr. Z" + "a".repeat(200) + "1 ").repeat(Math.floor(N / 207)), sra_nl: "Sra.\nZuleica ".repeat(Math.floor(N / 13)),
    marca_tab: "[nome removido]\tZuleica de quintanilha ".repeat(Math.floor(N / 40)), dona: "Dona Zuleica ".repeat(Math.floor(N / 13)),
    silva_virgula: "Silva,".repeat(Math.floor(N / 6)), silva_espaco_virgula: "SILVA , ".repeat(Math.floor(N / 8)),
  };
  for (const [k, s] of Object.entries(casos)) {
    for (const [fn, f] of [["filtrarPiiIa", () => filtrarPiiIa(s)], ["suspeitaPii", () => suspeitaPii(s)], ["laudo", () => reduzirLaudo(s)]] as const) {
      const a = performance.now(); f(); const ms = performance.now() - a;
      assert.ok(ms < 1500, `${k} ${fn}: ${ms.toFixed(0)} ms`);
    }
  }
});
test("revisão 1: tratamento numa linha e o nome na linha de resultado do laudo é suspeito", () => {
  const r = reduzirLaudo("Sra.\nzuleica  Glicose 92 mg/dL 70 a 99");
  assert.ok(r.suspeito || !r.texto.toLowerCase().includes("zuleica"), JSON.stringify(r));
  const r2 = reduzirLaudo("Dr.\nZuleica Quintanilha Glicose 92 mg/dL 70 a 99");
  assert.ok(r2.suspeito || !r2.texto.includes("Zuleica"), JSON.stringify(r2));
  assert.equal(reduzirLaudo("Obs.\nGlicose 92 mg/dL 70 a 99").suspeito, false);
  assert.equal(reduzirLaudo("Laboratório Modelo\nGlicose 92 mg/dL 70 a 99").suspeito, false);
});
test("revisão 2: sobrenome que também é palavra (Padrão) não some do nome", () => {
  assert.equal(f("Glicose 92 mg/dL Maria Padrão"), "Glicose 92 mg/dL [nome removido]");
});
test("revisão 3: palavra longa colada (sem espaço) depois de Dra. sai inteira", () => {
  const w = "zuleica".repeat(7);
  assert.equal(filtrarPiiIa(`Dra. ${w} pediu`).texto, "Dra. [nome removido] pediu");
  assert.equal(filtrarPiiIa(`Sra. ${w.replace("z", "Z")} pediu`).texto, "Sra. [nome removido] pediu");
});
test("revisão 4: nome raro seguido de esteve/teve/fez também é pego", () => {
  for (const s of ["A senhora zuleide esteve aqui", "a senhora zuleide teve alta", "o senhor valdemar fez o treino", "a senhora zuleide mora perto"]) { pego(s, s.split(" ")[2]); iaTira(s, s.split(" ")[2]); }
});
test("revisão 5: nome achado na última volta ainda leva a data antiga da mesma linha", () => {
  // cadeia alternada (maiúscula, conector + minúscula) que antes pedia uma volta por elo
  for (let k = 0; k <= 12; k++) {
    const elos = Array.from({ length: k }, () => "\t\tZuleica de quintanilha").join("");
    const r = filtrarPiiIa(`Sra. Zuleica${elos} 12/04/1980. Supino 3x10.`, { hoje: Date.UTC(2026, 11, 11) });
    assert.ok(!/zuleica|quintanilha|1980/i.test(r.texto), `${k}: ${r.texto}`);
    assert.ok(r.texto.endsWith(". Supino 3x10."), r.texto);
  }
});
test("revisão 6: a falha fechada troca só o nome; o resto da frase fica", () => {
  const elos = Array.from({ length: 40 }, () => "\t\tZuleica de quintanilha").join("");
  for (const s of [`Sra. Zuleica${elos} amanhã antes do treino.`, `Sra. Zuleica${" de quintanilha".repeat(300)} amanhã antes do treino.`]) {
    const r = filtrarPiiIa(s);
    assert.ok(r.texto.includes("amanhã antes do treino"), r.texto.slice(-80));
    assert.ok(!/zuleica|quintanilha/i.test(r.texto), r.texto.slice(0, 120));
    assert.equal(suspeitaPii(r.texto), false);
  }
});
test("revisão 7: Dona e Mrs. não cortam palavra comum", () => {
  for (const s of ["A dona troca o treino", "a dona abre cedo", "a dona fecha às 22h", "dona de casa", "Dona de casa", "Mrs. olympia", "a dona cobra a mensalidade"]) fica(s);
  pego("Mrs. Smith", "Smith"); pego("Dona Zuleica", "Zuleica"); pego("dona maria", "maria");
});
