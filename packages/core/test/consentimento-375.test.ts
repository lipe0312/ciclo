// #375 Consentimentos separados e prova forte do aceite: catálogo de itens, pendentes, recusa sem `true` explícito, revogação,
// re-aceite com resumo do que mudou, cadastro e a tabela de hashes (que tem de bater com docs/legal/gerado). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  CONSENT_VERSAO, MAIOR18_VERSAO, TABELAS_CONTA_NOVA,
} from "../src/index.ts";
import {
  CATALOGO, CONTROLES_ACEITE, ITENS_CONSENT, OPERADORES_TRANSFERENCIA, SELOS_CONSENT, TEXTOS_LEGAIS,
  aceiteDoCadastro, aceiteLegado, conteudoDoItem, consequenciaDeRevogar, estadoConsent, hashDoItem, itensExigidosNoCadastro, itensFaltandoParaIa, itensPendentes,
  legadoPermitido, pendenciasDePublicacao, resumoDoQueMudou, validarAceite, validarRevogacao,
} from "../src/consentimento.ts";
import type { Catalogo, EventoAceite, ItemConsent } from "../src/consentimento.ts";
import { LEGAIS } from "../../../docs/legal/gerado/textos.gerado.ts";
/** #376 o resumo do que mudou na caixa dos Termos (2026-12-18), igual ao do catálogo */
const MUDOU_TERMOS = ["Termos e Privacidade agora têm caixas separadas. O consentimento de uso dos dados de saúde continua na caixa dos Termos, como na caixa única de antes.", "Passamos a guardar o texto exato da caixa que você marcar, como registro do seu aceite."];

/** Catálogo "depois de publicar": os itens novos viram vigentes (hoje estão previstos e desligados até o dono publicar os textos). */
const PUBLICADO: Catalogo = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada"].includes(i) || CATALOGO[i].vigente }])) as Catalogo;
const ev = (item: ItemConsent, acao: "aceito" | "revogado", versao = PUBLICADO[item].versao, em = 1000): EventoAceite => ({ item, acao, versao, em });
const tudoAceito = () => itensExigidosNoCadastro(PUBLICADO).map((i) => ev(i, "aceito"));

test("catálogo: os 7 itens da §6.4 + os previstos do relógio, cada um com versão, obrigatório, revogável e efeito", () => {
  assert.deepEqual([...ITENS_CONSENT], ["termos", "privacidade", "aviso_saude", "saude_dados", "transferencia_internacional", "transferencia_google", "transferencia_ia", "transferencia_off", "transferencia_osm", "maior18", "medicao_detalhada", "relogio", "relogio_transferencia", "transferencia_app_openai", "transferencia_app_anthropic", "transferencia_app_cloudflare", "transferencia_voz_navegador", "transferencia_voz_cloudflare"]);
  for (const i of ITENS_CONSENT) {
    const d = CATALOGO[i];
    assert.equal(d.item, i);
    assert.match(d.versao, /^\d{4}-\d{2}-\d{2}$/); assert.ok(d.versao.length <= 20);
    assert.equal(typeof d.obrigatorio, "boolean"); assert.equal(typeof d.revogavel, "boolean");
    assert.ok(["so_le_exporta_apaga", "nenhum", "apagar_conta", "apagar_detalhes", "desconectar_google"].includes(d.efeitoRevogar), i);
    assert.equal(d.efeitoRevogar === "apagar_conta", !d.revogavel, "só o que não revoga manda apagar a conta");
  }
  // saúde e transferência: separados, obrigatórios e revogáveis (revogar = a conta só lê, exporta e apaga; sem Face ID, com confirmação)
  for (const i of ["saude_dados", "transferencia_internacional"] as const) {
    assert.deepEqual([CATALOGO[i].obrigatorio, CATALOGO[i].revogavel, CATALOGO[i].efeitoRevogar], [true, true, "so_le_exporta_apaga"]);
  }
  assert.ok(!("faceIdAoRevogar" in CATALOGO.saude_dados), "revogar não pede Face ID");
  assert.equal(CATALOGO.medicao_detalhada.efeitoRevogar, "apagar_detalhes");
  // as transferências opcionais: desligadas, revogáveis sem efeito na conta, cada uma com o seu operador e o momento de pedir (aoLigar)
  for (const [i, nome] of [["transferencia_google", "Google"], ["transferencia_off", "Open Food Facts"], ["transferencia_osm", "OpenStreetMap"]] as const) {
    assert.deepEqual([CATALOGO[i].vigente, CATALOGO[i].obrigatorio, CATALOGO[i].revogavel, CATALOGO[i].efeitoRevogar], [false, false, true, i === "transferencia_google" ? "desconectar_google" : "nenhum"], i); // #642
    assert.deepEqual(CATALOGO[i].operadores!.map((o) => o.nome), [nome]); assert.ok(CATALOGO[i].aoLigar);
  }
  assert.deepEqual(CATALOGO.transferencia_ia.operadores!.map((o) => o.nome), ["Anthropic", "OpenAI", "Google Gemini", "OpenRouter", "DeepSeek"]); // #624 a IA também pode ser o Gemini
  assert.deepEqual(CATALOGO.transferencia_internacional.operadores!.map((o) => o.nome), ["Cloudflare"], "a transferência de base nomeia só o que o app usa sempre");
  assert.equal(CATALOGO.transferencia_internacional.aoLigar, undefined, "a de base é do cadastro, não de ligar recurso");
  assert.equal(CATALOGO.medicao_detalhada.obrigatorio, false, "a medição detalhada é opt-in");
  assert.equal(CATALOGO.medicao_detalhada.revogavel, true);
  assert.equal(CATALOGO.aviso_saude.revogavel, false);
  for (const i of ["relogio", "relogio_transferencia"] as const) assert.deepEqual([CATALOGO[i].vigente, CATALOGO[i].obrigatorio], [false, false], "previstos, sem tela");
});

test("hoje nada novo é exigido: só o que o app já pede (termos, privacidade, 18+); a versão vigente não mudou", () => {
  assert.deepEqual(itensExigidosNoCadastro(CATALOGO), ["termos", "privacidade", "maior18"]);
  // #376 o item termos tem a versão da CAIXA exibida (com a frase de saúde, selada); o texto dos Termos segue em CONSENT_VERSAO.termos
  assert.equal(CATALOGO.termos.versao, "2026-12-18"); assert.equal(CONSENT_VERSAO.termos, "2026-11-14"); assert.equal(CATALOGO.privacidade.versao, CONSENT_VERSAO.privacidade); assert.equal(CATALOGO.maior18.versao, MAIOR18_VERSAO);
  for (const i of ["aviso_saude", "saude_dados", "transferencia_internacional", "transferencia_google", "transferencia_ia", "transferencia_off", "transferencia_osm", "medicao_detalhada", "relogio", "relogio_transferencia", "transferencia_app_openai", "transferencia_app_anthropic", "transferencia_app_cloudflare", "transferencia_voz_navegador", "transferencia_voz_cloudflare"] as const) assert.equal(CATALOGO[i].vigente, false, `${i} só liga quando o dono publicar`);
  // conta que aceitou só o de hoje não fica pendente de nada
  const hoje = [ev("termos", "aceito", CATALOGO.termos.versao), ev("privacidade", "aceito", CONSENT_VERSAO.privacidade), ev("maior18", "aceito", MAIOR18_VERSAO)];
  assert.deepEqual(itensPendentes(hoje, CATALOGO), []);
  assert.deepEqual(itensPendentes([], CATALOGO), ["termos", "privacidade"], "18+ nunca barra conta antiga");
  assert.deepEqual(itensPendentes([ev("termos", "aceito", CATALOGO.termos.versao), ev("privacidade", "aceito", CONSENT_VERSAO.privacidade)], CATALOGO), []);
  // #376 quem aceitou a caixa antiga dos Termos (sem a frase de saúde) cai no re-aceite só dos Termos
  assert.deepEqual(itensPendentes([ev("termos", "aceito", CONSENT_VERSAO.termos), ev("privacidade", "aceito", CONSENT_VERSAO.privacidade)], CATALOGO), ["termos"]);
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
  assert.equal(estadoConsent([ev("medicao_detalhada", "aceito", CATALOGO.medicao_detalhada.versao, 7)], PUBLICADO).medicao_detalhada.aceitoEm, 7);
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
  // #376 só com a versão vigente de cada item (a da caixa exibida): `aceite: true` e a versão antiga dos Termos não aceitam nada
  assert.deepEqual(aceiteLegado({ aceite: true, maior18: true }), { maior18: true });
  assert.deepEqual(aceiteLegado({ aceite: { termos: CATALOGO.termos.versao, privacidade: CATALOGO.privacidade.versao } }), { termos: true, privacidade: true });
  assert.deepEqual(aceiteLegado({ aceite: { termos: CONSENT_VERSAO.termos, privacidade: CONSENT_VERSAO.privacidade } }), { privacidade: true }, "caixa antiga dos Termos não vale");
  assert.deepEqual(aceiteLegado({ termos: CATALOGO.termos.versao, privacidade: "velha" }), { termos: true });
  assert.deepEqual(aceiteLegado({ aceite: "true", maior18: "true" }), {});
  assert.deepEqual(aceiteLegado({ aceite: 1 }), {});
});

test("cadastro: todos os itens obrigatórios vigentes, ou a conta não nasce", () => {
  const LEG = { aceite: { termos: CATALOGO.termos.versao, privacidade: CATALOGO.privacidade.versao } };
  assert.deepEqual(aceiteDoCadastro({ ...LEG, maior18: true }, CATALOGO), { ok: true, itens: ["termos", "privacidade", "maior18"], faltam: [] });
  assert.deepEqual(aceiteDoCadastro(LEG, CATALOGO).faltam, ["maior18"]);
  assert.deepEqual(aceiteDoCadastro({ aceite: true, maior18: true }, CATALOGO).faltam, ["termos", "privacidade"], "#376 sem versão não vale");
  assert.deepEqual(aceiteDoCadastro({}, CATALOGO).faltam, ["termos", "privacidade", "maior18"]);
  // publicado: o formato novo (`itens`) com tudo true; o legado sozinho não cobre saúde nem transferência
  assert.deepEqual(aceiteDoCadastro({ ...LEG, maior18: true }, PUBLICADO).faltam, ["termos", "privacidade", "aviso_saude", "saude_dados", "transferencia_internacional", "maior18"], "legado desligado: só o formato novo vale");
  const novo = Object.fromEntries(itensExigidosNoCadastro(PUBLICADO).map((i) => [i, true]));
  assert.equal(aceiteDoCadastro({ itens: novo }, PUBLICADO).ok, true);
  assert.deepEqual(aceiteDoCadastro({ itens: { ...novo, saude_dados: "true" } }, PUBLICADO).faltam, ["saude_dados"]);
  assert.deepEqual(aceiteDoCadastro({ itens: { ...novo, saude_dados: undefined } }, PUBLICADO).faltam, ["saude_dados"]);
  // o opcional marcado entra junto; item desligado ou desconhecido é ignorado, não grava
  assert.deepEqual(aceiteDoCadastro({ itens: { ...novo, medicao_detalhada: true, relogio: true, xyz: true } }, PUBLICADO).itens.slice(-1), ["medicao_detalhada"]);
  assert.ok(!aceiteDoCadastro({ itens: { ...novo, relogio: true } }, PUBLICADO).itens.includes("relogio" as never));
});

test("revogação: só o revogável e só o que está aceito; o que bloqueia a conta pede confirmação (sem Face ID)", () => {
  const aceitos = [...tudoAceito(), ev("medicao_detalhada", "aceito")];
  const e = estadoConsent(aceitos, PUBLICADO);
  const sem = validarRevogacao({ saude_dados: true }, e, PUBLICADO);
  assert.deepEqual([sem.ok, sem.itens, sem.bloqueia, sem.precisaConfirmar], [false, [], ["saude_dados"], true], "sem confirmar: nada revoga, e a consequência vem junto");
  assert.equal(sem.consequencias.saude_dados!.efeito, "so_le_exporta_apaga");
  const com = validarRevogacao({ saude_dados: true }, e, PUBLICADO, true);
  assert.deepEqual([com.ok, com.itens, com.bloqueia, com.precisaConfirmar, com.erros], [true, ["saude_dados"], ["saude_dados"], false, []]);
  assert.equal(validarRevogacao({ saude_dados: true }, e, PUBLICADO, "true" as never).ok, false, "confirmar tem de ser true explícito");
  const med = validarRevogacao({ medicao_detalhada: true }, e, PUBLICADO);
  assert.deepEqual([med.ok, med.itens, med.bloqueia, med.precisaConfirmar], [true, ["medicao_detalhada"], [], false], "o que não bloqueia revoga sem confirmar");
  assert.equal(med.consequencias.medicao_detalhada!.efeito, "apagar_detalhes");
  assert.equal(validarRevogacao({ termos: true }, e, PUBLICADO).ok, false, "termos: só apagando a conta");
  assert.equal(validarRevogacao({ aviso_saude: true }, e, PUBLICADO).ok, false);
  assert.equal(validarRevogacao({ saude_dados: "true" }, e, PUBLICADO).ok, false, "true explícito também para revogar");
  assert.equal(validarRevogacao({}, e, PUBLICADO).ok, false);
  assert.equal(validarRevogacao({ relogio: true }, e, PUBLICADO).ok, false, "nunca aceito: nada a revogar");
  const jaRevogado = estadoConsent([...aceitos, ev("saude_dados", "revogado")], PUBLICADO);
  assert.equal(validarRevogacao({ saude_dados: true }, jaRevogado, PUBLICADO).ok, false, "revogar duas vezes não cria linha à toa");
});

test("consequência de revogar: efeito, prazo de eliminação (15 dias, Política seção 8) e como apagar a conta", () => {
  const c = consequenciaDeRevogar("saude_dados", PUBLICADO);
  assert.equal(c.efeito, "so_le_exporta_apaga"); assert.equal(c.eliminacaoDias, 15);
  assert.deepEqual(c.apagarConta, { metodo: "DELETE", rota: "/api/account", corpo: { confirm: "APAGAR" } });
  assert.ok(c.texto.startsWith("Se você retirar depois, o app fica bloqueado nesta conta: dá só para baixar os seus dados, apagar a conta ou aceitar de novo."), "#376 a mesma frase do cadastro"); assert.match(c.texto, /15 dias/);
  assert.equal(consequenciaDeRevogar("transferencia_internacional", PUBLICADO).eliminacaoDias, 15);
  const d = consequenciaDeRevogar("medicao_detalhada", PUBLICADO);
  assert.deepEqual([d.efeito, d.eliminacaoDias, d.apagarConta], ["apagar_detalhes", undefined, undefined]); assert.match(d.texto, /apagamos os detalhes/);
  assert.equal(consequenciaDeRevogar("transferencia_ia", PUBLICADO).efeito, "nenhum");
  assert.equal(consequenciaDeRevogar("termos", PUBLICADO).efeito, "apagar_conta"); assert.equal(consequenciaDeRevogar("termos", PUBLICADO).eliminacaoDias, 15);
});

test("legado: o corpo antigo `aceite: true` só vale enquanto só termos, privacidade e 18+ são exigidos", () => {
  assert.equal(legadoPermitido(CATALOGO), true);
  assert.equal(legadoPermitido(PUBLICADO), false, "com saúde em vigor, 'aceito tudo' não é consentimento específico");
  const LEG = { aceite: { termos: CATALOGO.termos.versao, privacidade: CATALOGO.privacidade.versao }, maior18: true };
  assert.deepEqual(aceiteLegado(LEG, PUBLICADO), {});
  assert.deepEqual(aceiteLegado(LEG, CATALOGO), { termos: true, privacidade: true, maior18: true });
  // um opcional ligado não tira o legado (não é exigido no cadastro)
  assert.equal(legadoPermitido({ ...CATALOGO, transferencia_osm: { ...CATALOGO.transferencia_osm, vigente: true } }), true);
});

test("IA e cron: só manda dado de saúde ao provedor com saúde e transferência aceitas, e só do que está em vigor", () => {
  assert.deepEqual(itensFaltandoParaIa([], CATALOGO), [], "desligado: nada é exigido (comportamento de hoje)");
  const comIa: Catalogo = { ...PUBLICADO, transferencia_ia: { ...PUBLICADO.transferencia_ia, vigente: true } };
  assert.deepEqual(itensFaltandoParaIa([], comIa), ["saude_dados", "transferencia_internacional", "transferencia_ia"]);
  assert.deepEqual(itensFaltandoParaIa(tudoAceito(), comIa), ["transferencia_ia"], "o opcional da IA também é exigido para a IA");
  assert.deepEqual(itensFaltandoParaIa([...tudoAceito(), ev("transferencia_ia", "aceito")], comIa), []);
  assert.deepEqual(itensFaltandoParaIa([...tudoAceito(), ev("transferencia_ia", "aceito"), ev("saude_dados", "revogado")], comIa), ["saude_dados"], "revogou: não manda");
  assert.deepEqual(itensFaltandoParaIa([ev("saude_dados", "aceito", "2020-01-01")], PUBLICADO), ["saude_dados", "transferencia_internacional"], "versão antiga não vale");
});

test("selos: cada item publicável tem o SHA-256 do que mostra (rótulo + operadores + versão); mudou sem versão nova, falha", () => {
  // #376 os termos entram: a caixa deles tem selo próprio (seloDaCaixa); #633 a Política e o 18+ também
  const chaves = ITENS_CONSENT.filter((i) => CATALOGO[i].doc || CATALOGO[i].seloDaCaixa).map((i) => `${i}@${CATALOGO[i].versao}`);
  assert.deepEqual(Object.keys(SELOS_CONSENT).sort(), chaves.sort(), "todo item com texto tem selo, e nenhum selo sobra");
  for (const i of ITENS_CONSENT) {
    if (!CATALOGO[i].doc && !CATALOGO[i].seloDaCaixa) continue;
    const esperado = createHash("sha256").update(conteudoDoItem(i, CATALOGO)).digest("hex");
    assert.equal(SELOS_CONSENT[`${i}@${CATALOGO[i].versao}`], esperado, `${i}: o rótulo ou os operadores mudaram — suba a versão do item e atualize SELOS_CONSENT`);
  }
  assert.equal(conteudoDoItem("transferencia_internacional", CATALOGO), `${CATALOGO.transferencia_internacional.rotulo}\n${JSON.stringify(CATALOGO.transferencia_internacional.operadores)}\n2026-12-27`);
  // mexer no conteúdo muda o selo (o teste acima pegaria)
  const mexido = { ...CATALOGO, saude_dados: { ...CATALOGO.saude_dados, rotulo: CATALOGO.saude_dados.rotulo + "!" } };
  assert.notEqual(createHash("sha256").update(conteudoDoItem("saude_dados", mexido)).digest("hex"), SELOS_CONSENT[`saude_dados@${CATALOGO.saude_dados.versao}`]);
});

test("trava de publicação: os dados reais não têm pendência; texto publicado com {{...}} e operador sem país definido têm", () => {
  assert.deepEqual(pendenciasDePublicacao(CATALOGO, TEXTOS_LEGAIS), [], "rascunho e itens desligados: nada a travar");
  // #633 o resumo com {{CONTATO}} e {{CONTROLADOR}} é preenchido na tela; marcador que ninguém preenche trava
  const pub = TEXTOS_LEGAIS.map((x) => ({ ...x, publicadoEm: "2026-12-20", situacao: "Publicado" }));
  assert.deepEqual(pendenciasDePublicacao(CATALOGO, pub), []);
  const outro = pendenciasDePublicacao(CATALOGO, pub.map((x) => (x.doc === "saude" ? { ...x, resumo: ["Fale em {{TELEFONE}}."] } : x)));
  assert.equal(outro.length, 1); assert.match(outro[0], /saude .*marcador/);
  // #633 publicado com o texto ainda dizendo rascunho ou não publicado
  for (const situacao of ["Rascunho v2", "Versão 2, não publicado", "Nao publicado"]) {
    const p = pendenciasDePublicacao(CATALOGO, pub.map((x) => (x.doc === "saude" ? { ...x, situacao } : x)));
    assert.equal(p.length, 1, situacao); assert.match(p[0], /saude .*rascunho ou não publicado/);
  }
  const ligado = (...itens: ItemConsent[]): Catalogo => ({ ...CATALOGO, ...Object.fromEntries(itens.map((i) => [i, { ...CATALOGO[i], vigente: true }])) });
  const osm = pendenciasDePublicacao(ligado("transferencia_osm"), TEXTOS_LEGAIS);
  assert.equal(osm.length, 1); assert.match(osm[0], /OpenStreetMap.*fora do Brasil/);
  const off = pendenciasDePublicacao(ligado("transferencia_off"), TEXTOS_LEGAIS);
  assert.equal(off.length, 1); assert.match(off[0], /Open Food Facts.*a conferir/); // #572 a tela do leitor pede o aceite: sem a trava "sem tela" (#625)
  assert.deepEqual(pendenciasDePublicacao(ligado("transferencia_internacional", "transferencia_google"), TEXTOS_LEGAIS), [], "países definidos: sem pendência");
});

test("controles do aceite: cadastro, reaceite, privacidade e, na hora de usar, na_hora (#625)", () => assert.deepEqual([...CONTROLES_ACEITE], ["cadastro", "reaceite", "privacidade", "na_hora"]));

test("transferência internacional nomeia cada operador e país (inclui o Open Food Facts); a lista bate com docs/legal/operadores.md", () => {
  const nomes = OPERADORES_TRANSFERENCIA.map((o) => o.nome);
  for (const n of ["Cloudflare", "Google", "Anthropic", "OpenAI", "OpenRouter", "DeepSeek", "Open Food Facts", "OpenStreetMap"]) assert.ok(nomes.includes(n), n);
  for (const o of OPERADORES_TRANSFERENCIA) { assert.ok(o.nome && o.pais && o.para, o.nome); assert.ok(["sempre", "se_usar"].includes(o.quando)); }
  assert.equal(OPERADORES_TRANSFERENCIA.find((o) => o.nome === "DeepSeek")!.pais, "China");
  assert.equal(OPERADORES_TRANSFERENCIA.find((o) => o.nome === "Cloudflare")!.quando, "sempre");
  assert.equal(OPERADORES_TRANSFERENCIA.find((o) => o.nome === "Open Food Facts")!.quando, "se_usar");
  const md = readFileSync(new URL("../../../docs/legal/operadores.md", import.meta.url), "utf8");
  for (const n of nomes) assert.ok(md.includes(n), `${n} consta em operadores.md`);
  // cada item de transferência nomeia só os seus; juntos, cobrem a lista inteira
  const dosItens = ["transferencia_internacional", "transferencia_google", "transferencia_ia", "transferencia_off", "transferencia_osm"].flatMap((i) => CATALOGO[i as ItemConsent].operadores!);
  assert.deepEqual(dosItens.map((o) => o.nome).sort(), nomes.slice().sort());
});

test("hashes: a tabela do core é cópia fiel de docs/legal/gerado (versão, SHA-256 e as 5 linhas do 'o que mudou')", () => {
  const txt = (i: any): string => i.k === "t" || i.k === "c" ? i.v : i.k === "b" ? i.c.map(txt).join("") : i.k === "a" ? i.v : i.k === "var" ? `{{${i.v}}}` : "";
  assert.equal(TEXTOS_LEGAIS.length, LEGAIS.length);
  for (const g of LEGAIS) {
    const t = TEXTOS_LEGAIS.find((x) => x.doc === g.id)!;
    assert.ok(t, g.id);
    assert.deepEqual([t.versao, t.sha256, t.situacao], [g.versao, g.hash, g.situacao], `${g.id}: rode node docs/legal/gerar.ts e atualize TEXTOS_LEGAIS`);
    assert.deepEqual(t.resumo, g.resumo.map((l: any[]) => l.map(txt).join("")));
    assert.equal(t.publicadoEm, null, "rascunho: sem data de publicação até o dono publicar");
    assert.match(t.sha256, /^[0-9a-f]{64}$/);
  }
});

test("hash e resumo por item: sem texto publicado não há hash (legado e rascunho); publicado, o do documento da versão", () => {
  assert.equal(hashDoItem("termos", CATALOGO), SELOS_CONSENT["termos@2026-12-18"], "#376 a caixa dos Termos é selada (sem depender de texto publicado)");
  assert.equal(hashDoItem("termos", { ...CATALOGO, termos: { ...CATALOGO.termos, versao: "2026-11-14" } }), null, "a versão antiga (2026-11-14) não tem selo");
  assert.equal(hashDoItem("maior18", CATALOGO), SELOS_CONSENT["maior18@2026-12-10"], "#633 a caixa do 18+ é selada");
  assert.equal(hashDoItem("aviso_saude", PUBLICADO), null, "rascunho ainda não publicado não vira prova");
  const pub = TEXTOS_LEGAIS.map((x) => ({ ...x, publicadoEm: "2026-12-20" }));
  for (const i of ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada"] as const) assert.equal(hashDoItem(i, PUBLICADO, pub), SELOS_CONSENT[`${i}@${PUBLICADO[i].versao}`], "o selo do item, não o do documento");
  assert.notEqual(hashDoItem("saude_dados", PUBLICADO, pub), hashDoItem("transferencia_internacional", PUBLICADO, pub), "cada item tem o seu selo");
  assert.equal(hashDoItem("relogio", PUBLICADO, pub), null, "sem texto");
  assert.equal(hashDoItem("aviso_saude", { ...PUBLICADO, aviso_saude: { ...PUBLICADO.aviso_saude, versao: "2099-01-01" } }, pub), null, "versão sem texto cadastrado");
  assert.equal(resumoDoQueMudou("aviso_saude", PUBLICADO, pub).length, 5);
  assert.deepEqual(resumoDoQueMudou("termos", CATALOGO, pub), MUDOU_TERMOS, "#376 versão sem texto: o resumo do próprio item");
  assert.deepEqual(resumoDoQueMudou("privacidade", CATALOGO, pub), [], "versão sem texto cadastrado e sem resumo próprio");
});

test("conta nova: o histórico de aceites (consent) é permitido numa conta vazia, com todas as linhas do cadastro", () => {
  assert.ok(TABELAS_CONTA_NOVA.includes("consent"));
});

test("itens de re-aceite: vigentes, obrigatórios e com re-aceite (hoje termos e privacidade; o 18+ e o opcional ficam fora)", async () => {
  const { itensDeReaceite } = await import("../src/consentimento.ts");
  assert.deepEqual(itensDeReaceite(CATALOGO), ["termos", "privacidade"]);
  assert.deepEqual(itensDeReaceite(PUBLICADO), ["termos", "privacidade", "aviso_saude", "saude_dados", "transferencia_internacional"]);
});

// #633 a caixa dos Termos tem número próprio: o resumo do que mudou é o da versão do TEXTO a que ela remete
test("resumo do re-aceite pela versão do texto, não da caixa", () => {
  const antes = CONSENT_VERSAO.termos;
  (CONSENT_VERSAO as Record<string, string>).termos = "2026-12-22"; // o texto publicado
  try {
    const cat: Catalogo = { ...CATALOGO, termos: { ...CATALOGO.termos, versao: "2027-01-05" } }; // a caixa nova
    const pub = TEXTOS_LEGAIS.map((x) => ({ ...x, publicadoEm: "2026-12-30" }));
    assert.deepEqual(resumoDoQueMudou("termos", cat, pub), [...pub.find((t) => t.doc === "termos")!.resumo]);
  } finally { (CONSENT_VERSAO as Record<string, string>).termos = antes; }
});
