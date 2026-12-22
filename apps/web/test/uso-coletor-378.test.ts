// #378 Coletor de uso do app (lib/uso.ts): só o que o core aceita sai (sem id, texto, query nem tela de saúde), no máximo 1 POST por
// minuto, nada sem evento, tempo por tela só com a medição detalhada em vigor e aceita, falha em silêncio, nada no localStorage, no
// ?demo, sem conta ou na conta de administração. Relógio falso, servidor falso, conta fictícia.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { validarLoteUso } from "@ciclo/core/uso";
import { instalarNavegador } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const { mem, loc } = instalarNavegador("#hoje");
type Pedido = { p: string; init: RequestInit | undefined; body: any };
let pedidos: Pedido[] = [];
let consents: () => Response = () => Response.json({ itens: [] });
let envio: () => Promise<Response> = async () => Response.json({ ok: true }, { status: 202 });
(globalThis as any).fetch = async (p: string, init?: RequestInit) => {
  pedidos.push({ p, init, body: init?.body ? JSON.parse(String(init.body)) : null });
  if (p === "/api/account/consents") return consents();
  if (p === "/api/account") return Response.json({ error: "só administra", code: "conta_admin" }, { status: 403 });
  return envio();
};
let ouvintes: Record<string, ((e?: unknown) => void)[]> = {};
const ouvir = (t: string, f: (e?: unknown) => void) => { (ouvintes[t] ??= []).push(f); };
const disparar = (t: string, e?: unknown) => { for (const f of ouvintes[t] ?? []) f(e); };
(document as any).addEventListener = ouvir;
(globalThis as any).addEventListener = ouvir;

let dir = "", arquivo = "", n = 0;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "ciclo-378-"));
  arquivo = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export * from "./src/lib/uso.ts"; export { S } from "./src/lib/store/index.ts"; export { api } from "./src/lib/api/index.ts";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: arquivo, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
});
after(() => rmSync(dir, { recursive: true, force: true }));

/** Uma aba nova do app: módulo, relógio, ouvintes e pedidos zerados. */
async function aba(t: any, { busca = "", conta = "conta-ana" as string | null } = {}) {
  loc.search = busca; loc.hash = "#hoje";
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.parse("2026-12-15T15:00:00Z") });
  pedidos = []; ouvintes = {}; consents = () => Response.json({ itens: [] }); envio = async () => Response.json({ ok: true }, { status: 202 });
  (document as any).hidden = false;
  const M: any = await import(`${pathToFileURL(arquivo).href}?aba=${++n}`);
  M.S.account = conta ? { id: conta } : null;
  M.S.profile = { ...M.S.profile, ia: undefined };
  return M;
}
const assentar = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
const lotes = () => pedidos.filter((p) => p.p === "/api/uso");
const eventos = () => lotes().flatMap((l) => l.body.eventos);
const passar = async (t: any, ms: number) => { t.mock.timers.tick(ms); await assentar(); };
const esconder = async () => { (document as any).hidden = true; disparar("visibilitychange"); await assentar(); };
const voltar = async () => { (document as any).hidden = false; disparar("visibilitychange"); await assentar(); };
/** Alvo de clique falso: um botão ou link, com ou sem data-uso. */
const toque = (attrs: Record<string, string>, tag = "button") => {
  const el: any = { closest: (sel: string) => {
    if (sel === "button, a") return el;
    if (sel === "[data-uso]") return "data-uso" in attrs ? el : null;
    const m = sel.match(/^a\[href(\^?)="([^"]+)"\]$/);
    return m && tag === "a" && (m[1] ? attrs.href?.startsWith(m[2]!) : attrs.href === m[2]) ? el : null;
  }, getAttribute: (k: string) => attrs[k] ?? null };
  return { target: el };
};
const LIGADA = () => Response.json({ itens: [{ item: "medicao_detalhada", vigente: true, estado: "aceito", versaoAceita: "v2", versaoVigente: "v2" }] });

test("só o que está na lista sai: nome da tela sem id nem query, botão conhecido, IA sim/não; o lote passa na régua do servidor", async (t) => {
  const M = await aba(t);
  M.tela("treino", ["exercicio", "Face_Pull"]); await assentar();
  M.tela("chat", []);
  disparar("click", toque({ "data-uso": "iniciar_treino" }));
  disparar("click", toque({ "data-uso": "apagar_tudo" }));
  disparar("click", toque({ "data-uso": "registrar_dor" }));
  disparar("click", toque({ "data-uso": "Peso 82 kg" }));
  disparar("click", toque({ href: "/api/account/export?conta=conta-ana" }, "a"));
  disparar("click", toque({ href: "#mais/instalar" }, "a"));
  disparar("click", toque({ href: "#treino/123" }, "a"));
  disparar("ciclo:uso", { detail: "enviar_chat" });
  await passar(t, 60_000);
  assert.equal(lotes().length, 1);
  const l = lotes()[0]!;
  assert.ok(validarLoteUso(l.body).ok);
  assert.deepEqual(eventos(), [
    { evento: "ia_conectada", conectada: "nao" }, { evento: "tela_vista", tela: "treino" },
    { evento: "acao", botao: "abrir_chat" }, { evento: "tela_vista", tela: "chat" },
    { evento: "acao", botao: "iniciar_treino" }, { evento: "acao", botao: "exportar_dados" }, { evento: "acao", botao: "instalar_app" },
    { evento: "acao", botao: "enviar_chat" },
  ]);
  assert.doesNotMatch(String(l.init!.body), /Face_Pull|conta-ana|82|123/);
  assert.equal((l.init!.headers as any)["X-Ciclo-Conta"], "conta-ana");
  assert.equal(l.init!.keepalive, true);
});

test("tela de saúde não sai, nem pela subtela; sem evento não há POST", async (t) => {
  const M = await aba(t);
  for (const [s, p] of [["comida", []], ["corpo", []], ["diario", ["exames"]], ["evolucao", ["saude"]], ["evolucao", ["corpo"]], ["evolucao", ["comida"]], ["perfil", ["voce"]], ["perfil", ["mobilidade"]], ["primeiros-passos", ["dores"]], ["primeiros-passos", ["comovoce"]]] as const) {
    assert.equal(M.telaMedivel(s, p), null, `${s}/${p.join("/")}`);
    M.tela(s, [...p]);
  }
  M.tela(null);
  await passar(t, 10 * 60_000); await esconder();
  assert.equal(lotes().length, 0);
});

test("no máximo 1 POST por minuto, também ao esconder a aba e no pagehide", async (t) => {
  const M = await aba(t);
  M.tela("hoje"); await assentar();
  await passar(t, 59_000);
  assert.equal(lotes().length, 0, "não manda antes de juntar um minuto");
  await esconder();
  assert.equal(lotes().length, 1, "ao esconder manda o que tem");
  await voltar();
  M.tela("treino");
  await esconder(); disparar("pagehide"); await assentar();
  assert.equal(lotes().length, 1, "menos de 1 minuto depois: espera");
  await passar(t, 59_000);
  assert.equal(lotes().length, 1);
  await passar(t, 1_000);
  assert.equal(lotes().length, 2);
  await passar(t, 5 * 60_000);
  assert.equal(lotes().length, 2, "nada novo, nada enviado");
});

test("lote com mais de 15 telas e botões diferentes é dividido em minutos seguidos", async (t) => {
  const M = await aba(t);
  const telas = ["hoje", "treino", "chat", "academias", "perfil", "conta", "vida", "semana", "evolucao", "mais", "primeiros-passos"];
  for (const s of telas) { M.tela(s); await assentar(); }
  for (const b of ["iniciar_treino", "concluir_treino", "registrar_serie", "trocar_dia", "marcar_presenca", "gerar_semana"]) disparar("click", toque({ "data-uso": b }));
  await passar(t, 60_000);
  const chaves = (l: Pedido) => new Set(l.body.eventos.map((e: any) => `${e.evento}:${e.tela ?? e.botao ?? e.conectada}`)).size;
  assert.equal(lotes().length, 1);
  assert.equal(chaves(lotes()[0]!), 15);
  assert.ok(validarLoteUso(lotes()[0]!.body).ok);
  await passar(t, 60_000);
  assert.equal(lotes().length, 2);
  assert.ok(validarLoteUso(lotes()[1]!.body).ok);
});

test("tempo por tela só com a medição detalhada em vigor e aceita; desligar tira o tempo do que ainda não saiu", async (t) => {
  let M = await aba(t);
  M.tela("treino"); await assentar(); await passar(t, 30_000); M.tela("semana"); await passar(t, 60_000);
  assert.ok(eventos().length >= 2);
  assert.ok(eventos().every((e: any) => !("segundos" in e)), "desligada no catálogo: sem tempo");
  t.mock.timers.reset();

  M = await aba(t); consents = LIGADA;
  M.tela("treino"); await assentar(); await passar(t, 30_000); M.tela("semana"); await passar(t, 5_000);
  await esconder();
  assert.deepEqual(eventos().filter((e: any) => e.evento === "tela_vista"), [
    { evento: "tela_vista", tela: "treino", segundos: 30 }, { evento: "tela_vista", tela: "semana", segundos: 5 },
  ]);
  t.mock.timers.reset();

  M = await aba(t); consents = LIGADA;
  M.tela("treino"); await assentar(); await passar(t, 7_000); M.tela("semana");
  M.definirDetalhado(false);
  await passar(t, 60_000);
  assert.ok(eventos().some((e: any) => e.tela === "treino"));
  assert.ok(eventos().every((e: any) => !("segundos" in e)));
  t.mock.timers.reset();

  M = await aba(t); // aceito numa versão antiga não vale
  consents = () => Response.json({ itens: [{ item: "medicao_detalhada", vigente: true, estado: "aceito", versaoAceita: "v1", versaoVigente: "v2" }] });
  M.tela("treino"); await assentar(); await passar(t, 8_000); await esconder();
  assert.ok(eventos().every((e: any) => !("segundos" in e)));
});

test("falha em silêncio: sem rede, 401 ou 429 não lançam, não redirecionam e não repetem; nada no localStorage", async (t) => {
  const M = await aba(t);
  consents = () => Response.json({ error: "entre", code: "entrar" }, { status: 401 });
  const antes = JSON.stringify([...mem]);
  envio = async () => { throw new TypeError("Failed to fetch"); };
  M.tela("hoje"); await assentar(); await passar(t, 60_000);
  envio = async () => Response.json({ error: "devagar" }, { status: 429 });
  M.tela("treino"); await passar(t, 60_000);
  assert.equal(lotes().length, 2);
  assert.equal(eventos().filter((e: any) => e.tela === "hoje").length, 1, "o lote que falhou não volta");
  assert.equal(loc.hash, "#hoje");
  assert.equal(JSON.stringify([...mem]), antes);
});

test("?demo, sem conta e conta de administração não mandam nada", async (t) => {
  for (const caso of [{ busca: "?demo" }, { conta: null }]) {
    const M = await aba(t, caso);
    M.tela("hoje"); await assentar(); M.tela("treino"); await passar(t, 60_000);
    assert.deepEqual(pedidos, [], JSON.stringify(caso));
    t.mock.timers.reset();
  }
  const M = await aba(t);
  await M.api("GET", "/api/account").catch(() => {}); // o 403 conta_admin marca a administração
  pedidos = [];
  M.tela("conta"); await assentar(); await passar(t, 60_000);
  assert.deepEqual(pedidos, []);
});

test("outra conta na mesma aba: o que era da anterior não sai", async (t) => {
  const M = await aba(t);
  M.tela("treino"); await assentar();
  M.S.account = { id: "conta-bia" };
  await passar(t, 60_000);
  assert.equal(lotes().length, 0);
});
