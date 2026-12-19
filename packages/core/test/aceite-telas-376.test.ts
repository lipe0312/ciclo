// #376 Telas do aceite: o cadastro em passos curtos (termos e privacidade, saúde, transferência, aviso e 18+, medição opcional) e o
// re-aceite. Regra pura: quais itens cada passo pede, quando o passo libera o Continuar e o corpo que vai ao servidor. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CATALOGO, ITENS_CONSENT, PASSOS_CADASTRO, SAUDE_NOS_TERMOS, aceiteDoCadastro, conferirVersoes, corpoDoCadastro, corpoDoReaceite, faltaNoPasso, itensExigidosNoCadastro,
  passoPronto, passosVigentes, pendentesDesconhecidos, pendentesValidos, rotuloDaCaixa, validarAceite,
} from "../src/consentimento.ts";
import type { Catalogo, ItemConsent } from "../src/consentimento.ts";
/** #376 o resumo do que mudou na caixa dos Termos (2026-12-18), igual ao do catálogo */
const MUDOU_TERMOS = ["Termos e Privacidade agora têm caixas separadas. O consentimento de uso dos dados de saúde continua na caixa dos Termos, como na caixa única de antes.", "Passamos a guardar o texto exato da caixa que você marcar, como registro do seu aceite."];

const PUBLICADO: Catalogo = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada"].includes(i) || CATALOGO[i].vigente }])) as Catalogo;
const passo = (p: string) => PASSOS_CADASTRO.find((x) => x.passo === p)!;
const tudo = (): Partial<Record<ItemConsent, boolean>> => Object.fromEntries(PASSOS_CADASTRO.flatMap((p) => p.itens).map((i) => [i, true]));

test("passos na ordem da issue, cada item numa caixa só e a saúde num passo próprio", () => {
  assert.deepEqual(PASSOS_CADASTRO.map((p) => p.passo), ["termos", "saude", "transferencia", "aviso", "medicao"]);
  const itens = PASSOS_CADASTRO.flatMap((p) => p.itens);
  assert.equal(new Set(itens).size, itens.length, "item repetido em dois passos");
  assert.deepEqual([...passo("saude").itens], ["saude_dados"], "saúde sozinha no passo dela");
  assert.deepEqual([...passo("transferencia").itens], ["transferencia_internacional"]);
});

test("todo item obrigatório do cadastro (hoje e depois de publicar) tem caixa num passo obrigatório; a medição é o único opcional", () => {
  for (const cat of [CATALOGO, PUBLICADO]) {
    const nosPassos = PASSOS_CADASTRO.filter((p) => !p.opcional).flatMap((p) => p.itens);
    for (const i of itensExigidosNoCadastro(cat)) assert.ok(nosPassos.includes(i), `${i} sem tela no cadastro`);
  }
  for (const p of PASSOS_CADASTRO) for (const i of p.itens) assert.equal(CATALOGO[i].obrigatorio, !p.opcional, `${i}: obrigatório no catálogo e no passo divergem`);
  assert.deepEqual(PASSOS_CADASTRO.filter((p) => p.opcional).map((p) => p.passo), ["medicao"]);
  // transferências opcionais (Google, IA, Open Food Facts, OpenStreetMap) e o relógio são pedidos ao ligar o recurso, nunca no cadastro
  for (const i of ["transferencia_google", "transferencia_ia", "transferencia_off", "transferencia_osm", "relogio", "relogio_transferencia"] as ItemConsent[])
    assert.ok(!PASSOS_CADASTRO.some((p) => p.itens.includes(i)), `${i} no cadastro`);
});

test("passoPronto: nada marcado ao abrir; obrigatório só com true explícito em cada caixa", () => {
  const t = passo("termos");
  assert.equal(passoPronto(t, {}), false);
  assert.deepEqual(faltaNoPasso(t, {}), ["termos", "privacidade"]);
  assert.equal(passoPronto(t, { termos: true }), false, "uma caixa não aceita a outra");
  assert.deepEqual(faltaNoPasso(t, { termos: true }), ["privacidade"]);
  assert.equal(passoPronto(t, { termos: true, privacidade: true }), true);
  for (const v of ["true", 1, "sim", {}] as unknown as boolean[]) assert.equal(passoPronto(passo("saude"), { saude_dados: v }), false, String(v));
  assert.equal(passoPronto(passo("aviso"), { aviso_saude: true }), false, "falta o 18+");
  assert.equal(passoPronto(passo("aviso"), { aviso_saude: true, maior18: true }), true);
});

test("medição opcional: libera com a escolha (Aceitar ou Agora não), nunca pelo padrão", () => {
  const m = passo("medicao");
  assert.equal(passoPronto(m, {}), false, "sem escolha não segue: nada vem decidido");
  assert.equal(passoPronto(m, { medicao_detalhada: false }), true, "Agora não");
  assert.equal(passoPronto(m, { medicao_detalhada: true }), true, "Aceitar");
  assert.deepEqual(faltaNoPasso(m, { medicao_detalhada: false }), []);
});

test("corpoDoCadastro: só o que a pessoa marcou vai como true; Agora não não vai; o servidor aceita e cria a conta", () => {
  const e = { ...tudo(), medicao_detalhada: false };
  const b = corpoDoCadastro(e);
  assert.equal(b.maior18, true);
  assert.deepEqual(Object.keys(b.itens).sort(), ["aviso_saude", "maior18", "privacidade", "saude_dados", "termos", "transferencia_internacional"]);
  assert.ok(Object.values(b.itens).every((v) => v === true));
  assert.ok(!("medicao_detalhada" in b.itens), "recusar a medição não manda nada");
  for (const cat of [CATALOGO, PUBLICADO]) {
    const a = aceiteDoCadastro(b as unknown as Record<string, unknown>, cat);
    assert.equal(a.ok, true, JSON.stringify(a.faltam));
    assert.ok(!a.itens.includes("medicao_detalhada"));
  }
  const com = aceiteDoCadastro(corpoDoCadastro(tudo()) as unknown as Record<string, unknown>, PUBLICADO);
  assert.ok(com.itens.includes("medicao_detalhada"), "Aceitar a medição grava o aceite opcional");
  // hoje (itens novos desligados) o servidor grava só o que está em vigor
  assert.deepEqual(aceiteDoCadastro(corpoDoCadastro(tudo()) as unknown as Record<string, unknown>, CATALOGO).itens, ["termos", "privacidade", "maior18"]);
});

test("corpoDoCadastro: faltou a saúde ou a transferência, o servidor recusa depois de publicar (a tela não deixa chegar lá)", () => {
  for (const tira of ["saude_dados", "transferencia_internacional", "aviso_saude", "termos"] as ItemConsent[]) {
    const e = { ...tudo(), [tira]: false };
    const a = aceiteDoCadastro(corpoDoCadastro(e) as unknown as Record<string, unknown>, PUBLICADO);
    assert.equal(a.ok, false, tira); assert.deepEqual(a.faltam, [tira]);
  }
  assert.equal(corpoDoCadastro({ ...tudo(), maior18: false }).maior18, false);
});

test("re-aceite: só os pendentes conhecidos; cada um com caixa própria; o corpo passa na validação do servidor", () => {
  assert.deepEqual(pendentesValidos(["termos", "saude_dados", "xyz", 3, "maior18", "termos"]), ["termos", "saude_dados"], "desconhecido, repetido e 18+ (só vale no cadastro) saem");
  assert.deepEqual(pendentesValidos(null), []);
  const pend: ItemConsent[] = ["termos", "saude_dados"];
  const ver = { termos: PUBLICADO.termos.versao, saude_dados: PUBLICADO.saude_dados.versao, medicao_detalhada: PUBLICADO.medicao_detalhada.versao };
  assert.equal(corpoDoReaceite(pend, {}, ver), null, "nada marcado");
  assert.equal(corpoDoReaceite(pend, { termos: true }, ver), null, "uma caixa não aceita a outra");
  assert.equal(corpoDoReaceite(pend, { termos: true, saude_dados: "true" as unknown as boolean }, ver), null);
  assert.equal(corpoDoReaceite(pend, { termos: true, saude_dados: true }, { termos: ver.termos }), null, "sem a versão exibida de um item");
  const b = corpoDoReaceite(pend, { termos: true, saude_dados: true, medicao_detalhada: true }, ver)!;
  assert.deepEqual(b, { itens: { termos: true, saude_dados: true }, versoes: { termos: ver.termos, saude_dados: ver.saude_dados }, controle: "reaceite" }, "só os pendentes vão, nada a mais");
  assert.equal(validarAceite(b.itens, PUBLICADO).ok, true);
  assert.equal(conferirVersoes(Object.keys(b.itens) as ItemConsent[], b.versoes, PUBLICADO).ok, true);
  assert.equal(corpoDoReaceite([], {}, {}), null, "sem pendente não há o que enviar");
});

test("passosVigentes: hoje só termos, privacidade e 18+ (nenhuma caixa de item desligado); publicado, a saúde ganha a tela própria", () => {
  const hoje = passosVigentes(CATALOGO);
  assert.deepEqual(hoje.map((p) => [p.passo, [...p.itens]]), [["termos", ["termos", "privacidade"]], ["aviso", ["maior18"]]]);
  for (const p of hoje) for (const i of p.itens) assert.equal(CATALOGO[i].vigente, true, `${i} desligado na tela`);
  const pub = passosVigentes(PUBLICADO);
  assert.deepEqual(pub.map((p) => p.passo), ["termos", "saude", "transferencia", "aviso", "medicao"]);
  assert.deepEqual([...pub.find((p) => p.passo === "saude")!.itens], ["saude_dados"]);
  // o cadastro de hoje, só com as caixas exibidas, passa no servidor de hoje
  const e = Object.fromEntries(hoje.flatMap((p) => p.itens).map((i) => [i, true]));
  assert.equal(aceiteDoCadastro(corpoDoCadastro(e) as unknown as Record<string, unknown>, CATALOGO).ok, true);
});

test("rotuloDaCaixa: nome do catálogo; a saúde vai na caixa gravada (termos) até ter o item próprio em vigor", () => {
  assert.equal(rotuloDaCaixa("termos", CATALOGO), `Li e aceito os ${CATALOGO.termos.rotulo}, ${SAUDE_NOS_TERMOS}`);
  assert.match(rotuloDaCaixa("termos", CATALOGO), /Termos do piloto.*dados de saúde/);
  assert.equal(rotuloDaCaixa("termos", PUBLICADO), "Li e aceito os Termos do piloto", "ligada a saúde, ela sai da caixa dos termos");
  assert.equal(rotuloDaCaixa("privacidade"), "Li e aceito a Política de privacidade");
  for (const i of ["saude_dados", "transferencia_internacional", "aviso_saude", "maior18", "medicao_detalhada"] as ItemConsent[]) assert.equal(rotuloDaCaixa(i, PUBLICADO), CATALOGO[i].rotulo, i);
});

test("re-aceite: pendente que o app não conhece é avisado (atualizar o app), nunca vira 'tudo em dia'", () => {
  assert.deepEqual(pendentesDesconhecidos(["termos", "item_do_futuro"]), ["item_do_futuro"]);
  assert.deepEqual(pendentesDesconhecidos(["termos"]), []);
  assert.deepEqual(pendentesDesconhecidos(null), []);
});

test("conferirVersoes: sem versões = cliente antigo; versão exibida diferente da vigente = mudou; formato ruim = erro", () => {
  assert.deepEqual(conferirVersoes(["termos"], undefined), { ok: true, mudaram: [] });
  assert.equal(conferirVersoes(["termos"], { termos: CATALOGO.termos.versao }).ok, true);
  assert.deepEqual(conferirVersoes(["termos", "privacidade"], { termos: "2020-01-01", privacidade: CATALOGO.privacidade.versao }), { ok: false, mudaram: ["termos"] });
  for (const ruim of [null, [], "x", { privacidade: CATALOGO.privacidade.versao }, { termos: 1 }, { termos: "x".repeat(21) }]) {
    const r = conferirVersoes(["termos"], ruim);
    assert.equal(r.ok, false, JSON.stringify(ruim)); assert.ok(r.erro, JSON.stringify(ruim));
  }
});

test("B1: o selo dos Termos cobre o texto EXATO da caixa exibida (com a frase de saúde); mudar a frase ou o rótulo sem versão nova falha", async () => {
  const { createHash } = await import("node:crypto");
  const { SELOS_CONSENT, TERMOS_CAIXA_VERSAO, conteudoDoItem, hashDoItem } = await import("../src/consentimento.ts");
  const sha = (t: string) => createHash("sha256").update(t).digest("hex");
  // o texto literal da caixa: se SAUDE_NOS_TERMOS ou o rótulo mudarem, esta igualdade quebra (suba TERMOS_CAIXA_VERSAO e o selo)
  const CAIXA = "Li e aceito os Termos do piloto, e consinto com o uso dos meus dados de saúde para montar o meu treino";
  assert.equal(rotuloDaCaixa("termos", CATALOGO), CAIXA);
  assert.equal(SAUDE_NOS_TERMOS, "e consinto com o uso dos meus dados de saúde para montar o meu treino");
  assert.equal(conteudoDoItem("termos", CATALOGO), `${CAIXA}\n[]\n${TERMOS_CAIXA_VERSAO}\ntermos@2026-11-14`, "A-b: a caixa amarra a versão do texto dos Termos");
  assert.equal(SELOS_CONSENT[`termos@${TERMOS_CAIXA_VERSAO}`], sha(`${CAIXA}\n[]\n2026-12-18\ntermos@2026-11-14`));
  assert.equal(hashDoItem("termos", CATALOGO), SELOS_CONSENT["termos@2026-12-18"], "o aceite dos Termos grava o selo da caixa");
  const outroRotulo = { ...CATALOGO, termos: { ...CATALOGO.termos, rotulo: "Termos de uso" } };
  assert.notEqual(sha(conteudoDoItem("termos", outroRotulo)), SELOS_CONSENT["termos@2026-12-18"], "rótulo novo sem versão nova não bate com o selo");
  // ligada a saúde, a caixa dos Termos muda (sai a frase): a publicação exige versão e selo novos
  assert.notEqual(sha(conteudoDoItem("termos", PUBLICADO)), SELOS_CONSENT["termos@2026-12-18"]);
});

test("A2: quem aceitou a caixa antiga dos Termos cai no re-aceite só dos Termos, com o resumo do que mudou, e o corpo da tela passa", async () => {
  const { CONSENT_VERSAO } = await import("../src/cadastro.ts");
  const { itensPendentes, resumoDoQueMudou } = await import("../src/consentimento.ts");
  const antigo = [{ item: "termos", acao: "aceito" as const, versao: CONSENT_VERSAO.termos, em: 1 }, { item: "privacidade", acao: "aceito" as const, versao: CONSENT_VERSAO.privacidade, em: 1 }];
  const pend = itensPendentes(antigo, CATALOGO);
  assert.deepEqual(pend, ["termos"]);
  assert.deepEqual(resumoDoQueMudou("termos", CATALOGO), MUDOU_TERMOS);
  const b = corpoDoReaceite(pend, { termos: true }, { termos: CATALOGO.termos.versao })!;
  assert.equal(validarAceite(b.itens, CATALOGO).ok, true);
  assert.equal(conferirVersoes(["termos"], b.versoes, CATALOGO).ok, true);
  assert.deepEqual(conferirVersoes(["termos"], { termos: CONSENT_VERSAO.termos }, CATALOGO).mudaram, ["termos"], "a caixa antiga não vale como a nova");
});

test("sha256Hex (síncrono) bate com o node:crypto, inclusive acentos e as bordas de bloco", async () => {
  const { createHash } = await import("node:crypto");
  const { sha256Hex } = await import("../src/sha256.ts");
  for (const t of ["", "abc", "ação", "x".repeat(55), "x".repeat(56), "x".repeat(64), "é".repeat(200)]) assert.equal(sha256Hex(t), createHash("sha256").update(t).digest("hex"), String(t.length));
});

test("A-b: subir a versão do texto dos Termos sem subir a da caixa faz o selo não bater (sem prova e a trava acusa)", async () => {
  const { CONSENT_VERSAO } = await import("../src/cadastro.ts");
  const { hashDoItem, pendenciasDePublicacao, TERMOS_CAIXA_VERSAO, SELOS_CONSENT } = await import("../src/consentimento.ts");
  const antes = CONSENT_VERSAO.termos;
  (CONSENT_VERSAO as Record<string, string>).termos = "2027-01-01";
  try {
    assert.equal(hashDoItem("termos", CATALOGO), null);
    assert.ok(pendenciasDePublicacao(CATALOGO).some((p) => p.startsWith("termos: o texto da caixa mudou")));
  } finally { (CONSENT_VERSAO as Record<string, string>).termos = antes; }
  assert.equal(hashDoItem("termos", CATALOGO), SELOS_CONSENT[`termos@${TERMOS_CAIXA_VERSAO}`]);
});

test("A-c: hashDoItem só devolve o selo se ele bate com a caixa de AGORA; ligar a saúde sem versão nova = null e a trava acusa", async () => {
  const { hashDoItem, pendenciasDePublicacao, SELOS_CONSENT } = await import("../src/consentimento.ts");
  assert.deepEqual(pendenciasDePublicacao(CATALOGO), [], "hoje: tudo bate");
  const saudeLigada: Catalogo = { ...CATALOGO, saude_dados: { ...CATALOGO.saude_dados, vigente: true } };
  assert.equal(hashDoItem("termos", saudeLigada), null, "a caixa dos Termos perdeu a frase de saúde e o selo antigo não vale");
  assert.ok(pendenciasDePublicacao(saudeLigada).includes("termos: o texto da caixa mudou sem versão nova (suba a versão e o selo)"));
  const rotuloMexido: Catalogo = { ...CATALOGO, termos: { ...CATALOGO.termos, rotulo: "Termos" } };
  assert.equal(hashDoItem("termos", rotuloMexido), null);
  // os outros selos seguem valendo com os textos publicados
  const pub = (await import("../src/consentimento.ts")).TEXTOS_LEGAIS.map((x) => ({ ...x, publicadoEm: "2026-12-20" }));
  assert.equal(hashDoItem("saude_dados", PUBLICADO, pub), SELOS_CONSENT[`saude_dados@${CATALOGO.saude_dados.versao}`]);
});

test("A-d: o texto de retirar de cada item bate com validarRevogacao e consequenciaDeRevogar", async () => {
  const { EFEITO_RETIRAR, RETIRAR_APAGANDO, consequenciaDeRevogar, estadoConsent, textoDeRetirar, validarRevogacao } = await import("../src/consentimento.ts");
  const est = estadoConsent(ITENS_CONSENT.map((i) => ({ item: i, acao: "aceito" as const, versao: PUBLICADO[i].versao, em: 1 })), PUBLICADO);
  for (const i of ITENS_CONSENT) {
    const t = textoDeRetirar(i, PUBLICADO), v = validarRevogacao({ [i]: true }, est, PUBLICADO, true), c = consequenciaDeRevogar(i, PUBLICADO);
    if (!PUBLICADO[i].revogavel) {
      assert.equal(t, RETIRAR_APAGANDO, i);
      assert.ok(!v.ok && v.erros.some((e) => /só se revoga apagando a conta/.test(e)), `${i}: o servidor também só retira apagando`);
      assert.equal(c.efeito, "apagar_conta", i);
    } else {
      assert.ok(v.ok, `${i}: revogável no servidor`);
      if (c.efeito === "so_le_exporta_apaga") { assert.equal(t, EFEITO_RETIRAR, i); assert.ok(c.texto.startsWith(EFEITO_RETIRAR), i); }
      else assert.equal(t, c.texto, i);
    }
  }
  assert.equal(textoDeRetirar("termos"), "Para retirar este aceite, é preciso apagar a conta.");
});
