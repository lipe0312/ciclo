// #577 "Ideias com o que você costuma comer": combinações das refeições salvas e frequentes que cobrem a proteína que falta. Regra pura, sem IA, sem catálogo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ideiasDeProteina } from "../src/comida-ideias.ts";
import type { OpcaoDeRefeicao } from "../src/comida-ideias.ts";

const salva = (nome: string, kcal: number, prot: number, texto = nome.toLowerCase()): OpcaoDeRefeicao => ({ origem: "salva", nome, texto, kcal, prot, vezes: 0 });
const freq = (texto: string, kcal: number, prot: number, vezes = 3): OpcaoDeRefeicao => ({ origem: "frequente", nome: texto, texto, kcal, prot, vezes });

test("uma refeição que sozinha cobre a proteína que falta vem primeiro; a que passa menos vence", () => {
  const r = ideiasDeProteina({ faltaProt: 40, faltaKcal: 900, opcoes: [salva("Marmita de frango", 650, 55), salva("Omelete", 400, 42), freq("iogurte com granola", 300, 12)] });
  assert.deepEqual(r.map((x) => x.nome), ["Omelete", "Marmita de frango"]);
  assert.ok(r.every((x) => x.itens.length === 1 && x.prot >= 40));
});

test("quando nenhuma cobre sozinha, junta duas (a soma cobre) e mostra o total", () => {
  const r = ideiasDeProteina({ faltaProt: 50, faltaKcal: 1000, opcoes: [salva("Iogurte grego", 150, 20), freq("2 ovos mexidos", 180, 14), salva("Atum com pão", 320, 32)] });
  assert.ok(r.length >= 1);
  const p = r[0];
  assert.equal(p.itens.length, 2);
  assert.ok(p.prot >= 50);
  assert.equal(p.kcal, 470);
  assert.deepEqual(p.itens, ["Iogurte grego", "Atum com pão"]);
  assert.match(p.nome, / \+ /);
});

test("até 3 ideias, sem repetir a mesma refeição e sem repetir par com os mesmos itens", () => {
  const ops = [salva("A", 500, 45), salva("B", 520, 46), salva("C", 540, 47), salva("D", 560, 48), salva("E", 580, 49)];
  const r = ideiasDeProteina({ faltaProt: 40, faltaKcal: 1000, opcoes: ops });
  assert.equal(r.length, 3);
  assert.deepEqual(r.map((x) => x.nome), ["A", "B", "C"]);
  const textos = r.map((x) => x.itens.join("|"));
  assert.equal(new Set(textos).size, 3);
});

test("quem cabe nas calorias que faltam vem antes de quem estoura", () => {
  const r = ideiasDeProteina({ faltaProt: 40, faltaKcal: 500, opcoes: [salva("Feijoada", 1100, 41), salva("Frango com salada", 480, 46)] });
  assert.equal(r[0].nome, "Frango com salada");
  assert.equal(r[1].nome, "Feijoada", "ainda aparece, depois");
});

test("o mesmo prato salvo e frequente conta uma vez só (a salva vence)", () => {
  const r = ideiasDeProteina({ faltaProt: 30, faltaKcal: null, opcoes: [freq("Arroz, feijão e frango", 600, 40, 5), salva("Marmita", 600, 40, "arroz, feijão e frango")] });
  assert.equal(r.length, 1);
  assert.equal(r[0].nome, "Marmita");
});

test("proteína já batida, ou nada coberto, devolve vazio (a tela explica)", () => {
  assert.deepEqual(ideiasDeProteina({ faltaProt: 0, faltaKcal: 500, opcoes: [salva("Omelete", 400, 42)] }), []);
  assert.deepEqual(ideiasDeProteina({ faltaProt: 60, faltaKcal: 500, opcoes: [salva("Fruta", 80, 1), freq("café com leite", 90, 5)] }), []);
  assert.deepEqual(ideiasDeProteina({ faltaProt: 30, faltaKcal: 500, opcoes: [] }), []);
});

test("opção sem proteína conhecida, com texto vazio ou de uma frequência baixa não entra", () => {
  const r = ideiasDeProteina({ faltaProt: 20, faltaKcal: null, opcoes: [salva("Sem número", 300, 0), salva("  ", 300, 40, "  "), freq("rara", 300, 40, 1), salva("Boa", 300, 30)] });
  assert.deepEqual(r.map((x) => x.nome), ["Boa"]);
});

test("o texto é dado: nome com marcação fica como veio (a tela escapa)", () => {
  const r = ideiasDeProteina({ faltaProt: 10, faltaKcal: null, opcoes: [salva("<b>x</b>", 200, 20)] });
  assert.equal(r[0].nome, "<b>x</b>");
});
