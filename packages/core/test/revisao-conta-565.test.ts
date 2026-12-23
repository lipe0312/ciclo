// #565 Menor de 18 declarado: a regra que marca a conta, o que passa numa conta em revisão e a decisão da administração.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACOES_ADMIN, CODIGO_REVISAO, MSG_REVISAO, PRAZO_REVISAO_DIAS, ROTAS_LIVRES_REVISAO, ROTAS_SO_ADMIN, dataCurtaRevisao, declaraMenorConta,
  declaraMenorPerfil, idadeDeMenor, livreEmRevisao, nascimentoDeMenor, prazoRevisao, rotaPermitida, rotuloAcaoAdmin, textoFaixaRevisao,
  validarDecisaoRevisao, dataHoraRevisao, recusaApagarRevisao,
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

test("confirmado pela pessoa: marca mesmo que seja o valor já salvo; sem a idade de menor, o sinal não faz nada", () => {
  assert.equal(declaraMenorPerfil({ age: 16 }, { age: 16 }, true), true);
  assert.equal(declaraMenorConta({ nascimento: "2010-01-01" }, "2010-01-01", HOJE, true), true);
  assert.equal(declaraMenorPerfil({ age: 30 }, { age: 16 }, true), false);
  assert.equal(declaraMenorConta({ nascimento: "1990-01-01" }, null, HOJE, true), false);
});

test("prazo da decisão: 7 dias corridos, no dia de São Paulo, e o mais antigo manda na faixa", () => {
  assert.equal(PRAZO_REVISAO_DIAS, 7);
  const desde = Date.UTC(2026, 11, 26, 2, 0); // 25/12 às 23h em São Paulo
  assert.equal(prazoRevisao(desde) - desde, 7 * 86_400_000);
  assert.equal(dataCurtaRevisao(prazoRevisao(desde)), "01/01");
  assert.equal(textoFaixaRevisao([{ emRevisao: false }]), null);
  assert.equal(textoFaixaRevisao([{ emRevisao: true, revisaoAte: prazoRevisao(desde) }]), "1 conta em revisão, decidir até 01/01");
  assert.equal(textoFaixaRevisao([{ emRevisao: true, revisaoAte: prazoRevisao(desde + 86_400_000) }, { emRevisao: true, revisaoAte: prazoRevisao(desde) }]), "2 contas em revisão, decidir até 01/01");
  assert.equal(textoFaixaRevisao([{ emRevisao: true, revisaoAte: null }]), "1 conta em revisão");
});

test("conta em revisão: passa ver a conta, exportar, apagar, sair e ver/retirar consentimentos; o resto, inclusive rota nova, fica barrado", () => {
  assert.deepEqual([...ROTAS_LIVRES_REVISAO], ["GET /api/account", "GET /api/account/export", "DELETE /api/account", "POST /api/account/logout-all",
    "GET /api/account/consents", "POST /api/account/consent/revogar",
    "GET /api/titular/pedidos", "POST /api/titular/pedidos", "POST /api/titular/pedidos/:id/confirmar", "POST /api/titular/pedidos/:id/desfazer"]);
  for (const r of ROTAS_LIVRES_REVISAO) { const [m, p] = r.split(" "); assert.equal(livreEmRevisao(m, p.replace(":id", "abc")), true, r); }
  for (const [m, p] of [["GET", "/api/state"], ["GET", "/api/version"], ["PATCH", "/api/account"], ["PATCH", "/api/profile"], ["POST", "/api/account/consent"],
    ["GET", "/api/rota-que-ainda-nao-existe"], ["HEAD", "/api/account"], ["GET", "/api/account/export/"], ["GET", "/api/titular/pedidos/abc"], ["POST", "/api/titular/pedidos/a/b/confirmar"]]) {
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
  assert.ok(ROTAS_SO_ADMIN.includes("DELETE /api/account/people/:id/revisao"));
  assert.equal(rotaPermitida("user", "DELETE /api/account/people/:id/revisao"), false);
  for (const a of ["revisao_aberta", "revisao_liberada", "revisao_mantida", "revisao_apagada"] as const) {
    assert.ok(ACOES_ADMIN.includes(a), a);
    assert.notEqual(rotuloAcaoAdmin(a), "Ação de administração", a);
  }
});

test("apagar pela administração: só depois do prazo da abertura, com registro e confirmando que não há cópia pendente", () => {
  const desde = Date.UTC(2026, 11, 26, 2, 0, 30), de = prazoRevisao(desde);
  const ok = { confirm: "APAGAR", semCopiaPendente: true };
  assert.equal(dataHoraRevisao(de), "01/01 às 23:01", "São Paulo, minuto arredondado para cima");
  assert.equal(recusaApagarRevisao(ok, desde, de), null);
  assert.deepEqual(recusaApagarRevisao(ok, desde, de - 1), { status: 409, erro: "a administração só pode apagar esta conta a partir de 01/01 às 23:01" });
  assert.equal(recusaApagarRevisao(ok, null, de)?.status, 409, "sem registro de abertura");
  for (const b of [{}, null, { semCopiaPendente: true }, { confirm: "apagar", semCopiaPendente: true }]) assert.equal(recusaApagarRevisao(b, desde, de)?.status, 400, JSON.stringify(b));
  for (const c of [undefined, false, "true", 1]) assert.equal(recusaApagarRevisao({ confirm: "APAGAR", semCopiaPendente: c }, desde, de)?.status, 400, String(c));
});
