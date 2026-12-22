// #565 Menor de 18 declarado: a regra que marca a conta, o que passa numa conta em revisão e a decisão da administração.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACOES_ADMIN, CODIGO_REVISAO, MSG_REVISAO, ROTAS_LIVRES_REVISAO, ROTAS_SO_ADMIN, declaraMenorConta, declaraMenorPerfil, idadeDeMenor,
  livreEmRevisao, nascimentoDeMenor, rotaPermitida, rotuloAcaoAdmin, validarDecisaoRevisao,
} from "@ciclo/core";

const HOJE = "2026-12-22";

test("idade abaixo de 18 é de menor; 18 ou mais, vazio, zero, negativo e lixo não são", () => {
  for (const v of [1, 12, 16, 17, 17.5, "16"]) assert.equal(idadeDeMenor(v), true, String(v));
  for (const v of [18, 19, 90, 0, -3, NaN, Infinity, null, undefined, "", "18", "dezesseis", "16 anos", true, [16]]) assert.equal(idadeDeMenor(v), false, String(v));
});

test("nascimento de menor: data de verdade, até hoje e com menos de 18 anos completos", () => {
  assert.equal(nascimentoDeMenor("2010-01-01", HOJE), true);
  assert.equal(nascimentoDeMenor("2008-12-23", HOJE), true, "faz 18 só amanhã");
  assert.equal(nascimentoDeMenor("2008-12-22", HOJE), false, "faz 18 hoje");
  for (const v of ["1990-05-05", "2027-01-01", "2010-02-30", "2010-13-01", "01/01/2010", "", null, 2010]) assert.equal(nascimentoDeMenor(v, HOJE), false, String(v));
});

test("perfil: só marca quando a idade de menor é nova (reenviar o que já estava salvo não é declaração)", () => {
  assert.equal(declaraMenorPerfil({ age: 16 }, null), true);
  assert.equal(declaraMenorPerfil({ age: 16, sex: "m" }, { age: 30 }), true);
  assert.equal(declaraMenorPerfil({ age: 16 }, { age: 16 }), false, "conta antiga (#344): o app reenvia o salvo, não marca sozinho");
  for (const patch of [{ age: 18 }, { heightCm: 16 }, null, "x", [16]]) assert.equal(declaraMenorPerfil(patch, null), false, JSON.stringify(patch));
});

test("conta: nascimento de menor novo marca; o salvo reenviado não", () => {
  assert.equal(declaraMenorConta({ nascimento: "2010-01-01" }, null, HOJE), true);
  assert.equal(declaraMenorConta({ nascimento: "2010-01-01" }, "2010-01-01", HOJE), false);
  assert.equal(declaraMenorConta({ nascimento: "1990-01-01" }, null, HOJE), false);
  assert.equal(declaraMenorConta({ nome: "Ana" }, null, HOJE), false);
});

test("conta em revisão: passa só ver a conta, exportar, apagar e sair; o resto, inclusive rota nova, fica barrado", () => {
  assert.deepEqual([...ROTAS_LIVRES_REVISAO], ["GET /api/account", "GET /api/account/export", "DELETE /api/account", "POST /api/account/logout-all"]);
  for (const r of ROTAS_LIVRES_REVISAO) { const [m, p] = r.split(" "); assert.equal(livreEmRevisao(m, p), true, r); }
  for (const [m, p] of [["GET", "/api/state"], ["GET", "/api/version"], ["PATCH", "/api/account"], ["PATCH", "/api/profile"], ["POST", "/api/account/consent"],
    ["GET", "/api/account/consents"], ["GET", "/api/rota-que-ainda-nao-existe"], ["HEAD", "/api/account"], ["GET", "/api/account/export/"]]) {
    assert.equal(livreEmRevisao(m, p), false, `${m} ${p}`);
  }
  assert.equal(CODIGO_REVISAO, "conta_revisao");
  assert.ok(MSG_REVISAO.length > 20 && !/\d/.test(MSG_REVISAO), "mensagem sem idade");
});

test("decisão da administração: rota só dela, liberar ou manter, com registro rotulado", () => {
  assert.ok(ROTAS_SO_ADMIN.includes("PUT /api/account/people/:id/revisao"));
  assert.equal(rotaPermitida("user", "PUT /api/account/people/:id/revisao"), false);
  assert.deepEqual(validarDecisaoRevisao({ decisao: "liberar" }), { ok: true, valor: "liberar" });
  assert.deepEqual(validarDecisaoRevisao({ decisao: "manter" }), { ok: true, valor: "manter" });
  for (const b of [{}, { decisao: "apagar" }, { decisao: true }, null, "liberar", ["liberar"]]) assert.equal(validarDecisaoRevisao(b).ok, false, JSON.stringify(b));
  for (const a of ["revisao_liberada", "revisao_mantida"] as const) {
    assert.ok(ACOES_ADMIN.includes(a), a);
    assert.notEqual(rotuloAcaoAdmin(a), "Ação de administração", a);
  }
});
