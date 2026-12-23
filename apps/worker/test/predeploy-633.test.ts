// #633 O predeploy recusa publicar texto legal pela metade (core pendenciasDePublicacao); com tudo em rascunho, não muda nada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TEXTOS_LEGAIS } from "@ciclo/core/consentimento";
import { problemasDeProducao, readMigrations, readWrangler, staticProblems, stagingProblems } from "../../../scripts/predeploy.mjs";

const cfg = readWrangler(), migrations = readMigrations();
const semTextos = [...staticProblems(cfg, migrations), ...stagingProblems(cfg)];

test("hoje (tudo rascunho): o deploy de produção não ganha problema nenhum", () => {
  assert.deepEqual(problemasDeProducao(cfg, migrations), semTextos);
});

test("publicado com a situação ainda em rascunho: o predeploy acusa", () => {
  const textos = TEXTOS_LEGAIS.map((t) => (t.doc === "saude" ? { ...t, publicadoEm: "2027-01-05" } : t));
  const p = problemasDeProducao(cfg, migrations, textos).slice(semTextos.length);
  assert.equal(p.length, 1, p.join());
  assert.match(p[0], /^textos legais: texto saude .*rascunho/);
});
