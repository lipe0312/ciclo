// #210 "Carregar espelho" sanitiza no navegador: o que sobe ao Worker é só o resultado da allowlist (nada do canário).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CANARIO, LAT, exportCanario } from "../../../packages/core/test/espelho-fixture.ts";
import { prepararEspelho } from "../../web/src/screens/conta/espelho-regras.ts";

test("export bruto (com e-mail, notas e canário) sai sanitizado: nenhum rastro no payload", () => {
  const r = prepararEspelho(JSON.stringify(exportCanario()));
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const s = JSON.stringify(r.corpo);
  assert.ok(!s.includes(CANARIO), "canário vazou");
  assert.ok(!s.includes(String(LAT)), "coordenada vazou");
  assert.ok(!/@(?!exemplo\.invalid)/.test(s), "e-mail real vazou"); // só a identidade fixa do espelho
});

test("espelho já sanitizado passa; lixo e formato errado viram frase fixa sem eco", () => {
  const a = prepararEspelho(JSON.stringify(exportCanario()));
  assert.ok(a.ok);
  if (a.ok) assert.equal(prepararEspelho(JSON.stringify(a.corpo)).ok, true);
  for (const t of ["{nao json " + CANARIO, JSON.stringify({ formato: "x", nota: CANARIO }), "[]"]) {
    const r = prepararEspelho(t);
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(!r.t.includes(CANARIO) && r.t.length > 0);
  }
});
