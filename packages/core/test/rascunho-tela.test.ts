// #739 Rascunho de tela: validade e reconciliação com o que está salvo (o salvo mudado ou apagado em outro lugar manda).
import { test } from "node:test";
import assert from "node:assert/strict";
import { RASCUNHO_VALIDADE_MS, anotarCampos, assinatura, camposValidos, rascunhoVencido, valoresDoRascunho } from "../src/rascunho-tela.ts";

test("validade: 48 h contadas da última mexida", () => {
  const em = Date.parse("2026-11-10T22:00:00Z");
  assert.equal(RASCUNHO_VALIDADE_MS, 48 * 3_600_000);
  assert.equal(rascunhoVencido(em, em + RASCUNHO_VALIDADE_MS - 1), false);
  assert.equal(rascunhoVencido(em, em + RASCUNHO_VALIDADE_MS), true);
  assert.equal(rascunhoVencido(em, em - 60_000), false, "relógio um pouco atrás não apaga o que acabou de ser escrito");
  assert.equal(rascunhoVencido(undefined as unknown as number, em), true, "sem data não volta");
});

test("assinatura ignora a ordem das chaves e não separa null de ausente", () => {
  assert.equal(assinatura({ type: "x", minutes: 20 }), assinatura({ minutes: 20, type: "x", steps: undefined }));
  assert.equal(assinatura(undefined), assinatura(null));
  assert.notEqual(assinatura(0), assinatura(null));
  assert.notEqual(assinatura(false), assinatura(null));
});

test("anota só o que a pessoa mexeu, com o salvo de onde ela partiu; voltar ao salvo tira o campo", () => {
  const salvo = { mood: 3, note: null };
  let c = anotarCampos({}, salvo, { note: "a" });
  c = anotarCampos(c, salvo, { note: "ab" });
  assert.deepEqual(c, { note: { de: assinatura(null), v: "ab" } });
  assert.deepEqual(valoresDoRascunho(c), { note: "ab" });
  assert.deepEqual(anotarCampos(c, salvo, { note: null }), {});
  assert.deepEqual(anotarCampos({}, salvo, { mood: 3 }), {});
});

test("volta só o campo cujo salvo continua o mesmo: apagado ou mudado em outro lugar não ressuscita", () => {
  const c = anotarCampos(anotarCampos({}, { mood: 3, note: "antigo" }, { mood: 4 }), { mood: 3, note: "antigo" }, { note: "antigo e mais" });
  assert.deepEqual(Object.keys(camposValidos(c, { mood: 3, note: "antigo" })), ["mood", "note"]);
  // o registro foi apagado em outro aparelho
  assert.deepEqual(camposValidos(c, { mood: null, note: null }), {});
  // só o humor mudou lá: a nota continua valendo
  assert.deepEqual(valoresDoRascunho(camposValidos(c, { mood: 5, note: "antigo" })), { note: "antigo e mais" });
  // já salvo com o mesmo valor: nada pendente
  assert.deepEqual(camposValidos(c, { mood: 4, note: "antigo e mais" }), {});
});

test("o salvo não fica legível no rascunho: assinatura é um resumo curto", () => {
  const salvo = { note: "dor no peito (fictício)", weightKg: 80.5 };
  assert.ok(assinatura(salvo).length <= 16);
  const c = anotarCampos({}, salvo, { note: "outra" });
  assert.ok(!JSON.stringify(c).includes("dor no peito"), JSON.stringify(c));
});

test("registro apagado em outro lugar não é recriado; campo que já estava vazio nele também não", () => {
  const havia = { _registro: true, note: null, mood: 3 };
  const c = anotarCampos({}, havia, { note: "a mais" });
  assert.deepEqual(valoresDoRascunho(camposValidos(c, havia)), { note: "a mais" });
  assert.deepEqual(camposValidos(c, { _registro: false, note: null, mood: null }), {});
  // começado sem registro nenhum: segue valendo enquanto não houver
  const novo = anotarCampos({}, { _registro: false, note: null }, { note: "x" });
  assert.deepEqual(valoresDoRascunho(camposValidos(novo, { _registro: false, note: null })), { note: "x" });
});
