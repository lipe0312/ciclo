// #625 Nenhum dado vai a terceiro sem a autorização da pessoa, no Worker real: todo caminho (porção, pedido de treino, voz,
// busca de endereço, Open Food Facts, Chat, rotina, assistente conectado) e a trava que acusa chamada nova fora da porta.
// Provedores falsos (fetch e env.AI trocados); contas, chaves e textos fictícios.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { EQUIPMENT } from "@ciclo/core";
import { CATALOGO_ENVIOS, autorizarEnvios, call, fakeD1, makeEnv, mcp } from "./fakes.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";

const HOJE = "2026-11-16";
const KEK = Buffer.alloc(32, 7).toString("base64");
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Todo envio para fora, por `fetch` ou pelo binding `AI`, fica registrado aqui. */
function mundo(extra: Record<string, unknown> = {}) {
  const saiu: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = new URL(String(url)); saiu.push(u.hostname);
    const j = (o: unknown) => new Response(JSON.stringify(o), { status: 200, headers: { "Content-Type": "application/json" } });
    if (u.hostname === "api.openai.com") return u.pathname.endsWith("/models") ? j({ data: [{ id: "gpt-4.1-mini" }] })
      : j({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
    if (u.hostname === "nominatim.openstreetmap.org") return j([]);
    if (u.hostname === "world.openfoodfacts.org") return j({ products: [] });
    return j({ content: [], usage: { input_tokens: 1, output_tokens: 1 } });
  }) as typeof fetch;
  const AI = { run: async (modelo: string) => { saiu.push(`AI ${modelo}`); return { text: "três ovos", response: "{}" }; } };
  const env = makeEnv({ AI, ANTHROPIC_API_KEY: "k-ficticia", ANTHROPIC_MAX_USD: "1", OPENAI_API_KEY: "sk-ficticia", OPENAI_MAX_USD: "1", KEK_V1: KEK, ...extra });
  return { env, saiu };
}
const como = (env: any, user: string) => (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
async function conta(env: any, user: string) {
  const c = como(env, user);
  assert.equal((await c("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro", "biceps", "triceps"], minutes: 60, daysTarget: 4, goal: { id: "bracos_ombros", statement: "objetivo fictício", horizonWeeks: 12 } } })).status, 200);
  assert.equal((await c("PUT", "/api/gyms/acad1", { name: "Academia fictícia", equipment: EQUIPMENT.map((e) => e.id) })).status, 200);
  return c;
}
const audio = () => new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const falar = (env: any, user: string) => call(env, "POST", "/api/transcribe", { user, raw: audio(), ct: "audio/webm" });
const TEXTO = "comi 2 fatias de pizza e um xilofone de cupuaçu"; // o 2º trecho não está na TACO: chamaria o Open Food Facts
/** Os caminhos que a pessoa aciona sem ter chave própria. */
async function usarTudo(env: any, user: string) {
  const c = como(env, user);
  const tok = (await c("POST", "/api/account/tokens", { label: "Chave fictícia" })).data?.token ?? env.MCP_TOKEN;
  const comida = await mcp(env, tok, "ciclo_comida_registrar", { texto: TEXTO, simular: true });
  const pedido = await c("POST", "/api/inbox", { text: "troca o supino por outro" });
  const voz = await falar(env, user);
  const mapa = await c("GET", "/api/geocode?q=Rua%20Ficticia%20100");
  return { comida, pedido, voz, mapa };
}
const uidDe = (env: any, user: string) => (env.DB.raw.prepare("SELECT id FROM user WHERE email LIKE ?1").get(`${user}@%`) as { id: string }).id;

test("textos em rascunho (catálogo de hoje): com todas as chaves e o binding AI, nada sai; a resposta é clara e o manual segue", async () => {
  const { env, saiu } = mundo();
  const c = await conta(env, "dev");
  const r = await usarTudo(env, "dev");
  assert.deepEqual(saiu, [], "nenhum fetch e nenhum env.AI.run");
  assert.equal(r.comida.status, 200, r.comida.text); assert.ok(!r.comida.data.result?.isError, r.comida.text);
  assert.match(r.comida.text, /kcal/, "a estimativa sai pela tabela local");
  assert.equal(r.pedido.status, 201); assert.equal(r.pedido.data.status, "pendente", "o pedido fica na fila");
  assert.equal(r.voz.status, 403); assert.equal(r.voz.data.code, "recurso_desligado"); assert.match(r.voz.data.error, /teclado/);
  assert.equal(r.mapa.status, 403); assert.equal(r.mapa.data.code, "recurso_desligado"); assert.match(r.mapa.data.error, /sem ele/);
  const manual = await c("POST", "/api/food", { date: HOJE, meal: "cafe", text: "2 ovos e 1 pão" });
  assert.ok(manual.status < 300, manual.text);
  const lugar = await c("PUT", "/api/gyms/casa1", { name: "Casa", equipment: ["halteres"], address: "Rua Fictícia, 100" });
  assert.equal(lugar.status, 200, lugar.text);
  assert.deepEqual(saiu, []);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM cerebro_gasto WHERE usd_micro > 0").get().n, 0, "nada reservado do teto");
  const sit = (await c("GET", "/api/terceiros")).data;
  for (const rec of ["ia_app", "off", "mapa", "voz"]) assert.equal(sit[rec].estado, "desligado", rec);
  assert.equal(sit.ia_propria.estado, "ok");
});

test("em vigor, sem aceite: nada sai e a resposta pede autorização; aceitar pelo app libera; revogar barra a chamada seguinte", async () => {
  const { env, saiu } = mundo({ catalogoConsent: CATALOGO_ENVIOS });
  const c = await conta(env, "dev");
  const r = await usarTudo(env, "dev");
  assert.deepEqual(saiu, []);
  assert.equal(r.voz.data.code, "sem_autorizacao"); assert.equal(r.mapa.data.code, "sem_autorizacao");
  const sit = (await c("GET", "/api/terceiros")).data;
  assert.equal(sit.ia_app.estado, "sem_aceite");
  assert.deepEqual(sit.mapa.aviso.quem, [{ nome: "OpenStreetMap", pais: "fora do Brasil" }]);
  assert.ok(sit.ia_app.aviso.vai && sit.ia_app.aviso.quem.some((q: any) => q.nome === "Cloudflare" && /Estados Unidos/.test(q.pais)));
  const itens = ["transferencia_ia_app", "transferencia_voz", "transferencia_osm", "transferencia_off"] as const;
  const aceite = await c("POST", "/api/account/consent", { itens: Object.fromEntries(itens.map((i) => [i, true])), controle: "privacidade", versoes: Object.fromEntries(itens.map((i) => [i, CATALOGO_ENVIOS[i].versao])) });
  assert.equal(aceite.status, 200, aceite.text);
  assert.equal((await falar(env, "dev")).status, 200);
  assert.equal((await c("GET", "/api/geocode?q=Rua%20Ficticia%20200")).status, 200);
  assert.deepEqual(saiu.filter((s) => s.startsWith("AI ") || s.includes("nominatim")), ["AI @cf/openai/whisper-large-v3-turbo", "nominatim.openstreetmap.org"]);
  const k = saiu.length;
  assert.equal((await c("POST", "/api/account/consent/revogar", { itens: { transferencia_voz: true, transferencia_osm: true } })).status, 200);
  assert.equal((await falar(env, "dev")).data.code, "sem_autorizacao");
  assert.equal((await c("GET", "/api/geocode?q=Rua%20Ficticia%20300")).data.code, "sem_autorizacao");
  assert.equal(saiu.length, k, "revogado: a chamada seguinte já não sai");
});

test("o aceite de uma conta não vale para outra, e a conta do dono não é exceção", async () => {
  const { env, saiu } = mundo();
  await conta(env, "ana"); await conta(env, "bia");
  env.catalogoConsent = CATALOGO_ENVIOS;
  env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES (?1, 'transferencia_voz', ?2, 1)").run(uidDe(env, "ana"), CATALOGO_ENVIOS.transferencia_voz.versao);
  assert.equal((await falar(env, "bia")).status, 403);
  assert.deepEqual(saiu, []);
  assert.equal((await falar(env, "ana")).status, 200);
  // a dona (conta de verdade, role owner) também precisa aceitar
  const envD = envConta({ AI: env.AI }), d = await dono(envD);
  envD.catalogoConsent = CATALOGO_ENVIOS;
  const antes = saiu.length;
  const r = await call(envD, "POST", "/api/transcribe", { user: d.cookie, raw: audio(), ct: "audio/webm" });
  assert.equal(r.status, 403, r.text); assert.equal(saiu.length, antes);
});

test("Open Food Facts precisa do aceite dele: com a IA do app autorizada e sem o do OFF, o nome do alimento não sai", async () => {
  const { env, saiu } = mundo({ ANTHROPIC_API_KEY: undefined, OPENAI_API_KEY: undefined });
  await conta(env, "dev");
  env.catalogoConsent = CATALOGO_ENVIOS;
  for (const i of ["transferencia_ia", "transferencia_ia_app"] as const) // a do assistente conectado e a da IA do app
    env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES (?1, ?2, ?3, 1)").run(uidDe(env, "dev"), i, CATALOGO_ENVIOS[i].versao);
  await mcp(env, env.MCP_TOKEN, "ciclo_comida_registrar", { texto: TEXTO, simular: true });
  assert.ok(saiu.some((s) => s.startsWith("AI ")), "a IA do app foi chamada");
  assert.ok(!saiu.includes("world.openfoodfacts.org"), saiu.join());
});

test("IA da própria pessoa: hoje segue como antes; em vigor, chave, Chat, rotina e assistente esperam o aceite, e revogar vale na hora", async () => {
  const worker = (await import("../src/index.ts")).default as any;
  const cron = async (env: any, dia: string) => { const ps: Promise<unknown>[] = []; await worker.scheduled({ scheduledTime: Date.parse(`${dia}T12:00:00Z`), cron: "* * * * *" }, env, { waitUntil: (p: Promise<unknown>) => ps.push(p) }); await Promise.all(ps); };
  const { env, saiu } = mundo({ OPENAI_API_KEY: undefined, ANTHROPIC_API_KEY: undefined });
  const c = await conta(env, "dev");
  const nova = { provedor: "openai", apelido: "Minha chave", chave: "sk-" + "test-ficticia-625-abcdefghij", tetoDia: 1, tetoMes: 5 };
  assert.equal((await c("POST", "/api/account/chaves", nova)).status, 201, "rascunho: a chave própria continua funcionando");
  assert.equal((await mcp(env, env.MCP_TOKEN, "ciclo_contexto", { pedido: "resumo" })).status, 200);
  await c("PUT", "/api/chat/rotinas/pedidos", { ligada: true, hora: 9, provedor: "openai" });
  env.catalogoConsent = CATALOGO_ENVIOS; // o dono publicou: ninguém aceitou ainda
  const k = saiu.length;
  assert.equal((await c("POST", "/api/account/chaves", nova)).data.code, "sem_autorizacao");
  const msg = (await c("POST", "/api/conversas/mensagens", { papel: "usuario", texto: "como foi a semana?" })).data;
  const chat = await c("POST", "/api/chat/responder", { conversaId: msg.conversa.id, provedor: "openai" });
  assert.equal(chat.data.motivo, "sem_autorizacao", chat.text);
  const ped = await c("POST", "/api/inbox", { text: "troca o supino por outro" });
  assert.equal(ped.data.status, "pendente");
  await cron(env, "2026-11-24");
  assert.equal((await mcp(env, env.MCP_TOKEN, "ciclo_contexto", { pedido: "resumo" })).status, 403, "o assistente conectado também espera");
  assert.equal(saiu.length, k, "nada saiu sem o aceite");
  assert.equal(env.DB.raw.prepare("SELECT ultima_dia FROM rotina_chat").get().ultima_dia, null, "a rotina não gastou o dia");
  const aceite = await c("POST", "/api/account/consent", { itens: { transferencia_ia: true }, controle: "privacidade", versoes: { transferencia_ia: CATALOGO_ENVIOS.transferencia_ia.versao } });
  assert.equal(aceite.status, 200, aceite.text);
  assert.equal((await mcp(env, env.MCP_TOKEN, "ciclo_contexto", { pedido: "resumo" })).status, 200);
  await cron(env, "2026-11-24");
  assert.ok(saiu.length > k, "com o aceite a rotina chama o provedor");
  const k2 = saiu.length;
  assert.equal((await c("POST", "/api/account/consent/revogar", { itens: { transferencia_ia: true } })).status, 200);
  await c("POST", "/api/inbox", { text: "troca o agachamento por outro" });
  await cron(env, "2026-11-25");
  assert.equal(saiu.length, k2, "revogado: nem pedido na fila, nem rotina");
});

test("conta em revisão ou apagada não envia, mesmo com o aceite", async () => {
  const { env, saiu } = mundo();
  autorizarEnvios(env);
  const { podeEnviar } = await import("../src/terceiros.ts");
  await conta(env, "ana");
  const uid = uidDe(env, "ana"), d = { recurso: "voz", operador: "cloudflare" } as const;
  assert.equal((await podeEnviar(env, uid, d)).ok, true);
  env.DB.raw.prepare("UPDATE user SET em_revisao = 1 WHERE id = ?1").run(uid);
  assert.deepEqual(await podeEnviar(env, uid, d), { ok: false, motivo: "conta", item: "transferencia_voz" });
  env.DB.raw.prepare("UPDATE user SET em_revisao = 0, deleted_at = 1 WHERE id = ?1").run(uid);
  assert.equal((await podeEnviar(env, uid, d)).ok, false);
  assert.equal((await podeEnviar(env, "conta-que-nao-existe", d)).ok, false);
  assert.deepEqual(saiu, []);
});

test("a porta só entrega ao host do operador autorizado", async () => {
  const { env, saiu } = mundo();
  autorizarEnvios(env);
  const { buscarTerceiro } = await import("../src/terceiros.ts");
  await conta(env, "ana");
  const uid = uidDe(env, "ana"), mapa = { recurso: "mapa", operador: "openstreetmap" } as const;
  for (const url of ["https://api.openai.com/v1/chat/completions", "http://nominatim.openstreetmap.org/search", "https://nominatim.openstreetmap.org.exemplo.com/x"]) {
    await assert.rejects(buscarTerceiro(env, uid, mapa, url), /desligado/, url);
  }
  assert.deepEqual(saiu, []);
});

// ---------- a trava: chamada nova para fora tem de passar pela porta ----------
/** `fetch` fora de terceiros.ts: quantos cada arquivo pode ter e por que não leva dado da pessoa a IA, Open Food Facts ou mapa.
 *  Precisa de outro? Use buscarTerceiro. Só entre aqui o que não manda dado da pessoa a um operador opcional. */
const FETCH_SEM_PORTA: Record<string, number> = {
  "google-chaves.ts": 1, // certificados públicos do Google (GET sem dado nenhum)
  "auth-google.ts": 1, // troca do código no login que a pessoa escolheu (transferencia_google, fora da #625)
  "limites.ts": 1, // Turnstile (Cloudflare, a hospedagem do app)
  "push.ts": 1, // aviso do descanso, sem conteúdo, ao serviço do navegador
  "espelho-semanal.ts": 1, // o staging lê o export do próprio app
  "dev-cenario.ts": 2, // só localhost: fala com o dev:cenario em 127.0.0.1
};
const SRC = new URL("../src/", import.meta.url);
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

test("nenhum `fetch` nem uso do binding AI fora da porta (terceiros.ts)", () => {
  const achados: Record<string, number> = {};
  for (const arq of readdirSync(SRC, { recursive: true }) as string[]) {
    if (!arq.endsWith(".ts") || arq === "terceiros.ts") continue;
    const src = semComentario(readFileSync(new URL(arq, SRC), "utf8"));
    const fetches = [...src.matchAll(/(?<![\w$.])fetch\b|globalThis\s*\.\s*fetch\b/g)].filter((m) => !/async\s+$/.test(src.slice(0, m.index))).length;
    if (fetches) achados[arq] = fetches;
    assert.doesNotMatch(src, /\bAI\s*[!?]?\s*(\.|\[)\s*["']?run\b/, `${arq}: use iaDaCloudflare`);
    // o binding só pode ser perguntado (existe ou não) fora da porta: nada de guardar, passar adiante ou desestruturar
    assert.doesNotMatch(src, /(?<![!\w])env\s*\.\s*AI\b|\{[^{}]*\bAI\b[^{}]*\}\s*=\s*env\b|env\s*\[\s*["']AI/, `${arq}: use iaDaCloudflare`);
  }
  assert.deepEqual(achados, FETCH_SEM_PORTA, "chamada nova para fora: passe por terceiros.ts (buscarTerceiro / iaDaCloudflare)");
});

test("migration 0258: o histórico é copiado como está (mesmo id), os itens novos passam a valer e a trava de só inserção continua", () => {
  const db = fakeD1("0258").raw;
  db.prepare("INSERT INTO user (id, email, created_at) VALUES ('u-ficticio-1', 'um@dev.localhost', 1)").run();
  const ins = (doc: string, acao = "aceito") => db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, acao) VALUES ('u-ficticio-1', ?1, '2026-12-22', 5, ?2)").run(doc, acao);
  ins("transferencia_osm"); ins("transferencia_osm", "revogado");
  assert.throws(() => ins("transferencia_voz"), /CHECK/, "antes da 0258 o item não existia");
  const antes = db.prepare("SELECT * FROM consent ORDER BY id").all();
  db.exec(readFileSync(new URL("../migrations/0258_625_itens_de_envio.sql", import.meta.url), "utf8"));
  assert.deepEqual(db.prepare("SELECT * FROM consent ORDER BY id").all(), antes);
  ins("transferencia_voz"); ins("transferencia_ia_app");
  assert.throws(() => db.prepare("UPDATE consent SET acao = 'aceito'").run(), /só inserção/);
  assert.throws(() => ins("qualquer"), /CHECK/);
});
