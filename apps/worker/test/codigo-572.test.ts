// #572 Código de barras no Worker: só o código sai para o Open Food Facts (mockado), com a autorização do item; timeout/erro
// não vira cache; achado fica 30 dias no cache global e não achado 1 dia; código inválido nem sai; o MCP busca por `codigo`.
// Produtos, contas e códigos fictícios.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { COTA_CODIGO_DIA, MAX_BYTES_OFF, MSG_NAO_ACHEI, SELO_CONFERIDO } from "@ciclo/core/comida-codigo";
import { autorizarEnvios, call, makeEnv, mcp } from "./fakes.ts";
import { buscarAlimento } from "../src/porcao-ia.ts";
import { buscarPorCodigo } from "../src/alimento-codigo.ts";
import { purgeAuth } from "../src/auth-conta.ts";
import { contarJanela } from "../src/limites.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const PRODUTO = {
  code: "7894900027013", status: 1,
  product: { product_name: "Refrigerante Fictício", brands: "Marca Fictícia", quantity: "350 ml", product_quantity: 350, product_quantity_unit: "ml",
    nutriments: { "energy-kcal_100g": 42, proteins_100g: 0 }, states_tags: ["en:nutrition-facts-completed"] },
};
function off(resposta: (codigo: string) => Response) {
  const saiu: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = new URL(String(url)); saiu.push(u.href);
    const m = /^\/api\/v2\/product\/(\d+)\.json$/.exec(u.pathname);
    return m && u.hostname === "world.openfoodfacts.org" ? resposta(m[1]) : new Response("{}", { status: 500 });
  }) as typeof fetch;
  return saiu;
}
/** id da conta de dev (nasce na 1ª chamada). */
const uid = async (env: any, user: string) => { await call(env, "GET", "/api/profile", { user }); return env.DB.raw.prepare("SELECT id FROM user WHERE email LIKE ?1").get(`${user}%`).id as string; };
const j = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

test("achado: só o código vai na URL, cartão com porções e selo; a 2ª busca vem do cache sem sair", async () => {
  const env = autorizarEnvios(makeEnv());
  const saiu = off((c) => (c === "7894900027013" ? j(PRODUTO) : j({ status: 0 }, 404)));
  const r = await call(env, "GET", "/api/food-codigo/7894900027013", { user: "ana" });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.achado, true);
  assert.equal(r.data.produto.selo, SELO_CONFERIDO);
  assert.deepEqual(r.data.produto.porcoes.map((p: any) => [p.id, p.g, p.kcal]), [["unidade", 350, 147], ["100", 100, 42]]);
  assert.equal(saiu.length, 1);
  const u = new URL(saiu[0]);
  assert.equal(u.pathname, "/api/v2/product/7894900027013.json");
  assert.ok(!/ana/.test(saiu[0]), "nada da conta na URL");
  assert.equal((await call(env, "GET", "/api/food-codigo/7894900027013", { user: "bia" })).data.achado, true);
  assert.equal(saiu.length, 1, "cache global: outra conta não faz nova chamada");
});

test("não achado: 200 com a mensagem e o caminho; cache de 1 dia (no dia seguinte busca de novo)", async () => {
  const env = autorizarEnvios(makeEnv());
  const saiu = off(() => j({ status: 0, status_verbose: "product not found" }, 404));
  const r = await call(env, "GET", "/api/food-codigo/96385074", { user: "ana" });
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.achado, r.data.motivo, r.data.mensagem], [false, "nao_achado", MSG_NAO_ACHEI]);
  const agora = Date.now();
  await call(env, "GET", "/api/food-codigo/96385074", { user: "ana" });
  assert.equal(saiu.length, 1);
  await call(env, "GET", "/api/food-codigo/96385074", { user: "ana" }); // ainda no mesmo dia
  assert.equal((await buscarPorCodigo(env, await uid(env, "ana"), "96385074", agora + 2 * 86_400_000)).achado, false);
  assert.equal(saiu.length, 2, "não achado vence em 1 dia");
});

test("código inválido: 400 sem sair; erro, redirecionamento ou tempo esgotado: indisponível e sem cache", async () => {
  const env = autorizarEnvios(makeEnv());
  let resp = () => new Response("", { status: 302, headers: { Location: "https://exemplo.com" } });
  const saiu = off(() => resp());
  for (const ruim of ["7894900027014", "123", "abcdefghijklm"]) assert.equal((await call(env, "GET", `/api/food-codigo/${ruim}`, { user: "ana" })).status, 400, ruim);
  assert.equal(saiu.length, 0);
  const r = await call(env, "GET", "/api/food-codigo/7894900027013", { user: "ana" });
  assert.deepEqual([r.status, r.data.achado, r.data.motivo], [200, false, "indisponivel"]);
  resp = () => { throw new DOMException("tempo", "TimeoutError"); };
  assert.equal((await call(env, "GET", "/api/food-codigo/7894900027013", { user: "ana" })).data.motivo, "indisponivel");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM alimento_externo").get().n, 0, "falha não vira cache");
});

test("sem a autorização do Open Food Facts: 403 que a tela entende e nada sai", async () => {
  const env = makeEnv(); // catálogo real: item em rascunho
  const saiu = off(() => j(PRODUTO));
  const r = await call(env, "GET", "/api/food-codigo/7894900027013", { user: "ana" });
  assert.equal(r.status, 403);
  assert.ok(["recurso_desligado", "sem_autorizacao"].includes(r.data.code), r.text);
  assert.equal(saiu.length, 0);
});

test("buscar_alimento aceita codigo (e um código sozinho no trecho): vira candidato por 100 g", async () => {
  const env = autorizarEnvios(makeEnv());
  off((c) => (c === "7894900027013" ? j(PRODUTO) : j({ status: 0 }, 404)));
  const ana = await uid(env, "ana");
  assert.deepEqual(await buscarAlimento(env, ana, { codigo: "7894900027013" }), [{ id: "off:7894900027013", nome: "Refrigerante Fictício", kcal: 42, prot: 0, gTipico: 350, gMax: 1000 }]);
  assert.equal((await buscarAlimento(env, ana, "7894900027013")).length, 1);
  assert.deepEqual(await buscarAlimento(env, ana, { codigo: "96385074" }), []);
});

test("MCP ciclo_alimento_buscar: por codigo devolve produto e próximo passo; não achado devolve o caminho; só um dos dois campos", async () => {
  const env = autorizarEnvios(makeEnv());
  off((c) => (c === "7894900027013" ? j(PRODUTO) : j({ status: 0 }, 404)));
  const tok = (await call(env, "POST", "/api/account/tokens", { user: "ana", body: { label: "teste" } })).data.token as string;
  const ler = async (args: Record<string, unknown>) => {
    const r = await mcp(env, tok, "ciclo_alimento_buscar", args);
    assert.equal(r.status, 200, r.text);
    const t = r.data.result.content[0].text as string;
    return r.data.result.isError ? { erro: t } : JSON.parse(t);
  };
  const a = await ler({ codigo: "789 4900 027013" });
  assert.equal(a.achado, true);
  assert.equal(a.produto.nome, "Refrigerante Fictício");
  assert.equal(a.produto.porcaoSugerida, "unidade");
  assert.match(a.proximoPasso, /ciclo_comida_registrar/);
  const n = await ler({ codigo: "96385074" });
  assert.deepEqual([n.achado, n.mensagem], [false, MSG_NAO_ACHEI]);
  assert.ok((await ler({})).erro);
  assert.ok((await ler({ codigo: "7894900027013", nome: "refri" })).erro);
  assert.ok((await ler({ codigo: "x" })).erro, "schema recusa");
});

/** EAN-8 fictício válido a partir de 7 dígitos (dígito verificador GS1). */
const ean8 = (corpo: string) => { let s = 0; for (let i = 0; i < 7; i++) s += Number(corpo[6 - i]) * (i % 2 === 0 ? 3 : 1); return corpo + ((10 - (s % 10)) % 10); };

test("cota por conta: busca fora do cache conta; acima do limite, 429 com mensagem clara e nada sai; cache e outra conta seguem", async () => {
  const env = autorizarEnvios(makeEnv());
  const saiu = off(() => j({ status: 0 }, 404));
  for (let i = 0; i < COTA_CODIGO_DIA; i++) assert.equal((await call(env, "GET", `/api/food-codigo/${ean8(String(1000000 + i))}`, { user: "ana" })).status, 200);
  assert.equal(saiu.length, COTA_CODIGO_DIA);
  const r = await call(env, "GET", `/api/food-codigo/${ean8("2000000")}`, { user: "ana" });
  assert.equal(r.status, 429, r.text);
  assert.match(r.data.error, /buscas por código/);
  assert.equal(r.data.msg_humana, true);
  assert.equal(saiu.length, COTA_CODIGO_DIA, "acima da cota nada vai ao Open Food Facts");
  assert.equal((await call(env, "GET", `/api/food-codigo/${ean8("1000000")}`, { user: "ana" })).status, 200, "o que já está no cache não gasta cota");
  assert.equal((await call(env, "GET", `/api/food-codigo/${ean8("2000000")}`, { user: "bia" })).status, 200, "a cota é de cada conta");
  assert.deepEqual(await buscarAlimento(env, await uid(env, "ana"), { codigo: ean8("3000000") }), [], "buscar_alimento sem cota: lista vazia, sem erro");
});

test("cota diária: a limpeza de hora em hora não zera o dia; no dia seguinte o contador sai (#774)", async (t) => {
  let agora = Date.parse("2026-12-10T12:00:00Z");
  t.mock.method(Date, "now", () => agora);
  const env = autorizarEnvios(makeEnv());
  off(() => j({ status: 0 }, 404));
  const buscar = (n: number) => call(env, "GET", `/api/food-codigo/${ean8(String(n))}`, { user: "ana" });
  const contadores = () => env.DB.raw.prepare("SELECT key, count FROM auth_rate_limit WHERE key LIKE 'offc:%' OR key = 'curta' ORDER BY key").all().map((x: any) => `${x.key.split(":")[0]} ${x.count}`);
  for (let i = 0; i < COTA_CODIGO_DIA; i++) assert.equal((await buscar(4000000 + i)).status, 200);
  env.DB.raw.prepare("INSERT INTO auth_rate_limit (key, window_start, count) VALUES ('curta', ?, 1)").run(agora);
  agora += 2 * 3_600_000;
  await purgeAuth(env, agora);
  assert.deepEqual(contadores(), [`offc ${COTA_CODIGO_DIA}`], "a janela curta vencida sai; a do dia fica");
  assert.equal((await buscar(5000000)).status, 429);
  agora = Date.parse("2026-12-11T00:00:00Z");
  await purgeAuth(env, agora);
  assert.deepEqual(contadores(), []);
});

test("limpeza: das janelas abertas à 00:00 UTC só as cotas do dia sobrevivem até o fim do dia (#774)", async () => {
  const env = makeEnv(), ini = Date.parse("2026-12-10T00:00:00Z"), M = 60_000, H = 60 * M, DIA = 24 * H;
  for (const [chave, windowMs] of [["ip:a", 10 * M], ["erro:a", 10 * M], ["g:recover", H], ["offc:a", DIA], ["porcao:a", DIA], ["cerebro:a", DIA]] as const)
    await contarJanela(env, chave, { max: 1, windowMs }, ini + 5 * M);
  const chaves = () => env.DB.raw.prepare("SELECT key FROM auth_rate_limit ORDER BY key").all().map((x: any) => x.key);
  for (const h of [1, 12, 23]) {
    await purgeAuth(env, ini + h * H);
    assert.deepEqual(chaves(), ["cerebro:a", "offc:a", "porcao:a"], `${h}h UTC`);
  }
  await purgeAuth(env, ini + DIA);
  assert.deepEqual(chaves(), []);
});

test("resposta do OFF acima do teto de bytes: indisponível, sem ler tudo e sem cache", async () => {
  const env = autorizarEnvios(makeEnv());
  const grande = JSON.stringify({ ...PRODUTO, lixo: "x".repeat(MAX_BYTES_OFF) });
  const saiu = off(() => new Response(grande, { status: 200, headers: { "Content-Type": "application/json" } }));
  const r = await call(env, "GET", "/api/food-codigo/7894900027013", { user: "ana" });
  assert.deepEqual([r.status, r.data.achado, r.data.motivo], [200, false, "indisponivel"]);
  const semTamanho = off(() => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(grande)); c.close(); } }), { status: 200 }));
  assert.equal((await call(env, "GET", "/api/food-codigo/7894900027013", { user: "ana" })).data.motivo, "indisponivel", "sem Content-Length também");
  assert.equal(saiu.length + semTamanho.length, 2, "sem cache: a 2ª tentativa saiu de novo");
});
