// #322 Troca de conta entre abas. (1) A ação depois do Face ID (comFaceId) leva a conta conferida no X-Ciclo-Conta: login como B em
// outra aba entre a conferência e o retry não gera códigos de B na tela de A. (2) Consentimento: depois do 409, o 2º toque leva a
// conta mostrada; com o cookie de B, a tela recarrega e mostra B (nada é permitido em nome de A). (3) 401 entrar com o cookie ainda
// valendo para a mesma conta (outra aba girou): sem #entrar, sem repetir, e a fila guarda o item. Servidor falso, contas A e B fictícias.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#conta/seguranca");
type Pedido = { m: string; p: string; conta: string | null };
const pedidos: Pedido[] = [];
let resposta: (p: string, init?: RequestInit) => Response | Promise<Response> = () => Response.json({ ok: true });
(globalThis as any).fetch = async (p: string, init?: RequestInit) => {
  const conta = (init?.headers as Record<string, string> | undefined)?.["X-Ciclo-Conta"] ?? null;
  pedidos.push({ m: init?.method ?? "GET", p, conta });
  return resposta(p, init);
};
const quemDe = (init?: RequestInit) => (init?.headers as Record<string, string> | undefined)?.["X-Ciclo-Conta"] ?? null;
const contaMudou = () => Response.json({ error: "a conta mudou", code: "conta_mudou" }, { status: 409 });
const girada = () => Response.json({ error: "tente de novo", code: "sessao_girada" }, { status: 409 });
const passkeyFalsa = () => Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, credentials: { get: async () => ({
  id: "cred-ficticia", type: "public-key",
  response: { clientDataJSON: new ArrayBuffer(4), authenticatorData: new ArrayBuffer(4), signature: new ArrayBuffer(4), userHandle: null },
}) } } });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-322-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { api, flush, queue, HttpError, perfilDaConta, SESSAO_RENOVADA_MSG } from "./src/lib/api/index.ts";
        export { comFaceId } from "./src/screens/entrar/webauthn.ts";
        export { Autorizar } from "./src/screens/autorizar/index.tsx";
        export { GIRADA_MSG, CONTA_MUDOU_MSG } from "./src/screens/autorizar/passkey.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => { nav.loc.hash = "#conta/seguranca"; pedidos.length = 0; M.perfilDaConta.atual = () => "conta-ana"; });

const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); }

test("item 1: login como B em outra aba entre a conferência e o retry do comFaceId → 409, sem códigos de B na tela de A", async () => {
  passkeyFalsa();
  let contaDoCookie = "conta-ana", soltaVencedor!: () => void;
  const vencedorPronto = new Promise<void>((r) => { soltaVencedor = r; });
  let reauths = 0;
  resposta = async (p, init) => {
    if (p === "/api/account") { const id = contaDoCookie; contaDoCookie = "conta-bia"; return Response.json({ account: { id } }); } // B entra logo depois do GET
    if (p === "/auth/reauth/options") return Response.json({ challengeId: "c".repeat(32), options: { challenge: "AAAA", allowCredentials: [] } });
    if (p === "/auth/reauth") { if (++reauths === 1) { await vencedorPronto; return Response.json({ ok: true }); } soltaVencedor(); return girada(); }
    if (p === "/api/account/recovery-codes") {
      // o servidor de verdade: conta esperada diferente da do cookie = 409; sem Face ID recente = 403 reauth
      const q = quemDe(init);
      if (q && q !== contaDoCookie) return contaMudou();
      if (contaDoCookie === "conta-ana") return Response.json({ error: "confirme", code: "reauth" }, { status: 403 });
      return Response.json({ codigos: ["CODIGO-DA-BIA"] }, { status: 201 });
    }
    return Response.json({ ok: true });
  };
  const vencedor = M.api("POST", "/auth/reauth", { challengeId: "a" }); // outro Face ID desta aba, ainda sem resposta
  const r = await M.comFaceId(() => M.api("POST", "/api/account/recovery-codes", {})).then((x: unknown) => x, (e: any) => e);
  await vencedor;
  assert.equal(r?.status, 409, JSON.stringify(r)); assert.equal(r.data?.code, "conta_mudou");
  const retry = pedidos.filter((x) => x.p === "/api/account/recovery-codes");
  assert.equal(retry.length, 2);
  assert.ok(retry.every((x) => x.conta === "conta-ana"), "a ação e o retry levam a conta conferida");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, serviceWorker: undefined } });
});

test("item 2: consentimento depois do 409; o 2º toque leva a conta mostrada e, com o cookie de B, a tela mostra B", async () => {
  const REQ = "a".repeat(32);
  (globalThis as any).window = { PublicKeyCredential: class {} };
  passkeyFalsa();
  let contaDoCookie = "conta-ana";
  const nomes: Record<string, string> = { "conta-ana": "Ana", "conta-bia": "Bia" };
  resposta = (p, init) => {
    if (p.startsWith("/oauth/pedido/")) return Response.json({ destino: "app.exemplo.test", verificado: true, conta: { id: contaDoCookie, nome: nomes[contaDoCookie] } });
    if (p === "/oauth/decidir") {
      const q = quemDe(init);
      if (q && q !== contaDoCookie) return contaMudou();
      return Response.json({ error: "confirme com o Face ID", code: "reauth" }, { status: 403 });
    }
    if (p === "/auth/reauth/options") return Response.json({ challengeId: "c".repeat(32), options: { challenge: "AAAA", allowCredentials: [] } });
    if (p === "/auth/reauth") return girada();
    return Response.json({ ok: true });
  };
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Autorizar, { req: REQ }), r);
  await ate(() => texto(r).includes("Ana"));
  const botao = () => r.todos().find((e) => e.localName === "button" && texto(e) === "Permitir com Face ID")!;
  botao().click();
  await ate(() => texto(r).includes(M.GIRADA_MSG));
  contaDoCookie = "conta-bia"; // outra aba entrou como B
  await ate(() => !botao().hasAttribute("disabled"));
  pedidos.length = 0;
  botao().click();
  await ate(() => texto(r).includes(M.CONTA_MUDOU_MSG));
  const decidir = pedidos.filter((x) => x.p === "/oauth/decidir");
  assert.equal(decidir.length, 1, "nada de Face ID nem permitir em nome de B");
  assert.equal(decidir[0].conta, "conta-ana", "o 2º toque leva a conta mostrada");
  assert.match(texto(r), /Conta: Bia/, "a tela recarregou a conta");
  assert.doesNotMatch(texto(r), /Conta: Ana/);
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, serviceWorker: undefined } });
  delete (globalThis as any).window;
});

test("item 3: 401 entrar com o cookie ainda valendo para a mesma conta (outra aba girou) → sem #entrar, sem repetir; a fila guarda", async () => {
  let contaDoCookie: string | null = "conta-ana";
  resposta = (p) => {
    if (p === "/api/account") return contaDoCookie ? Response.json({ account: { id: contaDoCookie } }) : Response.json({ code: "entrar" }, { status: 401 });
    return Response.json({ error: "entre de novo", code: "entrar" }, { status: 401 }); // o pedido saiu com o cookie antigo
  };
  const e = await M.api("POST", "/api/checkins", { dia: "2026-01-05" }).catch((x: unknown) => x);
  assert.equal(e.status, 401); assert.equal(e.data.code, "sessao_renovada"); assert.equal(e.message, M.SESSAO_RENOVADA_MSG);
  assert.equal(nav.loc.hash, "#conta/seguranca", "não vai para #entrar");
  assert.equal(pedidos.filter((x) => x.p === "/api/checkins").length, 1, "não repete");
  // item da fila offline: o servidor não o executou; fica para a próxima drenagem
  M.queue.push({ method: "POST", path: "/api/checkins", body: { dia: "2026-01-06" } });
  await M.flush();
  assert.equal(M.queue.length, 1, "a fila guardou o item");
  // cookie de outra conta (B) ou sem sessão: #entrar como sempre
  for (const c of ["conta-bia", null]) {
    nav.loc.hash = "#conta/seguranca"; contaDoCookie = c;
    await assert.rejects(M.api("POST", "/api/checkins", {}), (x: any) => x.status === 401 && x.data.code === "entrar");
    assert.match(nav.loc.hash, /^#entrar\?/);
  }
  M.queue.length = 0;
});
