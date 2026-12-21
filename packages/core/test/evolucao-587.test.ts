// #587 Evolução com pouco histórico: períodos encaixados (Semana ⊂ Mês ⊂ 3 meses ⊂ 6 meses ⊂ 1 ano ⊂ Tudo), Tudo agrupado pelo
// tamanho real do intervalo, janela cortada no 1º registro e comparação só com base. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { baldesDe, evolucao, grupoDe, janelaEvolucao } from "../src/evolucao.ts";
import type { EvolucaoOpts, EvolucaoRaw, JanelaEvo } from "../src/evolucao.ts";
import { REGRAS_MEDIAS_PADRAO } from "../src/comida-medias.ts";

const DAY = 864e5;
const add = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const diff = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY);
const CADEIA = ["semana", "mes", "3m", "6m", "1a", "tudo"] as const;
const J = (periodo: string, hoje: string, primeiro: string | null): JanelaEvo => {
  const r = janelaEvolucao(periodo, hoje, { primeiro });
  assert.ok(r.ok, r.ok ? "" : r.erro);
  return r.j;
};
const medidas = (hoje: string, primeiro: string | null) => CADEIA.map((p) => {
  const j = J(p, hoje, primeiro);
  return { p, j, dias: diff(j.inicio, j.ate) + 1, pontos: baldesDe(j).length, grupo: j.grupo };
});

// históricos: 0, 10 dias, 5 semanas, 2 meses e 14 meses até hoje (domingo 20/12/2026)
const HOJES = ["2026-12-20", "2026-12-02", "2027-01-01", "2026-12-31"];
const HIST: [string, (h: string) => string | null][] = [
  ["0 dia", () => null], ["10 dias", (h) => add(h, -9)], ["5 semanas", (h) => add(h, -34)], ["2 meses", (h) => add(h, -61)], ["14 meses", (h) => add(h, -425)],
];

test("períodos encaixados: os dias nunca diminuem de Semana até Tudo, em qualquer histórico e dia do mês", () => {
  for (const hoje of HOJES) for (const [nome, f] of HIST) {
    const m = medidas(hoje, f(hoje));
    for (let i = 1; i < m.length; i++) assert.ok(m[i].dias >= m[i - 1].dias, `${nome}, hoje ${hoje}: ${m[i].p} (${m[i].dias} dias) < ${m[i - 1].p} (${m[i - 1].dias})`);
  }
});

test("períodos encaixados: os pontos nunca diminuem entre períodos agrupados do mesmo jeito (e Tudo = 3 meses quando o histórico cabe nele)", () => {
  for (const hoje of HOJES) for (const [nome, f] of HIST) {
    const m = medidas(hoje, f(hoje));
    for (let i = 0; i < m.length; i++) for (let k = i + 1; k < m.length; k++) if (m[i].grupo === m[k].grupo)
      assert.ok(m[k].pontos >= m[i].pontos, `${nome}, hoje ${hoje}: ${m[k].p} (${m[k].pontos}) < ${m[i].p} (${m[i].pontos}), ambos ${m[k].grupo}`);
    const tudo = m[5], t3 = m[2];
    if (tudo.dias <= t3.dias) assert.deepEqual([tudo.dias, tudo.pontos, tudo.grupo], [t3.dias, t3.pontos, t3.grupo], `${nome}: Tudo e 3 meses iguais`);
  }
});

test("Tudo agrupa pelo tamanho real do intervalo (mesma regra grupoDe), não por mês fixo", () => {
  const g = (hist: string) => { const f = HIST.find(([n]) => n === hist)![1], h = "2026-12-20"; const j = J("tudo", h, f(h)); return [j.grupo, grupoDe(diff(j.inicio, j.ate) + 1)]; };
  assert.deepEqual(g("10 dias"), ["dia", "dia"]);
  assert.deepEqual(g("5 semanas"), ["semana", "semana"]);
  assert.deepEqual(g("2 meses"), ["semana", "semana"]);
  assert.deepEqual(g("14 meses"), ["mes", "mes"]);
  assert.equal(baldesDe(J("tudo", "2026-12-20", "2026-11-15")).length, 6, "5 semanas e 1 dia = 6 barras semanais (a 1ª parcial)");
  assert.equal(baldesDe(J("tudo", "2026-12-20", "2026-12-11")).length, 10, "10 dias = 10 barras diárias");
});

test("sem histórico: nenhuma barra em nenhum período, nenhum erro", () => {
  for (const p of CADEIA) assert.equal(baldesDe(J(p, "2026-12-20", null)).length, 0, p);
});

test("período maior que o histórico: a janela começa no 1º registro (sem meses vazios no começo) e diz desde quando", () => {
  const hoje = "2026-12-20", primeiro = "2026-11-16";
  for (const p of ["3m", "6m", "1a", "tudo"] as const) {
    const j = J(p, hoje, primeiro);
    assert.equal(j.inicio, primeiro, p);
    assert.equal(baldesDe(j)[0].inicio, primeiro, `${p}: a 1ª barra é a do 1º registro`);
  }
  assert.equal(J("3m", hoje, primeiro).recortada, true);
  assert.equal(J("tudo", hoje, primeiro).recortada, false); // Tudo já é "desde o 1º registro"
  assert.equal(J("3m", hoje, "2026-01-05").recortada, false); // o histórico cobre o período inteiro
  assert.equal(J("3m", hoje, "2026-01-05").inicio, "2026-10-01");
  // o 1º registro no meio da semana: a Semana não mostra dias antes dele
  const s = J("semana", "2026-12-20", "2026-12-17");
  assert.deepEqual([s.inicio, s.recortada], ["2026-12-17", true]);
});

test("a comparação com o período anterior some quando o anterior termina antes do 1º registro", () => {
  assert.equal(J("3m", "2026-12-20", "2026-11-16").anterior, null);
  assert.equal(J("mes", "2026-12-20", "2026-11-16")?.anterior?.fim, "2026-11-20");
  assert.ok(J("3m", "2026-12-20", "2026-01-05").anterior);
});

const raw = (de: string, ate: string, x: Partial<EvolucaoRaw> = {}): EvolucaoRaw => ({
  de, ate, sets: [], e1rm: [], sessoes: [], presenca: [], cardio: [], refeicoes: [], naoComi: [], bebida: [], agua: [], sono: [], alcool: [],
  peso: [], medidas: [], recordeAntes: [], primeiro: null, comecoCorpo: { peso: null, braco: null, cintura: null, ombro: null }, regrasMedias: REGRAS_MEDIAS_PADRAO, ...x,
});
const OPTS = (hoje: string): EvolucaoOpts => ({ hoje, prioridades: ["ombro"], diasMeta: 3, objetivo: { bracoCm: 1.5, cinturaCm: 0, pesoKg: 1.5 }, metaProteina: 150, metaKcal: 2500 });

test("comparação só com base: sem dado no período anterior ou no atual, não há diferença nem 'antes'", () => {
  const hoje = "2026-12-20", primeiro = "2026-12-10";
  const v = evolucao(J("mes", hoje, primeiro), [raw("2026-11", "2026-12", { primeiro, sessoes: ["2026-12-11", "2026-12-14"], sets: [{ date: "2026-12-11", muscle: "ombro", n: 6 }] })], OPTS(hoje));
  assert.equal(v.treino.dias.valor, 2);
  assert.equal(v.treino.dias.anterior, null);
  assert.equal(v.treino.dias.difAnterior, null);
  assert.equal(v.musculos.linhas[0].s.difAnterior, null);
  // atual sem registro nenhum: também sem diferença (nem "caiu")
  const vazio = evolucao(J("mes", "2026-12-30", primeiro), [raw("2026-11", "2026-12", { primeiro: "2026-10-01", sessoes: ["2026-11-05", "2026-11-12"] })], OPTS("2026-12-30"));
  assert.equal(vazio.treino.dias.difAnterior, null);
  assert.equal(vazio.treino.dias.difComeco, null);
});

test("com base nos dois períodos a diferença continua aparecendo", () => {
  const hoje = "2026-12-20", primeiro = "2026-10-01";
  const v = evolucao(J("mes", hoje, primeiro), [raw("2026-11", "2026-12", { primeiro, sessoes: ["2026-11-05", "2026-12-11", "2026-12-14", "2026-12-18"] })], OPTS(hoje));
  assert.equal(v.treino.dias.valor, 3);
  assert.equal(v.treino.dias.anterior, 1);
  assert.equal(v.treino.dias.difAnterior, 2);
});

test("a janela é refeita quando o 1º registro só aparece depois (a resposta do Worker)", () => {
  const hoje = "2026-12-20", primeiro = "2026-11-16";
  const v = evolucao(J("3m", hoje, null), [raw("2026-10", "2026-12", { primeiro, sessoes: ["2026-11-20", "2026-12-02"] })], OPTS(hoje));
  assert.equal(v.janela.inicio, primeiro);
  assert.equal(v.baldes[0].inicio, primeiro);
  assert.equal(v.janela.anterior, null);
});

import { tendenciaComBase, tendenciaE1rm } from "../src/evolucao-musculo.ts";
test("músculo: 'subiu/caiu X%' só com série na semana e 2 medidas; sem base, rótulo neutro ou nada", () => {
  const sobe = tendenciaE1rm([50, null, 54]);
  assert.equal(sobe.texto, "subiu 8%");
  assert.equal(tendenciaComBase(sobe, 6)?.texto, "subiu 8%");
  assert.equal(tendenciaComBase(sobe, 0), null, "0 séries na semana: nada de %");
  assert.equal(tendenciaComBase(tendenciaE1rm([50]), 4)?.texto, "ainda sem base para comparar");
  assert.equal(tendenciaComBase(tendenciaE1rm([]), 0), null);
  assert.equal(tendenciaComBase(tendenciaE1rm([50, 50.2]), 3)?.tipo, "igual");
});

test("o número grande de Tudo soma a janela inteira: nunca menor que o de um período menor", () => {
  const hoje = "2026-12-17", primeiro = "2026-11-13";
  const sessoes = ["2026-11-13", "2026-11-16", "2026-11-19", "2026-11-23", "2026-12-01", "2026-12-03", "2026-12-07", "2026-12-10", "2026-12-14"];
  const por = (p: string) => evolucao(J(p, hoje, primeiro), [raw("2026-09", "2026-12", { primeiro, sessoes })], OPTS(hoje));
  const dias = Object.fromEntries(CADEIA.map((p) => [p, por(p).treino.dias.valor]));
  assert.equal(dias.tudo, 9);
  assert.equal(dias["3m"], 9);
  for (let i = 1; i < CADEIA.length; i++) if (CADEIA[i] !== "mes") assert.ok(dias[CADEIA[i]]! >= dias[CADEIA[i - 1]]!, `${CADEIA[i]} < ${CADEIA[i - 1]}`);
  assert.ok(dias.tudo! >= dias.mes!);
});

test("Tudo só compara com o começo com base: menos de 3 meses de histórico, sem 'a mais/menos que no começo'", () => {
  const hoje = "2026-12-17", primeiro = "2026-11-13";
  const v = evolucao(J("tudo", hoje, primeiro), [raw("2026-09", "2026-12", { primeiro, sessoes: ["2026-11-13", "2026-11-16", "2026-12-01", "2026-12-03"],
    peso: [{ date: "2026-11-13", kg: 70 }, { date: "2026-12-10", kg: 71 }], comecoCorpo: { peso: { date: "2026-11-13", value: 70 }, braco: null, cintura: null, ombro: null } })], OPTS(hoje));
  assert.equal(v.janela.comeco, null);
  assert.equal(v.treino.dias.difComeco, null);
  assert.equal(v.corpo.peso.difComeco, null);
  assert.equal(v.corpo.peso.comeco, null);
  // com 3 meses ou mais, volta a comparar
  const longo = evolucao(J("tudo", hoje, "2026-09-10"), [raw("2026-09", "2026-12", { primeiro: "2026-09-10", sessoes: ["2026-09-12", "2026-12-01", "2026-12-03"] })], OPTS(hoje));
  assert.ok(longo.janela.comeco);
  assert.equal(longo.treino.dias.difComeco, 1);
});
