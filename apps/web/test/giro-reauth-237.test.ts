// #237 O Face ID de novo gira o token da sessão. (1) Pedido que saiu com o cookie antigo e voltou 401 "entrar" durante a troca
// tenta de novo uma vez antes de ir para #entrar; sem troca, vai para #entrar como antes. (2) Encerrar o aparelho com o id
// antigo (o Face ID de lá girou o id) dá 404: a lista recarrega. Renderizado de verdade (Preact + DOM mínimo). Dados fictícios.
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
let resposta: (path: string, init?: RequestInit) => Response | Promise<Response> = () => Response.json({ ok: true });
const chamadas: string[] = [];
(globalThis as any).fetch = async (path: string, init?: RequestInit) => { chamadas.push(`${init?.method ?? "GET"} ${path}`); return resposta(path, init); };
const entrar = () => Response.json({ error: "entre de novo", code: "entrar" }, { status: 401 });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-237-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { api, HttpError, ehSessaoGirada } from "./src/lib/api/index.ts";
        export { Seguranca } from "./src/screens/conta/seguranca.tsx";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => { nav.loc.hash = "#conta/seguranca"; chamadas.length = 0; });

const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); }

test("401 entrar de um pedido que saiu antes do giro → tenta de novo uma vez e não vai para #entrar", async () => {
  let soltaReauth!: () => void;
  const reauthPronto = new Promise<void>((r) => { soltaReauth = r; });
  let conta = 0;
  resposta = async (p) => {
    if (p === "/auth/reauth") { await reauthPronto; return Response.json({ ok: true }); }
    if (p === "/api/account") return ++conta === 1 ? entrar() : Response.json({ account: { id: "conta-ficticia" } });
    return Response.json({ ok: true });
  };
  const giro = M.api("POST", "/auth/reauth", { challengeId: "x" });
  const pedido = M.api("GET", "/api/account"); // saiu com o cookie antigo, no meio da troca
  await tick(); soltaReauth();
  assert.deepEqual(await pedido, { account: { id: "conta-ficticia" } });
  await giro;
  assert.equal(conta, 2, "uma repetição só");
  assert.equal(nav.loc.hash, "#conta/seguranca", "não foi para #entrar");
});

test("401 entrar sem giro → #entrar como antes; e repete no máximo uma vez", async () => {
  resposta = (p) => (p.startsWith("/api/") ? entrar() : Response.json({ ok: true }));
  await assert.rejects(M.api("GET", "/api/account"), (e: any) => e.status === 401);
  assert.equal(chamadas.filter((c) => c === "GET /api/account").length, 1, "sem giro, nenhuma repetição");
  assert.match(nav.loc.hash, /^#entrar\?/);

  nav.loc.hash = "#conta/seguranca"; chamadas.length = 0;
  let giro = false;
  resposta = (p) => {
    if (p === "/auth/reauth") { giro = true; return Response.json({ ok: true }); }
    return entrar(); // a sessão acabou de verdade: o giro não a traz de volta
  };
  const pedido = M.api("GET", "/api/account");
  await M.api("POST", "/auth/reauth", {});
  await assert.rejects(pedido, (e: any) => e.status === 401);
  assert.ok(giro);
  assert.equal(chamadas.filter((c) => c === "GET /api/account").length, 2, "uma repetição e para");
  assert.match(nav.loc.hash, /^#entrar\?/);
});

test("o 409 sessao_girada é reconhecido (o outro Face ID desta sessão ganhou a corrida)", async () => {
  resposta = () => Response.json({ error: "tente de novo", code: "sessao_girada" }, { status: 409 });
  const e = await M.api("POST", "/auth/reauth", {}).catch((x: unknown) => x);
  assert.ok(M.ehSessaoGirada(e));
  assert.equal(nav.loc.hash, "#conta/seguranca");
  assert.ok(!M.ehSessaoGirada(new M.HttpError("outro", 409, { code: "ultimo_acesso" })));
});

test("encerrar outro aparelho com o id antigo (404) recarrega a lista de aparelhos", async () => {
  const lista = (id: string) => ({ sessions: [
    { id: "este-1", aparelho: "Este Navegador", createdAt: 1, lastSeenAt: 2, via: "passkey", atual: true, aviso: false },
    { id, aparelho: "Outro Navegador", createdAt: 1, lastSeenAt: 2, via: "passkey", atual: false, aviso: false },
  ], passkeys: [], codigosRestantes: 8 });
  let devices = 0;
  resposta = (p, init) => {
    if (p === "/api/account/devices") return Response.json(lista(++devices === 1 ? "outro-velho" : "outro-novo"));
    if (init?.method === "DELETE") return Response.json({ error: "sessão não encontrada" }, { status: 404 });
    return Response.json({ ok: true });
  };
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Seguranca, {}), r);
  await ate(() => texto(r).includes("Outro Navegador"));
  const encerrar = r.todos().find((e) => e.localName === "button" && texto(e) === "Encerrar");
  assert.ok(encerrar);
  encerrar.click();
  await ate(() => devices === 2);
  assert.ok(chamadas.includes("DELETE /api/account/sessions/outro-velho"));
  assert.equal(devices, 2, "a lista recarregou");
  await tick();
  assert.doesNotMatch(texto(r), /sessão não encontrada/, "sem o erro cru");
});
