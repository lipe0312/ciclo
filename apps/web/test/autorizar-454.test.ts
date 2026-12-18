// #454 Tela de consentimento (/autorizar) depois da troca para as peças comuns: o fluxo de segurança não mudou.
// (1) "Permitir com Face ID" pede o decidir(true) e, com o 403 reauth, confirma com a passkey e repete o decidir(true) uma vez.
// (2) "Agora não" chama o decidir(false) e nunca toca na passkey. (3) Falha temporária ao buscar o pedido = "Tentar de novo";
// "vencido" só quando o servidor disser (404 code vencido). (4) O vidro é só a moldura; o que se confere fica em superfície sólida.
// Renderizado de verdade (Preact + DOM mínimo). Dados fictícios.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const REQ = "b".repeat(32);
const nav = instalarNavegador("#");
const destinos: string[] = [];
(nav.loc as any).replace = (u: string) => { destinos.push(u); };
const chamadas: { m: string; p: string; body: any }[] = [];
let resposta: (p: string, init?: RequestInit) => Response | Promise<Response> = () => Response.json({ ok: true });
(globalThis as any).fetch = async (p: string, init?: RequestInit) => { chamadas.push({ m: init?.method ?? "GET", p, body: init?.body ? JSON.parse(String(init.body)) : undefined }); return resposta(p, init); };
let faceIds = 0;
(globalThis as any).window = { PublicKeyCredential: class {} };
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, credentials: { get: async () => { faceIds++; return {
  id: "cred-ficticia", type: "public-key",
  response: { clientDataJSON: new ArrayBuffer(4), authenticatorData: new ArrayBuffer(4), signature: new ArrayBuffer(4), userHandle: null },
}; } } } });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-454-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Autorizar } from "./src/screens/autorizar/index.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => { chamadas.length = 0; destinos.length = 0; faceIds = 0; });

const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); }
const pedidoOk = () => Response.json({ destino: "app.exemplo.test", verificado: true, conta: { id: "c1", nome: "Ana" }, escopos: ["ler", "escrever"] });
const botao = (r: No, rotulo: string) => r.todos().find((e) => e.localName === "button" && texto(e) === rotulo);
async function abrir() {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Autorizar, { req: REQ }), r);
  await ate(() => !!botao(r, "Permitir com Face ID"));
  return r;
}

test("Permitir com Face ID: decidir(true), 403 reauth, passkey, decidir(true) de novo e segue para o destino", async () => {
  let decididos = 0;
  resposta = (p) => {
    if (p.startsWith("/oauth/pedido/")) return pedidoOk();
    if (p === "/oauth/decidir") return ++decididos === 1 ? Response.json({ error: "confirme com o Face ID", code: "reauth" }, { status: 403 }) : Response.json({ redirect: "https://app.exemplo.test/volta?code=abc" });
    if (p === "/auth/reauth/options") return Response.json({ challengeId: "c".repeat(32), options: { challenge: "AAAA", allowCredentials: [] } });
    return Response.json({ ok: true });
  };
  const r = await abrir();
  botao(r, "Permitir com Face ID")!.click();
  await ate(() => destinos.length > 0);
  assert.deepEqual(destinos, ["https://app.exemplo.test/volta?code=abc"]);
  assert.equal(faceIds, 1, "a passkey foi pedida uma vez");
  const seq = chamadas.map((c) => `${c.m} ${c.p}`).filter((c) => !c.includes("/oauth/pedido/"));
  assert.deepEqual(seq, ["POST /oauth/decidir", "POST /auth/reauth/options", "POST /auth/reauth", "POST /oauth/decidir"]);
  for (const c of chamadas.filter((x) => x.p === "/oauth/decidir")) assert.deepEqual(c.body, { req: REQ, permitir: true });
});

test("Agora não: decidir(false), sem tocar na passkey", async () => {
  resposta = (p) => p.startsWith("/oauth/pedido/") ? pedidoOk() : p === "/oauth/decidir" ? Response.json({ redirect: "https://app.exemplo.test/volta?error=access_denied" }) : Response.json({ ok: true });
  const r = await abrir();
  botao(r, "Agora não")!.click();
  await ate(() => destinos.length > 0);
  assert.equal(faceIds, 0);
  assert.deepEqual(chamadas.filter((c) => c.p !== `/oauth/pedido/${REQ}`).map((c) => [c.m, c.p, c.body]), [["POST", "/oauth/decidir", { req: REQ, permitir: false }]]);
  assert.deepEqual(destinos, ["https://app.exemplo.test/volta?error=access_denied"]);
});

test("falha temporária ao buscar o pedido: erro com Tentar de novo (não 'vencido'); vencido só quando o servidor diz", async () => {
  let falhas = 2;
  resposta = (p) => { if (!p.startsWith("/oauth/pedido/")) return Response.json({ ok: true }); if (falhas-- > 0) return Response.json({ error: "x" }, { status: 503 }); return pedidoOk(); };
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Autorizar, { req: REQ }), r);
  await ate(() => !!botao(r, "Tentar de novo"));
  assert.ok(botao(r, "Tentar de novo"), texto(r));
  assert.doesNotMatch(texto(r), /Não deu para continuar|vencid/i);
  assert.match(texto(r), /Não deu para carregar/);
  botao(r, "Tentar de novo")!.click();
  await ate(() => falhas <= 0); await tick(); await tick(); // a 2ª falha chegou: tentar de novo continua ali
  assert.match(texto(r), /Não deu para carregar/);
  botao(r, "Tentar de novo")!.click(); // agora o servidor responde
  await ate(() => !!botao(r, "Permitir com Face ID"));
  assert.ok(botao(r, "Permitir com Face ID"), texto(r));
  // sem rede
  (globalThis as any).fetch = async () => { throw new TypeError("rede"); };
  const r2 = document.createElement("div") as unknown as No;
  M.render(M.h(M.Autorizar, { req: REQ }), r2);
  await ate(() => !!botao(r2, "Tentar de novo"));
  assert.ok(botao(r2, "Tentar de novo"), texto(r2));
  assert.doesNotMatch(texto(r2), /vencid/i);
  // o servidor diz que venceu
  (globalThis as any).fetch = async () => Response.json({ error: "pedido vencido", code: "vencido" }, { status: 404 });
  const r3 = document.createElement("div") as unknown as No;
  M.render(M.h(M.Autorizar, { req: REQ }), r3);
  await ate(() => /Não deu para continuar/.test(texto(r3)));
  assert.match(texto(r3), /Não deu para continuar/);
  assert.ok(!botao(r3, "Tentar de novo"), "vencido não oferece tentar de novo");
});

test("o vidro é só a moldura: destino, escopos e conta ficam numa superfície sólida", async () => {
  (globalThis as any).fetch = async (p: string, init?: RequestInit) => { chamadas.push({ m: init?.method ?? "GET", p, body: undefined }); return resposta(p, init); };
  resposta = (p) => (p.startsWith("/oauth/pedido/") ? pedidoOk() : Response.json({ ok: true }));
  const r = await abrir();
  const moldura = r.porClasse("aut-card")[0], corpo = r.porClasse("aut-corpo")[0];
  assert.ok(moldura.className.split(/\s+/).includes("vidro"));
  assert.ok(!corpo.className.split(/\s+/).includes("vidro") && corpo.className.split(/\s+/).includes("cartao"));
  assert.ok(corpo.todos().some((e) => e.className.includes("aut-destino")) && corpo.todos().some((e) => e.className.includes("aut-lista")));
});
