// #620/#621 no app, renderizado de verdade (Preact + DOM mínimo): a tela da conta em exclusão ou bloqueada (data, desfazer, exportar,
// só o Google, sem rede), a consulta pública do pedido (o código não fica em lugar nenhum), o alerta e o espelho em Pessoas e o
// pedido aberto pelo contato. Tudo fictício.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#hoje");
let focado: No | null = null;
No.prototype.focus = function () { focado = this; };

type Pedido = { m: string; p: string; conta: string | null; body: any; init: RequestInit };
const pedidos: Pedido[] = [];
let responder: (p: Pedido) => Response | null = () => null;
(globalThis as any).fetch = async (p: string, init: RequestInit = {}) => {
  const x = { m: init.method ?? "GET", p, conta: (init.headers as Record<string, string> | undefined)?.["X-Ciclo-Conta"] ?? null, body: init.body ? JSON.parse(String(init.body)) : null, init };
  pedidos.push(x);
  return responder(x) ?? Response.json({ ok: true });
};

let M: any, pacote = "";
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-620-"));
  pacote = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { api, flush, send, queue, perfilDaConta, souContaEmRevisao, ehContaEmRevisao } from "./src/lib/api/index.ts";
      export { Carencia, situacao } from "./src/screens/entrar/carencia.tsx";
      export { Pedido, textoDoPedido } from "./src/screens/entrar/pedido.tsx";
      export { default as Entrar } from "./src/screens/entrar/index.tsx";
      export { Pessoas } from "./src/screens/conta/pessoas.tsx";
      export { PedidoCanal, consequencia, acoesDaPessoa } from "./src/screens/conta/pedido-canal.tsx";
      export { avisarFimDoBloqueio } from "./src/lib/ambiente.ts";
      export { S } from "./src/lib/store/index.ts";
      export { Faixa } from "./src/lib/faixa/index.tsx";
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
const T = () => texto(raiz!);
const achar = (rotulo: string) => raiz!.todos().filter((e) => e.localName === "button" || e.localName === "a").find((e) => texto(e).startsWith(rotulo));
const tocar = async (rotulo: string) => { const b = achar(rotulo); assert.ok(b, `botão "${rotulo}" não existe em: ${T()}`); b.click(); await tick(); await tick(); };
const porId = (id: string) => raiz!.todos().find((e) => e.attrs.id === id) as No & { value: string };
const mudar = async (id: string, v: string, ev = "change") => { const c = porId(id); assert.ok(c, id); c.value = v; c.dispatch(ev); await tick(); await tick(); };
const enviar = async () => { raiz!.todos().find((e) => e.localName === "form")!.dispatch("Submit"); await tick(); await tick(); await tick(); };
const marca = () => nav.mem.get("ciclo:v1:revisao");
beforeEach(() => { pedidos.length = 0; responder = () => null; focado = null; nav.loc.hash = "#hoje"; });


const ATE = Date.UTC(2099, 0, 8, 15, 0);
const pedido = (o: object = {}) => ({ id: "p1", tipo: "eliminar_conta", estado: "em_carencia", codigo: "ab".repeat(16), executarEm: ATE, origem: "app", recebidoEm: null, ...o });
let cookie = "conta-ana", lista: any = {}, conta: Response | null = null;
const servidor = (x: Pedido) => x.p === "/api/titular/pedidos" ? Response.json(lista)
  : x.p === "/api/account" ? conta?.clone() ?? Response.json({ account: { id: cookie, name: "Ana", email: "ana.teste@exemplo.test", role: "user" }, emRevisao: false, carenciaAte: ATE })
  : x.p === "/auth/legal" ? Response.json({ controlador: { email: "contato@exemplo.test" } }) : null;
const abrir = async (l: object) => { cookie = "conta-ana"; conta = null; lista = { desfazerCom: "agora", pedidos: [pedido()], ...l }; responder = servidor; montar(M.h(M.Carencia, { volta: "#semana" })); await ate(() => !!raiz!.todos().find((e) => e.localName === "h1")); };

test("423 em carência ou bloqueada: marca o aparelho sem data, abre a tela certa por cima de outro modo e sai quando a conta volta", async () => {
  for (const code of ["conta_em_carencia", "conta_bloqueada"]) {
    nav.loc.hash = "#entrar?modo=aceite&volta=%23semana";
    responder = () => Response.json({ error: "parada", code, executarEm: ATE }, { status: 423 });
    await assert.rejects(() => M.api("GET", "/api/state"), (e) => M.ehContaEmRevisao(e));
    assert.equal(nav.loc.hash, "#entrar?modo=carencia&volta=%23semana");
    assert.equal(marca(), '"carencia"');
    assert.equal(M.souContaEmRevisao(), true);
    responder = () => Response.json({ account: {}, emRevisao: false, bloqueadoAte: ATE }); await M.api("GET", "/api/account");
    assert.equal(marca(), '"carencia"', "a conta ainda está parada");
    responder = () => Response.json({ account: {}, emRevisao: false }); await M.api("GET", "/api/account");
    assert.equal(marca(), "false");
  }
  nav.loc.hash = "#pedido";
  responder = () => Response.json({ error: "parada", code: "conta_em_carencia" }, { status: 423 });
  await assert.rejects(() => M.api("GET", "/api/state"));
  assert.equal(nav.loc.hash, "#pedido", "a consulta pública segue aberta");
  responder = () => Response.json({ error: "espere", code: "trava_recuperacao" }, { status: 423 }); nav.loc.hash = "#conta/seguranca";
  await assert.rejects(() => M.api("GET", "/api/x"), (e) => !M.ehContaEmRevisao(e));
  assert.equal(nav.loc.hash, "#conta/seguranca", "outro 423 não é conta parada");
});

test("a fila espera a conta voltar: nada é descartado com a conta em carência ou bloqueada", async () => {
  M.perfilDaConta.atual = () => "conta-ana";
  responder = () => { throw new TypeError("Failed to fetch"); };
  await M.send("PUT", "/api/water/2026-12-20", { ml: 200 });
  assert.equal(M.queue.length, 1);
  for (const code of ["conta_em_carencia", "conta_bloqueada"]) {
    responder = () => Response.json({ error: "parada", code }, { status: 423 });
    await M.flush();
    assert.equal(M.queue.length, 1, code);
  }
  responder = () => null; await M.flush();
  assert.equal(M.queue.length, 0);
  M.perfilDaConta.atual = () => null;
});

test("conta em carência: a data, a conta, exportar, o código e sair; desfazer age só na conta exibida e continua para onde ia", async () => {
  await abrir({});
  assert.match(T(), /Sua conta será apagada em 08\/01 às 12:00/);
  assert.match(T(), /ana\.teste@exemplo\.test/);
  assert.doesNotMatch(T(), /chegou pelo nosso contato/);
  assert.equal(achar("Exportar meus dados")!.getAttribute("href"), "/api/account/export?conta=conta-ana");
  assert.ok(T().includes("ab".repeat(16))); assert.ok(achar("Sair"));
  await ate(() => focado?.localName === "h1"); assert.equal(focado?.localName, "h1");
  pedidos.length = 0;
  await tocar("Desfazer a exclusão"); await ate(() => /Exclusão desfeita/.test(T()));
  assert.deepEqual(pedidos.filter((x) => x.m === "POST").map((x) => [x.p, x.conta]), [["/api/titular/pedidos/p1/desfazer", "conta-ana"]]);
  assert.ok(achar("Continuar"));
});

test("desfazer com 503 tente_de_novo: diz que nada mudou e oferece Tentar de novo, que age de novo", async () => {
  await abrir({});
  let falha = true;
  responder = (x) => x.m === "POST" && falha ? Response.json({ error: "não deu", code: "tente_de_novo", msg_humana: true }, { status: 503 }) : servidor(x);
  await tocar("Desfazer a exclusão"); await ate(() => /Nada mudou/.test(T()));
  assert.match(T(), /Não deu para desfazer agora\. Nada mudou: a exclusão continua marcada\./);
  assert.match(T(), /Sua conta será apagada em/, "a data continua na tela");
  falha = false; pedidos.length = 0;
  await tocar("Tentar de novo"); await ate(() => /Exclusão desfeita/.test(T()));
  assert.deepEqual(pedidos.filter((x) => x.m === "POST").map((x) => x.p), ["/api/titular/pedidos/p1/desfazer"]);
});

test("a passkey deixou de existir no Face ID (401 entrar, sem sessão): vai entrar de novo; passkey não reconhecida fica na tela", async () => {
  let codigo: string | undefined = "x";
  const recusa = (x: Pedido) => x.m === "POST" ? Response.json({ error: "não reconhecida", code: codigo, msg_humana: true }, { status: 401 }) : servidor(x);
  await abrir({ desfazerCom: "passkey" }); nav.loc.hash = "#entrar?modo=carencia&volta=%23semana"; responder = recusa;
  await tocar("Desfazer a exclusão com Face ID"); await ate(() => /Não reconhecida/.test(T()));
  assert.match(T(), /Não reconhecida/); assert.equal(nav.loc.hash, "#entrar?modo=carencia&volta=%23semana");
  codigo = "entrar";
  await tocar("Desfazer a exclusão com Face ID"); await ate(() => nav.loc.hash === "#entrar?volta=%23semana");
  assert.equal(nav.loc.hash, "#entrar?volta=%23semana");
  assert.doesNotMatch(T(), /desfeita/);
});

test("pedido que chegou pelo contato: diz o dia e chama para desfazer se não foi a pessoa", async () => {
  await abrir({ pedidos: [pedido({ origem: "canal", recebidoEm: Date.UTC(2098, 11, 30, 3) })] });
  assert.match(T(), /chegou pelo nosso contato em 30\/12, em seu nome\. Não foi você\? Desfaça agora/);
});

test("só o Google: com passkey, desfazer pede o Face ID; sem passkey, não há botão, e o código e o contato são o caminho", async () => {
  await abrir({ desfazerCom: "passkey" });
  assert.ok(achar("Desfazer a exclusão com Face ID")); assert.match(T(), /O Google sozinho não desfaz/);
  await abrir({ desfazerCom: "canal" });
  assert.equal(achar("Desfazer a exclusão"), undefined);
  assert.match(T(), /O Google sozinho não desfaz/); assert.match(T(), /código de recuperação/);
  assert.match(achar("contato@exemplo.test")!.getAttribute("href")!, /^mailto:contato@exemplo\.test/);
  assert.ok(achar("Exportar meus dados")); assert.ok(achar("Sair"));
});

test("bloqueada a pedido: até quando, que nada é apagado, liberar antes; começou ou falhou: sem volta e com o contato", async () => {
  await abrir({ pedidos: [], bloqueadoAte: ATE });
  assert.match(T(), /Sua conta está bloqueada até 08\/01/); assert.match(T(), /Nada é apagado, e a conta volta sozinha/);
  await tocar("Liberar minha conta"); await ate(() => /Conta liberada/.test(T()));
  assert.deepEqual(pedidos.filter((x) => x.m === "POST").map((x) => x.p), ["/api/titular/bloqueio/liberar"]);
  for (const [estado, frase] of [["executando", /já começou/], ["falhou", /não terminou/]] as const) {
    await abrir({ pedidos: [pedido({ estado })] });
    assert.match(T(), frase); assert.equal(achar("Desfazer"), undefined); assert.ok(achar("contato@exemplo.test"));
  }
  const s = M.situacao({ pedido: pedido({ executarEm: 1000 }), bloqueadoAte: null }, 2000);
  assert.deepEqual([s.volta, s.titulo], [true, "O prazo para apagar a sua conta acabou"]);
});

test("administração que entrou por código (sem /api/account): vê a data e desfaz; o exportar explica o que falta", async () => {
  cookie = "conta-ana"; lista = { desfazerCom: "agora", pedidos: [pedido()] };
  conta = Response.json({ error: "confirme", code: "reauth" }, { status: 403 }); responder = servidor;
  montar(M.h(M.Carencia, { volta: "#hoje" })); await ate(() => /será apagada/.test(T()));
  assert.ok(achar("Desfazer a exclusão")); assert.match(T(), /Para exportar, entre com a passkey/);
});

test("sem rede numa conta marcada: o aviso e o sair; outra conta no cookie não é mexida", async () => {
  responder = () => Response.json({ error: "parada", code: "conta_em_carencia" }, { status: 423 });
  await assert.rejects(() => M.api("GET", "/api/state"));
  responder = () => { throw new TypeError("Failed to fetch"); };
  montar(M.h(M.Carencia, { volta: "#hoje" })); await ate(() => /Sua conta está parada/.test(T()));
  assert.match(T(), /Sua conta está parada/); assert.ok(achar("Sair")); assert.equal(achar("Desfazer"), undefined);

  await abrir({});
  responder = (x) => x.m === "POST" ? Response.json({ error: "mudou", code: "sem_volta" }, { status: 409 }) : servidor(x);
  cookie = "conta-bia";
  await tocar("Desfazer a exclusão"); await ate(() => /A conta mudou/.test(T()));
  assert.match(T(), /A conta mudou/); assert.equal(achar("Desfazer"), undefined);
});

test("#pedido: o código vai só no corpo do POST, sem cookie, e não fica na URL, no título nem no aparelho", async () => {
  const codigo = "0123456789abcdef".repeat(2);
  nav.loc.hash = "#pedido/" + codigo;
  const titulo = (document as any).title;
  montar(M.h(M.Entrar, { route: { screen: "pedido", parts: [codigo], query: {} } }));
  await ate(() => !!porId("pd-cod")); await ate(() => nav.loc.hash === "#pedido");
  assert.equal(nav.loc.hash, "#pedido", "um código colado no endereço sai na hora");
  assert.equal(porId("pd-cod").value || "", "", "e não é usado");
  assert.equal(porId("pd-cod").getAttribute("name"), null); assert.equal(porId("pd-cod").getAttribute("autocomplete"), "off");
  responder = (x) => x.p === "/api/titular/status" ? Response.json({ estado: "comprovado", dia: "2026-12-10" }) : null;
  pedidos.length = 0;
  await mudar("pd-cod", ` ${codigo.toUpperCase().slice(0, 16)} ${codigo.slice(16)} `, "input"); await enviar();
  await ate(() => /Concluída em 10\/12\/2026/.test(T()));
  assert.match(T(), /Concluída em 10\/12\/2026/);
  const req = pedidos.filter((x) => x.p.includes("titular"));
  assert.deepEqual(req.map((x) => [x.m, x.p, x.body, x.init.credentials]), [["POST", "/api/titular/status", { codigo }, "omit"]]);
  assert.ok(!nav.loc.hash.includes(codigo)); assert.equal((document as any).title, titulo);
  assert.ok(![...nav.mem.values()].some((v) => v.toLowerCase().includes(codigo)));
});

test("#pedido: inexistente e expirado dão a mesma frase; código torto nem sai do aparelho; muitas tentativas avisam", async () => {
  assert.deepEqual(M.textoDoPedido({ estado: null, dia: null }), M.textoDoPedido({ estado: "expirado", dia: "2026-12-10" }));
  for (const estado of ["em_carencia", "cancelado", "executando", "executado", "falhou", "comprovado"]) assert.match(M.textoDoPedido({ estado, dia: "2026-12-10" })[0], /10\/12\/2026/);
  montar(M.h(M.Pedido, {}));
  await mudar("pd-cod", "abc", "input"); pedidos.length = 0; await enviar();
  assert.match(T(), /32 caracteres/); assert.equal(pedidos.length, 0);
  for (const [status, frase] of [[429, /tentativa|Espere|espere/], [500, /./]] as const) {
    responder = () => Response.json({ error: "x" }, { status });
    await mudar("pd-cod", "a".repeat(32), "input"); await enviar(); await ate(() => raiz!.todos().some((e) => e.getAttribute("role") === "alert"));
    assert.match(T(), frase); assert.doesNotMatch(T(), /Não achamos/);
  }
});

const pessoa = (o: object = {}) => ({ id: "u1", nome: "Ana", role: "user", emRevisao: false, espelhoAutorizado: false, createdAt: 1, lastSeenAt: 1, eu: false, ...o });
test("Pessoas: pedidos atrasados em destaque sem dizer de quem; o espelho só na conta de treino do dono", async () => {
  const people = [pessoa({ id: "d1", nome: "Administração", role: "owner", eu: true }), pessoa({ nome: "Treino da Dona", podeEspelho: true }), pessoa({ id: "u2", nome: "Bia" }), pessoa({ id: "u3", nome: "Caio", espelhoAutorizado: true })];
  const corpo = { fase: null, vagas: { texto: "2 de 5 vagas", pendentes: 0, livres: 3, cheio: false }, motivo: null, separada: true, people, invites: [], log: [] };
  let extra: object = { pedidosAtrasados: 2, pedidosAtrasadosDias: 3 };
  responder = (x) => x.p === "/api/account/people" ? Response.json({ ...corpo, ...extra }) : null;
  montar(M.h(M.Pessoas, {})); await ate(() => /atrasados/.test(T()));
  const alerta = raiz!.todos().find((e) => e.getAttribute("role") === "alert")!;
  assert.match(texto(alerta), /2 pedidos de exclusão atrasados, o mais antigo há 3 dias/);
  assert.doesNotMatch(texto(alerta), /Ana|Bia|Caio|Dona/);
  const linha = (n: string) => texto(raiz!.porClasse("pp-pessoa").find((e) => texto(e).startsWith(n))!);
  assert.match(linha("Treino da Dona"), /Autorizar espelho/);
  assert.doesNotMatch(linha("Bia"), /espelho/i);
  assert.match(linha("Caio"), /Desligar espelho/, "uma marca antiga ainda pode ser desligada");
  extra = { pedidosAtrasados: 0, pedidosAtrasadosDias: 0 };
  montar(M.h(M.Pessoas, {})); await ate(() => /Registro de administração/.test(T()));
  assert.doesNotMatch(T(), /atrasado/);
});

test("pedido pelo contato: sem prova não anda, a consequência com a data vem antes, e só o tipo, a prova e o dia são enviados", async () => {
  let relidas = 0;
  montar(M.h(M.PedidoCanal, { pessoas: [pessoa(), pessoa({ id: "d1", nome: "Administração", role: "owner" })], onFeito: async () => { relidas++; } }));
  assert.doesNotMatch(texto(porId("pc-conta")), /Administração/);
  await mudar("pc-conta", "u1"); await mudar("pc-acao", "eliminar_conta"); await enviar();
  assert.match(T(), /só o e-mail não basta/); assert.equal(achar("Marcar para apagar"), undefined);
  await mudar("pc-prova", "segundo_canal");
  await mudar("pc-dia", "2099-01-01", "input"); await enviar();
  assert.match(T(), /não pode ser no futuro/);
  await mudar("pc-dia", "2026-01-02", "input"); await enviar();
  assert.match(T(), /Os aparelhos de Ana saem agora/); assert.match(T(), /sem volta/); assert.match(T(), /pode desfazer/);
  assert.equal(pedidos.length, 0, "nada antes de confirmar");
  assert.equal(raiz!.todos().filter((e) => e.localName === "textarea" || e.attrs.type === "file" || e.attrs.type === "text").length, 0, "não há onde escrever nem anexar");
  responder = (x) => x.p.endsWith("/pedido") ? Response.json({ ok: true, executarEm: ATE, codigo: "cd".repeat(16) }, { status: 201 }) : null;
  await tocar("Marcar para apagar"); await ate(() => /será apagada em/.test(T()));
  assert.deepEqual(pedidos.map((x) => [x.m, x.p, x.body]), [["POST", "/api/account/people/u1/pedido", { tipo: "eliminar_conta", prova: "segundo_canal", recebidoEm: "2026-01-02" }]]);
  assert.ok(T().includes("cd".repeat(16)), "o código para mandar à pessoa"); assert.equal(relidas, 1);
});

test("pedido pelo contato: a data mostrada é a do servidor (48 h no mínimo) e cada conta só oferece o que cabe", () => {
  const agora = Date.UTC(2026, 11, 20, 15), p = pessoa();
  assert.match(M.consequencia(p, "eliminar_conta", "2026-01-02", agora), /Em 22\/12 às 12:00 /);
  assert.match(M.consequencia(p, "bloquear_conta", "2026-12-20", agora), /até 19\/01/);
  assert.equal(M.consequencia(p, "eliminar_conta", "2026-12-21", agora), null);
  assert.deepEqual(M.acoesDaPessoa(p), ["eliminar_conta", "bloquear_conta", "desfazer_exclusao"]);
  assert.deepEqual(M.acoesDaPessoa(pessoa({ canalExclusaoEm: ATE, bloqueadoAte: ATE })), ["desfazer_exclusao"]);
  assert.ok(!M.acoesDaPessoa(pessoa({ bloqueadoAte: ATE, bloqueioRenovado: true })).includes("renovar_bloqueio"));
  assert.ok(!M.acoesDaPessoa(pessoa({ emRevisao: true })).includes("bloquear_conta"));
});

test("bloqueio que acabou sozinho: a faixa avisa uma vez e o servidor é dispensado de repetir", async () => {
  M.S.account = { id: "conta-ana", bloqueioFim: Date.UTC(2026, 11, 20, 15) };
  M.avisarFimDoBloqueio(); M.avisarFimDoBloqueio(); await tick();
  montar(M.h(M.Faixa, {}));
  assert.match(T(), /O bloqueio da conta, pedido pelo contato, acabou em 20\/12/);
  assert.deepEqual(pedidos.map((x) => [x.m, x.p]), [["POST", "/api/titular/bloqueio/liberar"]]);
});
