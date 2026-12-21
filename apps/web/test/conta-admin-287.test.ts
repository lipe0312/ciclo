// #287 A conta de administração (403 conta_admin) não vê "Não deu para carregar" no Hoje: vai para Conta → Pessoas, com o aviso
// "Esta conta só administra…" e, sem a separação, o botão "Separar a conta de administração" em destaque. A conta de treino com
// falta de rede segue vendo o erro de antes. Renderizado de verdade (Preact + DOM mínimo). Dados fictícios.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#hoje");
let resposta: (path: string) => Response | Promise<Response> = () => Response.json({ ok: true });
(globalThis as any).fetch = async (path: string) => resposta(path);
const contaAdmin = () => Response.json({ error: "a conta de administração não usa treino", code: "conta_admin" }, { status: 403 });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-287-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { default as Hoje } from "./src/screens/hoje/index.tsx";
        export { Pessoas } from "./src/screens/conta/pessoas.tsx";
        export { H } from "./src/screens/hoje/estado.ts";
        export { Toast } from "./src/lib/ui/index.tsx";
        export { S, C } from "./src/lib/store/index.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  localStorage.clear(); nav.loc.hash = "#hoje";
  M.H.view = null; M.H.erro = false;
  M.S.profile = M.C.perfilVazio(); M.S.account = { id: "conta-dona", email: "dona.teste@exemplo.test", name: "Dona", createdAt: 1 };
});

const tick = () => new Promise((r) => setTimeout(r, 5));
/** Os efeitos do Preact rodam depois do "quadro" (sem requestAnimationFrame aqui: um setTimeout); espera até `ok` ou ~1 s. */
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); }
/** Sem a casca do app (que assina o commit), a tela é redesenhada à mão depois de carregar. */
const raizes: No[] = [];
// #284 a Pessoas agora tem um intervalo (agenda da faixa): desmonta tudo no fim para o node:test não ficar preso nele
after(() => { for (const r of raizes) M.render(null, r); });
function montar(comp: unknown, props: Record<string, unknown> = {}) {
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(comp, props), r);
  return Object.assign(r, { redesenhar: () => { M.render(M.h(comp, props), r); return r; } });
}
const REDE = /Não deu para carregar|Sem conexão|servidor não respondeu/;

test("403 conta_admin ao carregar o Hoje → Conta → Pessoas, sem a mensagem de rede", async () => {
  resposta = (p) => (p.startsWith("/api/") ? contaAdmin() : Response.json({ ok: true }));
  const aviso = montar(M.Toast);
  await new Promise((r) => setTimeout(r, 120)); // o Toast assina o toast() no efeito (depois do "quadro")
  const r = montar(M.Hoje);
  await ate(() => nav.loc.hash !== "#hoje" && !M.H.carregando);
  await new Promise((r) => setTimeout(r, 50)); // a semana (outro pedido) também volta com 403
  assert.equal(nav.loc.hash, "#conta/pessoas", "vai para Pessoas");
  assert.equal(M.H.erro, false, "não é falta de rede");
  assert.doesNotMatch(texto(r.redesenhar()), REDE);
  assert.doesNotMatch(texto(aviso), REDE, "nem o aviso de 'Sem conexão' da semana");
});

test("isolamento: conta de treino sem rede segue no Hoje com 'Não deu para carregar'; outro 403 não leva a Pessoas", async () => {
  resposta = () => { throw new TypeError("Failed to fetch"); };
  const r = montar(M.Hoje);
  await ate(() => M.H.erro);
  assert.equal(nav.loc.hash, "#hoje");
  r.redesenhar(); await ate(() => /Não deu para carregar/.test(texto(r))); // #452 o Estado de erro baixa à parte (lazy)
  assert.match(texto(r), /Não deu para carregar/);
  M.H.view = null; M.H.erro = false;
  resposta = (p) => (p.startsWith("/api/") ? Response.json({ error: "só a conta de administração", code: "so_admin" }, { status: 403 }) : Response.json({ ok: true }));
  const r2 = montar(M.Hoje);
  await ate(() => M.H.erro);
  assert.equal(nav.loc.hash, "#hoje", "só conta_admin leva a Pessoas");
  r2.redesenhar(); await ate(() => /Não deu para carregar/.test(texto(r2)));
  assert.match(texto(r2), /Não deu para carregar/);
});

test("telas da Conta e as que abrem sem sessão ficam onde estão com 403 conta_admin", async () => {
  resposta = (p) => (p.startsWith("/api/") ? contaAdmin() : Response.json({ ok: true }));
  for (const h of ["#conta/seguranca", "#conta", "#entrar", "#convite/abc"]) {
    nav.loc.hash = h; M.H.view = null;
    let chamou = 0; resposta = (p) => { if (p.startsWith("/api/home")) chamou++; return p.startsWith("/api/") ? contaAdmin() : Response.json({ ok: true }); };
    montar(M.Hoje);
    await ate(() => chamou > 0 && !M.H.carregando);
    assert.ok(chamou > 0, h);
    assert.equal(nav.loc.hash, h, h);
  }
});

const pessoas = (log: { acao: string; alvo: null; em: number }[]) => Response.json({
  fase: null, vagas: { texto: "1 de 5 vagas", pendentes: 0, livres: 4, cheio: false }, motivo: null,
  people: [{ id: "p1", nome: "Dona", role: "owner", espelhoAutorizado: false, createdAt: 1, lastSeenAt: 1, eu: true }], invites: [], log,
});

test("Pessoas sem a separação: aviso 'Esta conta só administra…' e 'Separar a conta de administração' em destaque, antes de Convidar", async () => {
  resposta = (p) => (p === "/api/account/people" ? pessoas([{ acao: "convite_criado", alvo: null, em: 1 }]) : Response.json({ ok: true }));
  nav.loc.hash = "#conta/pessoas";
  const r = montar(M.Pessoas);
  assert.match(texto(r), /Esta conta só administra/, "o aviso aparece já antes do Face ID");
  await ate(() => /Convidar/.test(texto(r)));
  const t = texto(r);
  assert.match(t, /Esta conta só administra convites e pessoas\. Para treinar com os seus dados, separe a conta de administração/);
  const btn = r.todos().find((e) => e.localName === "button" && texto(e) === "Separar a conta de administração");
  assert.ok(btn, "botão com o nome do passo do docs/05");
  assert.ok(btn.className.split(" ").includes("pri"), "em destaque (ação principal)");
  const sec = r.todos().find((e) => e.getAttribute("aria-labelledby") === "pp-adm")!;
  assert.ok(sec.className.split(" ").includes("marcado"), "cartão destacado");
  assert.ok(t.indexOf("Separar a conta de administração") < t.indexOf("Convidar"), "vem antes de Convidar");
});

test("Pessoas já separada: sem o cartão de separar; o aviso manda entrar com a conta de treino", async () => {
  resposta = (p) => (p === "/api/account/people" ? pessoas([{ acao: "conta_admin_criada", alvo: null, em: 1 }]) : Response.json({ ok: true }));
  const r = montar(M.Pessoas);
  await ate(() => /Convidar/.test(texto(r)));
  const t = texto(r);
  assert.match(t, /Esta conta só administra convites e pessoas\. Treino, Chat e IA ficam na sua conta de treino: saia e entre com ela\./);
  assert.ok(!r.todos().some((e) => e.getAttribute("aria-labelledby") === "pp-adm"));
});

test("Pessoas a 390 px: a linha da pessoa quebra, o texto ocupa a largura toda e os botões descem (≥ 44 px)", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../src/app.css", import.meta.url), "utf8");
  const m = css.match(/@media \(max-width:(\d+)px\)\{\.conta-list li\.pp-pessoa\{flex-wrap:wrap\}\.conta-list li\.pp-pessoa>div\{flex:1 1 100%\}/);
  assert.ok(m, "regra do celular não achada");
  assert.ok(Number(m[1]) >= 390 && Number(m[1]) < 1280, "vale em 390 e não em 1280");
  assert.match(css, /--alvo:44px/, "o alvo mínimo vale 44 px");
  assert.match(readFileSync(new URL("../src/lib/ui/ui.css", import.meta.url), "utf8"), /\.botao\{[^}]*min-height:var\(--alvo\)/);
  resposta = (p) => (p === "/api/account/people" ? pessoas([]) : Response.json({ ok: true }));
  const r = montar(M.Pessoas);
  await ate(() => /Convidar/.test(texto(r)));
  assert.ok(r.todos().filter((e) => e.localName === "li" && e.className === "pp-pessoa").length >= 1, "a linha da pessoa usa a classe");
});
