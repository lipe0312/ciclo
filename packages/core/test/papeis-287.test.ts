// #287 A IA (MCP/conector) da conta de administração recebe um texto fixo e claro: esta conta só administra; conecte com a de treino.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MSG_IA_CONTA_ADMIN } from "../src/papeis.ts";

test("mensagem ao MCP da conta de administração: fixa, diz que só administra e manda conectar com a conta de treino", () => {
  assert.match(MSG_IA_CONTA_ADMIN, /só administra/);
  assert.match(MSG_IA_CONTA_ADMIN, /conecte .*conta de treino/);
  assert.doesNotMatch(MSG_IA_CONTA_ADMIN, /[@{}$<>]/, "sem dado nem marcação: texto fixo");
  assert.ok(MSG_IA_CONTA_ADMIN.length <= 160, "curta: aparece inteira no cliente");
});
