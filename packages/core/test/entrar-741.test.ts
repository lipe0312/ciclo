// #741 Autenticação interrompida: para onde a pessoa volta depois de entrar e o que o aparelho guarda do passo. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PASSO_VALIDADE_MS, chaveDoConvite, destinoInterno, lerPasso, montarPasso } from "../src/entrar-retomar.ts";

const T = Date.UTC(2026, 11, 26, 12);
const cad = { chave: "1|… @exemplo.com", etapa: "conta" as const, email: "bia@exemplo.com", nome: "Bia", sobrenome: "Teste" };

test("volta: rota do app passa inteira, com partes e consulta", () => {
  for (const v of ["#hoje", "#treino/exercicio/Face_Pull", "#treino/exercicios?q=rosca%20direta", "#conta/seguranca", "#conta/pessoas", "#comida?dia=2026-12-25", "#claude", "#primeiros-passos", "#personalizar", "#corpo/", "#diario/2026-12-25?a=1&b=(x)'"])
    assert.equal(destinoInterno(v), v);
});

test("volta: endereço de fora, script, #entrar de novo e lixo caem no Hoje", () => {
  for (const v of [
    undefined, null, "", 7, {}, ["#treino"], "#", "hoje", "https://mau.exemplo", "//mau.exemplo", "/\\mau.exemplo", "#//mau.exemplo", "#https://mau.exemplo", "#@mau.exemplo",
    "javascript:alert(1)", "#javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "#hoje\"><script>alert(1)</script>", "#hoje<img src=x>", " #hoje", "#hoje ", "#ho\nje", "#hoje\r\nSet-Cookie: a=b", "#hoje#entrar",
    "#entrar", "#entrar?volta=%23treino", "#ENTRAR", "#%65ntrar", "#e%6Etrar", "#convite/ABCD-EFGH", "#termos", "#tela-que-nao-existe", "#hojex", "#__proto__", "#constructor", "#treino\\x", "#treino/é", "#treino?q=" + "a".repeat(2000),
  ]) assert.equal(destinoInterno(v), "#hoje", JSON.stringify(v));
});

test("passo guardado: vai e volta, com os campos não secretos do cadastro", () => {
  assert.deepEqual(lerPasso(montarPasso("recuperar", T), T + 1000), { passo: "recuperar", em: T });
  assert.deepEqual(lerPasso(montarPasso("convite", T, cad), T + 1000), { passo: "convite", em: T, cad });
});

test("passo guardado: segredo nunca entra, mesmo que alguém passe o objeto inteiro", () => {
  const sujo = { ...cad, setup: "SEGREDO-DO-DONO-123", convite: "ABCD-EFGH-IJKL-MNOP", codigo: "SEGREDO", token: "SEGREDO", turnstile: "SEGREDO", challenge: "SEGREDO", challengeId: "SEGREDO", codigos: ["SEGREDO"] };
  const s = montarPasso("dono", T, sujo);
  assert.doesNotMatch(s, /SEGREDO|ABCD-EFGH/);
  assert.deepEqual(Object.keys(JSON.parse(s).cad).sort(), ["chave", "email", "etapa", "nome", "sobrenome"]);
});

test("passo guardado: vence rápido, e hora do futuro, formato torto ou passo desconhecido não valem", () => {
  assert.ok(PASSO_VALIDADE_MS <= 30 * 60_000);
  const s = montarPasso("convite", T, cad);
  assert.ok(lerPasso(s, T + PASSO_VALIDADE_MS - 1));
  assert.equal(lerPasso(s, T + PASSO_VALIDADE_MS), null);
  assert.equal(lerPasso(s, T - 1), null, "relógio voltou: não estica a validade");
  for (const x of [null, "", "{", "[]", "1", "null", JSON.stringify({ passo: "aceite", em: T }), JSON.stringify({ passo: "convite" }), JSON.stringify({ passo: "convite", em: "ontem" })]) assert.equal(lerPasso(x, T), null, String(x));
  assert.deepEqual(lerPasso(JSON.stringify({ passo: "convite", em: T, cad: { ...cad, email: 7 } }), T), { passo: "convite", em: T }, "cadastro torto sai, o passo fica");
  assert.deepEqual(lerPasso(JSON.stringify({ passo: "convite", em: T, cad: { ...cad, etapa: "codigos" } }), T), { passo: "convite", em: T });
});

test("chave do convite: muda com o convite e não leva o código dele", () => {
  const a = chaveDoConvite({ expiresAt: 10, emailMascarado: "… @exemplo.com" });
  assert.notEqual(a, chaveDoConvite({ expiresAt: 11, emailMascarado: "… @exemplo.com" }));
  assert.notEqual(a, chaveDoConvite({ expiresAt: 10, emailMascarado: null }));
});
