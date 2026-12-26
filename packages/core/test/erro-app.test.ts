// #744 Relato de erro do app: lista fechada, o que nunca vira relato e o teto por sessão. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RELATOS_POR_SESSAO, classeDoErro, ignorarErro, lerRelatoErro, podeRelatar, telaDoHash } from "../src/erro-app.ts";

const CANARIO = "Maria Fictícia maria@exemplo.test 82,5 kg";
const erro = (name: string, message = CANARIO, extra: object = {}) => Object.assign(new Error(message), { name, ...extra });
const bom = { classe: "TypeError", tela: "hoje", versao: "Ab_1-cD9", plataforma: "web" };

test("classe: só a lista fechada; o resto é 'outro' e a mensagem nunca entra", () => {
  assert.equal(classeDoErro(new TypeError(CANARIO)), "TypeError");
  assert.equal(classeDoErro(new RangeError("x")), "RangeError");
  assert.equal(classeDoErro(erro("MariaError")), "outro");
  assert.equal(classeDoErro(CANARIO), "outro");
  assert.equal(classeDoErro({ name: "TypeError" }), "outro", "objeto solto não é erro");
});

test("tela: só o nome da rota, da lista; parâmetro, id e código de convite ficam de fora", () => {
  assert.equal(telaDoHash(""), "hoje");
  assert.equal(telaDoHash("#treino/exercicios?nome=Maria"), "treino");
  assert.equal(telaDoHash("#convite/CODIGO-SECRETO"), "convite");
  assert.equal(telaDoHash("#claude"), "chat");
  assert.equal(telaDoHash("#maria@exemplo.test"), "outro");
});

test("não vira relato: sem rede, erro que o app já mostrou, cancelamento e chunk que sumiu", () => {
  assert.equal(ignorarErro(new TypeError("x"), false), true, "sem rede");
  assert.equal(ignorarErro(erro("Error", "x", { status: 500 }), true), true, "HttpError");
  assert.equal(ignorarErro(erro("TypeError", "x", { humano: true }), true), true, "frase para a pessoa");
  assert.equal(ignorarErro(erro("AbortError"), true), true);
  assert.equal(ignorarErro(erro("NotAllowedError"), true), true, "Face ID cancelado");
  for (const m of ["Failed to fetch dynamically imported module: https://x.test/assets/a.js", "Importing a module script failed.", "error loading dynamically imported module", "Unable to preload CSS for /assets/a.css"])
    assert.equal(ignorarErro(erro("TypeError", m), true), true, m);
  for (const m of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."]) assert.equal(ignorarErro(erro("TypeError", m), true), true, m);
  assert.equal(ignorarErro(null, true), true);
  assert.equal(ignorarErro(undefined, true), true);
  assert.equal(ignorarErro(new TypeError("x is not a function"), true), false);
  assert.equal(ignorarErro("texto solto", true), false);
});

test("teto por sessão e sem repetir", () => {
  assert.equal(podeRelatar([], "a"), true);
  assert.equal(podeRelatar(["a"], "a"), false, "repetido");
  const cheio = Array.from({ length: RELATOS_POR_SESSAO }, (_, i) => `k${i}`);
  assert.equal(podeRelatar(cheio, "novo"), false, "teto");
  assert.equal(podeRelatar(cheio.slice(1), "novo"), true);
});

test("validação estrita: 4 campos, valor fora da lista vira 'outro'", () => {
  assert.deepEqual(lerRelatoErro(bom), bom);
  assert.deepEqual(lerRelatoErro({ classe: CANARIO, tela: CANARIO, versao: CANARIO, plataforma: CANARIO }), { classe: "outro", tela: "outro", versao: "outro", plataforma: "outro" });
  assert.equal(lerRelatoErro({ ...bom, versao: "dev" })?.versao, "dev");
});

test("validação estrita: campo extra, campo faltando ou tipo errado é recusado", () => {
  assert.equal(lerRelatoErro({ ...bom, mensagem: CANARIO }), null);
  assert.equal(lerRelatoErro({ ...bom, stack: "x" }), null);
  const { classe, ...sem } = bom;
  assert.equal(lerRelatoErro(sem), null);
  assert.equal(lerRelatoErro({ ...bom, classe: 1 }), null);
  for (const v of [null, "x", 1, [], [bom]]) assert.equal(lerRelatoErro(v), null);
  assert.equal(lerRelatoErro(JSON.parse('{"__proto__":"x","tela":"hoje","versao":"dev","plataforma":"web"}')), null);
});
