// #741 Autenticação interrompida: para onde a pessoa volta depois de entrar e o que o aparelho guarda do passo. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PASSO_VALIDADE_MS, chaveDoConvite, destinoInterno, destinoSemTexto, lerPasso, montarPasso } from "../src/entrar-retomar.ts";
import { novoIdPersonalizado } from "../src/exercicio-personalizado.ts";
import { placeIdFor } from "../src/lugares.ts";

const T = Date.UTC(2026, 11, 26, 12);
const cad = { chave: "resumo-ficticio", etapa: "conta" as const, email: "bia@exemplo.com", nome: "Bia", sobrenome: "Teste" };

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
  assert.deepEqual(lerPasso(montarPasso("convite", T, { cad }), T + 1000), { passo: "convite", em: T, cad });
});

test("passo guardado: segredo nunca entra, mesmo que alguém passe o objeto inteiro", () => {
  const sujo = { ...cad, setup: "SEGREDO-DO-DONO-123", convite: "ABCD-EFGH-IJKL-MNOP", codigo: "SEGREDO", token: "SEGREDO", turnstile: "SEGREDO", challenge: "SEGREDO", challengeId: "SEGREDO", codigos: ["SEGREDO"] };
  const s = montarPasso("dono", T, { cad: sujo });
  assert.doesNotMatch(s, /SEGREDO|ABCD-EFGH/);
  assert.deepEqual(Object.keys(JSON.parse(s).cad).sort(), ["chave", "email", "etapa", "nome", "sobrenome"]);
});

test("passo guardado: vence rápido, e hora do futuro, formato torto ou passo desconhecido não valem", () => {
  assert.ok(PASSO_VALIDADE_MS <= 30 * 60_000);
  const s = montarPasso("convite", T, { cad });
  assert.ok(lerPasso(s, T + PASSO_VALIDADE_MS - 1));
  assert.equal(lerPasso(s, T + PASSO_VALIDADE_MS), null);
  assert.equal(lerPasso(s, T - 1), null, "relógio voltou: não estica a validade");
  for (const x of [null, "", "{", "[]", "1", "null", JSON.stringify({ passo: "aceite", em: T }), JSON.stringify({ passo: "convite" }), JSON.stringify({ passo: "convite", em: "ontem" })]) assert.equal(lerPasso(x, T), null, String(x));
  assert.deepEqual(lerPasso(JSON.stringify({ passo: "convite", em: T, cad: { ...cad, email: 7 } }), T), { passo: "convite", em: T }, "cadastro torto sai, o passo fica");
  assert.deepEqual(lerPasso(JSON.stringify({ passo: "convite", em: T, cad: { ...cad, etapa: "codigos" } }), T), { passo: "convite", em: T });
});

test("chave do convite: uma por código, sem o código dentro, e a mesma com ou sem traço", () => {
  const a = chaveDoConvite("ABCD-EFGH-JKLM-NPQR");
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, chaveDoConvite("abcdefghjklmnpqr"));
  assert.notEqual(a, chaveDoConvite("ABCD-EFGH-JKLM-NPQS"), "dois convites do mesmo domínio e vencimento não coincidem");
  assert.notEqual(a, createHash("sha256").update("ABCDEFGHJKLMNPQR").digest("hex"), "não é o resumo puro do código");
});

test("volta sem texto livre: some o que a pessoa escreveu, ficam a tela, os ids e os filtros de lista fechada", () => {
  const cus = novoIdPersonalizado();
  for (const [v, r] of [
    ["#chat?texto=minha%20dor%20no%20ombro", "#chat"], ["#treino/exercicios?q=dor&m=peito&eq=&t=forca", "#treino/exercicios?m=peito&t=forca"],
    ["#treino/exercicios?m=texto-livre&t=escrevi", "#treino/exercicios"], ["#evolucao/treino?p=custom&de=2026-12-01&ate=2026-12-20", "#evolucao/treino?p=custom&de=2026-12-01&ate=2026-12-20"],
    ["#evolucao?p=__proto__&constructor=x", "#evolucao"], ["#treino/exercicio/Face_Pull", "#treino/exercicio/Face_Pull"], ["#perfil/minha%20dor", "#perfil"], ["#diario/dia/2026-12-25", "#diario/dia/2026-12-25"],
    // o id do lugar nasce do nome que a pessoa digitou (placeIdFor)
    [`#academias/${placeIdFor("Clínica dor joelho", [])}/editar`, "#academias"], ["#academias/clinica-dor-joelho/aparelho/leg_press?eq=leg_press", "#academias"], ["#academias/novo", "#academias"], ["#academias", "#academias"],
    // os outros ids não saem de texto: exercício próprio é sorteado
    [`#treino/exercicio/${cus}`, `#treino/exercicio/${cus}`],
    ["//mau.exemplo", "#hoje"], ["#entrar", "#hoje"], [7, "#hoje"],
  ] as const) { assert.equal(destinoSemTexto(v), r, String(v)); assert.equal(destinoSemTexto(r), r, "limpar de novo não muda"); }
});

test("ida ao Google: guarda só o destino já limpo, e limpa de novo na leitura", () => {
  assert.deepEqual(lerPasso(montarPasso("google", T, { volta: "#chat?texto=segredo" }), T), { passo: "google", em: T, volta: "#chat" });
  assert.equal(lerPasso(JSON.stringify({ passo: "google", em: T, volta: "//mau.exemplo" }), T)!.volta, "#hoje");
  assert.doesNotMatch(montarPasso("convite", T, { volta: "#treino" }), /volta/);
});
