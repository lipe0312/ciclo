// #576 Água ao longo do dia (+250 ml no mesmo registro do Diário) e janela de jejum. Ambos opcionais e desligados por padrão.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AGUA_MAX_ML, AGUA_PASSO_ML, desfazerAgua, estadoJejum, lerJejum, minutoDaRefeicao, passoHora, somarAgua, textoAgua, textoJejum } from "../src/comida-jejum.ts";
import { lerRegrasMedias, mostrarNoResumo, regrasMediasDe } from "../src/comida-medias.ts";

const J = { abre: 12, fecha: 20 };
const agora = (data: string, h: number, m = 0) => ({ data, min: h * 60 + m });
const ref = (data: string, h: number, m = 0) => ({ data, min: h * 60 + m });

test("água: +250 ml soma no valor do check-out; sem valor começa de 0; passa de 10 L não grava", () => {
  assert.equal(AGUA_PASSO_ML, 250);
  assert.equal(somarAgua(null), 250);
  assert.equal(somarAgua(1500), 1750);
  assert.equal(somarAgua(AGUA_MAX_ML - 250), AGUA_MAX_ML);
  assert.equal(somarAgua(AGUA_MAX_ML), null);
});

test("água: desfazer volta 250 ml sem passar de 0, e devolve 'sem resposta' se antes não havia valor", () => {
  assert.equal(desfazerAgua(1750, 1500), 1500);
  assert.equal(desfazerAgua(1750, 1750), 1500, "outro aparelho já mexeu: tira só o que somei");
  assert.equal(desfazerAgua(250, null), null);
  assert.equal(desfazerAgua(250, 0), 0);
  assert.equal(desfazerAgua(100, 0), 0);
  assert.equal(desfazerAgua(null, null), null);
});

test("água: o texto mostra X / meta em litros", () => {
  assert.equal(textoAgua(1250, 2500), "Água 1,25 / 2,5 L");
  assert.equal(textoAgua(null, 2500), "Água 0 / 2,5 L");
  assert.equal(textoAgua(2500, 2500), "Água 2,5 / 2,5 L");
});

test("jejum: dentro da janela de alimentação, 'Janela aberta até 20h'", () => {
  const e = estadoJejum({ janela: J, agora: agora("2026-12-20", 15), refeicoes: [ref("2026-12-20", 12, 30)] });
  assert.deepEqual(e, { tipo: "aberta", ate: 20 });
  assert.equal(textoJejum(e), "Janela aberta até 20h");
});

test("jejum: fora da janela, horas desde a última refeição (floor)", () => {
  const e = estadoJejum({ janela: J, agora: agora("2026-12-20", 10, 40), refeicoes: [ref("2026-12-19", 20, 30)] });
  assert.deepEqual(e, { tipo: "jejum", horas: 14, minutos: 10 });
  assert.equal(textoJejum(e), "Em jejum há 14 h");
});

test("jejum: menos de 1 hora fala em minutos; refeição fora da janela também zera a contagem", () => {
  assert.equal(textoJejum(estadoJejum({ janela: J, agora: agora("2026-12-20", 21, 40), refeicoes: [ref("2026-12-20", 21, 0)] })), "Em jejum há 40 min");
  assert.equal(textoJejum(estadoJejum({ janela: J, agora: agora("2026-12-20", 22, 30), refeicoes: [ref("2026-12-20", 19, 0), ref("2026-12-20", 21, 30)] })), "Em jejum há 1 h");
});

test("jejum: refeição depois da meia-noite vale como a última (vira o dia)", () => {
  const refs = [ref("2026-12-19", 20, 0), ref("2026-12-20", 0, 30)];
  assert.equal(textoJejum(estadoJejum({ janela: J, agora: agora("2026-12-20", 7, 45), refeicoes: refs })), "Em jejum há 7 h");
  assert.equal(textoJejum(estadoJejum({ janela: J, agora: agora("2026-12-20", 7, 45), refeicoes: [refs[0]] })), "Em jejum há 11 h", "sem o lanche da madrugada");
  assert.equal(textoJejum(estadoJejum({ janela: J, agora: agora("2026-12-20", 0, 20), refeicoes: [ref("2026-12-19", 23, 50)] })), "Em jejum há 30 min", "meia-noite no meio da contagem");
});

test("jejum: janela que atravessa a meia-noite (20h–4h)", () => {
  const w = { abre: 20, fecha: 4 };
  assert.deepEqual(estadoJejum({ janela: w, agora: agora("2026-12-20", 1), refeicoes: [] }), { tipo: "aberta", ate: 4 });
  assert.deepEqual(estadoJejum({ janela: w, agora: agora("2026-12-20", 22), refeicoes: [] }), { tipo: "aberta", ate: 4 });
  assert.equal(estadoJejum({ janela: w, agora: agora("2026-12-20", 10), refeicoes: [ref("2026-12-20", 3)] }).tipo, "jejum");
});

test("jejum: fora da janela e sem refeição registrada, diz quando a janela abre (sem inventar horas)", () => {
  const e = estadoJejum({ janela: J, agora: agora("2026-12-20", 8), refeicoes: [] });
  assert.deepEqual(e, { tipo: "fechada", abre: 12 });
  assert.equal(textoJejum(e), "Janela abre às 12h");
});

test("jejum: refeição no futuro (relógio) é ignorada", () => {
  assert.equal(estadoJejum({ janela: J, agora: agora("2026-12-20", 8), refeicoes: [ref("2026-12-20", 9)] }).tipo, "fechada");
});

test("hora da refeição: a de registro se houver; senão a hora típica da refeição", () => {
  assert.equal(minutoDaRefeicao("almoco", 13 * 60 + 5), 785);
  assert.equal(minutoDaRefeicao("almoco", null), 12 * 60);
  assert.equal(minutoDaRefeicao("ceia", undefined), 22 * 60);
});

test("janela: validador aceita 0–23 diferentes e liga/desliga; recusa o resto", () => {
  assert.deepEqual(lerJejum({ ativo: true, abre: 12, fecha: 20 }), { ok: true, jejum: { ativo: true, abre: 12, fecha: 20 } });
  assert.equal(lerJejum({ ativo: true, abre: 12, fecha: 12 }).ok, false);
  assert.equal(lerJejum({ abre: 24 }).ok, false);
  assert.equal(lerJejum({ abre: 11.5 }).ok, false);
  assert.equal(lerJejum({ ativo: "sim" }).ok, false);
  assert.equal(lerJejum({ x: 1 }).ok, false);
  assert.equal(lerJejum(null).ok, false);
});

test("regras das médias: jejum entra como campo opcional, desligado por padrão, e o servidor guarda só o que é válido", () => {
  const padrao = regrasMediasDe(null);
  assert.equal(padrao.jejum, undefined);
  assert.equal(mostrarNoResumo(padrao).agua, false);
  const r = lerRegrasMedias({ jejum: { ativo: true, abre: 12, fecha: 20 } });
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.regras.jejum, { ativo: true, abre: 12, fecha: 20 });
  assert.equal(lerRegrasMedias({ jejum: { ativo: true, abre: 99 } }).ok, false);
  assert.deepEqual(regrasMediasDe({ jejum: { ativo: true, abre: 10, fecha: 18 } }).jejum, { ativo: true, abre: 10, fecha: 18 });
  assert.equal(regrasMediasDe({ jejum: { ativo: "sim", abre: 99 } }).jejum, undefined, "lixo vira padrão");
  // um patch só de {ativo} funde com a janela que já existe
  const base = regrasMediasDe({ jejum: { ativo: false, abre: 10, fecha: 18 } });
  const p = lerRegrasMedias({ jejum: { ativo: true } }, base);
  assert.deepEqual(p.ok && p.regras.jejum, { ativo: true, abre: 10, fecha: 18 });
});

test("janela: os botões − e + andam de 1 em 1 hora, dão a volta no dia e pulam a hora da outra ponta", () => {
  assert.equal(passoHora(12, 1, 20), 13);
  assert.equal(passoHora(12, -1, 20), 11);
  assert.equal(passoHora(23, 1, 12), 0);
  assert.equal(passoHora(0, -1, 12), 23);
  assert.equal(passoHora(19, 1, 20), 21, "não fica igual à outra ponta");
  assert.equal(passoHora(21, -1, 20), 19);
});
