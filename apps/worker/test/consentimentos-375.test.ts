// #375 Prova forte do aceite e consentimentos separados no servidor. Catálogo "publicado" ligado só nestes testes (em produção os itens
// novos ficam desligados até o dono publicar os textos). Contas, textos e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { CONSENT_VERSAO } from "@ciclo/core";
import { CATALOGO, ITENS_CONSENT, SELOS_CONSENT, TEXTOS_LEGAIS, conteudoDoItem, itensExigidosNoCadastro } from "@ciclo/core/consentimento";
import type { Catalogo } from "@ciclo/core/consentimento";
import { call, fakeD1, executarPedidos } from "./fakes.ts";
import { cadastro, contaPorConvite, convite, dono, envConta, registrar } from "./conta-helpers.ts";

/** #376 o aceite no formato novo leva a versão exibida de cada item (o app sempre manda): aqui, a vigente do catálogo do teste. */
const versoesDe = (env: any, itens: unknown) => Object.fromEntries(Object.keys(itens as object).filter((i) => i in CATALOGO).map((i) => [i, ((env.catalogoConsent ?? CATALOGO) as Catalogo)[i as keyof Catalogo].versao]));
const comVersoes = (env: any, p: string, body: any) => p === "/api/account/consent" && body && typeof body.itens === "object" && body.itens && !Array.isArray(body.itens) && !("versoes" in body)
  ? { ...body, versoes: versoesDe(env, body.itens) } : body;
const as = (env: any, cookie: string, m: string, p: string, body?: unknown) => call(env, m, p, { user: cookie, body: comVersoes(env, p, body) });
const uidDe = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/account/export")).data.user.id as string;
const NOVOS = ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada"];
/** Depois de publicar: os itens novos viram vigentes. */
const PUBLICADO: Catalogo = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: NOVOS.includes(i) || CATALOGO[i].vigente }])) as Catalogo;
const TODOS = () => Object.fromEntries(itensExigidosNoCadastro(PUBLICADO).map((i) => [i, true]));
const linhas = (env: any, uid: string) => env.DB.raw.prepare("SELECT id, doc, versao, hash, acao, controle, aceito_em, ip_hash FROM consent WHERE user_id = ?1 ORDER BY id").all(uid) as any[];
const ultimas = (env: any, uid: string) => { const m: Record<string, string> = {}; for (const l of linhas(env, uid)) m[l.doc] = l.acao; return m; };
const rpc = (env: any, tok: string) => call(env, "POST", "/mcp", { bearer: tok, body: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
/** Marca os textos como publicados (hash vira prova); devolve o desfazer. */
function publicarTextos() {
  const antes = TEXTOS_LEGAIS.map((t) => t.publicadoEm);
  (TEXTOS_LEGAIS as { publicadoEm: string | null }[]).forEach((t) => { t.publicadoEm = "2026-12-20"; });
  return () => (TEXTOS_LEGAIS as { publicadoEm: string | null }[]).forEach((t, i) => { t.publicadoEm = antes[i]; });
}
/** Mundo de teste: dono e contas nascem com o catálogo de hoje; só depois o catálogo "publicado" liga. */
async function mundo(nomes: string[]) {
  const env = envConta();
  const d = await dono(env);
  const contas = [];
  for (const n of nomes) contas.push(await contaPorConvite(env, d.cookie, n));
  return { env, d, contas };
}

test("hoje (itens novos desligados): nada novo é pedido nem aceito; conta antiga não é barrada e a versão vigente não mudou", async () => {
  const { env, contas: [ana] } = await mundo(["Ana Fictícia"]);
  const uid = await uidDe(env, ana.cookie);
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 200);
  const est = (await as(env, ana.cookie, "GET", "/api/account/consents")).data;
  assert.deepEqual(est.pendentes, []); assert.equal(est.aceitePendente, false);
  assert.deepEqual(est.itens.filter((i: any) => i.vigente).map((i: any) => i.item), ["termos", "privacidade", "maior18"]);
  assert.equal(est.itens.find((i: any) => i.item === "termos").versaoVigente, CATALOGO.termos.versao); // #376 a versão da caixa dos Termos (selada)
  assert.equal(est.itens.find((i: any) => i.item === "privacidade").versaoVigente, CONSENT_VERSAO.privacidade);
  const antes = linhas(env, uid).length;
  for (const itens of [{ saude_dados: true }, { relogio: true }, { medicao_detalhada: true }]) {
    const r = await as(env, ana.cookie, "POST", "/api/account/consent", { itens });
    assert.equal(r.status, 400, JSON.stringify(itens)); assert.equal(r.data.code, "aceite");
  }
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { saude_dados: true } })).status, 400);
  assert.equal(linhas(env, uid).length, antes, "nada gravado");
});

test("cadastro: o servidor grava item, versão, hash, UTC, controle e HMAC do IP na mesma batch; faltou um item obrigatório = 400 e nenhuma linha", async () => {
  const desfaz = publicarTextos();
  try {
    const { env, d } = await mundo([]);
    const inv = (await convite(env, d.cookie)).data; // o convite sai antes: com o catálogo novo ligado, a conta do dono também ficaria pendente
    env.catalogoConsent = PUBLICADO;
    const contas = () => env.DB.raw.prepare("SELECT COUNT(*) n FROM user").get().n, aceites = () => env.DB.raw.prepare("SELECT COUNT(*) n FROM consent").get().n;
    const u0 = contas(), c0 = aceites();
    // só o corpo antigo (termos, privacidade, 18+): faltam saúde, aviso e transferência
    const so = await registrar(env, cadastro(inv, "Sem Saúde"));
    assert.equal(so.status, 400); assert.equal(so.data.code, "aceite"); assert.match(so.data.error, /saude_dados/);
    // um item que não vem true explícito derruba o cadastro
    for (const ruim of ["true", 1, "sim", null, false]) {
      const r = await registrar(env, cadastro(inv, "Item Ruim", { itens: { ...TODOS(), transferencia_internacional: ruim }, versoes: versoesDe(env, TODOS()) }));
      assert.equal(r.status, 400, JSON.stringify(ruim)); assert.equal(r.data.code, "aceite");
    }
    assert.deepEqual([contas(), aceites()], [u0, c0], "a conta não nasceu e nenhuma linha de aceite ficou");
    // tudo true (+ a medição opcional marcada): a conta nasce e cada item é uma linha
    const t0 = Date.now();
    const ok = await registrar(env, cadastro(inv, "Ana Fictícia", { itens: { ...TODOS(), medicao_detalhada: true }, versoes: versoesDe(env, { ...TODOS(), medicao_detalhada: true }) }));
    assert.equal(ok.status, 201, JSON.stringify(ok.data));
    const uid = await uidDe(env, ok.cookie);
    const ls = linhas(env, uid);
    assert.deepEqual(ls.map((l) => l.doc).sort(), ["aviso_saude", "maior18", "medicao_detalhada", "privacidade", "saude_dados", "termos", "transferencia_internacional"]);
    for (const l of ls) {
      assert.equal(l.acao, "aceito"); assert.equal(l.controle, "cadastro");
      assert.ok(l.aceito_em >= t0 && l.aceito_em <= Date.now(), "UTC do servidor (ms), não do cliente");
      assert.ok(l.ip_hash && !String(l.ip_hash).includes("10.0."), "IP só em HMAC");
      assert.equal(l.versao, PUBLICADO[l.doc as keyof Catalogo].versao);
    }
    const porDoc = Object.fromEntries(ls.map((l) => [l.doc, l]));
    const hashDe = (doc: string) => TEXTOS_LEGAIS.find((t) => t.doc === doc)!.sha256; // o do DOCUMENTO fica em texto_legal
    const selo = (i: string) => SELOS_CONSENT[`${i}@${PUBLICADO[i as keyof Catalogo].versao}`];
    for (const i of ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada"]) assert.equal(porDoc[i].hash, selo(i), `${i}: o selo do item`);
    assert.notEqual(porDoc.saude_dados.hash, porDoc.transferencia_internacional.hash, "cada item com o seu selo");
    assert.equal(porDoc.maior18.hash, SELOS_CONSENT["maior18@2026-12-10"], "#633 o selo da caixa do 18+");
    // o hash do texto fica também na tabela de versões
    const tl = env.DB.raw.prepare("SELECT doc, versao, sha256 FROM texto_legal ORDER BY doc").all() as any[];
    assert.deepEqual(tl.map((t) => t.doc), ["medicao", "privacidade", "saude"]);
    assert.ok(tl.every((t) => /^[0-9a-f]{64}$/.test(t.sha256)));
    // sai no export com hash, controle e data UTC, sem o HMAC do IP
    const exp = (await as(env, ok.cookie, "GET", "/api/account/export")).data.consent as any[];
    assert.equal(exp.length, 7);
    assert.ok(exp.every((c) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(c.aceito_em_utc) && c.controle === "cadastro" && !("ip_hash" in c)));
    assert.equal(exp.find((c) => c.item === "aviso_saude").hash, selo("aviso_saude"));
  } finally { desfaz(); }
});

test("re-aceite: versão nova de item obrigatório bloqueia só a escrita (app e MCP); ler, exportar, apagar e aceitar ficam livres; resumo do que mudou", async () => {
  const desfaz = publicarTextos();
  try {
    const { env, contas: [ana] } = await mundo(["Ana Fictícia"]);
    const tok = (await as(env, ana.cookie, "POST", "/api/account/tokens", { label: "Chat" })).data.token;
    assert.equal((await rpc(env, tok)).status, 200);
    const uid = await uidDe(env, ana.cookie), antes = linhas(env, uid).length;
    env.catalogoConsent = PUBLICADO; // o dono publicou: conta antiga precisa aceitar os itens novos
    const bloq = await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14");
    assert.equal(bloq.status, 403); assert.equal(bloq.data.code, "aceite");
    const r = await rpc(env, tok); assert.equal(r.status, 403); assert.equal(r.data.error.data.code, "aceite");
    for (const [m, p] of [["GET", "/api/account"], ["GET", "/api/account/export"], ["GET", "/api/account/consents"]] as const) assert.equal((await as(env, ana.cookie, m, p)).status, 200, p);
    const est = (await as(env, ana.cookie, "GET", "/api/account/consents")).data;
    assert.deepEqual(est.pendentes, ["aviso_saude", "saude_dados", "transferencia_internacional"]);
    const it = (n: string) => est.itens.find((i: any) => i.item === n);
    assert.equal(it("aviso_saude").mudou.length, 5, "o resumo do que mudou vem de docs/legal");
    assert.equal(it("aviso_saude").hashVigente, SELOS_CONSENT["aviso_saude@2026-12-22"]);
    assert.equal(it("termos").estado, "aceito"); assert.equal(it("saude_dados").estado, "nunca");
    assert.deepEqual(it("transferencia_internacional").operadores.map((o: any) => o.nome), ["Cloudflare"], "o aceite nomeia operador e país: só o que o app usa sempre");
    assert.equal(it("saude_dados").consequencia.eliminacaoDias, 15); assert.equal(it("saude_dados").consequencia.apagarConta.corpo.confirm, "APAGAR");
    assert.equal(it("medicao_detalhada").consequencia.efeito, "apagar_detalhes"); assert.equal(it("termos").aoLigar, undefined); assert.ok(!("faceIdAoRevogar" in it("saude_dados")));
    assert.ok(!JSON.stringify(est).includes("ip_hash"));
    // recusas: sem true explícito, item desconhecido, item de outro mundo, controle inventado
    for (const corpo of [{ itens: { saude_dados: "true" } }, { itens: { saude_dados: 1 } }, { itens: { xyz: true } }, { itens: {} }, { itens: { saude_dados: true }, controle: "cadastro" }, { itens: [] }, {}]) {
      const x = await as(env, ana.cookie, "POST", "/api/account/consent", corpo);
      assert.equal(x.status, 400, JSON.stringify(corpo));
    }
    assert.equal(linhas(env, uid).length, antes, "nenhuma recusa gravou algo");
    // aceita só parte: continua bloqueada
    assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { aviso_saude: true, saude_dados: true } })).status, 200);
    assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 403);
    // aceita o resto: libera app e MCP; controle = reaceite; o aceite antigo (termos, privacidade) não foi tocado
    const fim = await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { transferencia_internacional: true } });
    assert.equal(fim.status, 200); assert.deepEqual(fim.data.pendentes, []);
    assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 200);
    assert.equal((await rpc(env, tok)).status, 200);
    const novas = linhas(env, uid).slice(antes);
    assert.deepEqual(novas.map((l) => l.doc), ["aviso_saude", "saude_dados", "transferencia_internacional"]);
    assert.ok(novas.every((l) => l.controle === "reaceite" && l.acao === "aceito" && l.hash && l.versao === PUBLICADO[l.doc as keyof Catalogo].versao));
    // aceitar de novo o que já vale não duplica linha
    assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { aviso_saude: true } })).status, 200);
    assert.equal(linhas(env, uid).length, antes + 3);
    // com saúde e transferência em vigor, o corpo antigo ("aceito tudo") deixa de valer: só o formato novo
    const leg = await as(env, ana.cookie, "POST", "/api/account/consent", { ...CONSENT_VERSAO });
    assert.equal(leg.status, 400); assert.equal(leg.data.code, "aceite");
    assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent", { aceite: true })).status, 400);
    assert.equal(linhas(env, uid).length, antes + 3, "o legado não gravou nada");
  } finally { desfaz(); }
});

test("revogar: linha nova 'revogado' (nada some); saúde revogada = a conta só lê, exporta e apaga, no app e no MCP; sem Face ID, com confirmação e consequência; medição opcional não bloqueia", async () => {
  const { env, contas: [ana] } = await mundo(["Ana Fictícia"]);
  env.catalogoConsent = PUBLICADO;
  await as(env, ana.cookie, "POST", "/api/account/consent", { itens: TODOS() });
  const tok = (await as(env, ana.cookie, "POST", "/api/account/tokens", { label: "Chat" })).data.token;
  const uid = await uidDe(env, ana.cookie);
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 200);
  assert.equal((await rpc(env, tok)).status, 200);
  // opcional: aceita em Conta > Privacidade, revoga sem Face ID e sem bloquear nada
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = 1 WHERE user_id = ?1").run(uid); // Face ID velho
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { medicao_detalhada: true }, controle: "privacidade" })).status, 200);
  assert.equal(linhas(env, uid).at(-1)!.controle, "privacidade");
  const med = await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { medicao_detalhada: true } });
  assert.equal(med.status, 200, med.text);
  assert.equal(med.data.itens.find((i: any) => i.item === "medicao_detalhada").estado, "revogado");
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 200, "a medição é opt-in: revogar não bloqueia");
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { medicao_detalhada: true } })).status, 400, "já revogada: não grava linha à toa");
  // obrigatório que só se revoga apagando a conta
  for (const item of ["termos", "privacidade", "aviso_saude", "maior18", "relogio", "xyz"]) assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { [item]: true } })).status, 400, item);
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { saude_dados: "true" } })).status, 400);
  // saúde: sem Face ID (a sessão está viva, o Face ID é velho) revoga do mesmo jeito; mas sem `confirmar: true` volta a consequência e nada é gravado
  const antes = linhas(env, uid).length;
  const sem = await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { saude_dados: true } });
  assert.equal(sem.status, 409); assert.equal(sem.data.code, "confirmar"); assert.deepEqual(sem.data.bloqueia, ["saude_dados"]);
  assert.equal(sem.data.consequencias.saude_dados.eliminacaoDias, 15); assert.deepEqual(sem.data.consequencias.saude_dados.apagarConta, { metodo: "DELETE", rota: "/api/account", corpo: { confirm: "APAGAR" } });
  assert.equal(linhas(env, uid).length, antes, "sem confirmar: nada gravado");
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { saude_dados: true }, confirmar: "true" })).status, 409, "confirmar tem de ser true explícito");
  const r = await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { saude_dados: true, transferencia_internacional: true }, confirmar: true });
  assert.equal(r.status, 200, r.text); assert.deepEqual(r.data.pendentes, ["saude_dados", "transferencia_internacional"]);
  assert.equal(r.data.consequencias.transferencia_internacional.efeito, "so_le_exporta_apaga");
  assert.equal(linhas(env, uid).length, antes + 2, "uma linha nova por item revogado; as de aceite continuam");
  const rev = linhas(env, uid).slice(antes);
  assert.ok(rev.every((l) => l.acao === "revogado" && l.controle === "privacidade" && l.hash === null && l.versao === PUBLICADO[l.doc as keyof Catalogo].versao));
  // app e MCP bloqueiam a escrita; ler, exportar e apagar seguem
  const b = await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14");
  assert.equal(b.status, 403); assert.equal(b.data.code, "aceite");
  const m = await rpc(env, tok); assert.equal(m.status, 403); assert.equal(m.data.error.data.code, "aceite");
  assert.equal((await as(env, ana.cookie, "GET", "/api/account")).status, 200);
  const exp = (await as(env, ana.cookie, "GET", "/api/account/export")).data.consent as any[];
  assert.deepEqual(exp.filter((c) => c.item === "saude_dados").map((c) => c.acao), ["aceito", "revogado"], "o histórico mostra o aceite e a revogação");
  // aceitar de novo desbloqueia
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { saude_dados: true, transferencia_internacional: true } })).status, 200);
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 200);
  assert.equal((await rpc(env, tok)).status, 200);
  // apagar a conta com a saúde revogada continua livre
  await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { saude_dados: true }, confirmar: true });
  assert.equal((await as(env, ana.cookie, "DELETE", "/api/account", { confirm: "APAGAR" })).status, 403, "apagar a conta, esta sim, ainda pede Face ID recente");
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = ?2 WHERE user_id = ?1").run(uid, Date.now());
  const del = await as(env, ana.cookie, "DELETE", "/api/account", { confirm: "APAGAR" });
  await executarPedidos(env); // #616 quem apaga é o executor (#618), depois da carência
  assert.equal(del.status, 200, del.text);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = ?1").get(uid).n, 0, "apagar a conta apaga todo o histórico");
});

test("revogar sem Face ID, mas não com a sessão travada (app fechado há dias): 401 faceid, nada gravado", async () => {
  const { env, contas: [ana] } = await mundo(["Ana Fictícia"]);
  env.catalogoConsent = PUBLICADO;
  await as(env, ana.cookie, "POST", "/api/account/consent", { itens: TODOS() });
  const uid = await uidDe(env, ana.cookie), antes = linhas(env, uid).length;
  env.DB.raw.prepare("UPDATE sessions SET trava = 1 WHERE user_id = ?1").run(uid);
  const t = await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { saude_dados: true }, confirmar: true });
  assert.equal(t.status, 401); assert.equal(t.data.code, "faceid");
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { medicao_detalhada: true } })).status, 401, "o aceite tem a mesma regra");
  assert.equal(linhas(env, uid).length, antes);
});

test("isolamento: a revogação, o estado e o histórico de uma conta não alteram nem mostram os da outra", async () => {
  const { env, d, contas: [ana, bia] } = await mundo(["Ana Fictícia", "Bia Fictícia"]);
  env.catalogoConsent = PUBLICADO;
  for (const c of [ana, bia]) assert.equal((await as(env, c.cookie, "POST", "/api/account/consent", { itens: TODOS() })).status, 200);
  const [ua, ub, ud] = [await uidDe(env, ana.cookie), await uidDe(env, bia.cookie), await uidDe(env, d.cookie)];
  const tokB = (await as(env, bia.cookie, "POST", "/api/account/tokens", { label: "Chat" })).data.token;
  const snapB = JSON.stringify(linhas(env, ub)), snapD = JSON.stringify(linhas(env, ud));
  const r = await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { saude_dados: true, transferencia_internacional: true }, confirmar: true });
  assert.equal(r.status, 200, r.text);
  assert.equal(JSON.stringify(linhas(env, ub)), snapB, "linhas da Bia intactas"); assert.equal(JSON.stringify(linhas(env, ud)), snapD, "linhas do dono intactas");
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 403);
  assert.equal((await as(env, bia.cookie, "GET", "/api/state?date=2026-11-14")).status, 200, "a Bia segue livre");
  assert.equal((await rpc(env, tokB)).status, 200);
  const estB = (await as(env, bia.cookie, "GET", "/api/account/consents")).data;
  assert.deepEqual(estB.pendentes, []); assert.equal(estB.itens.find((i: any) => i.item === "saude_dados").estado, "aceito");
  // o export de cada uma traz só as linhas dela
  const expA = (await as(env, ana.cookie, "GET", "/api/account/export")).data.consent as any[], expB = (await as(env, bia.cookie, "GET", "/api/account/export")).data.consent as any[];
  assert.equal(expA.length, linhas(env, ua).length); assert.equal(expB.length, linhas(env, ub).length);
  assert.ok(expB.every((c) => c.acao === "aceito"), "nada de revogação da Ana no export da Bia");
  // o corpo não escolhe a conta: um user_id no corpo é ignorado
  const ignorado = await as(env, bia.cookie, "POST", "/api/account/consent/revogar", { user_id: ua, itens: { medicao_detalhada: true } });
  assert.equal(ignorado.status, 400, "a Bia não aceitou a medição: nada a revogar, e a Ana não é alvo");
  assert.equal(JSON.stringify(linhas(env, ub)), snapB, "o user_id do corpo foi ignorado: nada mudou na Bia");
  // apagar a conta da Ana não leva as linhas da Bia
  assert.equal((await as(env, ana.cookie, "DELETE", "/api/account", { confirm: "APAGAR" })).status, 200);
  await executarPedidos(env); // #616 quem apaga é o executor (#618), depois da carência
  assert.equal(JSON.stringify(linhas(env, ub)), snapB);
  assert.equal(linhas(env, ua).length, 0);
});

test("só inserção: UPDATE em consent e em texto_legal é recusado pelo banco, DELETE em texto_legal também; o código não tem UPDATE/DELETE de consent fora do apagar conta", async () => {
  const { env, contas: [ana] } = await mundo(["Ana Fictícia"]);
  const uid = await uidDe(env, ana.cookie);
  for (const sql of ["UPDATE consent SET versao = 'x' WHERE user_id = ?1", "UPDATE consent SET acao = 'revogado' WHERE user_id = ?1", "UPDATE consent SET hash = NULL WHERE user_id = ?1"]) assert.throws(() => env.DB.raw.prepare(sql).run(uid), /só inserção/, sql);
  env.DB.raw.prepare("INSERT INTO texto_legal (doc, versao, sha256, publicado_em) VALUES ('saude', '2026-12-12', ?1, '2026-12-20')").run("a".repeat(64));
  assert.throws(() => env.DB.raw.prepare("UPDATE texto_legal SET sha256 = ?1").run("b".repeat(64)), /só inserção/);
  assert.throws(() => env.DB.raw.prepare("DELETE FROM texto_legal").run(), /só inserção/);
  assert.throws(() => env.DB.raw.prepare("INSERT INTO texto_legal (doc, versao, sha256, publicado_em) VALUES ('saude', '2026-12-12', ?1, 'x')").run("c".repeat(64)), /UNIQUE|PRIMARY/, "uma versão, um hash");
  assert.throws(() => env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, hash) VALUES (?1, 'termos', 'v', 1, 'curto')").run(uid), /CHECK/, "hash tem 64 hex");
  // varredura do código: nenhum SQL de UPDATE/DELETE em consent (o apagar conta usa USER_TABLES, genérico, em db.ts)
  const dir = new URL("../src/", import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
    const src = readFileSync(new URL(f, dir), "utf8");
    assert.doesNotMatch(src, /\bUPDATE\s+(consent|texto_legal)\b/i, `${f}: UPDATE em consent/texto_legal`);
    assert.doesNotMatch(src, /\bDELETE\s+FROM\s+(consent|texto_legal)\b/i, `${f}: DELETE em consent/texto_legal`);
  }
  assert.match(readFileSync(new URL("../src/db.ts", import.meta.url), "utf8").match(/export const USER_TABLES = \[[^\]]*\]/)![0], /"consent"/, "o apagar conta e o export incluem o histórico");
});

test("migration 0254: linhas antigas viram aceite sem hash (versão que já tinham), o histórico passa a aceitar revogação e os novos itens; FK, CHECK e CASCADE continuam", () => {
  const db = fakeD1("0254").raw;
  db.prepare("INSERT INTO user (id, email, name, role, created_at) VALUES ('u-ficticio-1', 'u1@exemplo.com', 'Ana', 'user', 1)").run();
  db.prepare("INSERT INTO user (id, email, name, role, created_at) VALUES ('u-ficticio-2', 'u2@exemplo.com', 'Bia', 'user', 1)").run();
  const antes = [["u-ficticio-1", "termos", "2026-11-14", 10, "hmac-1"], ["u-ficticio-1", "privacidade", "2026-11-14", 11, null], ["u-ficticio-1", "maior18", "2026-12-10", 12, null], ["u-ficticio-2", "termos", "2026-11-14", 13, "hmac-2"]];
  for (const l of antes) db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, ip_hash) VALUES (?, ?, ?, ?, ?)").run(...l);
  assert.throws(() => db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('u-ficticio-1', 'saude_dados', 'v', 1)").run(), /CHECK/, "antes da 0254 o item não existia");
  db.exec(readFileSync(new URL("../migrations/0254_375_aceites.sql", import.meta.url), "utf8"));
  const depois = db.prepare("SELECT user_id, doc, versao, aceito_em, ip_hash, hash, acao, controle FROM consent ORDER BY id").all() as any[];
  assert.deepEqual(depois.map((r) => [r.user_id, r.doc, r.versao, r.aceito_em, r.ip_hash]), antes, "nenhuma linha perdida ou mudada, na mesma ordem");
  assert.ok(depois.every((r) => r.hash === null && r.acao === "aceito" && r.controle === "cadastro"), "antigas: sem hash, aceito, cadastro");
  // repetir (user, item, versão) agora é permitido: revogar é linha nova
  db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, acao, controle) VALUES ('u-ficticio-1', 'termos', '2026-11-14', 20, 'revogado', 'privacidade')").run();
  for (const doc of ["aviso_saude", "saude_dados", "transferencia_internacional", "transferencia_google", "transferencia_ia", "transferencia_off", "transferencia_osm", "medicao_detalhada", "relogio", "relogio_transferencia"]) db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, hash) VALUES ('u-ficticio-1', ?, '2026-12-12', 21, ?)").run(doc, "f".repeat(64));
  for (const [sql, quer] of [["'outro', 'v', 1", /CHECK/], ["'termos', 'v', 1, NULL, NULL, 'apagado'", /CHECK/], ["'termos', 'v', 1, NULL, NULL, 'aceito', 'tela'", /CHECK/]] as const)
    assert.throws(() => db.prepare(`INSERT INTO consent (user_id, doc, versao, aceito_em${sql.includes("apagado") ? ", ip_hash, hash, acao" : sql.includes("'tela'") ? ", ip_hash, hash, acao, controle" : ""}) VALUES ('u-ficticio-1', ${sql})`).run(), quer, sql);
  assert.throws(() => db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('u-ficticio-1', 'termos', ?, 1)").run("x".repeat(21)), /CHECK/, "versao até 20");
  assert.throws(() => db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('ninguem', 'termos', 'v', 1)").run(), /FOREIGN KEY/, "FK para user");
  assert.throws(() => db.prepare("UPDATE consent SET versao = 'x'").run(), /só inserção/);
  db.prepare("DELETE FROM user WHERE id = 'u-ficticio-1'").run();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = 'u-ficticio-1'").get().n, 0, "ON DELETE CASCADE");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = 'u-ficticio-2'").get().n, 1, "a outra conta fica");
});

test("migration 0254: o id novo nasce na ordem do aceite (aceito_em, depois a ordem de gravação), não na ordem do disco", () => {
  const db = fakeD1("0254").raw;
  db.prepare("INSERT INTO user (id, email, name, role, created_at) VALUES ('u-ficticio-1', 'u1@exemplo.com', 'Ana', 'user', 1)").run();
  // gravadas fora de ordem de data (o último evento de cada item é o estado: tem de ser o mais recente)
  for (const [doc, versao, em] of [["termos", "2026-11-14", 30], ["privacidade", "2026-11-14", 10], ["maior18", "2026-12-10", 20], ["privacidade", "2026-10-01", 10]] as const)
    db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('u-ficticio-1', ?, ?, ?)").run(doc, versao, em);
  db.exec(readFileSync(new URL("../migrations/0254_375_aceites.sql", import.meta.url), "utf8"));
  const r = db.prepare("SELECT doc, versao, aceito_em FROM consent ORDER BY id").all() as any[];
  assert.deepEqual(r.map((x) => x.aceito_em), [10, 10, 20, 30], "em ordem de data; empate, na ordem de gravação (rowid)");
  assert.deepEqual(r.filter((x) => x.doc === "privacidade").map((x) => x.versao), ["2026-11-14", "2026-10-01"], "empate de data: vale a ordem de gravação");
});

test("#633 GET /api/account/consents: a frase aceita e a versão do texto, só com o hash do registro; o catálogo mudar não as muda", async () => {
  const { env, contas: [ana, bia] } = await mundo(["Ana Fictícia", "Bia Fictícia"]);
  const item = async (cookie: string, n: string) => (await as(env, cookie, "GET", "/api/account/consents")).data.itens.find((i: any) => i.item === n);
  const caixaTermos = (await item(ana.cookie, "termos")).caixa;
  assert.match(caixaTermos, /consinto com o uso dos meus dados de saúde/);
  for (const [n, frase, texto] of [["termos", caixaTermos, "2026-11-14"], ["privacidade", "Li e aceito a Política de privacidade", "2026-11-14"], ["maior18", "Tenho 18 anos ou mais", null]] as const) {
    const i = await item(ana.cookie, n);
    assert.deepEqual([i.fraseAceita, i.versaoDoTexto], [frase, texto], n);
  }
  assert.deepEqual([(await item(ana.cookie, "saude_dados")).fraseAceita, (await item(ana.cookie, "saude_dados")).versaoDoTexto], [null, CATALOGO.saude_dados.versao], "sem aceite, sem frase; a versão do texto da caixa");

  // saúde em vigor: a caixa de agora perde a frase, a que a pessoa aceitou continua a mesma
  env.catalogoConsent = { ...CATALOGO, saude_dados: { ...CATALOGO.saude_dados, vigente: true } };
  const depois = await item(ana.cookie, "termos");
  assert.equal(depois.caixa, "Li e aceito os Termos do piloto");
  assert.equal(depois.fraseAceita, caixaTermos);
  delete env.catalogoConsent;

  // registro antigo, sem hash (ou com outro): a versão continua, a frase não é inventada; o de outra conta não muda
  const uid = await uidDe(env, ana.cookie);
  env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, hash, acao, controle) VALUES (?1, 'termos', '2026-11-14', ?2, NULL, 'aceito', 'cadastro')").run(uid, Date.now());
  env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, hash, acao, controle) VALUES (?1, 'privacidade', '2026-11-14', ?2, ?3, 'aceito', 'cadastro')").run(uid, Date.now(), "0".repeat(64));
  const velho = await item(ana.cookie, "termos");
  assert.deepEqual([velho.versaoAceita, velho.fraseAceita, velho.versaoDoTexto], ["2026-11-14", null, "2026-11-14"]);
  assert.equal((await item(ana.cookie, "privacidade")).fraseAceita, null);
  assert.equal((await item(bia.cookie, "termos")).fraseAceita, caixaTermos, "a consulta é só da conta da sessão");
});

test("#633 a caixa dos Termos com número diferente do texto: o texto_legal e a versão do texto são os do TEXTO", async () => {
  const antesV = CONSENT_VERSAO.termos, selos = SELOS_CONSENT as Record<string, string>, desfaz = publicarTextos();
  (CONSENT_VERSAO as Record<string, string>).termos = "2026-12-22"; // o texto publicado
  try {
    const { env, contas: [ana] } = await mundo(["Ana Fictícia"]);
    const cat: Catalogo = { ...CATALOGO, termos: { ...CATALOGO.termos, versao: "2027-01-05" } }; // a caixa nova
    selos["termos@2027-01-05"] = createHash("sha256").update(conteudoDoItem("termos", cat)).digest("hex");
    env.catalogoConsent = cat;
    env.DB.raw.exec("DELETE FROM texto_legal");
    const r = await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { termos: true } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual((env.DB.raw.prepare("SELECT doc, versao FROM texto_legal").all() as any[]).map((t) => `${t.doc}@${t.versao}`), ["termos@2026-12-22"]);
    const i = (await as(env, ana.cookie, "GET", "/api/account/consents")).data.itens.find((x: any) => x.item === "termos");
    assert.deepEqual([i.versaoAceita, i.versaoDoTexto], ["2027-01-05", "2026-12-22"]);
  } finally { delete selos["termos@2027-01-05"]; (CONSENT_VERSAO as Record<string, string>).termos = antesV; desfaz(); }
});
