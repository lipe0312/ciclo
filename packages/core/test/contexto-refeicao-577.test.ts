// #577 ciclo_contexto com pedido `refeicao`: o que falta no dia (proteína e kcal), as refeições salvas e as que a pessoa repete. Sem catálogo de receitas,
// sem plano alimentar; o texto da pessoa é dado (marcado) e curto. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROFILE, PEDIDOS, TETO_TOKENS, contexto, estimarTokens } from "../src/index.ts";
import type { EstadoContexto } from "../src/index.ts";

const D = "2026-11-12";
const base = (extra: Partial<EstadoContexto> = {}): EstadoContexto => ({
  data: D, perfil: { ...DEFAULT_PROFILE, goal: { ...DEFAULT_PROFILE.goal, statement: "Braços maiores" } }, aparelhos: [], dores: [],
  comida: { registros: [{ date: D, meal: "cafe", kcal: 500, prot: 30 }, { date: D, meal: "almoco", kcal: 800, prot: 50 }], metas: { kcal: 2600, protein: 140 } }, ...extra,
});

test("refeicao é um pedido do contexto, com teto de tokens", () => {
  assert.ok((PEDIDOS as readonly string[]).includes("refeicao"));
  assert.ok(TETO_TOKENS.refeicao > 0);
});

test("refeicao: o que falta no dia em proteína e kcal, sem o texto dos registros do dia", () => {
  const f = contexto("refeicao", base({ refeicao: { salvas: [], frequentes: [] } })) as any;
  assert.equal(Object.keys(f)[0], "objetivo");
  assert.equal(f.pedido, "refeicao");
  assert.deepEqual(f.faltam, { proteina: 60, kcal: 1300 });
  assert.deepEqual(f.hoje, { kcal: 1300, proteina: 80 });
});

test("refeicao: meta batida não vira número negativo", () => {
  const f = contexto("refeicao", base({ comida: { registros: [{ date: D, meal: "jantar", kcal: 3000, prot: 200 }], metas: { kcal: 2600, protein: 140 } } })) as any;
  assert.deepEqual(f.faltam, { proteina: 0, kcal: 0 });
});

test("refeicao: salvas e frequentes entram como dado do usuário, em uma linha e com limite; a IA não recebe plano nem receita", () => {
  const salvas = Array.from({ length: 12 }, (_, i) => ({ nome: `Marmita ${i}\ncom quebra`, texto: `arroz, feijão e frango ${i} ` + "x".repeat(300), kcal: 600 + i, prot: 40 }));
  const frequentes = Array.from({ length: 9 }, (_, i) => ({ texto: `2 ovos e pão ${i}`, kcal: 350, prot: 20, vezes: 3 + i }));
  const f = contexto("refeicao", base({ refeicao: { salvas, frequentes } })) as any;
  assert.equal(f.salvas.tipo, "dado_do_usuario");
  assert.ok(f.salvas.itens.length <= 8 && f.salvas.itens.length >= 1);
  assert.ok(f.frequentes.itens.length <= 6);
  for (const s of f.salvas.itens) { assert.ok(!/[\n\r]/.test(s.nome + s.texto)); assert.ok(s.texto.length <= 80); assert.equal(typeof s.kcal, "number"); }
  assert.equal(f.frequentes.tipo, "dado_do_usuario");
  assert.match(f.como, /2 ou 3 opções/);
  assert.match(f.como, /ciclo_comida_registrar/);
  assert.match(f.como, /não é plano alimentar/i);
  assert.ok(estimarTokens(JSON.stringify(f)) <= TETO_TOKENS.refeicao, `${estimarTokens(JSON.stringify(f))} tokens`);
});

test("refeicao: sem salvas nem frequentes diz isso em vez de inventar", () => {
  const f = contexto("refeicao", base()) as any;
  assert.deepEqual(f.salvas.itens, []);
  assert.deepEqual(f.frequentes.itens, []);
});
