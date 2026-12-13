// #234 Conta de administração separada da conta de treino: o papel decide quais rotas, MCP e chaves de API valem.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACOES_ADMIN, ROTAS_ADMIN, ROTAS_SO_ADMIN, motivoRotaRecusada, perfilDoPapel, podeUsarMcp, rotaPermitida, rotuloAcaoAdmin, validarEspelhoAutorizado,
} from "../src/index.ts";

test("conta de administração (owner): só as rotas da própria conta e as de administração", () => {
  for (const r of [...ROTAS_ADMIN, ...ROTAS_SO_ADMIN]) assert.equal(rotaPermitida("owner", r), true, r);
  for (const r of ["GET /api/state", "PUT /api/profile", "POST /api/account/tokens", "GET /api/account/chaves", "POST /api/account/chaves",
    "GET /api/account/ia", "GET /api/sessions", "PUT /api/checkin/:date", "POST /api/media", "GET /api/diario/:date"])
    assert.equal(rotaPermitida("owner", r), false, r);
  // #397 aparência não é dado de treino: a administração lê e grava a dela
  for (const r of ["GET /api/preferencias", "PUT /api/preferencias"]) assert.equal(rotaPermitida("owner", r), true, r);
});

test("conta de treino (user): nenhuma rota só de administração, todo o resto passa pelo próprio filtro", () => {
  for (const r of ROTAS_SO_ADMIN) assert.equal(rotaPermitida("user", r), false, r);
  for (const r of ["GET /api/state", "GET /api/account", "POST /api/account/tokens", "GET /api/account/export", "DELETE /api/account"]) assert.equal(rotaPermitida("user", r), true, r);
  // as duas listas não se cruzam (uma rota é da conta ou da administração)
  assert.deepEqual(ROTAS_ADMIN.filter((r) => ROTAS_SO_ADMIN.includes(r)), []);
});

test("papel desconhecido falha fechado", () => {
  assert.equal(rotaPermitida("root" as never, "GET /api/state"), false);
  assert.equal(rotaPermitida(undefined as never, "GET /api/account"), false);
  assert.equal(podeUsarMcp("root" as never), false);
});

test("MCP e chave de API: a conta de administração não usa; a de treino usa", () => {
  assert.equal(podeUsarMcp("owner"), false);
  assert.equal(podeUsarMcp("user"), true);
  assert.match(motivoRotaRecusada("owner"), /administração/);
  assert.match(motivoRotaRecusada("user"), /administração/);
});

test("espelho_autorizado: só booleano de verdade", () => {
  assert.deepEqual(validarEspelhoAutorizado({ autorizado: true }), { ok: true, valor: true });
  assert.deepEqual(validarEspelhoAutorizado({ autorizado: false }), { ok: true, valor: false });
  for (const b of [{}, { autorizado: 1 }, { autorizado: "true" }, { autorizado: null }, null, []]) assert.equal(validarEspelhoAutorizado(b).ok, false, JSON.stringify(b));
});

test("log de administração: toda ação tem rótulo humano em pt-BR", () => {
  assert.ok(ACOES_ADMIN.length >= 6);
  for (const a of ACOES_ADMIN) assert.ok(rotuloAcaoAdmin(a).length > 3 && !/_/.test(rotuloAcaoAdmin(a)), a);
  assert.equal(rotuloAcaoAdmin("xyz" as never), "Ação de administração");
});

test("perfil da conta de administração: só nome e sobrenome (o controlador em #privacidade); sexo, nascimento, altura e peso, não", () => {
  assert.equal(perfilDoPapel("owner", { nome: "Admin", sobrenome: "Exemplo" }), null);
  for (const k of ["sexo", "nascimento", "alturaCm", "pesoKg"]) assert.match(perfilDoPapel("owner", { nome: "A", [k]: null }) ?? "", /nome e sobrenome/, k);
  assert.equal(perfilDoPapel("user", { pesoKg: 70, sexo: "feminino" }), null);
});

test("Face ID das ações de administração: só a passkey recente vale (código de recuperação e Google, não)", async () => {
  const { faceIdAdminOk } = await import("../src/index.ts");
  const now = Date.UTC(2026, 11, 6, 12);
  assert.equal(faceIdAdminOk("passkey", now - 60_000, now), true);
  assert.equal(faceIdAdminOk("passkey", now - 6 * 60_000, now), false, "passou dos 5 min");
  for (const via of ["recuperacao", "google", null, undefined, "PASSKEY"]) assert.equal(faceIdAdminOk(via as never, now - 1000, now), false, String(via));
});

test("convite da conta de administração vale 1 hora (o comum, 7 dias)", async () => {
  const { INVITE_ADMIN_MS, INVITE_MS } = await import("../src/index.ts");
  assert.equal(INVITE_ADMIN_MS, 60 * 60_000);
  assert.ok(INVITE_ADMIN_MS < INVITE_MS);
});
