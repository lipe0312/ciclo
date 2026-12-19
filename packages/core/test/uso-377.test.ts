// #377 Medição de uso: allowlist de eventos e propriedades, normalização de rota sem IDs, rejeição (inclusive o canário de PII),
// agrupamento do lote (agregado sem id; detalhado só por tela), corte de grupo pequeno e quando o detalhado liga. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACOES_USO, CHAVES_SAUDE_USO, EVENTOS_USO, LOTE_USO_MAX, ORIGENS_SEMANA, PASSOS_USO, USO_CHAVES_MAX, USO_DETALHADO_DIAS, USO_MIN_GRUPO, USO_SEGUNDOS_MAX, pesoDoLoteUso,
  agregadoVisivel, agruparLote, corteDetalhado, detalhadoLigado, diaDoUso, inicioDoDiaUso, normalizarRota, validarLoteUso,
} from "../src/uso.ts";
import { CATALOGO, ITENS_CONSENT } from "../src/consentimento.ts";
import type { Catalogo } from "../src/consentimento.ts";

test("allowlist: os 5 eventos da issue, nada a mais; listas fechadas de botão, passo e origem", () => {
  assert.deepEqual([...EVENTOS_USO], ["tela_vista", "acao", "primeiros_passos", "ia_conectada", "semana_gerada"]);
  assert.ok(ACOES_USO.length >= 5 && ACOES_USO.every((a) => /^[a-z_]{3,40}$/.test(a)));
  for (const saude of ["registrar_dor", "registrar_comida"]) assert.ok(!(ACOES_USO as readonly string[]).includes(saude), `${saude} revela dado de saúde: fora do agregado sem opt-in`);
  assert.equal(USO_CHAVES_MAX, 15);
  assert.ok(PASSOS_USO.includes("objetivo") && PASSOS_USO.includes("resumo") && PASSOS_USO.includes("pulado"));
  assert.ok(ORIGENS_SEMANA.length >= 2);
  assert.equal(LOTE_USO_MAX, 50); assert.equal(USO_MIN_GRUPO, 5); assert.equal(USO_DETALHADO_DIAS, 90);
});

test("normalização de rota: só o nome da tela, sem id, data, subtela nem query; tela desconhecida = null", () => {
  assert.equal(normalizarRota("#treino/123"), "treino");
  assert.equal(normalizarRota("#comida/2026-12-10"), "comida");
  assert.equal(normalizarRota("#academias/3f2a1b4c-1d2e-4f00-9a8b-123456789012"), "academias");
  assert.equal(normalizarRota("/evolucao/musculo/ombro?x=1"), "evolucao");
  assert.equal(normalizarRota("treino"), "treino");
  assert.equal(normalizarRota("#Claude"), "chat", "apelido antigo do Chat");
  assert.equal(normalizarRota("#primeiros-passos/3"), "primeiros-passos");
  for (const ruim of ["#admin", "", "#", "https://exemplo.com/#treino", 42, null, "#tre ino", "#" + "a".repeat(80)]) assert.equal(normalizarRota(ruim), null, String(ruim));
});

test("lote válido: cada evento vira {evento, chave, segundos}; segundos só na tela vista", () => {
  const r = validarLoteUso({ eventos: [
    { evento: "tela_vista", tela: "#treino/123", segundos: 40 },
    { evento: "acao", botao: ACOES_USO[0] },
    { evento: "primeiros_passos", passo: "objetivo" },
    { evento: "ia_conectada", conectada: "sim" },
    { evento: "semana_gerada", origem: ORIGENS_SEMANA[0] },
  ] });
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(r.ok && r.eventos, [
    { evento: "tela_vista", chave: "treino", segundos: 40 },
    { evento: "acao", chave: ACOES_USO[0], segundos: 0 },
    { evento: "primeiros_passos", chave: "objetivo", segundos: 0 },
    { evento: "ia_conectada", chave: "sim", segundos: 0 },
    { evento: "semana_gerada", chave: ORIGENS_SEMANA[0], segundos: 0 },
  ]);
});

test("rejeição: evento fora da lista, propriedade a mais ou faltando, valor fora da lista, lote vazio ou grande demais", () => {
  const ruins: unknown[] = [
    null, [], "x", {}, { eventos: [] }, { eventos: "x" }, { eventos: [{ evento: "tela_vista", tela: "treino" }], extra: 1 },
    { eventos: Array.from({ length: LOTE_USO_MAX + 1 }, () => ({ evento: "tela_vista", tela: "treino" })) },
    { eventos: [{ evento: "compra", valor: 1 }] },
    { eventos: [{ evento: "tela_vista" }] },
    { eventos: [{ evento: "tela_vista", tela: "#nao-existe" }] },
    { eventos: [{ evento: "tela_vista", tela: "treino", peso: 80 }] },
    { eventos: [{ evento: "tela_vista", tela: "treino", segundos: -1 }] },
    { eventos: [{ evento: "tela_vista", tela: "treino", segundos: USO_SEGUNDOS_MAX + 1 }] },
    { eventos: [{ evento: "tela_vista", tela: "treino", segundos: 1.5 }] },
    { eventos: [{ evento: "acao", botao: "botao_inventado" }] },
    { eventos: [{ evento: "acao", botao: "iniciar_treino", texto: "comi pizza" }] },
    { eventos: [{ evento: "primeiros_passos", passo: "nao_existe" }] },
    { eventos: [{ evento: "ia_conectada", conectada: true }] },
    { eventos: [{ evento: "semana_gerada", origem: "hacker" }] },
    { eventos: [{ evento: "tela_vista", tela: "treino" }, { evento: "dor", regiao: "ombro" }] },
    { eventos: [{ evento: "acao", botao: "registrar_dor" }] }, { eventos: [{ evento: "acao", botao: "registrar_comida" }] },
  ];
  for (const b of ruins) { const r = validarLoteUso(b); assert.equal(r.ok, false, JSON.stringify(b)?.slice(0, 120)); }
});

test("canário de PII: CPF ou e-mail em qualquer lugar do lote = rejeitado como pii (o valor não volta no erro)", () => {
  for (const b of [
    { eventos: [{ evento: "tela_vista", tela: "#treino/529.982.247-25" }] },
    { eventos: [{ evento: "tela_vista", tela: "#treino/52998224725" }] },
    { eventos: [{ evento: "acao", botao: "ana.ficticia@exemplo.com" }] },
    { eventos: [{ evento: "tela_vista", tela: "treino", "ana.ficticia@exemplo.com": "x" }] },
    { eventos: [{ evento: "tela_vista", tela: "treino" }], nota: "CPF 529.982.247-25" },
  ]) {
    const r = validarLoteUso(b);
    assert.equal(r.ok, false); assert.equal(!r.ok && r.pii, true, JSON.stringify(b));
    assert.ok(!r.ok && !/529|exemplo/.test(r.erro), "o erro não ecoa o dado");
  }
});

test("agrupamento: o agregado conta por (evento, chave); o detalhado só junta tela vista por tela (contagem e segundos)", () => {
  const r = validarLoteUso({ eventos: [
    { evento: "tela_vista", tela: "#treino/1", segundos: 10 }, { evento: "tela_vista", tela: "#treino/2", segundos: 5 },
    { evento: "tela_vista", tela: "semana" }, { evento: "acao", botao: ACOES_USO[0] }, { evento: "acao", botao: ACOES_USO[0] },
  ] });
  assert.ok(r.ok);
  const g = agruparLote(r.ok ? r.eventos : []);
  assert.deepEqual(g.agregado, [
    { evento: "tela_vista", chave: "treino", contagem: 2 }, { evento: "tela_vista", chave: "semana", contagem: 1 },
    { evento: "acao", chave: ACOES_USO[0], contagem: 2 },
  ]);
  assert.deepEqual(g.detalhado, [{ tela: "treino", contagem: 2, segundos: 15 }, { tela: "semana", contagem: 1, segundos: 0 }]);
});

test("grupo com menos de 5 PESSOAS não aparece, por mais eventos que tenha", () => {
  const linhas = [{ chave: "a", pessoas: 4, eventos: 900 }, { chave: "b", pessoas: 5, eventos: 5 }, { chave: "c", pessoas: 0, eventos: 0 }, { chave: "d", pessoas: 30, eventos: 31 }];
  assert.deepEqual(agregadoVisivel(linhas).map((l) => l.chave), ["b", "d"]);
});

test("teto de chaves distintas por lote (custo); repetir a mesma chave não conta", () => {
  const telas = ["hoje", "treino", "chat", "academias", "perfil", "conta", "vida", "semana", "evolucao", "mais", "primeiros-passos", "entrar"];
  const quinze = [...telas.map((tela) => ({ evento: "tela_vista", tela })), { evento: "acao", botao: ACOES_USO[1] }, { evento: "acao", botao: ACOES_USO[2] }, { evento: "acao", botao: ACOES_USO[3] }];
  assert.equal(validarLoteUso({ eventos: quinze }).ok, true, "15 chaves");
  assert.equal(validarLoteUso({ eventos: [...quinze, { evento: "acao", botao: ACOES_USO[0] }] }).ok, false, "16 chaves");
  assert.equal(validarLoteUso({ eventos: Array.from({ length: LOTE_USO_MAX }, () => ({ evento: "tela_vista", tela: "treino" })) }).ok, true);
});

test("peso do lote na cota global: arredonda para cima e cobre os fixos (limite, contador, sal)", () => {
  assert.equal(pesoDoLoteUso(1), 1);
  assert.equal(pesoDoLoteUso(15), 5, "15 comandos × 3 linhas + 3 fixos = 48 linhas → 5 escritas de 10");
  assert.equal(pesoDoLoteUso(30), 10);
  for (let n = 1; n <= 40; n++) assert.ok(pesoDoLoteUso(n) * 10 >= n * 3 + 3);
});

test("dia do uso é o de São Paulo; o detalhado guarda 90 dias (hoje e os 89 anteriores)", () => {
  assert.equal(diaDoUso(Date.parse("2026-12-18T02:59:00Z")), "2026-12-17");
  assert.equal(diaDoUso(Date.parse("2026-12-18T03:00:00Z")), "2026-12-18");
  assert.equal(corteDetalhado(Date.parse("2026-12-18T12:00:00Z")), "2026-09-20");
  assert.equal(inicioDoDiaUso("2026-12-18"), Date.parse("2026-12-18T03:00:00Z"));
});

test("detalhado liga só com o item medicao_detalhada em vigor E aceito na versão vigente; revogado ou desligado = não", () => {
  const ev = (acao: "aceito" | "revogado", versao = CATALOGO.medicao_detalhada.versao, em = 1) => ({ item: "medicao_detalhada", acao, versao, em });
  assert.equal(CATALOGO.medicao_detalhada.vigente, false, "hoje o item está desligado");
  assert.equal(detalhadoLigado([ev("aceito")]), false, "desligado no catálogo: nada detalhado, mesmo com aceite gravado");
  const LIGADO = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: i === "medicao_detalhada" || CATALOGO[i].vigente }])) as Catalogo;
  assert.equal(detalhadoLigado([], LIGADO), false, "nunca aceitou");
  assert.equal(detalhadoLigado([ev("aceito")], LIGADO), true);
  assert.equal(detalhadoLigado([ev("aceito"), ev("revogado", undefined, 2)], LIGADO), false, "revogou");
  assert.equal(detalhadoLigado([ev("aceito", "2000-01-01")], LIGADO), false, "aceitou versão velha");
});

test("telas e passos de saúde (comida, corpo, dores, diário, como você está) não são medidos: o evento é descartado sem derrubar o lote", () => {
  assert.deepEqual([...CHAVES_SAUDE_USO], ["comida", "corpo", "dores", "diario", "comovoce"]);
  const d = validarLoteUso({ eventos: [{ evento: "tela_vista", tela: "#diario/checkout" }, { evento: "primeiros_passos", passo: "comovoce" }, { evento: "tela_vista", tela: "vida" }, { evento: "tela_vista", tela: "evolucao" }] });
  assert.deepEqual(d.ok && d.eventos.map((e) => e.chave), ["vida", "evolucao"], "diário e comovoce fora; vida e evolução ficam");
  const r = validarLoteUso({ eventos: [
    { evento: "tela_vista", tela: "#comida/2026-12-10", segundos: 9 }, { evento: "tela_vista", tela: "corpo" },
    { evento: "primeiros_passos", passo: "dores" }, { evento: "primeiros_passos", passo: "comida" }, { evento: "primeiros_passos", passo: "corpo" },
    { evento: "tela_vista", tela: "treino" },
  ] });
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.eventos.map((e) => e.chave), ["treino"]);
  const so = validarLoteUso({ eventos: [{ evento: "tela_vista", tela: "comida" }] });
  assert.ok(so.ok && so.eventos.length === 0, "só saúde: lote válido e vazio (nada a gravar)");
});
