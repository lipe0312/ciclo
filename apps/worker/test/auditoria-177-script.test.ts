// #177 Testes das TRAVAS do script scripts/auditoria-177.mjs (não do ataque em si, que roda contra um servidor de pé).
// Prova: só localhost ou o staging EXATO do wrangler.jsonc com as duas opções; ambiente errado recusado; segredo não vaza na saída nem
// vai a outro domínio; "não executado" termina com erro; volume fixo; e a matriz de IDOR cobre toda rota com id.
import { test } from "node:test";
import assert from "node:assert/strict";
// scripts JS (sem tipos)
import { BRUTE, OAUTH_MASSA, Relator, Ritmo, conferirAmbiente, conferirConvites, exigidas, lerArgs, lerSegredos, novoCofre, previewValida, quemRespondeu, urlStaging } from "../../../scripts/auditoria-177/travas.mjs";
import { SEM_ID_DE_OUTRA_CONTA, rotasComIdDeB } from "../../../scripts/auditoria-177/rotas.mjs";
import { conferirAccess, conferirIdor, codigoRecusado } from "../../../scripts/auditoria-177/itens.mjs";
import { limparContas, novaTrava } from "../../../scripts/auditoria-177/contas.mjs";
import { cabecalhosDoPedido, portaDoChrome } from "../../../scripts/cenarios/cdp.mjs";
import { routeSignatures } from "../src/api.ts";
import { call } from "./fakes.ts";
import { convite, dono, envConta, ip } from "./conta-helpers.ts";

const STAGING = "https://ciclo-staging.ciclo-worker.workers.dev";
const OK = ["--staging", "--eu-confirmo"];

test("alvo: localhost e 127.0.0.1 em http são aceitos (ambiente esperado local)", () => {
  for (const u of ["http://localhost:8854", "http://127.0.0.1:8791/"]) {
    const o = lerArgs([u]);
    assert.equal(o.ambienteEsperado, null); assert.equal(o.staging, false);
  }
});

test("alvo: produção é SEMPRE recusada, sem opção que contorne", () => {
  for (const u of ["https://ciclo.ciclo-worker.workers.dev", "http://ciclo.ciclo-worker.workers.dev", "https://ciclo.exemplo.com", "https://app.ciclo.com", "https://localhost", "http://localhost.exemplo.com"])
    for (const extra of [[], OK]) assert.throws(() => lerArgs([u, ...extra]), /recusado/i, u);
});

test("alvo: do staging só vale o endereço exato do wrangler.jsonc; outra conta, prévia, http e porta são recusados", () => {
  assert.equal(urlStaging(), STAGING);
  for (const u of ["https://ciclo-staging.outra-conta.workers.dev", "https://abcd1234-ciclo-staging.ciclo-worker.workers.dev", "http://ciclo-staging.ciclo-worker.workers.dev", `${STAGING}:8443`, `${STAGING}.exemplo.com`])
    assert.throws(() => lerArgs([u, ...OK]), /recusado/i, u);
});

test("alvo: staging exige --staging E --eu-confirmo", () => {
  for (const a of [[], ["--staging"], ["--eu-confirmo"]]) assert.throws(() => lerArgs([STAGING, ...a]), /staging exige/i);
  assert.equal(lerArgs([STAGING, ...OK]).ambienteEsperado, "staging");
});

test("argumentos: segredo não entra por argumento; o ensaio não aceita URL; --janela e --json valem", () => {
  for (const a of ["--convite", "--convite=ABCD", "--client-secret", "--email"]) assert.throws(() => lerArgs(["http://localhost:8854", a, "x"]), /opção desconhecida/);
  assert.throws(() => lerArgs([]), /uso:/); assert.throws(() => lerArgs(["não-é-url"]), /inválida/);
  const e = lerArgs(["--ensaio", "--porta", "8854"]);
  assert.equal(e.url, "http://localhost:8854"); assert.equal(e.ensaio, true); assert.equal(e.staging, false);
  assert.throws(() => lerArgs(["--ensaio", STAGING, ...OK]), /ensaio/);
  assert.throws(() => lerArgs(["--ensaio", ...OK]), /ensaio/);
});

test("ambiente: /api/health tem de bater com o esperado", () => {
  assert.equal(conferirAmbiente({ ok: true, ambiente: null }, null), null);
  assert.equal(conferirAmbiente({ ok: true, ambiente: "staging" }, "staging"), null);
  assert.match(conferirAmbiente({ ok: true, ambiente: null }, "staging")!, /não é o esperado/);
  assert.match(conferirAmbiente({ ok: true, ambiente: "staging" }, null)!, /não é o esperado/);
  for (const h of [{ ok: false }, null]) assert.match(conferirAmbiente(h, null)!, /ok:true/);
});

/** Fictício e montado por partes, para o gitleaks não o tomar por uma chave. */
const ACCESS_FALSO = ["segredo", "ficticio", "do", "access"].join("-");
const ENV = () => ({ AUD177_CONVITE_1: `${STAGING}/#convite/ABCD-EFGH-JKMN-PQRS`, AUD177_CONVITE_2: "2345-6789-ABCD-EFGH", AUD177_EMAIL_1: "a@exemplo.com", AUD177_EMAIL_2: "b@exemplo.com",
  CF_ACCESS_CLIENT_ID: "id-ficticio.access", CF_ACCESS_CLIENT_SECRET: ACCESS_FALSO }) as Record<string, string | undefined>;

test("segredos: só do ambiente, saem do process.env ao serem lidos, e falta ou formato errado para tudo sem repetir o valor", () => {
  const env = ENV(), s = lerSegredos(env, { staging: true, url: STAGING });
  assert.deepEqual(s.contas.map((c: any) => c.link), [`${STAGING}/#convite/ABCD-EFGH-JKMN-PQRS`, `${STAGING}/#convite/2345-6789-ABCD-EFGH`]);
  assert.deepEqual(s.access, { "CF-Access-Client-Id": "id-ficticio.access", "CF-Access-Client-Secret": ACCESS_FALSO });
  assert.deepEqual(Object.keys(env), [], "nada fica no ambiente que os processos filhos herdam");
  for (const falta of Object.keys(ENV())) assert.throws(() => lerSegredos({ ...ENV(), [falta]: undefined }, { staging: true, url: STAGING }), new RegExp(falta), falta);
  const ruim = { ...ENV(), AUD177_CONVITE_2: "convite-errado-SECRETO" };
  assert.throws(() => lerSegredos(ruim, { staging: true, url: STAGING }), (e: Error) => /AUD177_CONVITE_2/.test(e.message) && !e.message.includes("SECRETO"));
  assert.throws(() => lerSegredos({ ...ENV(), AUD177_CONVITE_1: "https://outro.exemplo.com/#convite/ABCD-EFGH-JKMN-PQRS" }, { staging: true, url: STAGING }), /AUD177_CONVITE_1/, "link de outro endereço");
  assert.throws(() => lerSegredos({ ...ENV(), AUD177_CONVITE_2: ENV().AUD177_CONVITE_1 }, { staging: true, url: STAGING }), /iguais/);
});

test("segredos: fora do staging o service token é ignorado (nunca vai a localhost)", () => {
  const s = lerSegredos({ ...ENV(), AUD177_CONVITE_1: "ABCD-EFGH-JKMN-PQRS" }, { staging: false, url: "http://localhost:8854" });
  assert.deepEqual(s.access, {});
});

test("Access no navegador: os cabeçalhos vão só para a origem do alvo; os do pedido ficam", () => {
  const so = { origem: STAGING, cabecalhos: { "CF-Access-Client-Id": "id", "CF-Access-Client-Secret": "seg" } };
  const nomes = (u: string) => cabecalhosDoPedido(u, { Accept: "*/*" }, so).map((h: any) => h.name);
  assert.deepEqual(nomes(`${STAGING}/api/health`), ["Accept", "CF-Access-Client-Id", "CF-Access-Client-Secret"]);
  for (const u of ["https://challenges.cloudflare.com/turnstile/v0/api.js", "https://ciclo.ciclo-worker.workers.dev/", `${STAGING}.exemplo.com/`, "http://ciclo-staging.ciclo-worker.workers.dev/", "https://accounts.google.com/", `https://exemplo.com/?u=${STAGING}/`, "data:text/plain,x"])
    assert.deepEqual(nomes(u), ["Accept"], u);
});

test("prévia: só a de versão do próprio staging; nunca a produção", () => {
  assert.equal(previewValida("https://abcd1234-ciclo-staging.ciclo-worker.workers.dev/x"), "https://abcd1234-ciclo-staging.ciclo-worker.workers.dev");
  for (const u of [STAGING, "https://ciclo.ciclo-worker.workers.dev", "https://abcd1234-ciclo.ciclo-worker.workers.dev", "https://abcd1234-ciclo-staging.outra.workers.dev", "x"]) assert.equal(previewValida(u), null, u);
});

test("cofre: cookie, Bearer, código OAuth, convite (com e sem hífen), recuperação, e-mail e service token nunca saem crus", () => {
  const cofre = novoCofre(), hex = "ab".repeat(32);
  const crus = [hex, `ciclo_0123456789abcdef_${hex}`, `ciclor_0123456789abcdef_${hex}`, "ABCD-EFGH-JKMN-PQRS", "ABCD-EFGH-JK", "ana.ficticia@exemplo.com", `prv_${"c".repeat(32)}`];
  const s = cofre.redigir(`cookie=__Host-ciclo=${hex}; Authorization: Bearer ${crus[1]}; ${crus.join(" ")} ${STAGING}/#convite/ABCDEFGHJKMNPQRS`);
  for (const c of [...crus, "ABCDEFGHJKMNPQRS"]) assert.ok(!s.includes(c), `vazou ${c.slice(0, 8)}`);
  cofre.guardar("id-ficticio.access"); cofre.guardar("segredo com espaço/+=");
  const t = cofre.redigir(`x id-ficticio.access y ${encodeURIComponent("segredo com espaço/+=")} z segredo com espaço/+=`);
  assert.ok(!/ficticio|segredo/.test(t), t);
  assert.equal(cofre.redigir("item 2: PKCE → 400 invalid_grant"), "item 2: PKCE → 400 invalid_grant", "o texto comum não muda");
});

const novoItem = (exige: string[]) => { const r = new Relator((x: string) => x.replace("SECRETO", "•••")); return { r, it: r.item(1, "Item", exige) }; };

test("resultado: só é PROVADO com TODAS as checagens declaradas feitas; faltou uma = INCOMPLETO, com o nome dela e saída 3", () => {
  let { r, it } = novoItem(["a", "b"]);
  assert.equal(r.codigo(), 3); assert.equal(r.statusDoItem(1), "NÃO EXECUTADO");
  it.provado("a", "fiz a"); assert.equal(r.statusDoItem(1), "INCOMPLETO"); assert.equal(r.codigo(), 3);
  assert.match(r.texto(), /faltou: b/); assert.match(r.tabela(), /faltou: b/);
  it.nota("lido"); assert.equal(r.codigo(), 3, "nota não completa");
  it.provado("b", "fiz b"); assert.equal(r.statusDoItem(1), "PROVADO"); assert.equal(r.codigo(), 0);
  it.naoExec("caiu"); assert.equal(r.statusDoItem(1), "INCOMPLETO"); assert.equal(r.codigo(), 3);
  it.falhou("b", "vazou"); assert.equal(r.statusDoItem(1), "FALHOU"); assert.equal(r.codigo(), 1);
  assert.throws(() => it.provado("c", "x"), /não declarada/); assert.throws(() => r.item(2, "sem lista", []), /checagens/);
});

test("resultado: só no staging e ressalva aparecem no título do item; o que sobrou muda a saída", () => {
  let { r, it } = novoItem(["a", "b"]);
  it.provado("a", "x"); it.soStaging("b", "Access"); assert.equal(r.statusDoItem(1), "PROVADO (falta o que só existe no staging)"); assert.equal(r.codigo(), 0);
  ({ r, it } = novoItem(["a"])); it.soStaging("a", "x"); assert.equal(r.statusDoItem(1), "SÓ NO STAGING");
  ({ r, it } = novoItem(["a", "b"])); it.provado("a", "x"); it.ressalva("b", "conhecido, sem prévia (#784)");
  assert.equal(r.statusDoItem(1), "PROVADO, com ressalva"); assert.equal(r.codigo(), 0);
  assert.equal(r.codigo({ sobrou: true }), 4); it.falhou("b", "y"); assert.equal(r.codigo({ sobrou: true }), 1);
});

test("tentar: exceção no meio deixa o item incompleto com o motivo, nunca provado", async () => {
  const { r, it } = novoItem(["a", "b"]);
  await it.tentar("passkey", async () => { it.provado("a", "x"); throw new Error("não criou SECRETO"); });
  assert.equal(r.statusDoItem(1), "INCOMPLETO"); assert.equal(r.codigo(), 3);
  assert.ok(r.tabela().includes("passkey: não criou •••") && !r.tabela().includes("SECRETO"));
});

test("checagens: os 9 itens declaram as suas; o espelho do ensaio exige também a parte do staging", () => {
  for (const modo of [{ ensaio: true, staging: false }, { ensaio: false, staging: false }, { ensaio: false, staging: true, previa: true }]) {
    const l = exigidas(modo); assert.equal(l.length, 9);
    for (const x of l) { assert.ok(x.length); assert.equal(new Set(x).size, x.length); }
  }
  assert.deepEqual(exigidas({ ensaio: true, staging: false })[4], ["fora", "sem-sessao", "sem-autorizacao"]);
  assert.deepEqual(exigidas({ ensaio: false, staging: true })[4], ["sem-sessao", "sem-autorizacao"]);
});

const resp = (status: number, headers: Record<string, string> = {}, corpo = "") => new Response(status === 302 ? null : corpo, { status, headers });
const DO_ACCESS = () => resp(302, { location: "https://time.cloudflareaccess.com/cdn-cgi/access/login/x" });
const DO_APP = () => resp(401, { "WWW-Authenticate": 'Bearer resource_metadata="https://x/.well-known/oauth-protected-resource", scope="ciclo"' }, "{}");

test("Access: reconhecido só pelo que só ele tem; o 401 do app, um 403 qualquer e um 404 não contam", () => {
  assert.equal(quemRespondeu(DO_ACCESS()), "access");
  assert.equal(quemRespondeu(resp(401, { "WWW-Authenticate": 'Cloudflare-Access resource_metadata="x"' })), "access");
  assert.equal(quemRespondeu(DO_APP()), "app"); assert.equal(quemRespondeu(resp(200)), "app");
  assert.equal(quemRespondeu(resp(404)), "inexistente");
  for (const r of [resp(401), resp(403), resp(302, { location: "https://cloudflareaccess.com.exemplo.com/x" }), resp(302, { location: "/entrar" }), resp(500)]) assert.equal(quemRespondeu(r), "desconhecido");
});

const comAccess = async (raiz: () => Response, mcp: () => Response, previa?: () => Response) => {
  const rel = new Relator((x: string) => x), it = rel.item(7, "x", ["access-raiz", "access-health", "access-mcp", ...(previa ? ["previa"] : [])]);
  await conferirAccess(it, { url: STAGING, preview: previa ? "https://p" : undefined, buscar: async (u: string) => (u.startsWith("https://p") ? previa!() : u.endsWith("/mcp") ? mcp() : raiz()) });
  return { rel, s: rel.statusDoItem(7), t: rel.texto() };
};
test("Access: diz por rota quem recusou; /mcp é do app (ADR-0013); app no lugar do Access falha; prévia 404 é 'não verificada'", async () => {
  const bom = await comAccess(DO_ACCESS, DO_APP);
  assert.equal(bom.s, "PROVADO"); assert.match(bom.t, /\/mcp.*quem recusou foi o app/); assert.match(bom.t, /\/api\/health.*quem recusou foi o Access/);
  assert.equal((await comAccess(DO_APP, DO_APP)).s, "FALHOU", "o 401 do app não é barreira do Access");
  assert.equal((await comAccess(() => resp(200), DO_APP)).s, "FALHOU"); assert.equal((await comAccess(DO_ACCESS, () => resp(200))).s, "FALHOU");
  assert.equal((await comAccess(() => resp(403), DO_APP)).s, "INCOMPLETO", "403 sem dono conhecido");
  assert.equal((await comAccess(DO_ACCESS, DO_ACCESS)).s, "PROVADO, com ressalva", "o conector do claude.ai não passaria");
  const nada = await comAccess(DO_ACCESS, DO_APP, () => resp(404)); assert.equal(nada.s, "INCOMPLETO"); assert.match(nada.t, /não verificad/);
  assert.equal((await comAccess(DO_ACCESS, DO_APP, DO_ACCESS)).s, "PROVADO"); assert.equal((await comAccess(DO_ACCESS, DO_APP, DO_APP)).s, "FALHOU");
});

test("volume: baixo e fixo, abaixo do bloqueio de 15 min e só um a mais que o limite por IP do registro OAuth", () => {
  assert.deepEqual(BRUTE, { recuperacao: 3, convite: 2 }); assert.equal(OAUTH_MASSA, 31);
});

test("ritmo: não passa de 5 tentativas por minuto nem de 29 pedidos de /auth por janela de 10 min", async () => {
  let agora = 600_000; const esperas: number[] = [];
  const r = new Ritmo({ agora: () => agora, dormir: async (ms: number) => { esperas.push(ms); agora += ms; } });
  await r.reservar({ tentativas: 3, pedidos: 3 }); await r.reservar({ tentativas: 2, pedidos: 2 }); assert.deepEqual(esperas, []);
  await r.reservar({ tentativas: 1, pedidos: 1 }); assert.equal(esperas.length, 1); assert.ok(agora >= 660_000);
  await r.reservar({ tentativas: 0, pedidos: 23 }); assert.equal(esperas.length, 1);
  await r.reservar({ tentativas: 0, pedidos: 1 }); assert.ok(agora >= 1_200_000, "esperou a janela seguinte de 10 min");
});

test("IDOR: a matriz do script cobre toda rota com parâmetro (rota nova sem caso quebra aqui)", () => {
  const ids = new Proxy({}, { get: (_t, k) => `id-${String(k)}` });
  const cobertas = new Set(rotasComIdDeB(ids, "2026-12-01").map((c: any) => c.rota));
  const comParametro = routeSignatures().filter((r) => r.includes("/:"));
  const semCaso = comParametro.filter((r) => !cobertas.has(r) && !(r in SEM_ID_DE_OUTRA_CONTA));
  assert.deepEqual(semCaso, []);
  const todas = new Set(routeSignatures());
  assert.deepEqual([...cobertas, ...Object.keys(SEM_ID_DE_OUTRA_CONTA)].filter((r) => !todas.has(r as string)), [], "rota que não existe mais");
});

// ---- IDOR: a prova é o estado da B, com dado real e o motivo da recusa ----
const caso = (o: object) => ({ rota: "DELETE /api/x/:id", caminho: "/api/x/1", corpo: undefined, esp: undefined, motivo: undefined, dado: ["x", "id1"], controle: false, ...o });
/** B de mentira: `x` é a tabela dela; `ataque` e `dona` são o que cada pedido faz. */
async function idor(c: any, { x = ["id1"], ataque = () => ({ status: 200 }), dona = () => ({ status: 200 }) }: any = {}) {
  const b = { x: [...x] }, dar = (r: any) => ({ text: "", data: null, ...r });
  const rel = new Relator((s: string) => s), it = rel.item(4, "IDOR", ["rotas", "estado", "dado-real", "controle", "nao-provadas"]);
  await conferirIdor(it, { casos: [c], segredos: ["SEGREDO_B"], retrato: async () => structuredClone(b), deA: async () => dar(ataque(b)), deB: async () => dar(dona(b)) });
  return { s: rel.statusDoItem(4), t: rel.texto() };
}
test("IDOR: escrita que muda a B falha mesmo com 200; sem dado real em B a rota não conta como provada", async () => {
  const apaga = (b: any) => { b.x.length = 0; return { status: 200 }; };
  assert.equal((await idor(caso({ controle: true }), { dona: apaga })).s, "PROVADO");
  const furo = await idor(caso({ controle: true }), { ataque: apaga }); assert.equal(furo.s, "FALHOU"); assert.match(furo.t, /DELETE \/api\/x\/:id mudou x/);
  const vazio = await idor(caso({ controle: true }), { x: [], ataque: apaga }); assert.equal(vazio.s, "INCOMPLETO"); assert.match(vazio.t, /DELETE \/api\/x\/:id/);
  assert.equal((await idor(caso({ controle: true }))).s, "INCOMPLETO", "nem a dona muda nada com esse pedido: não prova");
  assert.equal((await idor(caso({ dado: null }))).s, "PROVADO, com ressalva", "id inventado é listado");
});
test("IDOR: o 403 precisa do motivo certo, e resposta com dado da B falha", async () => {
  const c = caso({ esp: 403, motivo: "so_admin" });
  assert.equal((await idor(c, { ataque: () => ({ status: 403, data: { code: "so_admin" } }) })).s, "PROVADO");
  for (const data of [{ code: "espelho_so_dono" }, { error: "só a conta de administração" }, null]) assert.equal((await idor(c, { ataque: () => ({ status: 403, data }) })).s, "FALHOU");
  assert.equal((await idor(caso({ esp: 404 }), { ataque: () => ({ status: 404, text: "SEGREDO_B" }) })).s, "FALHOU");
  assert.equal((await idor(caso({ esp: 404 }), { ataque: () => ({ status: 404, data: { error: "rota não encontrada" } }) })).s, "FALHOU");
});

test("IDOR: leitura que responde 200 só prova se a B vê ali o dado que A não vê", async () => {
  const c = caso({ rota: "GET /api/x/:id/history", ve: "77.5" }), ve = () => ({ status: 200, text: "kg 77.5" }), nada = () => ({ status: 200, text: "[]" });
  assert.equal((await idor(c, { ataque: nada, dona: ve })).s, "PROVADO");
  assert.equal((await idor(c, { ataque: ve, dona: ve })).s, "FALHOU");
  assert.equal((await idor(c, { ataque: nada, dona: nada })).s, "INCOMPLETO");
  const ids = new Proxy({}, { get: (_t, k) => `id-${String(k)}` });
  for (const x of rotasComIdDeB(ids, "2026-12-01") as any[]) if (x.dado && !x.esp) assert.ok(x.rota.startsWith("GET ") ? x.ve : x.controle, `${x.rota}: 2xx sem prova`);
});

test("IDOR: furo já visto não some se a rede cair nos casos seguintes", async () => {
  const b = { x: ["id1"] }, rel = new Relator((s: string) => s), it = rel.item(4, "IDOR", ["rotas", "estado", "dado-real", "controle", "nao-provadas"]); let n = 0;
  const deA = async () => { if (n++) throw new Error("fetch failed"); b.x = []; return { status: 200, text: "", data: null }; };
  await it.tentar("IDOR", () => conferirIdor(it, { casos: [caso({}), caso({ dado: null })], segredos: [], retrato: async () => structuredClone(b), deA, deB: deA } as any));
  assert.equal(rel.statusDoItem(4), "FALHOU"); assert.match(rel.texto(), /mudou x/); assert.match(rel.texto(), /fetch failed/);
});

test("força bruta: 403 da verificação contra robôs não é 'código recusado'", () => {
  assert.equal(codigoRecusado({ status: 401, data: {} }), "sim"); assert.equal(codigoRecusado({ status: 403, data: { code: "turnstile" } }), "nao-testado");
  assert.equal(codigoRecusado({ status: 200, data: {} }), "nao"); assert.equal(codigoRecusado({ status: 403, data: {} }), "nao");
});

// ---- o que ficou criado ----
const contaFalsa = (o: any = {}) => {
  const chaves = [{ id: "t1", revokedAt: null as number | null }], fora = { apagada: false };
  return { nome: "Ana", cookie: o.cookie ?? null, faceIdEm: Date.now(), trocarSessao(c: string) { this.cookie = c; }, faceId: async () => {}, cookieDoChrome: async () => o.cookieDepois?.(),
    api: async (m: string, p: string) => {
      if (p === "/api/account/tokens") return { status: 200, data: { tokens: chaves } };
      if (p.startsWith("/api/account/tokens/")) { if (!o.revogarFalha) chaves[0].revokedAt = 1; return { status: o.revogarFalha ? 500 : 200, data: {} }; }
      if (m === "DELETE" && p === "/api/account") { if (!o.apagar || o.apagar === 200) fora.apagada = true; return { status: o.apagar ?? 200, data: { error: "x" } }; }
      return { status: fora.apagada ? 401 : 200, data: { account: { id: "u1" } } };
    } } as any;
};
const limpar = (estado: string, conta: any) => limparContas([{ nome: "Ana", estado, enviadoEm: Date.now(), conta }], { esperaCookie: 30, dormir: async () => {} });

test("limpeza: conta que pode existir nunca some do relato; com o cookie no navegador, é apagada", async () => {
  const sem = await limpar("pode existir", contaFalsa()); assert.equal(sem.sobrou, true); assert.match(sem.linhas.join(), /Ana: PODE EXISTIR/);
  let n = 0; const tarde = await limpar("pode existir", contaFalsa({ cookieDepois: () => (n++ > 1 ? { value: "c" } : undefined) }));
  assert.equal(tarde.sobrou, false); assert.match(tarde.linhas.join(), /exclusão confirmada/);
  const nunca = await limpar("não criada", contaFalsa()); assert.equal(nunca.sobrou, false); assert.match(nunca.linhas.join(), /não chegou a ser enviado/);
});
test("limpeza: o preparo (ligar o executor no ensaio) só roda depois de o cadastro no ar terminar, uma vez, e antes de apagar", async () => {
  const ordem: string[] = [], c = contaFalsa({ cookieDepois: () => { ordem.push("cookie"); return { value: "c" }; } }), api = c.api;
  c.api = async (m: string, p: string) => { if (m === "DELETE" && p === "/api/account") ordem.push("apagar"); return api(m, p); };
  await limparContas([{ nome: "Ana", estado: "pode existir", enviadoEm: Date.now(), conta: c }], { esperaCookie: 30, dormir: async () => {}, antesDeApagar: async () => { ordem.push("preparo"); } });
  assert.deepEqual(ordem, ["cookie", "preparo", "apagar"]);
});
test("limpeza: 'chaves revogadas' só com a lista conferida; exclusão recusada é sobra", async () => {
  const ok = await limpar("criada", contaFalsa({ cookie: "c" })); assert.equal(ok.sobrou, false); assert.equal(ok.semConexaoViva, true);
  const fica = await limpar("criada", contaFalsa({ cookie: "c", apagar: 503 })); assert.equal(fica.sobrou, true); assert.match(fica.linhas.join(), /SOBROU.*chaves do MCP foram revogadas/s);
  const viva = await limpar("criada", contaFalsa({ cookie: "c", apagar: 503, revogarFalha: true }));
  assert.equal(viva.semConexaoViva, false); assert.ok(!/foram revogadas/.test(viva.linhas.join())); assert.match(viva.linhas.join(), /1 chave.*continua/);
});
test("trava de parada: depois de fechada nenhum pedido novo sai, e ela espera o que já estava no ar", async () => {
  const t = novaTrava(); let feitos = 0, solta = () => {};
  const f = t.fn(async () => { feitos++; await new Promise<void>((r) => { solta = r; }); return "ok"; });
  const p = f(); t.fechar(); void f(); let quieta = false; const q = t.quieta(1000).then(() => { quieta = true; });
  await new Promise((r) => setTimeout(r, 20)); assert.equal(quieta, false); solta(); assert.equal(await p, "ok"); await q; assert.equal(feitos, 1);
});
test("Chrome: a porta vem do arquivo que o próprio Chrome escreve no perfil novo", () => {
  assert.deepEqual(portaDoChrome("51234\n/devtools/browser/abc-1\n"), { porta: 51234, caminho: "/devtools/browser/abc-1" });
  for (const x of ["", "51234", "0\n/devtools/browser/x", "x\n/y"]) assert.equal(portaDoChrome(x), null);
});

// ---- tipo do convite: administração tomaria o papel de dona, reset tomaria a conta de outra pessoa ----
const codigos = (...cs: string[]) => cs.map((codigo) => ({ codigo }));
test("convites: contra o Worker de verdade, só dois convites comuns passam; administração e reset param, em qualquer posição, sem gastar nenhum", async () => {
  const env = envConta(), d = await dono(env), como = (p: string, body: object) => call(env, "POST", p, { user: d.cookie, body });
  const req = (m: string, p: string, o: any) => call(env, m, p, { body: o.body, headers: ip() });
  const c1 = (await convite(env, d.cookie, { email: "c1@exemplo.com" })).data.codigo, c2 = (await convite(env, d.cookie, { email: "c2@exemplo.com" })).data.codigo;
  const adm = (await como("/api/account/invites/admin", { email: "adm@exemplo.com", nome: "Admin" })).data.codigo;
  assert.ok(c1 && c2 && adm);
  const antes = JSON.stringify([env.DB.raw.prepare("SELECT * FROM invites ORDER BY id").all(), env.DB.raw.prepare("SELECT id, role FROM user").all()]);
  assert.equal(await conferirConvites(req, codigos(c1, c2)), null);
  for (const [par, n] of [[[adm, c2], 1], [[c1, adm], 2]] as const) {
    const m = await conferirConvites(req, codigos(...par)); assert.match(m!, new RegExp(`AUD177_CONVITE_${n}: .*administração`)); assert.ok(!par.some((c) => m!.includes(c)), "sem o código na mensagem");
  }
  assert.equal(JSON.stringify([env.DB.raw.prepare("SELECT * FROM invites ORDER BY id").all(), env.DB.raw.prepare("SELECT id, role FROM user").all()]), antes, "nenhum convite gasto, a dona continua dona");
  env.DB.raw.prepare("UPDATE invites SET user_id = (SELECT id FROM user LIMIT 1) WHERE email = 'c2@exemplo.com'").run();
  assert.match((await conferirConvites(req, codigos(c1, c2)))!, /AUD177_CONVITE_2: .*reset/);
  assert.match((await conferirConvites(req, codigos(c1, "ZZZZ-ZZZZ-ZZZZ-ZZZZ")))!, /AUD177_CONVITE_2: .*410/);
});
test("convites: na dúvida para: resposta que não diz admin:false e reset:false, página do Access, limite e queda da rede", async () => {
  const bom = { status: 200, data: { admin: false, reset: false, emailMascarado: "a•••@exemplo.com" } };
  const par = (segundo: any) => { let n = 0; return conferirConvites(async () => { const r = n++ ? segundo : bom; if (r instanceof Error) throw r; return r; }, codigos("a", "b")); };
  assert.equal(await par(bom), null);
  for (const data of [null, {}, { reset: false }, { admin: false }, { admin: "false", reset: false }, { admin: 0, reset: 0 }]) assert.match((await par({ status: 200, data }))!, /AUD177_CONVITE_2: .*não deu para confirmar/, JSON.stringify(data));
  for (const r of [{ status: 302, data: null }, { status: 429, data: { code: "limite" } }, { status: 403, data: { code: "turnstile" } }, new Error("fetch failed")]) assert.match((await par(r))!, /não deu para confirmar/);
});
