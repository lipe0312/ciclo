// #378 Coletor de uso do app (lib/uso.ts): travado com os textos em rascunho; publicados, só o que o core aceita sai (sem id, texto,
// query nem tela de saúde), no máximo 1 POST por minuto e por aba, nada sem evento, tempo por tela só com a medição detalhada em vigor e
// aceita (nada de antes do aceite, nada de outra conta), IA conectada pela conexão real, falha em silêncio, nada no localStorage, no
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
import { PUBLICADOS, textosDoTeste } from "./textos-medicao.ts";
import { readFileSync } from "node:fs";

const WEB = join(import.meta.dirname, "..");
const { mem, loc } = instalarNavegador("#hoje");
type Pedido = { p: string; init: RequestInit | undefined; body: any };
let pedidos: Pedido[] = [];
let consents: () => Response = () => Response.json({ itens: [] });
let envio: () => Promise<Response> = async () => Response.json({ ok: true }, { status: 202 });
let ia: () => Response = () => Response.json({ conector: "nenhum", chaves: [] });
(globalThis as any).fetch = async (p: string, init?: RequestInit) => {
  pedidos.push({ p, init, body: init?.body ? JSON.parse(String(init.body)) : null });
  if (p === "/api/account/consents") return consents();
  if (p === "/api/account/ia") return ia();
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
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"], plugins: [textosDoTeste],
  });
});
after(() => rmSync(dir, { recursive: true, force: true }));

/** Uma aba nova do app: módulo, relógio, ouvintes e pedidos zerados. */
async function aba(t: any, { busca = "", conta = "conta-ana" as string | null, textos = PUBLICADOS as unknown } = {}) {
  (globalThis as any).__textos = textos;
  ia = () => Response.json({ conector: "nenhum", chaves: [] });
  loc.search = busca; loc.hash = "#hoje";
  mem.delete("ciclo:v1:admin"); // #311 o aparelho lembra a administração: cada caso começa sem a marca
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.parse("2026-12-15T15:00:00Z") });
  pedidos = []; ouvintes = {}; consents = () => Response.json({ itens: [] }); envio = async () => Response.json({ ok: true }, { status: 202 });
  (document as any).hidden = false;
  const M: any = await import(`${pathToFileURL(arquivo).href}?aba=${++n}`);
  M.S.account = conta ? { id: conta } : null;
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
  assert.ok(pedidos.filter((p) => p.p.startsWith("/api/account/")).every((p) => (p.init!.headers as any)["X-Ciclo-Conta"] === "conta-ana"), "as leituras levam a conta");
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
  envio = async () => Response.json({ error: "falhou" }, { status: 500 });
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

test("rascunho (textos de verdade): sem ouvinte, fila, GET nem POST", async (t) => {
  const M = await aba(t, { textos: null });
  M.tela("hoje"); await assentar(); M.tela("treino"); await assentar();
  M.definirDetalhado(true);
  disparar("click", toque({ "data-uso": "iniciar_treino" }));
  await passar(t, 5 * 60_000); await esconder();
  assert.deepEqual(pedidos, []);
  for (const e of ["visibilitychange", "pagehide", "pageshow", "click", "ciclo:uso"]) assert.equal(ouvintes[e], undefined, e);
});

test("outra conta na mesma aba, com a detalhada ligada: a visita e o tempo da anterior não saem", async (t) => {
  const M = await aba(t); consents = LIGADA;
  M.tela("treino"); await assentar(); await passar(t, 5_000);
  M.S.account = { id: "conta-bia" };
  consents = () => Response.json({ itens: [] });
  M.tela("semana"); await assentar();
  await passar(t, 60_000);
  assert.ok(lotes().length >= 1);
  assert.ok(lotes().every((l) => (l.init!.headers as any)["X-Ciclo-Conta"] === "conta-bia"));
  assert.ok(eventos().every((e: any) => e.tela !== "treino" && !("segundos" in e)), JSON.stringify(eventos()));
});

test("a resposta do aceite de uma conta que já saiu não vale para a que entrou", async (t) => {
  const M = await aba(t);
  let soltar!: (r: Response) => void;
  consents = (() => new Promise<Response>((ok) => { soltar = ok; })) as any;
  M.tela("treino"); await assentar();
  assert.equal((pedidos.find((p) => p.p === "/api/account/consents")!.init!.headers as any)["X-Ciclo-Conta"], "conta-ana");
  M.S.account = { id: "conta-bia" };
  soltar(LIGADA()); await assentar();
  consents = () => Response.json({ itens: [] });
  M.tela("semana"); await assentar(); await passar(t, 9_000); M.tela("hoje"); await passar(t, 60_000);
  assert.ok(eventos().every((e: any) => e.tela !== "treino" && !("segundos" in e)), JSON.stringify(eventos()));
});

test("ao voltar à aba, o aceite é perguntado de novo e nada leva tempo enquanto não responde", async (t) => {
  const M = await aba(t); consents = LIGADA;
  M.tela("treino"); await assentar(); await passar(t, 4_000); await esconder();
  const antes = pedidos.filter((p) => p.p === "/api/account/consents").length;
  let soltar!: (r: Response) => void;
  consents = (() => new Promise<Response>((ok) => { soltar = ok; })) as any;
  await voltar();
  assert.equal(pedidos.filter((p) => p.p === "/api/account/consents").length, antes + 1);
  await passar(t, 3_000); M.tela("semana"); // fechou antes da resposta: sem tempo
  soltar(Response.json({ itens: [] })); await assentar(); // retirado em outro aparelho
  await passar(t, 6_000); M.tela("hoje"); await passar(t, 60_000);
  const telas = eventos().filter((e: any) => e.tela === "semana" || e.tela === "hoje");
  assert.ok(telas.length >= 2 && telas.every((e: any) => !("segundos" in e)), JSON.stringify(eventos()));
});

test("ligar a detalhada descarta o que veio antes do aceite (pelo interruptor e quando o aceite chega de outro aparelho)", async (t) => {
  let M = await aba(t);
  M.tela("treino"); await assentar(); M.tela("conta", ["privacidade"]); await passar(t, 2_000);
  M.definirDetalhado(true);
  await passar(t, 8_000); M.tela("semana"); await passar(t, 5_000); M.tela("hoje"); await passar(t, 60_000);
  assert.deepEqual(eventos().filter((e: any) => e.evento === "tela_vista"), [{ evento: "tela_vista", tela: "semana", segundos: 5 }]);
  t.mock.timers.reset();

  M = await aba(t);
  M.tela("treino"); await assentar(); await esconder(); // 1º lote sai (antes não havia aceite)
  M.S.account = { id: "conta-ana" };
  await voltar(); M.tela("academias"); await passar(t, 1_000); await esconder(); // fica na fila: menos de 1 minuto
  consents = LIGADA; await voltar(); await passar(t, 70_000); await esconder();
  assert.ok(lotes().slice(1).every((l) => l.body.eventos.every((e: any) => e.tela !== "academias" || "segundos" in e)), JSON.stringify(eventos()));
});

test("subtelas: só as da lista; saúde, #conta/perfil e subtela nova ficam fora", async (t) => {
  const M = await aba(t);
  for (const [s, p] of [["hoje", []], ["treino", ["exercicio", "Face_Pull"]], ["treino", ["ativo", "2"]], ["semana", ["dia", "2026-12-15"]], ["evolucao", ["musculo", "peito"]], ["perfil", ["ia", "chaves"]], ["conta", ["dados"]], ["academias", ["lug-1", "editar"]], ["academias", ["novo"]], ["mais", ["instalar"]], ["primeiros-passos", ["objetivo"]]] as const) assert.equal(M.telaMedivel(s, p), s, `${s}/${p.join("/")}`);
  for (const [s, p] of [["conta", ["perfil"]], ["perfil", ["voce"]], ["perfil", ["comida"]], ["evolucao", ["saude"]], ["primeiros-passos", ["dores"]], ["comida", []], ["diario", []], ["corpo", []],
    ["conta", ["subtela-nova"]], ["perfil", ["subtela-nova"]], ["treino", ["subtela-nova"]], ["hoje", ["subtela-nova"]], ["chat", ["subtela-nova"]], ["academias", ["lug-1", "subtela-nova"]]] as const) assert.equal(M.telaMedivel(s, p), null, `${s}/${p.join("/")}`);
});

test("IA conectada é a conexão de verdade (MCP usado ou chave ativa), não o que o perfil diz; sem saber, não envia", async (t) => {
  for (const [resposta, esperado] of [
    [() => Response.json({ conector: "ativo", chaves: [] }), "sim"], [() => Response.json({ conector: "nenhum", chaves: [{ provedor: "openai", ativo: true }] }), "sim"],
    [() => Response.json({ conector: "pendente", chaves: [{ provedor: "openai", ativo: false }] }), "nao"], [() => Response.json({ error: "x" }, { status: 500 }), undefined],
  ] as const) {
    const M = await aba(t); ia = resposta;
    M.S.profile = { ...M.S.profile, ia: { usa: [{ provedor: "openai", acesso: ["assinatura"] }], principal: "openai" } };
    M.tela("hoje"); await assentar(); await passar(t, 60_000);
    assert.equal(eventos().find((e: any) => e.evento === "ia_conectada")?.conectada, esperado);
    t.mock.timers.reset();
  }
});

test("429 (outra aba ou recarga): o lote volta à fila uma vez só", async (t) => {
  const M = await aba(t);
  envio = async () => Response.json({ error: "devagar" }, { status: 429 });
  M.tela("treino"); await assentar(); await passar(t, 60_000);
  await passar(t, 60_000);
  assert.equal(lotes().length, 2);
  assert.deepEqual(lotes()[1]!.body, lotes()[0]!.body);
  await passar(t, 5 * 60_000);
  assert.equal(lotes().length, 2, "não repete sem fim");
});

test("botão com aria-disabled não conta; o Aplicar que regenera a semana é marcado como os outros", async (t) => {
  const M = await aba(t);
  M.tela("treino"); await assentar();
  disparar("click", toque({ "data-uso": "trocar_exercicio", "aria-disabled": "true" }));
  await passar(t, 60_000);
  assert.ok(eventos().every((e: any) => e.evento !== "acao"));
  assert.match(readFileSync(join(WEB, "src/screens/semana/folhas-corpo.tsx"), "utf8"), /data-uso="gerar_semana"[^\n]*regenerar\(reg\.reset\)/);
});

test("antes de gravar o aceite, a fila sai: um envio no meio do pedido não leva o que é de antes dele", async (t) => {
  const M = await aba(t);
  M.tela("treino"); await assentar(); await passar(t, 59_000);
  M.antesDeLigar();
  await passar(t, 5_000);
  assert.equal(lotes().length, 0);
});

// aba sempre visível: ninguém pergunta o aceite de novo, a não ser a validade de 5 minutos antes de mandar tempo por tela
const comTempo = () => eventos().filter((e: any) => "segundos" in e);
const perguntas = () => pedidos.filter((p) => p.p === "/api/account/consents").length;

test("revogado em outro aparelho, aba visível por 6 minutos: pergunta de novo antes de mandar e o tempo não sai", async (t) => {
  for (const [agora, esperado] of [
    [() => Response.json({ itens: [] }), []], // retirado
    [() => Response.json({ error: "x" }, { status: 500 }), []], // sem resposta positiva
    [LIGADA, [360]], // continua valendo
  ] as const) {
    const M = await aba(t); consents = LIGADA;
    M.tela("treino"); await assentar(); await passar(t, 6 * 60_000);
    consents = agora;
    M.tela("semana"); await assentar(); await passar(t, 60_000); await passar(t, 1_000);
    assert.equal(perguntas(), 2);
    assert.ok(eventos().some((e: any) => e.tela === "treino"), "a tela continua contada");
    assert.deepEqual(comTempo().map((e: any) => e.segundos), [...esperado]);
    t.mock.timers.reset();
  }
});

test("saindo da aba com a resposta do aceite velha: não dá para esperar, o lote vai na hora e sem o tempo", async (t) => {
  for (const sair of [esconder, async () => { disparar("pagehide"); await assentar(); }]) {
    const M = await aba(t); consents = LIGADA;
    M.tela("treino"); await assentar(); await passar(t, 60_000); await passar(t, 5 * 60_000 + 1_000);
    consents = () => Response.json({ itens: [] });
    await sair();
    assert.ok(eventos().some((e: any) => e.tela === "treino"));
    assert.deepEqual(comTempo(), []);
    t.mock.timers.reset();
  }
  // resposta de menos de 5 minutos: o tempo vai
  const M = await aba(t); consents = LIGADA;
  M.tela("treino"); await assentar(); await passar(t, 60_000); await passar(t, 3 * 60_000); await esconder();
  assert.deepEqual(comTempo().map((e: any) => e.segundos), [240]);
});

test("saindo no meio da pergunta de revalidação: o lote não fica para trás e vai sem o tempo", async (t) => {
  const M = await aba(t); consents = LIGADA;
  M.tela("treino"); await assentar(); await passar(t, 60_000); await passar(t, 5 * 60_000 + 1_000);
  consents = (() => new Promise<Response>(() => {})) as any;
  M.tela("semana"); await assentar(); await passar(t, 60_000);
  const antes = lotes().length;
  await esconder();
  assert.ok(lotes().length > antes && eventos().some((e: any) => e.tela === "treino"));
  assert.deepEqual(comTempo(), []);
});
