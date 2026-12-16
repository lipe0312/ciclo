// #426 Dia da Comida: data vinda do link (#comida/AAAA-MM-DD, do recap do Diário) e o gesto de arrastar para trocar de dia. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { diaInicial, diaValido, sentidoDoArrasto } from "../src/screens/comida/dia-regras.ts";

const HOJE = "2026-12-14", MIN = "2026-11-14";

test("diaValido: data real, dentro da janela e nunca no futuro", () => {
  assert.equal(diaValido("2026-12-13", HOJE, MIN), true);
  assert.equal(diaValido(HOJE, HOJE, MIN), true);
  assert.equal(diaValido(MIN, HOJE, MIN), true, "o limite de trás vale");
  assert.equal(diaValido("2026-11-13", HOJE, MIN), false, "mais antigo que a janela");
  assert.equal(diaValido("2026-12-15", HOJE, MIN), false, "futuro");
  assert.equal(diaValido("2026-02-30", HOJE, "2026-01-01"), false, "dia que não existe");
  assert.equal(diaValido("2026-13-01", HOJE, MIN), false, "mês 13 não lança");
  assert.equal(diaValido("2026-00-10", HOJE, MIN), false);
  assert.equal(diaValido("2026-12-00", HOJE, MIN), false);
  assert.equal(diaValido("13/12/2026", HOJE, MIN), false);
  assert.equal(diaValido("2026-12-1", HOJE, MIN), false);
  assert.equal(diaValido("", HOJE, MIN), false);
});

test("diaInicial: a data do link vale; sem data ou inválida volta para hoje", () => {
  assert.equal(diaInicial("2026-12-10", HOJE, MIN), "2026-12-10");
  assert.equal(diaInicial(undefined, HOJE, MIN), HOJE);
  assert.equal(diaInicial("ontem", HOJE, MIN), HOJE);
  assert.equal(diaInicial("2027-01-01", HOJE, MIN), HOJE, "futuro");
  assert.equal(diaInicial("2026-13-01", HOJE, MIN), HOJE, "mês inexistente");
  assert.equal(diaInicial("2020-01-01", HOJE, MIN), HOJE, "fora da janela");
  assert.equal(diaInicial("2026-12-10'; DROP", HOJE, MIN), HOJE, "texto estranho nunca passa");
});

test("sentidoDoArrasto: só o gesto claramente lateral troca o dia", () => {
  assert.equal(sentidoDoArrasto(90, 5), -1, "para a direita: dia anterior");
  assert.equal(sentidoDoArrasto(-90, 5), 1, "para a esquerda: dia seguinte");
  assert.equal(sentidoDoArrasto(40, 0), 0, "curto demais");
  assert.equal(sentidoDoArrasto(80, 70), 0, "diagonal é rolagem");
  assert.equal(sentidoDoArrasto(0, 120), 0, "vertical é rolagem");
  assert.equal(sentidoDoArrasto(-64, 0), 1, "no limite do mínimo");
});
