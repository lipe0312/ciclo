// #311 A validade escrita nos textos do convite sai das mesmas constantes que o servidor usa para vencê-lo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { INVITE_DAYS, INVITE_MS } from "../src/conta.ts";
import { INVITE_ADMIN_MS, validadeDoConvite } from "../src/papeis.ts";

test("validade por tipo: o da administração em horas, o comum em dias, no singular e no plural", () => {
  assert.equal(validadeDoConvite(true), "1 hora");
  assert.equal(validadeDoConvite(false), "7 dias");
  assert.equal(INVITE_ADMIN_MS, 3_600_000, "se o prazo mudar, o texto muda junto");
  assert.equal(INVITE_MS, INVITE_DAYS * 86_400_000);
});
