// #375 Consentimentos separados e prova forte do aceite: catálogo de itens, pendentes, recusa sem `true` explícito, revogação,
// re-aceite com resumo do que mudou, cadastro e a tabela de hashes (que tem de bater com docs/legal/gerado). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CATALOGO, CONSENT_VERSAO, CONTROLES_ACEITE, ITENS_CONSENT, MAIOR18_VERSAO, OPERADORES_TRANSFERENCIA, TEXTOS_LEGAIS, TABELAS_CONTA_NOVA,
  aceiteDoCadastro, aceiteLegado, estadoConsent, hashDoItem, itensExigidosNoCadastro, itensPendentes, resumoDoQueMudou, validarAceite, validarRevogacao,
} from "../src/index.ts";
import type { Catalogo, EventoAceite, ItemConsent } from "../src/index.ts";
import { LEGAIS } from "../../../docs/legal/gerado/textos.gerado.ts";

/** Catálogo "depois de publicar": os itens novos viram vigentes (hoje estão previstos e desligados até o dono publicar os textos). */
const PUBLICADO: Catalogo = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada"].includes(i) || CATALOGO[i].vigente }])) as Catalogo;
const ev = (item: ItemConsent, acao: "aceito" | "revogado", versao = PUBLICADO[item].versao, em = 1000): EventoAceite => ({ item, acao, versao, em });
const tudoAceito = () => itensExigidosNoCadastro(PUBLICADO).map((i) => ev(i, "aceito"));

test("catálogo: os 7 itens da §6.4 + os previstos do relógio, cada um com versão, obrigatório, revogável e efeito", () => {
  assert.deepEqual([...ITENS_CONSENT], ["termos", "privacidade", "aviso_saude", "saude_dados", "transferencia_internacional", "maior18", "medicao_detalhada", "relogio", "relogio_transferencia"]);
  for (const i of ITENS_CONSENT) {
    const d = CATALOGO[i];
    assert.equal(d.item, i);
    assert.match(d.versao, /^\d{4}-\d{2}-\d{2}$/); assert.ok(d.versao.length <= 20);
    assert.equal(typeof d.obrigatorio, "boolean"); assert.equal(typeof d.revogavel, "boolean");
    assert.ok(["so_le_exporta_apaga", "nenhum", "apagar_conta"].includes(d.efeitoRevogar), i);
    assert.equal(d.efeitoRevogar === "apagar_conta", !d.revogavel, "só o que não revoga manda apagar a conta");
  }
  // saúde e transferência: separados, obrigatórios e revogáveis (revogar = a conta só lê, exporta e apaga; Face ID recente)
  for (const i of ["saude_dados", "transferencia_internacional"] as const) {
    assert.deepEqual([CATALOGO[i].obrigatorio, CATALOGO[i].revogavel, CATALOGO[i].efeitoRevogar, CATALOGO[i].faceIdAoRevogar], [true, true, "so_le_exporta_apaga", true]);
  }
  assert.equal(CATALOGO.medicao_detalhada.obrigatorio, false, "a medição detalhada é opt-in");
  assert.equal(CATALOGO.medicao_detalhada.revogavel, true);
  assert.equal(CATALOGO.aviso_saude.revogavel, false);
  for (const i of ["relogio", "relogio_transferencia"] as const) assert.deepEqual([CATALOGO[i].vigente, CATALOGO[i].obrigatorio], [false, false], "previstos, sem tela");
});

test("hoje nada novo é exigido: só o que o app já pede (termos, privacidade, 18+); a versão vigente não mudou", () => {
  assert.deepEqual(itensExigidosNoCadastro(CATALOGO), ["termos", "privacidade", "maior18"]);
  assert.equal(CATALOGO.termos.versao, CONSENT_VERSAO.termos); assert.equal(CATALOGO.privacidade.versao, CONSENT_VERSAO.privacidade); assert.equal(CATALOGO.maior18.versao, MAIOR18_VERSAO);
  for (const i of ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada", "relogio", "relogio_transferencia"] as const) assert.equal(CATALOGO[i].vigente, false, `${i} só liga quando o dono publicar`);
  // conta que aceitou só o de hoje não fica pendente de nada
  const hoje = [ev("termos", "aceito", CONSENT_VERSAO.termos), ev("privacidade", "aceito", CONSENT_VERSAO.privacidade), ev("maior18", "aceito", MAIOR18_VERSAO)];
  assert.deepEqual(itensPendentes(hoje, CATALOGO), []);
  assert.deepEqual(itensPendentes([], CATALOGO), ["termos", "privacidade"], "18+ nunca barra conta antiga");
  assert.deepEqual(itensPendentes([ev("termos", "aceito", CONSENT_VERSAO.termos), ev("privacidade", "aceito", CONSENT_VERSAO.privacidade)], CATALOGO), []);
});

test("depois de publicar: quem aceitou só o antigo fica pendente dos itens novos (re-aceite); 18+ continua fora", () => {
  const antigo = [ev("termos", "aceito", "2026-11-14"), ev("privacidade", "aceito", "2026-11-14"), ev("maior18", "aceito", MAIOR18_VERSAO)];
  const pub: Catalogo = { ...PUBLICADO, termos: { ...PUBLICADO.termos, versao: "2026-12-12" }, privacidade: { ...PUBLICADO.privacidade, versao: "2026-12-12" } };
  assert.deepEqual(itensPendentes(antigo, pub), ["termos", "privacidade", "aviso_saude", "saude_dados", "transferencia_internacional"]);
  assert.deepEqual(itensPendentes(tudoAceito(), PUBLICADO), []);
  // versão nova de UM item obrigatório pede só ele
  assert.deepEqual(itensPendentes(tudoAceito(), { ...PUBLICADO, aviso_saude: { ...PUBLICADO.aviso_saude, versao: "2027-01-10" } }), ["aviso_saude"]);
  // item opcional nunca barra
  assert.deepEqual(itensPendentes(tudoAceito(), PUBLICADO).includes("medicao_detalhada" as never), false);
});

test("estado: vale o último evento do item; revogar é linha nova e aceitar de novo volta a valer", () => {
  const e = estadoConsent([ev("saude_dados", "aceito", "2026-12-12", 1), ev("saude_dados", "revogado", "2026-12-12", 2)], PUBLICADO);
  assert.deepEqual([e.saude_dados.estado, e.saude_dados.versao, e.saude_dados.revogadoEm], ["revogado", "2026-12-12", 2]);
  assert.equal(e.termos.estado, "nunca");
  assert.deepEqual(itensPendentes([...tudoAceito(), ev("saude_dados", "revogado", undefined, 5000)], PUBLICADO), ["saude_dados"], "obrigatório revogado = pendente (a conta só lê, exporta e apaga)");
  assert.deepEqual(itensPendentes([...tudoAceito(), ev("saude_dados", "revogado", undefined, 5000), ev("saude_dados", "aceito", undefined, 6000)], PUBLICADO), []);
  // opcional revogado não barra
  assert.deepEqual(itensPendentes([...tudoAceito(), ev("medicao_detalhada", "aceito"), ev("medicao_detalhada", "revogado")], PUBLICADO), []);
  assert.equal(estadoConsent([ev("medicao_detalhada", "aceito", "2026-12-12", 7)], PUBLICADO).medicao_detalhada.aceitoEm, 7);
  // evento de item que o catálogo não conhece (linha futura) é ignorado
  assert.doesNotThrow(() => estadoConsent([{ item: "xyz", acao: "aceito", versao: "v", em: 1 }], PUBLICADO));
});

test("recusa: o item tem de vir explicitamente true (nada de 'true', 1, objeto, versão, lista, item desconhecido ou desligado)", () => {
  assert.deepEqual(validarAceite({ saude_dados: true, transferencia_internacional: true }, PUBLICADO), { ok: true, itens: ["saude_dados", "transferencia_internacional"], erros: [] });
  for (const ruim of ["true", 1, "sim", {}, [], null, undefined, "2026-12-12"]) {
    const r = validarAceite({ saude_dados: ruim }, PUBLICADO);
    assert.equal(r.ok, false, JSON.stringify(ruim)); assert.deepEqual(r.itens, []);
  }
  assert.equal(validarAceite({ saude_dados: false }, PUBLICADO).ok, false);
  assert.equal(validarAceite({ saude_dados: true, termos: "sim" }, PUBLICADO).ok, false, "um item ruim derruba o pedido todo: nada fica gravado pela metade");
  assert.equal(validarAceite({ inexistente: true }, PUBLICADO).ok, false);
  assert.equal(validarAceite({ __proto__: { saude_dados: true } }, PUBLICADO).ok, false, "herdado não vale");
  assert.equal(validarAceite({}, PUBLICADO).ok, false, "pedido vazio");
  for (const nao of ["lista", 5, null, "x"]) assert.equal(validarAceite(nao, PUBLICADO).ok, false);
  assert.equal(validarAceite({ relogio: true }, PUBLICADO).ok, false, "item previsto e desligado não aceita");
  assert.equal(validarAceite({ saude_dados: true }, CATALOGO).ok, false, "hoje (desligado) não aceita aceite de saúde sem texto publicado");
  assert.match(validarAceite({ saude_dados: "true" }, PUBLICADO).erros.join(" "), /saude_dados/);
});

test("legado: o corpo antigo (aceite: true | { termos: versão, privacidade: versão }, maior18: true) vira itens true; versão errada não vale", () => {
  assert.deepEqual(aceiteLegado({ aceite: true, maior18: true }), { termos: true, privacidade: true, maior18: true });
  assert.deepEqual(aceiteLegado({ aceite: { termos: CONSENT_VERSAO.termos, privacidade: CONSENT_VERSAO.privacidade } }), { termos: true, privacidade: true });
  assert.deepEqual(aceiteLegado({ termos: CONSENT_VERSAO.termos, privacidade: "velha" }), { termos: true });
  assert.deepEqual(aceiteLegado({ aceite: "true", maior18: "true" }), {});
  assert.deepEqual(aceiteLegado({ aceite: 1 }), {});
});

test("cadastro: todos os itens obrigatórios vigentes, ou a conta não nasce", () => {
  assert.deepEqual(aceiteDoCadastro({ aceite: true, maior18: true }, CATALOGO), { ok: true, itens: ["termos", "privacidade", "maior18"], faltam: [] });
  assert.deepEqual(aceiteDoCadastro({ aceite: true }, CATALOGO).faltam, ["maior18"]);
  assert.deepEqual(aceiteDoCadastro({}, CATALOGO).faltam, ["termos", "privacidade", "maior18"]);
  // publicado: o formato novo (`itens`) com tudo true; o legado sozinho não cobre saúde nem transferência
  assert.deepEqual(aceiteDoCadastro({ aceite: true, maior18: true }, PUBLICADO).faltam, ["aviso_saude", "saude_dados", "transferencia_internacional"]);
  const novo = Object.fromEntries(itensExigidosNoCadastro(PUBLICADO).map((i) => [i, true]));
  assert.equal(aceiteDoCadastro({ itens: novo }, PUBLICADO).ok, true);
  assert.deepEqual(aceiteDoCadastro({ itens: { ...novo, saude_dados: "true" } }, PUBLICADO).faltam, ["saude_dados"]);
  assert.deepEqual(aceiteDoCadastro({ itens: { ...novo, saude_dados: undefined } }, PUBLICADO).faltam, ["saude_dados"]);
  // o opcional marcado entra junto; item desligado ou desconhecido é ignorado, não grava
  assert.deepEqual(aceiteDoCadastro({ itens: { ...novo, medicao_detalhada: true, relogio: true, xyz: true } }, PUBLICADO).itens.slice(-1), ["medicao_detalhada"]);
  assert.ok(!aceiteDoCadastro({ itens: { ...novo, relogio: true } }, PUBLICADO).itens.includes("relogio" as never));
});

test("revogação: só o revogável e só o que está aceito; Face ID quando equivale a parar de usar", () => {
  const aceitos = [...tudoAceito(), ev("medicao_detalhada", "aceito")];
  const e = estadoConsent(aceitos, PUBLICADO);
  assert.deepEqual(validarRevogacao({ saude_dados: true }, e, PUBLICADO), { ok: true, itens: ["saude_dados"], precisaFaceId: true, bloqueia: ["saude_dados"], erros: [] });
  assert.deepEqual(validarRevogacao({ medicao_detalhada: true }, e, PUBLICADO), { ok: true, itens: ["medicao_detalhada"], precisaFaceId: false, bloqueia: [], erros: [] });
  assert.equal(validarRevogacao({ termos: true }, e, PUBLICADO).ok, false, "termos: só apagando a conta");
  assert.equal(validarRevogacao({ aviso_saude: true }, e, PUBLICADO).ok, false);
  assert.equal(validarRevogacao({ saude_dados: "true" }, e, PUBLICADO).ok, false, "true explícito também para revogar");
  assert.equal(validarRevogacao({}, e, PUBLICADO).ok, false);
  assert.equal(validarRevogacao({ relogio: true }, e, PUBLICADO).ok, false, "nunca aceito: nada a revogar");
  const jaRevogado = estadoConsent([...aceitos, ev("saude_dados", "revogado")], PUBLICADO);
  assert.equal(validarRevogacao({ saude_dados: true }, jaRevogado, PUBLICADO).ok, false, "revogar duas vezes não cria linha à toa");
});

test("controles do aceite: cadastro, reaceite, privacidade", () => assert.deepEqual([...CONTROLES_ACEITE], ["cadastro", "reaceite", "privacidade"]));

test("transferência internacional nomeia cada operador e país (inclui o Open Food Facts); a lista bate com docs/legal/operadores.md", () => {
  const nomes = OPERADORES_TRANSFERENCIA.map((o) => o.nome);
  for (const n of ["Cloudflare", "Google", "Anthropic", "OpenAI", "OpenRouter", "DeepSeek", "Open Food Facts", "OpenStreetMap"]) assert.ok(nomes.includes(n), n);
  for (const o of OPERADORES_TRANSFERENCIA) { assert.ok(o.nome && o.pais && o.para, o.nome); assert.ok(["sempre", "se_usar"].includes(o.quando)); }
  assert.equal(OPERADORES_TRANSFERENCIA.find((o) => o.nome === "DeepSeek")!.pais, "China");
  assert.equal(OPERADORES_TRANSFERENCIA.find((o) => o.nome === "Cloudflare")!.quando, "sempre");
  assert.equal(OPERADORES_TRANSFERENCIA.find((o) => o.nome === "Open Food Facts")!.quando, "se_usar");
  const md = readFileSync(new URL("../../../docs/legal/operadores.md", import.meta.url), "utf8");
  for (const n of nomes) assert.ok(md.includes(n), `${n} consta em operadores.md`);
  assert.deepEqual(CATALOGO.transferencia_internacional.operadores, OPERADORES_TRANSFERENCIA);
});

test("hashes: a tabela do core é cópia fiel de docs/legal/gerado (versão, SHA-256 e as 5 linhas do 'o que mudou')", () => {
  const txt = (i: any): string => i.k === "t" || i.k === "c" ? i.v : i.k === "b" ? i.c.map(txt).join("") : i.k === "a" ? i.v : i.k === "var" ? `{{${i.v}}}` : "";
  assert.equal(TEXTOS_LEGAIS.length, LEGAIS.length);
  for (const g of LEGAIS) {
    const t = TEXTOS_LEGAIS.find((x) => x.doc === g.id)!;
    assert.ok(t, g.id);
    assert.deepEqual([t.versao, t.sha256], [g.versao, g.hash], `${g.id}: rode node docs/legal/gerar.ts e atualize TEXTOS_LEGAIS`);
    assert.deepEqual(t.resumo, g.resumo.map((l: any[]) => l.map(txt).join("")));
    assert.equal(t.publicadoEm, null, "rascunho: sem data de publicação até o dono publicar");
    assert.match(t.sha256, /^[0-9a-f]{64}$/);
  }
});

test("hash e resumo por item: sem texto publicado não há hash (legado e rascunho); publicado, o do documento da versão", () => {
  assert.equal(hashDoItem("termos", CATALOGO), null, "versão 2026-11-14 não tem hash");
  assert.equal(hashDoItem("maior18", CATALOGO), null);
  const t = TEXTOS_LEGAIS.find((x) => x.doc === "saude")!;
  assert.equal(hashDoItem("aviso_saude", PUBLICADO), null, "rascunho ainda não publicado não vira prova");
  const pub = TEXTOS_LEGAIS.map((x) => ({ ...x, publicadoEm: "2026-12-20" }));
  assert.equal(hashDoItem("aviso_saude", PUBLICADO, pub), t.sha256);
  assert.equal(hashDoItem("saude_dados", PUBLICADO, pub), TEXTOS_LEGAIS.find((x) => x.doc === "privacidade")!.sha256);
  assert.equal(hashDoItem("medicao_detalhada", PUBLICADO, pub), TEXTOS_LEGAIS.find((x) => x.doc === "medicao")!.sha256);
  assert.equal(hashDoItem("relogio", PUBLICADO, pub), null, "sem texto");
  assert.equal(hashDoItem("aviso_saude", { ...PUBLICADO, aviso_saude: { ...PUBLICADO.aviso_saude, versao: "2099-01-01" } }, pub), null, "versão sem texto cadastrado");
  assert.equal(resumoDoQueMudou("aviso_saude", PUBLICADO, pub).length, 5);
  assert.deepEqual(resumoDoQueMudou("termos", CATALOGO, pub), [], "versão sem texto cadastrado: sem resumo");
});

test("conta nova: o histórico de aceites (consent) é permitido numa conta vazia, com todas as linhas do cadastro", () => {
  assert.ok(TABELAS_CONTA_NOVA.includes("consent"));
});

test("itens de re-aceite: vigentes, obrigatórios e com re-aceite (hoje termos e privacidade; o 18+ e o opcional ficam fora)", async () => {
  const { itensDeReaceite } = await import("../src/index.ts");
  assert.deepEqual(itensDeReaceite(CATALOGO), ["termos", "privacidade"]);
  assert.deepEqual(itensDeReaceite(PUBLICADO), ["termos", "privacidade", "aviso_saude", "saude_dados", "transferencia_internacional"]);
});
