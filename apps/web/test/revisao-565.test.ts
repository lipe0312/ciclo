// #565 Conta em revisão no app, renderizado de verdade (Preact + DOM mínimo): fila antiga sem a idade, a marca no aparelho (sem
// idade), o aviso sem rede, a troca de conta por outra aba, os consentimentos, o Perfil que pergunta antes e a tela da administração.
// Tudo fictício.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

// relógio fixo em 30/12/2026 (o tempo segue andando): o prazo ATE abaixo precisa estar no futuro e o VENCIDO no passado
const Real = Date, desvio = Real.parse("2026-12-30T12:00:00-03:00") - Real.now();
globalThis.Date = class extends Real {
  constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(Real.now() + desvio); }
  static now() { return Real.now() + desvio; }
} as DateConstructor;

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#hoje");
let focado: No | null = null;
No.prototype.focus = function () { focado = this; };

// fila de antes desta versão, com a idade de menor guardada no aparelho (PUT do perfil inteiro) e um item comum
nav.mem.set("ciclo:v1:queue", JSON.stringify([
  { method: "PUT", path: "/api/profile", body: { data: { age: 16, weightKg: 60 }, contaEsperada: "conta-ana" }, conta: "conta-ana" },
  { method: "PATCH", path: "/api/profile", body: { data: { age: 30 } }, conta: "conta-ana" },
]));

type Pedido = { m: string; p: string; conta: string | null; body: any };
const pedidos: Pedido[] = [];
let responder: (p: Pedido) => Response | null = () => null;
(globalThis as any).fetch = async (p: string, init: RequestInit = {}) => {
  const x = { m: init.method ?? "GET", p, conta: (init.headers as Record<string, string> | undefined)?.["X-Ciclo-Conta"] ?? null, body: init.body ? JSON.parse(String(init.body)) : null };
  pedidos.push(x);
  return responder(x) ?? Response.json({ ok: true });
};
const semRede = () => { responder = () => { throw new TypeError("Failed to fetch"); }; };

let M: any, pacote = "";
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-565-"));
  pacote = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { api, flush, queue, perfilDaConta, souContaEmRevisao } from "./src/lib/api/index.ts";
      export { Revisao } from "./src/screens/entrar/revisao.tsx";
      export { default as Entrar } from "./src/screens/entrar/index.tsx";
      export { Perfil } from "./src/screens/conta/perfil.tsx";
      export { S, rascunhoPP } from "./src/lib/store/index.ts";
      export { Pessoas } from "./src/screens/conta/pessoas.tsx";
      export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: pacote, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(pacote).href);
});
process.on("exit", () => { if (pacote) rmSync(join(pacote, ".."), { recursive: true, force: true }); });

const tick = () => new Promise((r) => setTimeout(r, 5));
const ate = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await tick(); };
let raiz: No | null = null;
function montar(el: unknown) { if (raiz) M.render(null, raiz); raiz = document.createElement("div") as unknown as No; M.render(el, raiz); return raiz; }
const botoes = () => raiz!.todos().filter((e) => e.localName === "button" || e.localName === "a");
const achar = (rotulo: string) => botoes().find((e) => e.getAttribute("aria-label") === rotulo) ?? botoes().find((e) => texto(e) === rotulo) ?? botoes().find((e) => texto(e).startsWith(rotulo));
const tocar = async (rotulo: string) => { const b = achar(rotulo); assert.ok(b, `botão "${rotulo}" não existe em: ${texto(raiz!)}`); b.click(); await tick(); await tick(); };
const marca = () => nav.mem.get("ciclo:v1:revisao");
const em423 = () => Response.json({ error: "em revisão", code: "conta_revisao" }, { status: 423 });
beforeEach(() => { pedidos.length = 0; responder = () => null; focado = null; });

test("fila antiga: a idade de menor sai do aparelho ao abrir e nunca é enviada; o resto do item segue como PATCH", async () => {
  assert.doesNotMatch(nav.mem.get("ciclo:v1:queue")!, /"age":16/);
  assert.match(nav.mem.get("ciclo:v1:queue")!, /"age":30/);
  assert.equal(M.queue[0].method, "PATCH", "um PUT sem a idade apagaria a do servidor");
  M.perfilDaConta.atual = () => "conta-ana";
  await M.flush();
  M.perfilDaConta.atual = () => null;
  const enviados = pedidos.filter((x) => x.p === "/api/profile");
  assert.deepEqual(enviados.map((x) => x.body.data), [{ weightKg: 60 }, { age: 30 }]);
});

test("423 guarda no aparelho só a marca (sem idade); sai quando o servidor responde o estado, a conta liberada ou na saída", async () => {
  const marcar = async () => { responder = em423; await assert.rejects(() => M.api("GET", "/api/state")); responder = () => null; };
  await marcar();
  assert.equal(marca(), "true"); assert.equal(M.souContaEmRevisao(), true);
  const outra = await import(pathToFileURL(pacote).href + "?recarregado"); // o app reaberto
  assert.equal(outra.souContaEmRevisao(), true);
  await M.api("GET", "/api/state"); assert.equal(marca(), "false"); assert.equal(M.souContaEmRevisao(), false);
  await marcar();
  responder = () => Response.json({ account: {}, emRevisao: true }); await M.api("GET", "/api/account"); assert.equal(marca(), "true");
  responder = () => Response.json({ account: {}, emRevisao: false }); await M.api("GET", "/api/account"); assert.equal(marca(), "false");
  await marcar();
  await M.api("POST", "/auth/logout", {}); assert.equal(marca(), "false");
});

test("#646 conta em revisão que também está marcada para sair: a data e o caminho para desfazer; sem o pedido, nada aparece", async () => {
  const ATE = Date.parse("2027-01-05T12:00:00-03:00"), conta = (extra: object) => { responder = (x) => (x.p === "/api/account" ? Response.json({ account: { id: "conta-ana" }, emRevisao: true, ...extra }) : null); };
  conta({ carenciaAte: ATE, carenciaEstado: "em_carencia" });
  montar(M.h(M.Revisao, { volta: "#hoje" }));
  await ate(() => !!achar("Ver o pedido e desfazer"));
  assert.match(texto(raiz!), /05\/01/);
  assert.equal(achar("Ver o pedido e desfazer")!.getAttribute("href"), "#entrar?modo=carencia&volta=%23hoje");
  conta({ carenciaAte: 0, carenciaEstado: "executando", carenciaSemData: true });
  montar(M.h(M.Revisao, { volta: "#hoje" }));
  await ate(() => /Ainda não há data/.test(texto(raiz!)));
  conta({});
  montar(M.h(M.Revisao, { volta: "#hoje" }));
  await ate(() => /está em revisão/.test(texto(raiz!)));
  assert.equal(achar("Ver o pedido e desfazer"), undefined);
});

test("marcada com o #entrar aberto no re-aceite: a tela vira a da revisão, com a mesma volta", async () => {
  nav.loc.hash = "#entrar?modo=aceite&volta=%23semana";
  responder = em423;
  await assert.rejects(() => M.api("POST", "/api/account/consent", {}));
  assert.equal(nav.loc.hash, "#entrar?modo=revisao&volta=%23semana");
  nav.loc.hash = "#termos"; await assert.rejects(() => M.api("GET", "/api/state"));
  assert.equal(nav.loc.hash, "#termos", "os textos seguem abertos");
  responder = (x) => x.p === "/api/account" ? Response.json({ account: { id: "conta-ana" }, emRevisao: true }) : null;
  const rota = (modo: string) => ({ screen: "entrar", parts: [], query: { modo, volta: "#semana" } });
  montar(M.h(M.Entrar, { route: rota("faceid") }));
  await tick();
  M.render(M.h(M.Entrar, { route: rota("revisao") }), raiz);
  await ate(() => /Sua conta está em revisão/.test(texto(raiz!)));
  assert.match(texto(raiz!), /Sua conta está em revisão/, "o #entrar já montado troca de modo");
});

const CONTA = { id: "conta-ana", name: "Ana", email: "ana.teste@exemplo.test" };
const ATE = Date.UTC(2027, 0, 1, 15, 0);
let cookie = "conta-ana";
const servidorDaRevisao = (x: Pedido) => {
  if (x.p === "/api/account") return Response.json({ account: { ...CONTA, id: cookie }, emRevisao: true, revisaoAte: ATE });
  if (x.p === "/auth/legal") return Response.json({ controlador: { email: "contato@exemplo.test" } });
  if (x.p === "/api/account/consents") return Response.json({ itens: [
    { item: "saude_dados", rotulo: "Tratar meus dados de saúde", estado: "aceito", revogavel: true, consequencia: { texto: "O app fica bloqueado nesta conta." } },
    { item: "termos", rotulo: "Termos de uso", estado: "aceito", revogavel: false },
    { item: "medicao_detalhada", rotulo: "Medição detalhada", estado: "nunca", revogavel: true }] });
  if (x.p === "/api/account/consent/revogar") return Response.json({ ok: true, itens: [{ item: "saude_dados", rotulo: "Tratar meus dados de saúde", estado: "revogado", revogavel: true }] });
  return null;
};
const abrirRevisao = async () => { cookie = "conta-ana"; responder = servidorDaRevisao; montar(M.h(M.Revisao, { volta: "#hoje" })); await ate(() => /consentimentos/.test(texto(raiz!)) && !!achar("Retirar")); };

test("tela da revisão: a frase sobre a idade, o prazo da decisão e os consentimentos, com a consequência antes de retirar", async () => {
  await abrirRevisao();
  assert.match(texto(raiz!), /Não gravamos no seu perfil a idade que você acabou de informar\./);
  assert.doesNotMatch(texto(raiz!), /a idade informada não foi salva/i);
  assert.match(texto(raiz!), /A administração decide em até 7 dias \(até 01\/01\)/);
  assert.match(texto(raiz!), /Depois desse prazo, a administração pode apagar a conta: exporte os seus dados antes ou peça uma cópia\./);
  assert.ok(achar("Exportar meus dados"));
  assert.doesNotMatch(texto(raiz!), /Medição detalhada|Aceitar/, "só o que já foi respondido, e nada de aceitar");
  assert.equal(achar("Retirar: Termos de uso"), undefined);
  pedidos.length = 0;
  await tocar("Retirar: Tratar meus dados de saúde");
  assert.match(texto(raiz!), /O app fica bloqueado nesta conta\./);
  assert.equal(pedidos.length, 0, "a consequência aparece antes de gravar");
  await tocar("Confirmar retirada");
  assert.deepEqual(pedidos.map((x) => [x.m, x.p, x.conta, x.body]), [["POST", "/api/account/consent/revogar", "conta-ana", { itens: { saude_dados: true }, confirmar: true, controle: "privacidade" }]]);
  assert.match(texto(raiz!), /Retirado/);
});

test("Conferir de novo com outra conta no cookie: avisa e não mostra exportar nem apagar", async () => {
  await abrirRevisao();
  cookie = "conta-bia";
  await tocar("Já foi revisada? Conferir de novo");
  await ate(() => /A conta mudou/.test(texto(raiz!)));
  assert.match(texto(raiz!), /A conta mudou/);
  assert.equal(achar("Exportar meus dados"), undefined); assert.equal(achar("Apagar minha conta"), undefined);
});

test("sem rede numa conta marcada: o aviso, que exportar e apagar precisam de internet, e sair", async () => {
  responder = em423; await assert.rejects(() => M.api("GET", "/api/state"));
  semRede();
  montar(M.h(M.Revisao, { volta: "#hoje" }));
  await ate(() => /revisão/.test(texto(raiz!)));
  assert.match(texto(raiz!), /Sua conta está em revisão/);
  assert.match(texto(raiz!), /Exportar e apagar os seus dados precisam de internet\./);
  assert.ok(achar("Sair desta conta")); assert.ok(achar("Já foi revisada? Conferir de novo"));
  assert.equal(achar("Exportar meus dados"), undefined); assert.equal(achar("Apagar minha conta"), undefined);
});

test("Conta → Perfil: a pergunta recebe o foco, fala sozinha e o Salvar fica parado; o \"Sim\" leva a confirmação", async () => {
  montar(M.h(M.Perfil, { acc: { id: "conta-ana", name: "Ana", sobrenome: "Teste", email: null, role: "user", via: null, sexo: "feminino", nascimento: null, alturaCm: null, pesoKg: null }, onSalvo() {} }));
  await new Promise((r) => setTimeout(r, 80)); // o efeito que preenche o formulário a partir da conta
  const campo = raiz!.todos().find((e) => e.attrs.id === "pf-nasc") as No & { validity?: { badInput: boolean } };
  campo.validity = { badInput: false }; campo.value = "2012-03-07"; campo.dispatch("input"); await tick();
  const enviar = async () => { raiz!.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await tick(); await tick(); };
  await enviar();
  const pergunta = raiz!.porClasse("conf-idade")[0];
  assert.ok(pergunta, "sem a pergunta");
  await ate(() => focado === pergunta); // o efeito roda depois da pintura
  assert.ok(focado === pergunta, "o foco vai para a confirmação");
  campo.dispatch("Blur"); await tick(); // o foco saindo do campo não traz uma 2ª mensagem
  assert.equal(raiz!.todos().filter((e) => e.getAttribute("role") === "alert").length, 0, texto(raiz!));
  assert.ok(achar("Salvar")!.hasAttribute("disabled"), "Salvar parado com a pergunta aberta");
  await enviar();
  assert.equal(pedidos.filter((x) => x.m === "PATCH").length, 0, "nada enviado sem o Sim");
  M.S.account = { id: "conta-ana" }; M.rascunhoPP.marcarIdade(true); // #659 a pergunta que ficou aberta nos Primeiros passos
  semRede(); await tocar("Sim, tenho");
  assert.equal(nav.mem.has("ciclo:pp-idade"), true, "sem conexão nada foi confirmado");
  pedidos.length = 0; responder = em423;
  await tocar("Sim, tenho");
  assert.deepEqual(pedidos.filter((x) => x.m === "PATCH").map((x) => x.body), [{ nascimento: "2012-03-07", confirmado: true }]);
  assert.equal(nav.mem.has("ciclo:pp-idade"), false, "confirmada aqui, a pergunta dos Primeiros passos está respondida");
});

test("#659 Conta → Perfil: data de 18 ou mais salva responde a pergunta dos Primeiros passos; outro campo ou data apagada, não", async () => {
  M.S.account = { id: "conta-ana" };
  const abrir = async (nascimento: string | null, novo: Record<string, string>) => {
    M.rascunhoPP.prenderIdade(true); M.rascunhoPP.marcarIdade(true);
    responder = (x) => x.p === "/api/account/perfil" ? Response.json({ ok: true, perfil: { nome: "Ana", sobrenome: "Teste", sexo: "feminino", nascimento, alturaCm: 170, pesoKg: null, ...x.body } }) : null;
    montar(M.h(M.Perfil, { acc: { id: "conta-ana", name: "Ana", sobrenome: "Teste", email: null, role: "user", via: null, sexo: "feminino", nascimento, alturaCm: null, pesoKg: null }, onSalvo() {} }));
    await new Promise((r) => setTimeout(r, 80));
    for (const [id, v] of Object.entries(novo)) { const e = raiz!.todos().find((x) => x.attrs.id === id) as No & { validity?: { badInput: boolean } }; e.validity = { badInput: false }; e.value = v; e.dispatch("input"); await tick(); }
    raiz!.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await ate(() => pedidos.some((x) => x.m === "PATCH")); await tick(); await tick();
    pedidos.length = 0;
  };
  await abrir(null, { "pf-alt": "170" });
  assert.equal(M.rascunhoPP.idadePresa(), true, "a altura não fala da idade");
  await abrir(null, { "pf-nasc": "1996-03-07" });
  assert.equal(M.rascunhoPP.idadePresa(), false);
  assert.equal(nav.mem.has("ciclo:pp-idade"), false);
  M.S.account = null;
});

test("Pessoas: faixa com o prazo, aviso junto do selo, confirmação antes de liberar, apagar só depois do prazo e o foco volta à linha", async () => {
  const VENCIDO = Date.UTC(2026, 11, 1, 15, 0);
  let pessoas = [
    { id: "d1", nome: "Administração", role: "owner", emRevisao: false, espelhoAutorizado: false, createdAt: 1, lastSeenAt: 1, eu: true },
    { id: "u1", nome: "Ana", role: "user", emRevisao: true, revisaoAte: ATE, espelhoAutorizado: false, createdAt: 1, lastSeenAt: 1, eu: false },
    { id: "u2", nome: "Bia", role: "user", emRevisao: true, revisaoAte: VENCIDO, espelhoAutorizado: false, createdAt: 1, lastSeenAt: 1, eu: false },
  ];
  responder = (x) => x.p !== "/api/account/people" ? null : Response.json({ fase: null, vagas: { texto: "2 de 5 vagas", pendentes: 0, livres: 3, cheio: false }, motivo: null, separada: true, people: pessoas, invites: [], log: [] });
  nav.loc.hash = "#conta/pessoas";
  montar(M.h(M.Pessoas, {}));
  await ate(() => /2 contas em revisão/.test(texto(raiz!)));
  assert.match(texto(raiz!), /2 contas em revisão, decidir até 01\/12/);
  const linha = () => raiz!.porClasse("pp-pessoa").find((e) => texto(e).startsWith("Ana"))!;
  assert.match(texto(linha()), /^Anatreinoem revisãoIdade abaixo de 18 informada nesta conta: o uso está pausado\./, "o aviso logo abaixo do selo");
  assert.match(texto(linha()), /Libere só se a pessoa disser que errou e confirmar que tem 18 ou mais\. Não peça documento\./);
  assert.equal(achar("Autorizar espelho"), undefined, "conta em revisão não recebe o espelho");
  // #635 sem reset de acesso durante a revisão: a linha diz por quê e qual é a saída
  assert.equal(achar("Resetar o acesso de Ana"), undefined, "o link de reset deixaria apagar antes do prazo");
  assert.match(texto(linha()), /Sem reset de acesso durante a revisão\. Se a pessoa perdeu o acesso e confirmar que tem 18 ou mais, libere e então resete\./);
  assert.match(texto(linha()), /Pode apagar a partir de 01\/01 às 12:00\./);
  assert.equal(achar("Apagar a conta de Ana"), undefined, "antes do prazo não há botão");
  pedidos.length = 0;
  await tocar("Liberar a conta de Ana");
  assert.equal(pedidos.length, 0, "liberar pede confirmação");
  await ate(() => !!focado && /Liberar a conta de Ana\?/.test(texto(focado)));
  assert.ok(focado && /Liberar a conta de Ana\?/.test(texto(focado)), "o foco vai para a pergunta");
  await tocar("Cancelar");
  await ate(() => focado === linha());
  assert.ok(focado === linha()); // (assert.equal de nós do DOM faria um diff gigante ao falhar)
  await tocar("Liberar a conta de Ana");
  focado = null;
  pessoas = pessoas.map((p) => p.id === "u1" ? { ...p, emRevisao: false, revisaoAte: undefined as unknown as number } : p);
  await tocar("Sim, liberar");
  await ate(() => focado === linha());
  assert.deepEqual(pedidos.filter((x) => x.m === "PUT").map((x) => [x.p, x.body]), [["/api/account/people/u1/revisao", { decisao: "liberar" }]]);
  assert.ok(focado === linha(), "depois de liberar, o foco fica na linha da pessoa");
  assert.match(texto(raiz!), /1 conta em revisão/);
  pedidos.length = 0; focado = null;
  assert.ok(achar("Apagar a conta de Bia")!.hasAttribute("disabled"), "sem marcar a confirmação, parado");
  const caixa = raiz!.todos().find((e) => e.localName === "input" && e.attrs.type === "checkbox") as No & { checked?: boolean };
  assert.match(texto(caixa.parentNode!), /não há cópia dos dados pedida e não entregue/);
  caixa.checked = true; caixa.dispatch("change"); await tick(); await tick();
  await tocar("Apagar a conta de Bia");
  assert.equal(pedidos.length, 0, "o 1º toque só arma");
  await new Promise((r) => setTimeout(r, 450)); // #432 o 2º toque colado (< 400 ms) não vale
  pessoas = pessoas.filter((p) => p.id !== "u2");
  await tocar("Toque de novo para apagar");
  await ate(() => !!focado);
  assert.deepEqual(pedidos.filter((x) => x.m === "DELETE").map((x) => [x.p, x.body]), [["/api/account/people/u2/revisao", { confirm: "APAGAR", semCopiaPendente: true }]]);
  assert.equal(texto(focado!), "Pessoas", "a linha sumiu: o foco vai para o título");
});

// a casca (main.tsx e app.tsx) não monta no mini-dom: as duas linhas que a seguram são conferidas no fonte (como em conta-332)
test("casca: sem rede a conta marcada vai para o aviso sem desenhar o treino, e a faixa de regenerar não aparece nela nem em #entrar", () => {
  const fonte = (f: string) => readFileSync(join(WEB, "src", f), "utf8");
  assert.ok(fonte("main.tsx").includes('else if (souContaEmRevisao()) paraEntrar("revisao");'));
  assert.ok(fonte("app.tsx").includes('const stale = planIsStale() && !pendente && !souContaEmRevisao() && route.screen !== "entrar";'));
  assert.ok(fonte("app.tsx").includes("if (presa) return null;"));
});
