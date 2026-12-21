// #288 A conta de administração troca o e-mail só com passkey na hora e é a conta mais protegida do app. Regras puras.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACOES_ADMIN, ADMIN_SESSAO_MAX_MS, ADMIN_SESSAO_OCIOSA_MS, PASSKEYS_MIN_ADMIN, ROTAS_ADMIN, ROTAS_ADMIN_ESCRITA_SEM_FACEID, ROTAS_ADMIN_SEM_PASSKEY,
  ROTAS_SO_ADMIN, TRAVA_RECUPERACAO_MS, TROCA_EMAIL_MS, contaComoAtividade, esperaTrocaEmail, podeAdicionarPasskeyAdmin, podeConvidarComPasskeys, rotaPermitida, rotuloAcaoAdmin, sessaoAdminPorPasskey, sessaoAdminViva,
  validarTrocaEmail,
} from "../src/index.ts";

const H = 3_600_000;

test("troca de e-mail: formato, digitado duas vezes igual e diferente do atual (sem repetir o e-mail na mensagem)", () => {
  assert.deepEqual(validarTrocaEmail({ email: " Nova@Exemplo.com ", confirmacao: "nova@exemplo.com" }, "antiga@exemplo.com"), { ok: true, email: "nova@exemplo.com" });
  const casos: [unknown, string][] = [
    [{ email: "sem-arroba", confirmacao: "sem-arroba" }, "email_invalido"],
    [{ email: "nova@exemplo.com", confirmacao: "outra@exemplo.com" }, "email_confirmacao"],
    [{ email: "nova@exemplo.com" }, "email_confirmacao"],
    [{ email: "ANTIGA@exemplo.com", confirmacao: "antiga@exemplo.com" }, "email_igual"],
    [{ email: "x@passkey.invalid", confirmacao: "x@passkey.invalid" }, "email_invalido"],
    [{ email: 5, confirmacao: 5 }, "email_invalido"],
    [null, "email_invalido"],
    [[], "email_invalido"],
  ];
  for (const [b, code] of casos) {
    const r = validarTrocaEmail(b, "antiga@exemplo.com");
    assert.equal(r.ok, false, JSON.stringify(b));
    if (!r.ok) {
      assert.equal(r.code, code, JSON.stringify(b));
      assert.ok(!/@/.test(r.erro), "a mensagem nunca repete um e-mail");
    }
  }
});

test("troca de e-mail: uma a cada 7 dias (espera em ms; 0 = pode)", () => {
  const t0 = 1_800_000_000_000;
  assert.equal(TROCA_EMAIL_MS, 7 * 24 * H);
  assert.equal(esperaTrocaEmail(null, t0), 0);
  assert.equal(esperaTrocaEmail(t0, t0 + TROCA_EMAIL_MS), 0);
  assert.equal(esperaTrocaEmail(t0, t0 + TROCA_EMAIL_MS - 1000), 1000);
  assert.equal(esperaTrocaEmail(t0, t0 + 60_000), TROCA_EMAIL_MS - 60_000);
  // data no futuro (relógio errado) não libera a troca antes do prazo
  assert.equal(esperaTrocaEmail(t0 + H, t0), TROCA_EMAIL_MS);
});

test("sessão da administração: vence em 12 h desde o login e depois de 30 min sem uso", () => {
  const t0 = 1_800_000_000_000;
  assert.equal(ADMIN_SESSAO_MAX_MS, 12 * H);
  assert.equal(ADMIN_SESSAO_OCIOSA_MS, 30 * 60_000);
  assert.equal(sessaoAdminViva({ createdAt: t0, lastSeenAt: t0 }, t0 + 29 * 60_000), true);
  assert.equal(sessaoAdminViva({ createdAt: t0, lastSeenAt: t0 }, t0 + 31 * 60_000), false, "30 min parada");
  assert.equal(sessaoAdminViva({ createdAt: t0, lastSeenAt: null }, t0 + 31 * 60_000), false, "sem uso conta do login");
  assert.equal(sessaoAdminViva({ createdAt: t0, lastSeenAt: t0 + 11.9 * H }, t0 + 11.95 * H), true);
  assert.equal(sessaoAdminViva({ createdAt: t0, lastSeenAt: t0 + 12 * H }, t0 + 12 * H + 1), false, "12 h mesmo em uso");
});

test("administração entra só por passkey: código de recuperação e Google só destravam o recadastro da passkey", () => {
  assert.equal(sessaoAdminPorPasskey("passkey", null), true);
  assert.equal(sessaoAdminPorPasskey("recuperacao", "passkey"), true, "Face ID por passkey depois do código");
  assert.equal(sessaoAdminPorPasskey("recuperacao", "recuperacao"), false);
  assert.equal(sessaoAdminPorPasskey("google", "google"), false);
  assert.equal(sessaoAdminPorPasskey(undefined, undefined), false);
  // sem passkey, só recadastrar a passkey (em /auth, fora de /api): nada de ler a conta e os aparelhos nem sair de todos
  assert.deepEqual([...ROTAS_ADMIN_SEM_PASSKEY], ["GET /api/version"]);
  for (const r of ["GET /api/account", "GET /api/account/devices", "POST /api/account/logout-all", "DELETE /api/account/passkeys/:id", "POST /api/account/recovery-codes", "GET /api/account/export", "DELETE /api/account"])
    assert.ok(!ROTAS_ADMIN_SEM_PASSKEY.includes(r), r);
});

test("duas passkeys (aparelho principal + reserva) antes de convidar", () => {
  assert.equal(PASSKEYS_MIN_ADMIN, 2);
  assert.equal(podeConvidarComPasskeys(0), false);
  assert.equal(podeConvidarComPasskeys(1), false);
  assert.equal(podeConvidarComPasskeys(2), true);
});

test("troca de e-mail é só da administração; as exceções de Face ID são poucas e conhecidas", () => {
  for (const r of ["POST /api/account/email/opcoes", "POST /api/account/email"]) {
    assert.ok(ROTAS_SO_ADMIN.includes(r), r);
    assert.equal(rotaPermitida("user", r), false, r);
  }
  const todas = new Set([...ROTAS_ADMIN, ...ROTAS_SO_ADMIN]);
  for (const r of ROTAS_ADMIN_ESCRITA_SEM_FACEID) assert.ok(todas.has(r) && !r.startsWith("GET "), r);
  assert.ok(ROTAS_ADMIN_ESCRITA_SEM_FACEID.length <= 3);
});

test("log: login, troca de e-mail e passkeys, com rótulo", () => {
  for (const a of ["login", "email_trocado", "passkey_adicionada", "passkey_removida"] as const) {
    assert.ok(ACOES_ADMIN.includes(a), a);
    assert.notEqual(rotuloAcaoAdmin(a), "Ação de administração", a);
  }
});

test("pedido automático (versão a cada 30 s) não conta como uso da sessão da administração", () => {
  assert.equal(contaComoAtividade("GET", "/api/version"), false);
  assert.equal(contaComoAtividade("GET", "/api/account"), true);
  assert.equal(contaComoAtividade("POST", "/api/version"), true);
});

test("passkey nova da administração: Face ID por passkey ou o código de recuperação recente desta sessão; nunca o Google", () => {
  const t0 = 1_800_000_000_000;
  assert.equal(podeAdicionarPasskeyAdmin({ loginVia: "passkey", reauthVia: "passkey", reauthAt: t0 }, t0 + 60_000), true);
  assert.equal(podeAdicionarPasskeyAdmin({ loginVia: "recuperacao", reauthVia: "recuperacao", reauthAt: t0 }, t0 + 60_000), true);
  assert.equal(podeAdicionarPasskeyAdmin({ loginVia: "google", reauthVia: "google", reauthAt: t0 }, t0 + 60_000), false);
  assert.equal(podeAdicionarPasskeyAdmin({ loginVia: "passkey", reauthVia: "google", reauthAt: t0 }, t0 + 60_000), false);
  assert.equal(podeAdicionarPasskeyAdmin({ loginVia: "passkey", reauthVia: "recuperacao", reauthAt: t0 }, t0 + 60_000), false, "código só vale na sessão aberta por ele");
  assert.equal(podeAdicionarPasskeyAdmin({ loginVia: "passkey", reauthVia: "passkey", reauthAt: t0 }, t0 + 6 * 60_000), false, "Face ID velho");
  assert.equal(TRAVA_RECUPERACAO_MS, 24 * H);
});
