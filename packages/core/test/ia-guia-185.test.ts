import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../src/index.ts";
import { GUIAS_IA } from "../src/ia-guias.ts";

test("#185 valida os passos com os metadados leves dos mesmos guias da tela", () => {
  assert.deepEqual(C.PASSOS_POR_GUIA, Object.fromEntries(Object.entries(GUIAS_IA).map(([id, guia]) => [id, guia.passos.length])));
  const progresso = { claude_conector: { passos: [0, 1, 2, 3], feitoEm: "2028-02-29" } };
  const salvo = C.applyProfilePatch({ iaGuia: { gemini_chave_gratis: { passos: [0] } } }, { iaGuia: progresso });
  assert.ok(salvo.ok);
  assert.deepEqual(salvo.profile.iaGuia, { gemini_chave_gratis: { passos: [0] }, ...progresso });
  for (const iaGuia of [
    [], { desconhecido: { passos: [0] } }, { constructor: { passos: [0] } }, { claude_conector: null },
    { claude_conector: {} }, { claude_conector: { passos: [4] } }, { claude_conector: { passos: [-1] } },
    { claude_conector: { passos: [0, 0] } }, { claude_conector: { passos: [1.5] } }, { claude_conector: { passos: ["1"] } },
    { claude_conector: { passos: [0, 1, 2, 3], feitoEm: "2027-02-29" } }, { claude_conector: { passos: [0, 1, 2, 3], feitoEm: "01/02/2027" } },
    { claude_conector: { passos: [], extra: true } },
    Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`guia${i}`, { passos: [] }])),
  ]) {
    const invalido = C.applyProfilePatch({}, { iaGuia });
    assert.equal(invalido.ok, false, JSON.stringify(iaGuia));
    if (!invalido.ok) assert.deepEqual(invalido.campos, ["iaGuia"]);
  }
  assert.match(C.mensagemPerfil(["iaGuia"]), /guia da sua IA/);
});

test("#185 só aceita a data da conclusão quando todos os passos foram marcados", () => {
  const iaGuia = { claude_conector: { passos: [0, 1], feitoEm: "2027-04-15" } };
  assert.equal(C.applyProfilePatch({}, { iaGuia }).ok, false);
  assert.deepEqual(C.normalizeProfile({ iaGuia }).iaGuia, { claude_conector: { passos: [0, 1] } });
});

test("#185 marcar todos ou o último passo registra a data e desmarcar remove a conclusão", () => {
  const dia = "2027-04-15";
  const parcial = { passos: [0, 2, 3] };
  const completo = { passos: [0, 1, 2, 3], feitoEm: dia };
  assert.deepEqual(C.marcarPassoGuia("claude_conector", parcial, 1, dia), completo);
  assert.deepEqual(C.marcarPassoGuia("claude_conector", undefined, "todos", dia), completo);
  assert.deepEqual(C.marcarPassoGuia("claude_conector", completo, 1, dia), parcial);
});
