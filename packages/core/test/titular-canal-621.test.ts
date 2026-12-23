// #621 Pedido do titular pelo contato: prova, dia do recebimento, 48 h no mínimo, bloqueio e o alerta de atrasados. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BLOQUEIO_MS, CARENCIA_MINIMA_CANAL_MS, CARENCIA_MS, PROVAS_CANAL, ROTAS_LIVRES_BLOQUEIO, ROTAS_LIVRES_CARENCIA, ROTULO_PROVA,
  executarPeloCanal, livreEmBloqueio, mensagemBloqueio, textoPedidosAtrasados, validarDesfazerCanal, validarPedidoCanal,
} from "../src/index.ts";

const H = 3600_000, DIA = 24 * H;
const AGORA = Date.UTC(2026, 11, 22, 15, 0); // 22/12/2026 12:00 em São Paulo
const ok = { tipo: "eliminar_conta", prova: "segundo_canal", recebidoEm: "2026-12-20" };
const erro = (b: unknown) => { const r = validarPedidoCanal(b, AGORA); assert.equal(r.ok, false, JSON.stringify(b)); return (r as { erro: string }).erro; };

test("o pedido exige prova forte: só e-mail, vazio ou outra coisa não valem", () => {
  assert.deepEqual(validarPedidoCanal(ok, AGORA), { ok: true, valor: { tipo: "eliminar_conta", prova: "segundo_canal", recebidoEm: Date.UTC(2026, 11, 20, 3) } });
  for (const prova of [undefined, null, "", "email", "so_email", "passkey", ["procuracao"], { a: 1 }]) assert.match(erro({ ...ok, prova }), /só o e-mail não basta/);
  for (const p of PROVAS_CANAL) assert.ok(ROTULO_PROVA[p]);
});

test("não há texto livre nem documento: campo a mais é recusado; categoria não vai pelo contato", () => {
  for (const extra of [{ obs: "texto" }, { documento: "x" }, { email: "ana@exemplo.test" }, { categoria: "comida" }]) assert.match(erro({ ...ok, ...extra }), /mande só/);
  for (const b of [null, [], "x", 1]) erro(b);
  for (const tipo of ["eliminar_categoria", "x", undefined, ["eliminar_conta"]]) assert.match(erro({ ...ok, tipo }), /apagar a conta, bloquear/);
});

test("dia do recebimento: hoje vale (também tarde da noite em São Paulo), futuro e data que não existe não", () => {
  assert.equal(validarPedidoCanal({ ...ok, recebidoEm: "2026-12-22" }, AGORA).ok, true);
  assert.equal(validarPedidoCanal({ ...ok, recebidoEm: "2026-12-22" }, Date.UTC(2026, 11, 23, 2, 59)).ok, true);
  for (const d of ["2026-12-23", "2027-01-01", "9999-12-31"]) assert.match(erro({ ...ok, recebidoEm: d }), /futuro/);
  assert.match(erro({ ...ok, recebidoEm: "2026-12-23" }), /futuro/, "às 23h59 de São Paulo já é dia 23 em UTC");
  for (const d of ["2026-02-30", "22/12/2026", "", undefined, 20261220, AGORA]) assert.match(erro({ ...ok, recebidoEm: d }), /informe o dia/);
});

test("carência: 7 dias do recebimento, pelo fim do dia, e nunca menos de 48 h de agora", () => {
  const dia = (d: number) => Date.UTC(2026, 11, d, 3);
  assert.equal(executarPeloCanal(dia(22), AGORA), AGORA + CARENCIA_MS, "chegou hoje: 7 dias de agora");
  assert.equal(executarPeloCanal(dia(20), AGORA), dia(21) + CARENCIA_MS);
  assert.equal(CARENCIA_MINIMA_CANAL_MS, 48 * H);
  for (const antigo of [dia(15), dia(1), Date.UTC(2020, 0, 1, 3)]) assert.equal(executarPeloCanal(antigo, AGORA), AGORA + 48 * H);
  for (let d = 0; d < 40; d++) assert.ok(executarPeloCanal(dia(22) - d * DIA, AGORA) >= AGORA + 48 * H);
});

test("bloqueio: 30 dias, com texto próprio, e só acrescenta 'liberar' ao que a carência já deixa", () => {
  assert.equal(BLOQUEIO_MS, 30 * DIA);
  const t = mensagemBloqueio(Date.UTC(2027, 0, 21, 15));
  assert.match(t, /bloqueada a pedido até 21\/01/); assert.match(t, /nada é apagado/); assert.ok(t.length <= 200, "o app só mostra até 200");
  assert.deepEqual(ROTAS_LIVRES_BLOQUEIO.filter((r) => !ROTAS_LIVRES_CARENCIA.includes(r)), ["POST /api/titular/bloqueio/liberar"]);
  assert.equal(livreEmBloqueio("POST", "/api/titular/bloqueio/liberar"), true);
  assert.equal(livreEmBloqueio("GET", "/api/account/export"), true);
  for (const [m, p] of [["GET", "/api/state"], ["POST", "/api/titular/pedidos"], ["DELETE", "/api/account"], ["GET", "/api/rota-nova"]]) assert.equal(livreEmBloqueio(m!, p!), false, p);
});

test("desfazer pelo contato também pede a prova", () => {
  assert.deepEqual(validarDesfazerCanal({ tipo: "eliminar_conta", prova: "procuracao" }), { ok: true, valor: { tipo: "eliminar_conta", prova: "procuracao" } });
  for (const b of [{}, null, { tipo: "eliminar_conta" }, { tipo: "renovar_bloqueio", prova: "procuracao" }, { tipo: "bloquear_conta", prova: "email" }, { tipo: "bloquear_conta", prova: "procuracao", nota: "x" }])
    assert.equal(validarDesfazerCanal(b).ok, false, JSON.stringify(b));
});

test("alerta de atrasados: singular, plural, menos de um dia e nada", () => {
  assert.equal(textoPedidosAtrasados(0, 0), null); assert.equal(textoPedidosAtrasados(undefined, undefined), null);
  assert.equal(textoPedidosAtrasados(1, 0), "1 pedido de exclusão atrasado há menos de 1 dia.");
  assert.equal(textoPedidosAtrasados(1, 1), "1 pedido de exclusão atrasado há 1 dia.");
  assert.equal(textoPedidosAtrasados(3, 9), "3 pedidos de exclusão atrasados, o mais antigo há 9 dias.");
});
