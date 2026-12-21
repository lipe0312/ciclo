// #610 Evolução › Músculos com período: séries por músculo agrupadas por dia (Semana), semana (3 meses) e mês (mais de 3 meses de
// histórico) vindas do mesmo EvolucaoView (sem consulta extra por músculo), média por semana, meta proporcional, Tudo nunca menor
// que 3 meses, e período sem série devolve vazio (nunca 0%). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { evolucao, janelaEvolucao } from "../src/evolucao.ts";
import type { EvolucaoOpts, EvolucaoRaw, JanelaEvo } from "../src/evolucao.ts";
import { REGRAS_MEDIAS_PADRAO } from "../src/comida-medias.ts";

const DAY = 864e5;
const add = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const J = (periodo: string, hoje: string, primeiro: string | null): JanelaEvo => {
  const r = janelaEvolucao(periodo, hoje, { primeiro });
  assert.ok(r.ok, r.ok ? "" : r.erro);
  return r.j;
};
const raw = (de: string, ate: string, x: Partial<EvolucaoRaw> = {}): EvolucaoRaw => ({
  de, ate, sets: [], e1rm: [], sessoes: [], presenca: [], cardio: [], refeicoes: [], naoComi: [], bebida: [], agua: [], sono: [], alcool: [],
  peso: [], medidas: [], recordeAntes: [], primeiro: null, comecoCorpo: { peso: null, braco: null, cintura: null, ombro: null }, regrasMedias: REGRAS_MEDIAS_PADRAO, ...x,
});
const OPTS = (hoje: string, x: Partial<EvolucaoOpts> = {}): EvolucaoOpts => ({ hoje, prioridades: ["ombro"], diasMeta: 3, objetivo: { bracoCm: 1.5, cinturaCm: 0, pesoKg: 1.5 },
  metaProteina: 150, metaKcal: 2500, metaSemanal: { ombro: 12, peito: 10, quad: 14 }, ...x });
const linha = (v: ReturnType<typeof evolucao>, m: string) => v.musculos.linhas.find((l) => l.muscle === m);

// hoje = domingo 2026-12-20. Desde 2026-10-05 (11 semanas, dentro de 3 meses): ombro toda segunda (4 séries) e quinta (3), peito toda terça (6)
const HOJE = "2026-12-20", PRIMEIRO = "2026-10-05";
const sets: EvolucaoRaw["sets"] = [], sessoes: string[] = [];
for (let d = PRIMEIRO; d <= HOJE; d = add(d, 1)) {
  const dow = (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7;
  if (dow === 0) { sets.push({ date: d, muscle: "ombro", n: 4 }); sessoes.push(d); }
  if (dow === 3) { sets.push({ date: d, muscle: "ombro", n: 3 }); sessoes.push(d); }
  if (dow === 1) { sets.push({ date: d, muscle: "peito", n: 6 }); sessoes.push(d); }
}
const e1rm: EvolucaoRaw["e1rm"] = [{ date: "2026-12-07", exerciseId: "Lateral", muscle: "ombro", e1rm: 20 }, { date: "2026-12-17", exerciseId: "Lateral", muscle: "ombro", e1rm: 22 }];
const R = () => [raw("2025-12", "2026-12", { primeiro: PRIMEIRO, sets, sessoes, e1rm })];

test("Semana: séries por dia, total contra a meta da semana inteira e média por semana igual ao total", () => {
  const v = evolucao(J("semana", HOJE, PRIMEIRO), R(), OPTS(HOJE));
  const o = linha(v, "ombro")!;
  assert.equal(v.janela.grupo, "dia");
  assert.deepEqual(o.s.baldes, [4, 0, 0, 3, 0, 0, 0], "uma barra por dia da semana (seg a dom)");
  assert.equal(o.total, 7);
  assert.equal(o.semanas, 1);
  assert.equal(o.mediaSemanal, 7);
  assert.equal(o.meta, 12);
  assert.equal(o.metaPeriodo, 12, "Semana: a meta da semana inteira");
  assert.equal(o.pctMeta, 58);
  assert.deepEqual([o.primeira, o.segunda], [4, 3], "1ª vez = séries do 1º dia da semana; 2ª vez = dos outros dias");
});

test("3 meses: agrupa por semana; meta proporcional aos dias e média semanal", () => {
  const v = evolucao(J("3m", HOJE, PRIMEIRO), R(), OPTS(HOJE));
  const o = linha(v, "ombro")!;
  assert.equal(v.janela.grupo, "semana");
  assert.equal(o.s.baldes.length, v.baldes.length, "uma barra por balde, sem consulta extra por músculo");
  assert.equal(o.total, 7 * 11, "11 semanas, 7 séries por semana");
  assert.equal(o.semanas, 11);
  assert.equal(o.mediaSemanal, 7);
  assert.equal(o.metaPeriodo, 12 * 11, "meta semanal × semanas do período");
  assert.equal(o.pctMeta, 58);
});

test("mais de 3 meses de histórico agrupa por mês e as barras seguem os baldes", () => {
  const longo = evolucao(J("1a", HOJE, "2025-12-22"), [raw("2025-12", "2026-12", { primeiro: "2025-12-22", sets: [{ date: "2026-01-05", muscle: "ombro", n: 5 }, { date: "2026-12-14", muscle: "ombro", n: 5 }], sessoes: ["2026-01-05", "2026-12-14"] })], OPTS(HOJE));
  assert.equal(longo.janela.grupo, "mes");
  assert.equal(longo.musculos.linhas[0].s.baldes.length, longo.baldes.length);
  assert.equal(longo.musculos.linhas[0].total, 10);
  const v6 = evolucao(J("6m", HOJE, PRIMEIRO), R(), OPTS(HOJE)), v1a = evolucao(J("1a", HOJE, PRIMEIRO), R(), OPTS(HOJE));
  assert.equal(linha(v1a, "ombro")!.total, linha(v6, "ombro")!.total, "o histórico (11 semanas) cabe em ambos");
});

test("Tudo nunca é menor que 3 meses: o total de cada músculo em Tudo >= 3 meses >= Mês", () => {
  const por = (p: string) => linha(evolucao(J(p, HOJE, PRIMEIRO), R(), OPTS(HOJE)), "peito")!.total;
  assert.ok(por("tudo") >= por("3m"));
  assert.ok(por("3m") >= por("mes"));
  assert.equal(por("tudo"), por("3m"), "o histórico cabe em 3 meses");
  const curto = evolucao(J("tudo", "2026-12-20", "2026-12-18"), [raw("2025-12", "2026-12", { primeiro: "2026-12-18", sets: [{ date: "2026-12-18", muscle: "peito", n: 6 }], sessoes: ["2026-12-18"] })], OPTS(HOJE));
  assert.equal(linha(curto, "peito")!.semanas, 1, "histórico curto: nunca menos de 1 semana (a média não explode)");
});

test("período sem série devolve vazio, e não 0%", () => {
  const sem = evolucao(J("semana", HOJE, null), [raw("2025-12", "2026-12")], OPTS(HOJE));
  assert.equal(sem.musculos.temDados, false);
  assert.ok(sem.musculos.linhas.every((l) => l.total === 0 && l.pctMeta === null && l.mediaSemanal === null), "sem dado não é 0%");
  // há histórico, mas a semana atual não tem série de ombro
  const so = evolucao(J("semana", HOJE, PRIMEIRO), [raw("2025-12", "2026-12", { primeiro: PRIMEIRO, sets: [{ date: "2026-12-01", muscle: "ombro", n: 5 }], sessoes: ["2026-12-01"] })], OPTS(HOJE));
  assert.equal(so.musculos.temDados, false);
  assert.equal(linha(so, "ombro")!.pctMeta, null);
});

test("entram os músculos com série no período e os prioritários; prioritários primeiro, o resto por volume", () => {
  const v = evolucao(J("3m", HOJE, PRIMEIRO), R(), OPTS(HOJE, { prioridades: ["peito"] }));
  assert.deepEqual(v.musculos.linhas.map((l) => l.muscle), ["peito", "ombro"]);
  const v2 = evolucao(J("3m", HOJE, PRIMEIRO), R(), OPTS(HOJE, { prioridades: ["quad"] }));
  assert.deepEqual(v2.musculos.linhas.map((l) => l.muscle), ["quad", "ombro", "peito"]);
  assert.equal(linha(v2, "quad")!.total, 0);
  assert.equal(linha(v2, "quad")!.pctMeta, null, "prioritário sem série: sem porcentagem inventada");
});

test("e1RM por músculo vem do mesmo dado: melhor do período e uma barra por balde", () => {
  const v = evolucao(J("3m", HOJE, PRIMEIRO), R(), OPTS(HOJE));
  const o = linha(v, "ombro")!;
  assert.equal(o.e1rm.length, 1);
  assert.equal(o.e1rm[0].exerciseId, "Lateral");
  assert.equal(o.e1rm[0].s.valor, 22);
  assert.equal(o.e1rm[0].s.baldes.length, v.baldes.length);
  assert.equal(o.e1rm[0].s.baldes.filter((x) => x != null).length, 2);
  assert.equal(linha(v, "peito")!.e1rm.length, 0);
});

test("Treino deixa de trazer as séries por músculo (agora são da aba Músculos)", () => {
  assert.equal("series" in evolucao(J("3m", HOJE, PRIMEIRO), R(), OPTS(HOJE)).treino, false);
});

test("sem base para comparar: um período sem o anterior não tem diferença", () => {
  assert.equal(linha(evolucao(J("3m", HOJE, PRIMEIRO), R(), OPTS(HOJE)), "ombro")!.s.difAnterior, null);
});

test("Mês: o total e as barras são da mesma janela (1/dez com séries só em 30/nov, que cai na segunda-feira do encaixe com a Semana)", () => {
  const hoje = "2026-12-01", primeiro = "2026-11-02"; // terça; a segunda é 30/nov
  const sets2: EvolucaoRaw["sets"] = [{ date: "2026-11-30", muscle: "ombro", n: 6 }];
  const v = evolucao(J("mes", hoje, primeiro), [raw("2026-11", "2026-12", { primeiro, sets: sets2, sessoes: ["2026-11-30"] })], OPTS(hoje));
  const o = linha(v, "ombro")!;
  assert.equal(v.janela.inicio, "2026-11-30");
  assert.equal(o.s.baldes.reduce<number>((a, x) => a + (x ?? 0), 0), 6, "a barra tem as 6 séries");
  assert.equal(o.total, 6, "o total é o das barras");
  assert.equal(o.s.valor, 6, "o número grande do cartão também");
  assert.equal(v.musculos.temDados, true, "nada de 'Sem séries neste período'");
  assert.equal(o.s.difAnterior, null, "janela diferente do mês do calendário: sem diferença inventada");
  // janela igual (dia 15): o total segue a conta normal, com a comparação
  const v2 = evolucao(J("mes", "2026-12-15", primeiro), [raw("2026-11", "2026-12", { primeiro, sets: sets2, sessoes: ["2026-11-30"] })], OPTS("2026-12-15"));
  assert.equal(linha(v2, "ombro")!.total, 0, "dia 15: 30/nov já é de fora do mês");
});

test("Tudo: o recorde de um músculo olha o período inteiro, não só o mês atual", () => {
  const hoje = "2026-12-20", primeiro = "2026-09-07";
  const e = [{ date: "2026-09-10", exerciseId: "Lateral", muscle: "ombro", e1rm: 18 }, { date: "2026-10-15", exerciseId: "Lateral", muscle: "ombro", e1rm: 25 },
    { date: "2026-12-10", exerciseId: "Lateral", muscle: "ombro", e1rm: 20 }];
  const v = evolucao(J("tudo", hoje, primeiro), [raw("2025-12", "2026-12", { primeiro, sets, sessoes, e1rm: e })], OPTS(hoje));
  const ex = linha(v, "ombro")!.e1rm[0];
  assert.equal(ex.s.valor, 25, "o melhor do período inteiro");
  assert.equal(ex.recorde, true, "o 25 de outubro bateu o 18 de setembro, fora do mês atual");
  assert.equal(ex.valorRecorde, 25);
  const sem = evolucao(J("tudo", hoje, primeiro), [raw("2025-12", "2026-12", { primeiro, sets, sessoes, e1rm: [e[2], { ...e[1], date: "2026-12-12", e1rm: 19 }], recordeAntes: [{ exerciseId: "Lateral", e1rm: 30 }] })], OPTS(hoje));
  assert.equal(linha(sem, "ombro")!.e1rm[0].recorde, false, "com um recorde anterior maior, nada é recorde");
});

test("comBase: só há base para comparar quando existem séries no período de comparação", () => {
  const hoje = "2026-12-20";
  const com = evolucao(J("mes", hoje, PRIMEIRO), R(), OPTS(hoje));
  assert.equal(com.musculos.comBase, true, "novembro tem séries");
  // o período anterior existe (datas), mas sem nenhuma série dentro: sem base
  const so = evolucao(J("mes", hoje, "2026-10-01"), [raw("2025-12", "2026-12", { primeiro: "2026-10-01", sessoes: ["2026-10-05"], sets: [{ date: "2026-12-10", muscle: "ombro", n: 5 }] })], OPTS(hoje));
  assert.ok(so.janela.anterior, "o período anterior existe nas datas");
  assert.equal(so.musculos.comBase, false);
  const tudoCurto = evolucao(J("tudo", hoje, "2026-12-10"), [raw("2025-12", "2026-12", { primeiro: "2026-12-10", sets: [{ date: "2026-12-10", muscle: "ombro", n: 5 }], sessoes: ["2026-12-10"] })], OPTS(hoje));
  assert.equal(tudoCurto.musculos.comBase, false, "Tudo sem 3 meses de histórico não compara");
});
