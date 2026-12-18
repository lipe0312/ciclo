// #431 Hoje igual ao preview d01: saudação por hora, "% do dia" do anel do topo, séries da semana e as 4 métricas do dia
// (sono, proteína, água, kcal), que sempre abrem a folha. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { META_SONO_H, mediasSemana, metricasDoDia, progressoDoDia, saudacao, seriesDaSemana } from "../src/index.ts";
import type { MediaCard } from "../src/index.ts";

const HOJE = "2026-11-12";
const add = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// ---------- saudação ----------
test("saudação: bom dia, boa tarde e boa noite pela hora, com o primeiro nome", () => {
  assert.equal(saudacao(5, "Rafa Exemplo"), "Bom dia, Rafa");
  assert.equal(saudacao(11, "Rafa"), "Bom dia, Rafa");
  assert.equal(saudacao(12, "  Ana   Maria "), "Boa tarde, Ana");
  assert.equal(saudacao(17, "Ana"), "Boa tarde, Ana");
  assert.equal(saudacao(18, "Ana"), "Boa noite, Ana");
  assert.equal(saudacao(0, "Ana"), "Boa noite, Ana");
  assert.equal(saudacao(4, "Ana"), "Boa noite, Ana");
});

test("saudação: sem nome, só a saudação; nome comprido é cortado; hora inválida vira bom dia", () => {
  assert.equal(saudacao(9, null), "Bom dia");
  assert.equal(saudacao(14, "   "), "Boa tarde");
  assert.equal(saudacao(20, undefined), "Boa noite");
  const longo = "Maximilianoooooooooooooooooo";
  assert.equal(saudacao(9, longo), `Bom dia, ${longo.slice(0, 20)}…`);
  assert.equal(saudacao(Number.NaN, "Rafa"), "Bom dia, Rafa");
});

// ---------- % do dia ----------
test("% do dia: média do treino de hoje e das metas de comida, cada parte no teto de 100", () => {
  assert.equal(progressoDoDia({ treino: 0, partes: [{ hoje: 96, meta: 140 }, { hoje: 1310, meta: 2200 }] }), Math.round((0 + 96 / 140 * 100 + 1310 / 2200 * 100) / 3));
  assert.equal(progressoDoDia({ treino: 100, partes: [{ hoje: 300, meta: 140 }, { hoje: 5000, meta: 2200 }] }), 100);
  // sem treino hoje (descanso): só as metas contam; sem registro, a parte conta 0
  assert.equal(progressoDoDia({ treino: null, partes: [{ hoje: null, meta: 140 }, { hoje: 1100, meta: 2200 }] }), 25);
  // parte sem meta fica de fora; nada para contar = null (o anel não inventa)
  assert.equal(progressoDoDia({ treino: null, partes: [{ hoje: 5, meta: null }, { hoje: 5, meta: 0 }] }), null);
  assert.equal(progressoDoDia({ treino: 40, partes: [] }), 40);
});

// ---------- séries da semana ----------
test("séries da semana: feitas até a meta de cada músculo, falta e quem já passou do mínimo", () => {
  const s = seriesDaSemana({ peito: 12, costas: 6, quad: 2 }, { peito: 10, costas: 10, quad: 10 })!;
  assert.deepEqual([s.feitas, s.meta, s.pct], [18, 30, 60]); // peito conta 10, não 12
  assert.deepEqual(s.dica, { estado: "falta", texto: "Faltam 12 séries · peito já passou do mínimo" });
  const dois = seriesDaSemana({ peito: 10, costas: 11, quad: 0 }, { peito: 10, costas: 10, quad: 10 })!;
  assert.equal(dois.dica.texto, "Faltam 10 séries · costas e peito já passaram do mínimo");
  const tres = seriesDaSemana({ peito: 10, costas: 10, biceps: 6, quad: 0 }, { peito: 10, costas: 10, biceps: 6, quad: 10 })!;
  assert.equal(tres.dica.texto, "Faltam 10 séries · 3 músculos já passaram do mínimo");
  assert.equal(seriesDaSemana({}, { peito: 10 })!.dica.texto, "Faltam 10 séries");
  assert.deepEqual(seriesDaSemana({ peito: 1 }, { peito: 1 })!.dica, { estado: "feito", texto: "Semana fechada" });
  assert.equal(seriesDaSemana({ peito: 9 }, { peito: 10 })!.dica.texto, "Falta 1 série");
});

test("séries da semana: sem meta não há cartão; número estranho não entra", () => {
  assert.equal(seriesDaSemana({ peito: 3 }, {}), null);
  assert.equal(seriesDaSemana({ peito: 3 }, null), null);
  const s = seriesDaSemana({ peito: Number.NaN, costas: -4 } as Record<string, number>, { peito: 4, costas: 4, x: Number.POSITIVE_INFINITY } as Record<string, number>)!;
  assert.deepEqual([s.feitas, s.meta], [0, 8]);
});

// ---------- métricas do dia ----------
const medias = (): MediaCard[] => mediasSemana({
  comida: [{ date: HOJE, kcal: 1310, prot: 96 }, { date: add(HOJE, -1), kcal: 2000, prot: 120 }],
  agua: [{ date: HOJE, litros: 1.6 }, { date: add(HOJE, -1), litros: 2.4 }, { date: add(HOJE, -2), litros: 2 }],
  sono: [{ date: add(HOJE, -1), horas: 7 }, { date: add(HOJE, -2), horas: 8 }],
}, HOJE, 140);
const dias = (kcalHoje: number | null) => Array.from({ length: 7 }, (_, i) => {
  const date = add(HOJE, i - 6), k = date === HOJE ? kcalHoje : date === add(HOJE, -1) ? 2000 : null;
  return { date, kcal: k ?? 0, prot: 0, logged: k != null, conta: k != null };
});
const comida = (kcal: number | null, prot = 96) => ({ hoje: { kcal: kcal ?? 0, prot: kcal == null ? 0 : prot, logged: kcal != null }, media: { days: dias(kcal) }, avgKcal: kcal == null ? 2000 : Math.round((kcal + 2000) / 2), metaKcal: 2200, metaProt: 140 });

test("métricas do dia: sono, proteína, água e kcal, nesta ordem, com o valor de hoje", () => {
  const m = metricasDoDia({ hoje: HOJE, medias: medias(), comida: comida(1310) });
  assert.deepEqual(m.map((x) => x.id), ["sono", "prot", "agua", "kcal"]);
  assert.deepEqual(m.map((x) => x.hoje), [null, 96, 1.6, 1310]);
  assert.deepEqual(m.map((x) => x.meta), [META_SONO_H, 140, null, 2200]); // #544 o sono tem meta (8 h)
  const [sono, prot, agua, kcal] = m;
  assert.deepEqual(prot.dica, { estado: "falta", texto: "Faltam 44 g" });
  assert.equal(prot.pct, 69);
  assert.deepEqual(kcal.dica, { estado: "falta", texto: "Faltam 890 kcal" });
  assert.equal(kcal.pct, 60);
  // sem meta: compara com a média da semana e enche contra o melhor dia
  assert.deepEqual(agua.dica, { estado: "falta", texto: "Média da semana: 2 L" });
  assert.equal(agua.pct, 67);
  // sem registro hoje: valor null, nada enche, e a dica diz (a folha abre do mesmo jeito)
  assert.deepEqual([sono.pct, sono.dica], [0, { estado: "info", texto: "Sem registro hoje" }]);
  // a folha recebe os 7 dias de cada uma, kcal incluída
  assert.equal(kcal.semana.dias.length, 7);
  assert.deepEqual(kcal.semana.dias.slice(-2).map((d) => d.v), [2000, 1310]);
  assert.equal(kcal.semana.media, 1655);
  assert.equal(kcal.semana.vazio.href, "#comida");
});

test("métricas do dia: meta batida, kcal na meta e acima dela, água acima da média", () => {
  const ok = metricasDoDia({ hoje: HOJE, medias: medias(), comida: comida(2100, 150) });
  assert.deepEqual(ok[1].dica, { estado: "feito", texto: "Meta batida" });
  assert.equal(ok[1].pct, 100);
  assert.deepEqual(ok[3].dica, { estado: "feito", texto: "Na meta" });
  const acima = metricasDoDia({ hoje: HOJE, medias: medias(), comida: comida(3100) });
  assert.deepEqual(acima[3].dica, { estado: "atencao", texto: "900 kcal acima da meta" });
  const agua = mediasSemana({ comida: [], agua: [{ date: HOJE, litros: 3 }, { date: add(HOJE, -1), litros: 2 }], sono: [] }, HOJE, 140);
  assert.deepEqual(metricasDoDia({ hoje: HOJE, medias: agua, comida: comida(null) })[2].dica, { estado: "feito", texto: "Acima da média da semana" });
  const so = mediasSemana({ comida: [], agua: [{ date: HOJE, litros: 2 }], sono: [] }, HOJE, 140);
  assert.deepEqual(metricasDoDia({ hoje: HOJE, medias: so, comida: comida(null) })[2].dica, { estado: "feito", texto: "Na média da semana" });
});

test("métricas do dia: conta nova (nada registrado) e cache antigo sem médias não quebram", () => {
  const m = metricasDoDia({ hoje: HOJE, medias: [], comida: comida(null) });
  assert.deepEqual(m.map((x) => x.hoje), [null, null, null, null]);
  assert.ok(m.every((x) => x.pct === 0 && x.dica.texto === "Sem registro hoje"));
  assert.deepEqual(m.map((x) => x.semana.vazio.href), ["#diario", "#comida", "#diario/checkout", "#comida"]);
});

test("#544 sono: meta de 8 h como no preview (7h12 = ok), faltam X h abaixo de 90%, meta batida a partir de 8 h", () => {
  const com = (horas: number | null) => metricasDoDia({ hoje: HOJE, medias: mediasSemana({ comida: [], agua: [],
    sono: horas == null ? [{ date: add(HOJE, -1), horas: 7 }] : [{ date: HOJE, horas }] }, HOJE, 140), comida: comida(null) })[0];
  assert.equal(META_SONO_H, 8);
  const ok = com(7.2);
  assert.deepEqual([ok.meta, ok.pct, ok.dica], [8, 90, { estado: "feito", texto: "Ok" }]);
  assert.equal(ok.semana.meta, 8, "a folha desenha a linha da meta nas 7 barras");
  assert.deepEqual(com(8.5).dica, { estado: "feito", texto: "Meta batida" });
  assert.deepEqual(com(6).dica, { estado: "falta", texto: "Faltam 2 h" });
  assert.equal(com(6).pct, 75);
  assert.deepEqual(com(null).dica, { estado: "info", texto: "Sem registro hoje" });
  // a média da semana (cartão "Médias") continua sem meta inventada
  assert.equal(mediasSemana({ comida: [], agua: [], sono: [{ date: HOJE, horas: 7 }] }, HOJE, 140).find((x) => x.id === "sono")!.meta, null);
});
