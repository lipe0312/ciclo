// #652 Campo − valor +: a tabela de tipos e as funções puras (ler, limitar, somar o passo, formatar).
import { test } from "node:test";
import assert from "node:assert/strict";
import { TIPOS_CAMPO, decidirCampo, faixaCampo, falaCampo, formatarCampo, lerCampo, limitarCampo, rotuloComUnidade, rotuloFalado, somarPasso, textoCampo, type NomeCampo } from "../src/campo-numero.ts";

const NOMES = Object.keys(TIPOS_CAMPO) as NomeCampo[];

test("cada tipo: limites coerentes, passo positivo e valor inicial dentro deles", () => {
  for (const n of NOMES) {
    const t = TIPOS_CAMPO[n];
    assert.ok(t.passo > 0 && t.min < t.max, n);
    assert.ok(t.inicio >= t.min && t.inicio <= t.max, `${n}: início fora do limite`);
  }
});

test("cada tipo: limites passam, fora deles não; vazio e lixo são recusados", () => {
  for (const n of NOMES) {
    const t = TIPOS_CAMPO[n];
    assert.equal(lerCampo(n, formatarCampo(n, t.min)), t.min, `${n} min`);
    assert.equal(lerCampo(n, formatarCampo(n, t.max)), t.max, `${n} max`);
    if (n !== "horario") {
      assert.equal(lerCampo(n, String(t.max + 1)), null, `${n} acima`);
      assert.equal(lerCampo(n, String(t.min - 1)), null, `${n} abaixo`);
    }
    for (const x of ["", " ", "abc", "0x1A", "1e1", "2,", ",5", "2,5,1", "1 0", "NaN", "Infinity"]) assert.equal(lerCampo(n, x), null, `${n}: ${x}`);
    assert.equal(limitarCampo(n, t.max + 1000), t.max, n);
    assert.equal(limitarCampo(n, t.min - 1000), t.min, n);
  }
});

test("cada tipo: − e + andam pelo passo e param no limite; sem resposta começa no valor inicial", () => {
  for (const n of NOMES) {
    const t = TIPOS_CAMPO[n];
    assert.equal(somarPasso(n, null, 1), t.inicio, n);
    assert.equal(somarPasso(n, null, -1), t.inicio, n);
    assert.equal(somarPasso(n, t.min, 1), t.min + t.passo, n);
    assert.equal(somarPasso(n, t.max, 1), t.max, n);
    assert.equal(somarPasso(n, t.min, -1), t.min, n);
  }
});

test("duração: digitar 50 vale mesmo com passo de 15 (o passo é só do − e +)", () => {
  assert.equal(TIPOS_CAMPO.duracao.passo, 15);
  assert.equal(lerCampo("duracao", "50"), 50);
  assert.equal(somarPasso("duracao", 50, 1), 65);
  assert.equal(somarPasso("duracao", 50, -1), 35);
  assert.equal(lerCampo("duracao", "20"), 20); // o mesmo mínimo do servidor (perfil.ts)
  assert.equal(lerCampo("duracao", "19"), null);
  assert.equal(lerCampo("duracao", "181"), null);
  assert.equal(lerCampo("cardio", "1"), 1);
});

test("vírgula e ponto; arredonda nas casas do tipo sem erro de float; o limite vale sobre o digitado (#254)", () => {
  assert.equal(lerCampo("litros", "2,5"), 2.5);
  assert.equal(lerCampo("litros", " 2.25 "), 2.25);
  assert.equal(lerCampo("litros", "1,005"), 1.01);
  assert.equal(lerCampo("litros", "1.004"), 1);
  assert.equal(lerCampo("litros", "0,005"), 0.01);
  assert.equal(lerCampo("litros", "9,999"), 10);
  assert.equal(lerCampo("litros", "10,00"), 10);
  assert.equal(lerCampo("litros", "10,0004"), null);
  assert.equal(lerCampo("pesoCorporal", "72,35"), 72.4);
  assert.equal(lerCampo("carga", "41,25"), 41.25);
});

test("meta aceita negativo (hífen ou sinal de menos); tipo sem negativo recusa", () => {
  assert.equal(lerCampo("metaCintura", "-2,5"), -2.5);
  assert.equal(lerCampo("metaCintura", "−2,5"), -2.5);
  assert.equal(lerCampo("metaCintura", "+2"), 2);
  assert.equal(lerCampo("litros", "-1"), null);
  assert.equal(somarPasso("metaBraco", 0, -1), -0.5);
});

test("tipos inteiros recusam decimal (50,5 não vira 51)", () => {
  for (const n of NOMES.filter((x) => TIPOS_CAMPO[x].casas === 0 && x !== "horario")) {
    const v = formatarCampo(n, TIPOS_CAMPO[n].inicio);
    assert.equal(lerCampo(n, `${v},5`), null, n);
    assert.equal(lerCampo(n, `${v}.0`), null, n);
    assert.equal(lerCampo(n, v), TIPOS_CAMPO[n].inicio, n);
  }
});

test("− nunca aumenta e + nunca diminui, mesmo com valor salvo fora do limite (todos os tipos)", () => {
  for (const n of NOMES) {
    const { min, max, passo } = TIPOS_CAMPO[n];
    for (const v of [min - 10 * passo, min - passo / 2, min, max, max + passo / 2, max + 10 * passo]) {
      assert.ok(somarPasso(n, v, -1) <= v, `${n}: − em ${v} deu ${somarPasso(n, v, -1)}`);
      assert.ok(somarPasso(n, v, 1) >= v, `${n}: + em ${v} deu ${somarPasso(n, v, 1)}`);
      assert.ok(somarPasso(n, null, -1, { base: v }) <= v, `${n}: − na base ${v}`);
    }
  }
  assert.equal(somarPasso("duracao", 10, -1), 10);
  assert.equal(somarPasso("duracao", 10, 1), 25);
  assert.equal(somarPasso("cardio", 400, 1), 400);
  assert.equal(somarPasso("cardio", 400, -1), 300);
});

test("metas da comida: passo e limites que a folha já usava", () => {
  assert.equal(somarPasso("comidaKcal", 2350, 1), 2400);
  assert.equal(somarPasso("comidaKcal", 1230, -1), 1200);
  assert.equal(somarPasso("comidaKcal", 5990, 1), 6000);
  assert.equal(somarPasso("comidaProteina", 2, 1), 2.1);
  assert.equal(somarPasso("comidaProteina", 1, -1), 1);
  assert.equal(somarPasso("comidaAgua", 2, 1), 2.25);
  assert.equal(somarPasso("comidaAgua", 0.5, -1), 0.5);
  assert.equal(textoCampo("comidaKcal", 2350), "2.350 kcal");
  assert.equal(formatarCampo("comidaKcal", 2350), "2350"); // no campo, sem ponto de milhar
  assert.equal(textoCampo("comidaAgua", 2), "2,00 L");
  assert.equal(textoCampo("comidaProteina", 1.6), "1,6 g/kg");
  assert.equal(textoCampo("horaCheia", 12), "12h");
  assert.equal(faixaCampo("comidaKcal"), "De 1.200 a 6.000 kcal");
});

test("leitor de tela: o rótulo que já diz a unidade não a repete", () => {
  assert.equal(rotuloComUnidade("cardio", "Minutos"), "Minutos");
  assert.equal(rotuloComUnidade("cardio", "Minutos de cardio"), "Minutos de cardio");
  assert.equal(rotuloComUnidade("reps", "Repetições de Supino"), "Repetições de Supino");
  assert.equal(rotuloComUnidade("duracao", "Duração do treino"), "Duração do treino em minutos");
  assert.equal(rotuloFalado("cardio", "Minutos", 30), "Minutos: 30");
  assert.equal(rotuloFalado("duracao", "Duração do treino", 60), "Duração do treino: 60 minutos");
  assert.equal(rotuloFalado("litros", "Água", null), "Água: sem resposta");
});

test("horário: HH:MM, limite do dia e passo (23:45 + passo para em 23:59)", () => {
  assert.equal(lerCampo("horario", "07:30"), 450);
  assert.equal(lerCampo("horario", "7h30"), 450);
  assert.equal(lerCampo("horario", "730"), 450); // teclado numérico, sem os dois-pontos
  assert.equal(lerCampo("horario", "7"), 420);
  assert.equal(lerCampo("horario", "23:59"), 1439);
  for (const x of ["24:00", "12:60", "1:2:3", "7,5", ""]) assert.equal(lerCampo("horario", x), null, x);
  assert.equal(formatarCampo("horario", 450), "07:30");
  assert.equal(somarPasso("horario", 1425, 1), 1439);
  assert.equal(somarPasso("horario", 450, 1), 465);
});

test("passo do exercício (carga) e base de quem chama (água sugerida)", () => {
  assert.equal(somarPasso("carga", 40, 1, { passo: 1.25 }), 41.25);
  assert.equal(somarPasso("carga", 41.25, 1, { passo: 1.25 }), 42.5);
  assert.equal(somarPasso("litros", null, 1, { base: 2 }), 2.25);
  assert.equal(somarPasso("litros", null, -1, { base: 0 }), 0);
});

test("formatar, ler em voz alta e faixa", () => {
  assert.equal(textoCampo("duracao", 60), "60 min");
  assert.equal(textoCampo("duracao", null), "—");
  assert.equal(textoCampo("pesoCorporal", 72), "72,0 kg");
  assert.equal(textoCampo("carga", 41.25), "41,25 kg");
  assert.equal(textoCampo("carga", 40), "40 kg");
  assert.equal(textoCampo("litros", 0.25), "0,25 L");
  assert.equal(textoCampo("vezes", 2), "2×");
  assert.equal(textoCampo("quantidade", 3), "3");
  assert.equal(formatarCampo("metaBraco", -0.0), "0,0");
  assert.equal(falaCampo("duracao", 60), "60 minutos");
  assert.equal(falaCampo("vezes", 1), "1 vez");
  assert.equal(falaCampo("pesoCorporal", 72), "72,0 quilos");
  assert.equal(falaCampo("horario", 450), "07:30");
  assert.equal(falaCampo("litros", null), "sem resposta");
  assert.equal(faixaCampo("duracao"), "De 20 a 180 min");
  assert.equal(faixaCampo("litros"), "De 0 a 10 L");
  assert.equal(faixaCampo("horario"), "De 00:00 a 23:59");
});

test("decidir ao fechar o campo: sem mudança não grava; inválido segura; vazio sem resposta não vira erro", () => {
  assert.deepEqual(decidirCampo("duracao", "60", "60"), { acao: "nada" });
  assert.deepEqual(decidirCampo("duracao", "", ""), { acao: "nada" });
  assert.deepEqual(decidirCampo("duracao", "50", "60"), { acao: "grava", n: 50 });
  assert.deepEqual(decidirCampo("duracao", "0", ""), { acao: "invalido" });
  assert.deepEqual(decidirCampo("duracao", "", "60"), { acao: "invalido" });
  assert.deepEqual(decidirCampo("litros", "0", ""), { acao: "grava", n: 0 });
});
