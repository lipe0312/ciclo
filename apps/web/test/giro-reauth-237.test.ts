// #237 O Face ID de novo gira o token da sessão. (1) Nenhum pedido repete depois de um 401, nem com giro no meio. (2) 409
// sessao_girada vale como feito só se o vencedor foi desta aba E o cookie atual é da conta aberta no app.
// (3) Consentimento: o 409 não segue para o /oauth/decidir com o cookie antigo. (4) Encerrar o aparelho com o id antigo (404)
// recarrega a lista. Renderizado de verdade (Preact + DOM mínimo). Dados fictícios.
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
      contents: `export { api, HttpError, perfilDaConta } from "./src/lib/api/index.ts";
        export { Seguranca } from "./src/screens/conta/seguranca.tsx";
        export { Autorizar } from "./src/screens/autorizar/index.tsx";
        export { GIRADA_MSG } from "./src/screens/autorizar/passkey.ts";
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

test("nenhum pedido repete depois de 401 entrar, mesmo com um Face ID desta aba no meio", async () => {
  for (const [m, p] of [["GET", "/api/account"], ["POST", "/api/checkins"], ["POST", "/auth/register"], ["GET", "/oauth/pedido/x"]]) {
    nav.loc.hash = "#conta/seguranca"; chamadas.length = 0;
    resposta = async (q) => {
      if (q === "/auth/reauth") return Response.json({ ok: true });
      if (q === p) { await M.api("POST", "/auth/reauth", {}); return entrar(); }
      return Response.json({ ok: true });
    };
    await assert.rejects(M.api(m, p, m === "GET" ? undefined : { a: 1 }), (e: any) => e.status === 401, p);
    assert.equal(chamadas.filter((c) => c === `${m} ${p}`).length, 1, `${m} ${p} sem repetição`);
  }
  assert.match(nav.loc.hash, /^#entrar\?/);
});

test("409 sessao_girada: vale como feito só com o vencedor desta aba E o cookie da mesma conta; senão sobe como tente de novo", async () => {
  const girada = () => Response.json({ error: "tente de novo", code: "sessao_girada" }, { status: 409 });
  let contaDoCookie = "conta-ana";
  M.perfilDaConta.atual = () => "conta-ana";
  /** Dois Face ID desta aba; o perdedor volta antes do vencedor. Devolve se o perdedor valeu e se esperou o vencedor. */
  async function corrida() {
    let soltaVencedor!: () => void;
    const vencedorPronto = new Promise<void>((r) => { soltaVencedor = r; });
    let k = 0, vencedorVoltou = false;
    resposta = async (p) => {
      if (p === "/api/account") return Response.json({ account: { id: contaDoCookie } });
      if (p !== "/auth/reauth") return Response.json({ ok: true });
      if (++k === 1) { await vencedorPronto; vencedorVoltou = true; return Response.json({ ok: true }); }
      return girada();
    };
    const vencedor = M.api("POST", "/auth/reauth", { challengeId: "a" });
    const perdedor = M.api("POST", "/auth/reauth", { challengeId: "b" }).then(() => vencedorVoltou, (e: any) => e);
    await tick(); soltaVencedor();
    await vencedor;
    return perdedor;
  }
  assert.equal(await corrida(), true, "o perdedor só resolve depois da resposta (e do cookie) do vencedor");
  contaDoCookie = "conta-bia"; // login de outra conta em outra aba no meio
  const e1 = await corrida();
  assert.equal(e1.status, 409, "outra conta no cookie: não vale como feito");
  contaDoCookie = "conta-ana"; M.perfilDaConta.atual = () => null;
  assert.equal((await corrida()).status, 409, "sem conta aberta para comparar: não vale");
  M.perfilDaConta.atual = () => "conta-ana";
  // sem Face ID desta aba em andamento (o vencedor foi de outra aba): erro, a tela decide
  resposta = (p) => (p === "/auth/reauth" ? girada() : Response.json({ account: { id: "conta-ana" } }));
  await assert.rejects(M.api("POST", "/auth/reauth", {}), (e: any) => e.status === 409);
  assert.equal(nav.loc.hash, "#conta/seguranca");
  M.perfilDaConta.atual = () => null;
});

test("consentimento: 409 no Face ID não chama o /oauth/decidir com o cookie antigo; a tela fica aberta com o aviso", async () => {
  const REQ = "a".repeat(32);
  (globalThis as any).window = { PublicKeyCredential: class {} }; // temPasskey() da tela
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, credentials: { get: async () => ({
    id: "cred-ficticia", type: "public-key",
    response: { clientDataJSON: new ArrayBuffer(4), authenticatorData: new ArrayBuffer(4), signature: new ArrayBuffer(4), userHandle: null },
  }) } } });
  resposta = (p) => {
    if (p.startsWith("/oauth/pedido/")) return Response.json({ destino: "app.exemplo.test", verificado: true, conta: { nome: "Ana" } });
    if (p === "/oauth/decidir") return Response.json({ error: "confirme com o Face ID", code: "reauth" }, { status: 403 });
    if (p === "/auth/reauth/options") return Response.json({ challengeId: "c".repeat(32), options: { challenge: "AAAA", allowCredentials: [] } });
    if (p === "/auth/reauth") return Response.json({ error: "tente de novo", code: "sessao_girada" }, { status: 409 });
    return Response.json({ ok: true });
  };
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Autorizar, { req: REQ }), r);
  await ate(() => texto(r).includes("Permitir com Face ID"));
  r.todos().find((e) => e.localName === "button" && texto(e) === "Permitir com Face ID")!.click();
  await ate(() => texto(r).includes(M.GIRADA_MSG));
  assert.ok(texto(r).includes(M.GIRADA_MSG), texto(r));
  assert.equal(chamadas.filter((c) => c === "POST /oauth/decidir").length, 1, "não repetiu o decidir com o cookie antigo");
  assert.ok(r.todos().some((e) => e.localName === "button" && texto(e) === "Permitir com Face ID" && !e.hasAttribute("disabled")), "pode tocar de novo");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, serviceWorker: undefined } });
  delete (globalThis as any).window;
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
  // #558 as ações do aparelho moram no Menu ⋯ da Linha: abre e escolhe Encerrar
  const opcoes = r.todos().find((e) => e.localName === "button" && e.getAttribute("aria-label") === "Opções de Outro Navegador");
  assert.ok(opcoes);
  (globalThis as { window?: unknown }).window ??= globalThis; // o Menu fecha com window.setTimeout
  opcoes.click();
  await ate(() => r.todos().some((e) => e.localName === "button" && texto(e) === "Encerrar"));
  const encerrar = r.todos().find((e) => e.localName === "button" && texto(e) === "Encerrar");
  assert.ok(encerrar);
  encerrar.click();
  await ate(() => devices === 2);
  assert.ok(chamadas.includes("DELETE /api/account/sessions/outro-velho"));
  assert.equal(devices, 2, "a lista recarregou");
  await tick();
  assert.doesNotMatch(texto(r), /sessão não encontrada/, "sem o erro cru");
});
