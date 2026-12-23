// #231 S-10f Dado pessoal NÃO reconhecido também não passa. Laudo por lista de permitidos (só linhas de resultado +
// data da coleta), identificadores da própria conta em todo texto livre, nomes sem rótulo (prenome comum), RG,
// nascimento ao lado do nome, endereço e números longos sem unidade; falha fechada (padrão suspeito). Todos os nomes,
// documentos e endereços abaixo são INVENTADOS para o teste.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarPii, reduzirLaudo, suspeitaPii } from "../src/pii.ts";
import type { ContaPii } from "../src/pii.ts";
import { PRENOMES } from "../src/prenomes.ts";

const sem = (txt: string, proibidos: string[], onde: string) => {
  const t = txt.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  for (const p of proibidos) assert.ok(!t.includes(p.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()), `${onde}: sobrou "${p}" em:\n${txt}`);
};

/** 10 laudos em formatos diferentes. `nomes` = o que não pode sobrar; `fica` = resultados que têm de continuar. */
const LAUDOS: { nome: string; txt: string; nomes: string[]; fica: string[] }[] = [
  { nome: "rótulos clássicos", txt: "Paciente: Mariana Teixeira Lopes Data de Nascimento: 14/03/1987\nMédico: Dr. Ricardo Almeida CRM-SP 45678\nGlicose 92 mg/dL 70 a 99\nData da coleta: 20/11/2026",
    nomes: ["Mariana", "Teixeira", "Ricardo", "Almeida", "14/03/1987", "45678"], fica: ["Glicose 92 mg/dL 70 a 99", "Data da coleta: 20/11/2026"] },
  { nome: "caixa alta, colunas coladas", txt: "LABORATORIO MODELO LTDA\nJOSE CARLOS PEREIRA HEMOGLOBINA 14,2 g/dL 13,5 a 17,5\nHEMATOCRITO 43 % 40 a 52",
    nomes: ["JOSE", "CARLOS", "PEREIRA"], fica: ["HEMOGLOBINA 14,2 g/dL 13,5 a 17,5", "HEMATOCRITO 43 % 40 a 52"] },
  { nome: "nome colado no analito, sem rótulo", txt: "Ana Paula Souza Ferritina 85 ng/mL 30 a 400\nVitamina B12 410 pg/mL 197 a 771",
    nomes: ["Ana Paula", "Souza"], fica: ["Ferritina 85 ng/mL 30 a 400", "Vitamina B12 410 pg/mL 197 a 771"] },
  { nome: "tabulações", txt: "Nome\tLuciana Ribeiro\tSexo\tF\nTSH\t2,1\tµUI/mL\t0,4 a 4,5\nT4 livre\t1,2\tng/dL\t0,7 a 1,8",
    nomes: ["Luciana", "Ribeiro"], fica: ["TSH\t2,1\tµUI/mL\t0,4 a 4,5", "T4 livre\t1,2\tng/dL\t0,7 a 1,8"] },
  { nome: "tratamento sem rótulo", txt: "Sr. Paulo Henrique Martins\nAtendido por Dra Fernanda Costa\n25-hidroxivitamina D 32 ng/mL > 20",
    nomes: ["Paulo", "Henrique", "Martins", "Fernanda", "Costa"], fica: ["25-hidroxivitamina D 32 ng/mL > 20"] },
  { nome: "responsável técnico no fim da linha", txt: "Creatinina 0,9 mg/dL 0,7 a 1,3 Resp. técnico: Fernanda Moreira\nUreia 30 mg/dL 15 a 40",
    nomes: ["Fernanda", "Moreira"], fica: ["Creatinina 0,9 mg/dL 0,7 a 1,3", "Ureia 30 mg/dL 15 a 40"] },
  { nome: "nome raro em linha sem resultado", txt: "Zuleica Quintanilha Brandão\nAv. das Acácias, 77\nColesterol total 180 mg/dL < 190\nHDL 55 mg/dL > 40",
    nomes: ["Zuleica", "Quintanilha", "Brandão", "Acácias"], fica: ["Colesterol total 180 mg/dL < 190", "HDL 55 mg/dL > 40"] },
  { nome: "rótulo em minúsculas", txt: "paciente: gabriel nunes\nconvênio: exemplo saúde 998877665\nTriglicerídeos 120 mg/dL < 150\nLDL 110 mg/dL < 130",
    nomes: ["gabriel", "nunes", "998877665"], fica: ["Triglicerídeos 120 mg/dL < 150", "LDL 110 mg/dL < 130"] },
  { nome: "vários resultados por linha e carteirinha colada", txt: "Atendimento 2026112700345 Beatriz Lima Carvalho\nHemácias 4,8 milhões/mm³ Leucócitos 7.200 /mm³ Plaquetas 230.000 /mm³\nCarteirinha 00123456789 Hemoglobina 13,9 g/dL",
    nomes: ["2026112700345", "Beatriz", "Carvalho", "00123456789"], fica: ["Hemácias 4,8 milhões/mm³ Leucócitos 7.200 /mm³ Plaquetas 230.000 /mm³", "Hemoglobina 13,9 g/dL"] },
  { nome: "cabeçalho de PDF com e-mail, telefone e CPF", txt: "Laboratório Exemplo · contato@exemplo.com · (71) 3333-0000\nCliente Rafael Duarte Nogueira CPF 529.982.247-25\nInsulina 6,2 µUI/mL 2,6 a 24,9\nColeta: 21/11/2026 07:15",
    nomes: ["Rafael", "Duarte", "Nogueira", "529.982.247-25", "contato@exemplo.com", "3333-0000"], fica: ["Insulina 6,2 µUI/mL 2,6 a 24,9", "Coleta: 21/11/2026 07:15"] },
];

for (const l of LAUDOS) {
  test(`laudo "${l.nome}": nenhum nome plantado sobrevive e os resultados continuam`, () => {
    const r = reduzirLaudo(l.txt);
    sem(r.texto, l.nomes, l.nome);
    for (const v of l.fica) assert.ok(r.texto.includes(v), `${l.nome}: sumiu "${v}" em:\n${r.texto}`);
    assert.equal(r.suspeito, false, `${l.nome}: suspeito\n${r.texto}`);
    assert.equal(r.linhas, r.texto.split("\n").length);
    const de = reduzirLaudo(r.texto);
    assert.equal(de.texto, r.texto, "idempotente"); assert.equal(de.descartadas, 0); assert.equal(de.pii.total, 0);
  });
}

test("laudo: só linhas de resultado + data da coleta; linhas sem número com unidade nem analito são contadas e descartadas", () => {
  const r = reduzirLaudo("LABORATORIO MODELO\nObservação: jejum de 8 horas\nGlicose 92 mg/dL 70 a 99\n\nMétodo: enzimático\nData da coleta: 20/11/2026\nHEMOGRAMA");
  assert.equal(r.texto, "Glicose 92 mg/dL 70 a 99\nData da coleta: 20/11/2026\nHEMOGRAMA");
  assert.equal(r.descartadas, 3); assert.equal(r.linhas, 3);
  assert.deepEqual(reduzirLaudo("   \n\n"), { texto: "", linhas: 0, resultados: 0, descartadas: 0, pii: reduzirLaudo("").pii, suspeito: false, suspeitoFora: false });
});

test("laudo sem rótulo com RG, nascimento ao lado do nome, endereço e carteirinha: tudo sai, o resultado fica", () => {
  const laudo = "Camila Rocha Andrade 22/08/1991 RG 23.456.789-X Hemoglobina 13,1 g/dL 12,0 a 15,5\n"
    + "Rua das Palmeiras, 250 apto 12 Glicose 88 mg/dL 70 a 99\n0012 3456 7890 1234 Ferritina 60 ng/mL\nColeta 21/11/2026";
  const r = reduzirLaudo(laudo);
  sem(r.texto, ["Camila", "Andrade", "22/08/1991", "23.456.789-X", "Palmeiras", "250 apto", "0012 3456"], "sem rótulo");
  for (const v of ["Hemoglobina 13,1 g/dL 12,0 a 15,5", "Glicose 88 mg/dL 70 a 99", "Ferritina 60 ng/mL", "Coleta 21/11/2026"]) assert.ok(r.texto.includes(v), `sumiu ${v}:\n${r.texto}`);
  for (const t of ["rg", "nascimento", "endereco", "nome", "protocolo"] as const) assert.ok(r.pii.removidos[t] >= 1, `${t}: ${JSON.stringify(r.pii.removidos)}`);
});

test("texto livre (fora do laudo): RG, endereço e nascimento ao lado do nome saem; número longo e data comum ficam", () => {
  const f = (s: string) => filtrarPii(s).texto;
  assert.equal(f("meu RG 12.345.678-9 ok"), "meu RG [RG removido] ok");
  assert.equal(f("rg 1.234.567-x"), "rg [RG removido]");
  assert.equal(f("moro na Av. Sete de Setembro, 1500 perto"), "moro na [endereço removido] perto");
  assert.equal(f("Travessa Boa Vista 12"), "[endereço removido]");
  assert.equal(f("Ana Souza 01/02/1990 e treino dia 20/11/2026"), "[nome removido] [nascimento removido] e treino dia 20/11/2026");
  assert.equal(f("corri na rua 5 km"), "corri na rua 5 km", "rua sem nome próprio fica");
  assert.equal(f("nº 20261127001 coleta"), "nº 20261127001 coleta", "número longo só sai no laudo");
  assert.equal(f("treinei dia 27/11/2026"), "treinei dia 27/11/2026");
});

const CONTA: ContaPii = { nome: "Zuleica", sobrenome: "Quintanilha Brandão", email: "zuleica.q@exemplo.com", nascimento: "1990-05-01" };

test("identificadores da própria conta saem de todo texto livre, sem diferença de caixa e acento", () => {
  const f = (s: string) => filtrarPii(s, { conta: CONTA }).texto;
  assert.equal(f("ZULEICA treinou ombro"), "[nome removido] treinou ombro");
  assert.equal(f("a quintanilha brandao do 3x10"), "a [nome removido] do 3x10");
  assert.equal(f("login zuleica.q ok"), "login [nome removido] ok");
  assert.equal(f("escreve em zuleica.q@exemplo.com"), "escreve em [e-mail removido]");
  assert.equal(f("nasci em 01/05/1990, ou 1/5/90, ou 1990-05-01"), "nasci em [nascimento removido], ou [nascimento removido], ou [nascimento removido]");
  assert.equal(f("Zuleicao e quintanilhas ficam"), "Zuleicao e quintanilhas ficam", "só a palavra inteira");
  assert.equal(f("treino 01/05/2026"), "treino 01/05/2026");
  const r = filtrarPii("Zuleica Quintanilha Brandão", { conta: CONTA });
  assert.equal(r.texto, "[nome removido]"); assert.equal(r.removidos.nome, 1, "nome inteiro vira um marcador só");
  assert.equal(filtrarPii(r.texto, { conta: CONTA }).total, 0, "idempotente");
  assert.equal(filtrarPii("Zuleica", { conta: { nome: null, sobrenome: undefined } }).texto, "Zuleica", "conta vazia não quebra");
});

test("nomes sem rótulo: 2+ palavras capitalizadas com um prenome comum saem; termos de treino e exame ficam", () => {
  const f = (s: string) => filtrarPii(s).texto;
  assert.ok(PRENOMES.has("mariana") && PRENOMES.has("jose") && PRENOMES.size > 300);
  assert.equal(f("treino com Mariana Fictícia hoje"), "treino com [nome removido] hoje");
  assert.equal(f("consulta com Maria da Silva amanhã"), "consulta com [nome removido] amanhã");
  assert.equal(f("Hoje Ana Souza faltou"), "Hoje [nome removido] faltou");
  for (const s of ["Supino Reto 3x10", "Rosca Scott 3x12 com 10 kg", "Desenvolvimento Arnold 4x10", "Agachamento Smith 5x5", "Leg Press 45 4x12",
    "treinei com a Ana", "Vitamina D 32 ng/mL", "Proteína C Reativa 0,3 mg/L", "Ana", "Puxada Alta e Remada Baixa", "Elevação Lateral Leo"])
    assert.equal(f(s), s, s);
});

test("falha fechada: padrão suspeito que sobra depois do filtro", () => {
  const sus = (s: string) => suspeitaPii(filtrarPii(s).texto);
  for (const s of ["consulta com Dr Ricardo amanhã", "a paciente Odete chegou", "Sra. Zuleica ligou", "doutora Quintanilha mandou parar", "SR ODETE"]) assert.equal(sus(s), true, s);
  for (const s of ["o Dr. Ricardo Almeida mandou parar", "Paciente: Odete", "dr disse ok", "Supino 3x10", "paciente: [dado pessoal removido]", "Dra. [dado pessoal removido]", "paciente Hemoglobina 13"])
    assert.equal(sus(s), false, s);
  assert.equal(reduzirLaudo("Glicose 92 mg/dL paciente Odete").suspeito, true);
});

// ---- desempenho e ReDoS ----
const encher = (base: string, n: number) => { let s = ""; while (s.length < n) s += base; return s.slice(0, n); };

/** Razão grande/pequena em tempo de CPU do processo, pelo MENOR de cada tamanho, em rodadas intercaladas com a ordem alternada (após
 *  aquecimento). #629 No relógio, máquina carregada reprovava código linear (razão 10,8): a medida grande passa da fatia de CPU e conta a
 *  espera na fila, a pequena não. 4x o tamanho: linear ≈ 4, quadrático ≈ 16; teto 8. */
const razaoCpu = (peq: () => unknown, gra: () => unknown, rodadas = 9) => {
  peq(); gra();
  const as: number[] = [], bs: number[] = [];
  const tempo = (f: () => unknown) => { const t = process.cpuUsage(); f(); const u = process.cpuUsage(t); return (u.user + u.system) / 1000; };
  for (let i = 0; i < rodadas; i++) {
    if (i % 2 === 0) { as.push(tempo(peq)); bs.push(tempo(gra)); } else { bs.push(tempo(gra)); as.push(tempo(peq)); }
  }
  const a = Math.min(...as), b = Math.min(...bs);
  return { razao: b / a, a, b };
};

/** #629 Teto de entrada patológica em "vezes um laudo comum de 60 mil caracteres" (em milissegundos fixos, máquina lenta reprovava
 *  código linear: "Rua " levou 1183 ms de um teto de 600). Na máquina livre o laudo comum leva ~5 ms: 120 vezes ≈ 600 ms. */
const tudo = (s: string) => () => { reduzirLaudo(s, { conta: CONTA }); suspeitaPii(s); filtrarPii(s, { conta: CONTA }); };
const vezesComum = (s: string) => razaoCpu(tudo(encher("Glicose 92 mg/dL 70 a 99\n", 60_000)), tudo(s), 5);
/** Rede de segurança contra ficar tudo lento junto (a comparação relativa não vê): folgada o bastante para máquina carregada. */
const TETO_CPU_MS = 10_000;

test("a medida reprova comportamento quadrático (sanidade do teto 8)", () => {
  const quad = (n: number) => () => { let x = 0; const m = n / 16; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) x += i ^ j; return x; };
  assert.ok(razaoCpu(quad(64 * 1024), quad(256 * 1024), 5).razao > 8);
});

test("tempo linear e entradas patológicas (laudo e texto livre com conta)", () => {
  const base = LAUDOS.map((l) => l.txt).join("\n") + "\n";
  const pequeno = encher(base, 64 * 1024), grande = encher(base, 256 * 1024);
  const r = razaoCpu(() => reduzirLaudo(pequeno, { conta: CONTA }), () => reduzirLaudo(grande, { conta: CONTA }));
  console.log(`pii-231 laudo: 64 KB ${r.a.toFixed(1)} ms · 256 KB ${r.b.toFixed(1)} ms · razão ${r.razao.toFixed(1)}`);
  assert.ok(r.razao < 8, `razão ${r.razao.toFixed(1)}`); assert.ok(r.b < TETO_CPU_MS, `${r.b.toFixed(0)} ms de CPU`);
  for (const p of ["Ana ", "Rua ", "Ana Ana ", "1", "1.", "1234 ", "Dr ", "zuleica ", "Aaaa ", "a", " ", "\n"]) {
    const { razao: x, b: ms } = vezesComum(encher(p, 60_000));
    assert.ok(x < 120 && ms < TETO_CPU_MS, `"${p}": ${x.toFixed(1)} vezes o laudo comum · ${ms.toFixed(0)} ms de CPU`);
  }
});

test("revisão: token só de vírgulas (ReDoS) não trava o laudo nem o texto livre", () => {
  for (const base of [",".repeat(59_000) + "x", ")".repeat(59_000) + "x", "Pedido:" + ".".repeat(59_000) + "x", "1 " + ",".repeat(59_000) + "x"]) {
    const { razao: x, b: ms } = vezesComum(base);
    assert.ok(x < 60 && ms < TETO_CPU_MS, `${base.slice(0, 12)}…: ${x.toFixed(1)} vezes o laudo comum · ${ms.toFixed(0)} ms de CPU`);
  }
});

test("revisão: texto em NFD (acento decomposto) não escapa do filtro da conta nem do prenome", () => {
  const nfd = (s: string) => s.normalize("NFD");
  const conta = { nome: "Joélia", sobrenome: "Brandão" };
  assert.equal(filtrarPii(nfd("JOÉLIA treinou ombro"), { conta }).texto, "[nome removido] treinou ombro");
  assert.equal(filtrarPii(nfd("a brandão fez 3x10"), { conta: { nome: nfd("Joélia"), sobrenome: nfd("Brandão") } }).texto, "a [nome removido] fez 3x10");
  assert.equal(filtrarPii(nfd("consulta com João Araújo amanhã")).texto, "consulta com [nome removido] amanhã");
});

test("revisão: laudo só com data da coleta (sem resultado) conta 0 resultados", () => {
  const r = reduzirLaudo("Paciente\nColeta em jejum\nData da coleta: 12/10/2026");
  assert.equal(r.texto, "Data da coleta: 12/10/2026"); assert.equal(r.resultados, 0); assert.equal(r.linhas, 1);
  assert.equal(reduzirLaudo("Glicose 92 mg/dL\nData da coleta: 12/10/2026").resultados, 1);
});
