// #379 Painel "Uso e conformidade" do dono: regra pura. Só lê o agregado do nível A já fechado (grupo de 5 pessoas ou mais por dia),
// em semanas inteiras (nunca por dia: não dá para subtrair um dia do outro): telas e botões (nível A, medicao.md §2), sem o funil
// dos Primeiros passos (#483) e sem tela de saúde. Contagem de 1 a 4 vira "< 5"; par com total < 5 vira "< 5" inteiro; quando um
// lado é "< 5", o outro vira "≥ múltiplo de 5 de (total − 4)" ou some ("—"). Conformidade = foto do fim da última semana fechada;
// itens opcionais/revogáveis só em múltiplo de 5. CSV sem dado de pessoa e sem injeção de fórmula. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, ITENS_CONSENT } from "../src/consentimento.ts";
import type { Catalogo } from "../src/consentimento.ts";
import { celulaCsv, conformidade, csvDoPainel, painelUso, parSeguro, periodoUso, semanasFechadas } from "../src/uso-painel.ts";

const L = (dia: string, evento: string, chave: string, pessoas: number, eventos = pessoas) => ({ dia, evento, chave, pessoas, eventos });
// 2026-12-19 é sábado: a última semana inteira é 07 a 13/12 (segunda a domingo)
const HOJE = "2026-12-19";

test("período: só 7 ou 30 (padrão 7); 7 = a última semana inteira, 30 = as 4 últimas semanas inteiras", () => {
  assert.equal(periodoUso(null), 7); assert.equal(periodoUso("30"), 30); assert.equal(periodoUso("7"), 7);
  for (const ruim of ["15", "abc", "30;DROP", "-7", "7.5"]) assert.equal(periodoUso(ruim), null, ruim);
  assert.deepEqual(semanasFechadas(HOJE, 7), [{ de: "2026-12-07", ate: "2026-12-13" }]);
  assert.deepEqual(semanasFechadas("2026-12-14", 7), [{ de: "2026-12-07", ate: "2026-12-13" }], "segunda: a semana de ontem já fechou");
  assert.deepEqual(semanasFechadas("2026-12-13", 7), [{ de: "2026-11-30", ate: "2026-12-06" }], "domingo: a semana corrente não entra");
  const q = semanasFechadas(HOJE, 30);
  assert.equal(q.length, 4); assert.deepEqual(q[3], { de: "2026-11-16", ate: "2026-11-22" });
});

test("telas e ações: soma por semana do que já tem 5 pessoas ou mais; sem Primeiros passos, sem tela de saúde, fora do período não entra", () => {
  const linhas = [
    L("2026-12-08", "tela_vista", "treino", 6, 20), L("2026-12-09", "tela_vista", "treino", 7, 9),
    L("2026-12-08", "tela_vista", "semana", 5, 5), L("2026-12-08", "tela_vista", "outros", 5, 6),
    L("2026-12-08", "tela_vista", "vida", 4, 40), // abaixo de 5 (não deveria existir): some
    L("2026-12-08", "tela_vista", "comida", 9, 9), // saúde (não deveria existir): some
    L("2026-12-08", "acao", "iniciar_treino", 9, 30), L("2026-12-09", "acao", "iniciar_treino", 5, 5), // botão: nível A, entra
    L("2026-12-08", "acao", "outros", 6, 8), L("2026-12-08", "acao", "trocar_dia", 3, 3), // pequeno (não deveria existir): some
    L("2026-12-08", "primeiros_passos", "objetivo", 9, 9), // funil: #483
    L("2026-12-15", "tela_vista", "treino", 50, 50), // semana corrente: fora
    L("2026-12-06", "tela_vista", "treino", 50, 50), // semana anterior: fora do período de 7
  ];
  const p = painelUso(linhas, HOJE, 7);
  assert.deepEqual(p.periodo, { dias: 7, de: "2026-12-07", ate: "2026-12-13", semanas: 1 });
  assert.deepEqual(p.telas, [{ chave: "treino", pessoasDia: 13, vezes: 29 }, { chave: "semana", pessoasDia: 5, vezes: 5 }, { chave: "outros", pessoasDia: 5, vezes: 6 }]);
  assert.deepEqual(p.acoes, [{ chave: "iniciar_treino", pessoasDia: 14, vezes: 35 }, { chave: "outros", pessoasDia: 6, vezes: 8 }]);
  const tudo = JSON.stringify(p);
  for (const fora of ["trocar_dia", "objetivo", "comida", "vida"]) assert.ok(!tudo.includes(fora), fora);
  assert.ok(!/passo/.test(Object.keys(p).join()), "sem funil dos Primeiros passos (\"primeiros_passos\" só aparece como origem da semana)");
  assert.equal(p.vazio, false);
});

test("IA conectada e semanas geradas: lado ausente = \"< 5\"; proporção só com os dois lados conhecidos", () => {
  const p = painelUso([
    L("2026-12-08", "ia_conectada", "sim", 6), L("2026-12-09", "ia_conectada", "sim", 5), L("2026-12-09", "ia_conectada", "nao", 11),
    L("2026-12-10", "semana_gerada", "app", 5),
  ], HOJE, 7);
  assert.deepEqual(p.ia, { sim: 5, nao: 11, pct: 31 }); // #585 só o dia 09 tem os dois lados
  assert.deepEqual(p.semanasGeradas.map((s) => [s.origem, s.pessoasDia]), [["app", 5], ["primeiros_passos", "< 5"], ["chat", "< 5"], ["mcp", "< 5"]]);
  const so = painelUso([L("2026-12-08", "ia_conectada", "sim", 6)], HOJE, 7);
  assert.deepEqual(so.ia, { sim: "—", nao: "—", pct: null });
});

test("#585 \"Com IA\" e \"Sem IA\" somam só os dias com os dois lados: o lado com menos de 5 não sai, nem pela média de ativas", () => {
  // dia 08: 10 com IA e 7 sem; dia 09: 10 com IA e 3 sem (o 3 nunca é gravado). Ativas: 17 e 13.
  const p = painelUso([
    L("2026-12-08", "ia_conectada", "sim", 10), L("2026-12-08", "ia_conectada", "nao", 7), L("2026-12-09", "ia_conectada", "sim", 10),
    L("2026-12-08", "pessoas_ativas", "total", 17), L("2026-12-09", "pessoas_ativas", "total", 13),
  ], HOJE, 7);
  assert.deepEqual(p.ia, { sim: 10, nao: 7, pct: 59 });
  const totalAtivas = (p.ativos[0]!.mediaDia as number) * p.ativos[0]!.dias;
  assert.notEqual(totalAtivas - (p.ia.sim as number) - (p.ia.nao as number), 3, "o 3 sairia por subtração");
  // nenhum dia com os dois lados: os dois escondidos; nada gravado: "< 5"
  const ia = (sim: number, nao: number) => painelUso([...(sim ? [L("2026-12-08", "ia_conectada", "sim", sim)] : []), ...(nao ? [L("2026-12-09", "ia_conectada", "nao", nao)] : [])], HOJE, 7).ia;
  for (const [s, n] of [[20, 0], [0, 23], [8, 0], [20, 7]] as const) assert.deepEqual(ia(s, n), { sim: "—", nao: "—", pct: null }, `${s}/${n}`);
  assert.deepEqual(ia(0, 0), { sim: "< 5", nao: "< 5", pct: null });
});

test("pessoas ativas: por semana (média dos dias com 5 ou mais), nunca o número de cada dia", () => {
  const p = painelUso([L("2026-12-08", "pessoas_ativas", "total", 6), L("2026-12-09", "pessoas_ativas", "total", 9), L("2026-12-01", "pessoas_ativas", "total", 8)], HOJE, 30);
  assert.equal(p.ativos.length, 4);
  assert.deepEqual(p.ativos[0], { de: "2026-12-07", ate: "2026-12-13", mediaDia: 8, dias: 2 });
  assert.deepEqual(p.ativos[1], { de: "2026-11-30", ate: "2026-12-06", mediaDia: 8, dias: 1 });
  assert.deepEqual(p.ativos[2], { de: "2026-11-23", ate: "2026-11-29", mediaDia: "< 5", dias: 0 });
  assert.ok(!JSON.stringify(p).includes("2026-12-08"), "nenhum dia solto na resposta");
});

test("sem dado no período: vazio, e tudo o que é contagem aparece como \"< 5\"", () => {
  const p = painelUso([], HOJE, 7);
  assert.equal(p.vazio, true); assert.deepEqual(p.telas, []); assert.deepEqual(p.ia, { sim: "< 5", nao: "< 5", pct: null });
});

test("par seguro: nunca revela o lado pequeno pela subtração com o total que o dono conhece", () => {
  assert.deepEqual(parSeguro(20, 0), [20, 0], "0 com total ≥ 5: ninguém pendente, não expõe pessoa");
  assert.deepEqual(parSeguro(22, 3), ["≥ 20", "< 5"], "grande = ≥ múltiplo de 5 abaixo de (total − 4) = 21");
  assert.deepEqual(parSeguro(3, 0), ["< 5", "< 5"], "3 contas, todas aceitaram: o 0 também esconde (total < 5)");
  assert.deepEqual(parSeguro(2, 0), ["< 5", "< 5"]);
  assert.deepEqual(parSeguro(5, 1), ["—", "< 5"], "6 contas (5/1): o grande não sai exato nem como ≥ 5");
  assert.deepEqual(parSeguro(4, 3), ["< 5", "< 5"]);
  for (let total = 5; total <= 40; total++) for (let pq = 1; pq <= 4; pq++) {
    const [g] = parSeguro(total - pq, pq);
    assert.notEqual(typeof g, "number", `total ${total}, pequeno ${pq}: o grande nunca sai exato`);
    const piso = String(g).startsWith("≥ ") ? Number(String(g).slice(2)) : 0;
    assert.ok(total - piso >= 4, `total ${total}, pequeno ${pq}: o piso ${g} deixa o pequeno entre 1 e 4`);
  }
  assert.deepEqual(parSeguro(5, 7), [5, 7]);
});

test("conformidade: aceitos na versão vigente e pendentes de cada documento em vigor; quem optou pela medição detalhada; sem id", () => {
  const cat = CATALOGO;
  const vig = ITENS_CONSENT.filter((i) => cat[i].vigente && cat[i].obrigatorio);
  assert.ok(vig.includes("termos"));
  const c = conformidade([
    { doc: "termos", versao: cat.termos.versao, n: 9 }, { doc: "termos", versao: "2000-01-01", n: 3 }, // versão velha não conta
    { doc: "medicao_detalhada", versao: cat.medicao_detalhada.versao, n: 2 },
  ], 12, cat, "2026-12-13");
  const termos = c.documentos.find((d) => d.item === "termos")!;
  assert.deepEqual([termos.aceitos, termos.pendentes, termos.versao], ["≥ 5", "< 5", cat.termos.versao]);
  assert.ok(c.documentos.every((d) => cat[d.item].vigente), "só documento em vigor");
  assert.equal(c.foto, "2026-12-13", "foto do fim da última semana fechada");
  assert.deepEqual([c.medicao.optaram, c.medicao.naoOptaram], ["< 5", "—"], "opcional: só múltiplo de 5, e o outro lado some");
  assert.equal(c.medicao.vigente, cat.medicao_detalhada.vigente);
  assert.deepEqual(c.pedidosTitular, { disponivel: false, issue: 218 });
  assert.ok(!/"(id|user_id|uid|email)"/.test(JSON.stringify(c)));
  const LIGADO = { ...cat, medicao_detalhada: { ...cat.medicao_detalhada, vigente: true } } as Catalogo;
  assert.equal(conformidade([], 0, LIGADO, "2026-12-13").medicao.vigente, true);
  // revogável (saúde) em vigor: sempre múltiplo de 5, 0 a 4 juntos; o outro lado some
  const SAUDE = { ...cat, saude_dados: { ...cat.saude_dados, vigente: true } } as Catalogo;
  for (const [n, esperado] of [[7, "≥ 5"], [12, "≥ 10"], [4, "< 5"], [0, "< 5"]] as const) {
    const d = conformidade([{ doc: "saude_dados", versao: cat.saude_dados.versao, n }], 13, SAUDE, "2026-12-13").documentos.find((x) => x.item === "saude_dados")!;
    assert.deepEqual([d.aceitos, d.pendentes], [esperado, "—"], String(n));
  }
});

test("CSV: cabeçalho, sem dado de pessoa, e célula que começa com = + - @ (ou tab) vira texto", () => {
  for (const [v, s] of [["=1+1", "'=1+1"], ["+55", "'+55"], ["-2", "'-2"], ["@soma", "'@soma"], ["\tx", "'\tx"], ["a,b", "\"a,b\""], ["di\"z", "\"di\"\"z\""], ["< 5", "< 5"], [12, "12"]] as const)
    assert.equal(celulaCsv(v), s, String(v));
  const p = painelUso([L("2026-12-08", "tela_vista", "treino", 6, 7), L("2026-12-08", "pessoas_ativas", "total", 6)], HOJE, 7);
  const csv = csvDoPainel(p, conformidade([], 0, CATALOGO, "2026-12-13"));
  const linhas = csv.trim().split("\r\n");
  assert.equal(linhas[0], "secao,item,de,ate,valor,detalhe");
  assert.ok(linhas.includes("tela,treino,2026-12-07,2026-12-13,6,7 vezes"));
  assert.ok(csvDoPainel(painelUso([L("2026-12-08", "acao", "gerar_semana", 5, 6)], HOJE, 7), conformidade([], 0, CATALOGO, "2026-12-13")).includes("acao,gerar_semana,2026-12-07,2026-12-13,5,6 vezes"));
  assert.ok(linhas.some((l) => l.startsWith("ativos,media_por_dia,2026-12-07,2026-12-13,6")));
  assert.ok(linhas.some((l) => l.startsWith("conformidade,termos,")));
});
