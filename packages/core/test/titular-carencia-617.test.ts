// #617/#618 Direitos do titular: a lista fechada da conta bloqueada (§4.3), o modo do executor e o diário externo (§6.2). docs/18.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CODIGO_CARENCIA, DIAS_TIME_TRAVEL, ESTADOS_QUE_BLOQUEIAM, RETENCAO_DIARIO_MS, ROTAS_LIVRES_CARENCIA, chaveDoDiario, lerChaveDoDiario,
  livreEmCarencia, mensagemCarencia, modoDoExecutor, podeTransitar,
} from "../src/index.ts";

test("conta bloqueada: só ver o aviso, exportar, listar, desfazer e sair; o resto (e o que for novo) é barrado", () => {
  // #617 revisão LGPD: ver e revogar o consentimento é direito também na carência; aceitar não
  assert.deepEqual([...ROTAS_LIVRES_CARENCIA].sort(), ["GET /api/account", "GET /api/account/consents", "GET /api/account/export", "GET /api/titular/pedidos",
    "POST /api/account/consent/revogar", "POST /api/account/logout-all", "POST /api/titular/pedidos/:id/desfazer"]);
  assert.equal(livreEmCarencia("POST", "/api/account/consent"), false);
  assert.equal(livreEmCarencia("POST", "/api/titular/pedidos/ab12/desfazer"), true);
  for (const [m, p] of [["POST", "/api/titular/pedidos"], ["POST", "/api/titular/pedidos/a/confirmar"], ["POST", "/api/titular/pedidos/a/b/desfazer"],
    ["DELETE", "/api/account"], ["PATCH", "/api/account"], ["GET", "/api/state"], ["GET", "/api/account/export/x"], ["POST", "/api/account/export"],
    ["GET", "/api/rota-nova"], ["POST", "/api/account/passkeys"]] as const) assert.equal(livreEmCarencia(m, p), false, `${m} ${p}`);
  assert.equal(CODIGO_CARENCIA, "conta_em_carencia");
  // dia de São Paulo: 02h UTC do dia 30 ainda é dia 29 lá
  assert.match(mensagemCarencia(Date.parse("2026-12-30T02:00:00Z"), "em_carencia", 0), /29\/12.*desfazer/i);
});

test("a conta segue bloqueada depois do ponto sem volta (executando, executado, falhou); cancelado e comprovado não bloqueiam", () => {
  assert.deepEqual([...ESTADOS_QUE_BLOQUEIAM], ["em_carencia", "executando", "executado", "falhou"]);
});

test("§4.2 falhou tem saída: só para executado (a rotina refaz); nunca volta a ser desfazível", () => {
  for (const tipo of ["eliminar_conta", "eliminar_categoria"] as const) {
    assert.equal(podeTransitar("falhou", "executado", tipo), true);
    for (const para of ["cancelado", "em_carencia", "executando", "comprovado"] as const) assert.equal(podeTransitar("falhou", para, tipo), false, para);
  }
});

test("executor: '1' liga, 'restauracao' só reconcilia, qualquer outro valor desliga; sem valor, ligado só em dev e teste", () => {
  assert.equal(modoDoExecutor("1", false), "ligado");
  assert.equal(modoDoExecutor("restauracao", true), "restauracao");
  assert.equal(modoDoExecutor("0", true), "desligado");
  assert.equal(modoDoExecutor("sim", true), "desligado");
  assert.equal(modoDoExecutor(undefined, true), "ligado");
  assert.equal(modoDoExecutor(undefined, false), "desligado", "produção e staging nascem desligados");
  assert.equal(modoDoExecutor("", false), "desligado");
  // sem onde guardar arquivo (e o diário), nem ligado nem restaurando: não dá para apagar e comprovar
  for (const v of ["1", "restauracao", undefined]) assert.equal(modoDoExecutor(v, true, false), "desligado", String(v));
});

test("diário externo: a chave leva só id do pedido, tipo, categoria, estado e dia; guardado N + 7 dias", () => {
  const e = { id: "a".repeat(32), dia: "2026-12-22", estado: "executando", tipo: "eliminar_categoria", categoria: "conversas_ia" } as const;
  const k = chaveDoDiario(e);
  assert.ok(k.startsWith("titular-diario/") && !k.startsWith("u/"), k);
  assert.deepEqual(lerChaveDoDiario(k), e);
  const conta = { ...e, estado: "cancelado", tipo: "eliminar_conta", categoria: null } as const;
  assert.deepEqual(lerChaveDoDiario(chaveDoDiario(conta)), conta);
  for (const x of ["titular-diario/lixo", "u/abc/def", "titular-diario/2026-12-22.falhou.eliminar_conta.-.ab", "titular-diario/2026-12-22.cancelado.x.-.ab"]) assert.equal(lerChaveDoDiario(x), null, x);
  assert.equal(RETENCAO_DIARIO_MS, (DIAS_TIME_TRAVEL + 7) * 86_400_000);
});
