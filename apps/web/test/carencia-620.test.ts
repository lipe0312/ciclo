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
      export { Pedido, textoDaEspera, textoDoPedido } from "./src/screens/entrar/pedido.tsx";
      export { default as Entrar } from "./src/screens/entrar/index.tsx";
      export { Pessoas } from "./src/screens/conta/pessoas.tsx";
      export { PedidoCanal, avisosDaConta, comEsteNome, consequencia, acoesDaPessoa } from "./src/screens/conta/pedido-canal.tsx";
      export { avisarAmbiente, avisarFimDoBloqueio } from "./src/lib/ambiente.ts";
      export { iniciarAtualizacao } from "./src/lib/atualizar/index.ts";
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
  // ainda sem resposta: nenhuma data é prometida, e desfazer segue ali
  await abrir({ pedidos: [pedido({ origem: "canal", executarEm: null, semData: true })] });
  assert.match(T(), /Pediram para apagar a sua conta/); assert.match(T(), /Ainda não há data\. A conta só sai 48 horas ou mais depois da nossa resposta/);
  assert.doesNotMatch(T(), /será apagada em|prazo .* acabou|\d\d\/\d\d/); assert.ok(achar("Desfazer a exclusão"));
});

test("só o Google: com passkey, desfazer pede o Face ID; sem passkey, não há botão, e o código e o contato são o caminho", async () => {
  await abrir({ desfazerCom: "passkey" });
  assert.ok(achar("Desfazer a exclusão com Face ID")); assert.match(T(), /o Google sozinho não desfaz/);
  await abrir({ desfazerCom: "canal" });
  assert.ok(!achar("Desfazer a exclusão"));
  assert.match(T(), /O Google sozinho não desfaz o que você confirmou no app/); assert.match(T(), /código de recuperação/);
  assert.match(achar("contato@exemplo.test")!.getAttribute("href")!, /^mailto:contato@exemplo\.test/);
  assert.ok(achar("Exportar meus dados")); assert.ok(achar("Sair"));
});

test("só o Google e o pedido veio pelo contato: entrar de novo com ele; com a janela aberta desfaz sem Face ID, e vencida, explica", async () => {
  const doCanal = [pedido({ origem: "canal" })];
  await abrir({ desfazerCom: "google", pedidos: doCanal });
  assert.equal(achar("Entrar de novo com o Google")!.getAttribute("href"), "/auth/google/inicio?intencao=entrar");
  assert.ok(!achar("Desfazer a exclusão")); assert.match(T(), /em até 5 minutos/);
  await abrir({ desfazerCom: "passkey", comGoogle: true, pedidos: doCanal });
  assert.ok(achar("Desfazer a exclusão com Face ID")); assert.match(T(), /Sem a passkey\?/); assert.doesNotMatch(T(), /Google sozinho não desfaz/);
  assert.equal(achar("Entrar de novo com o Google")!.getAttribute("href"), "/auth/google/inicio?intencao=entrar", "perdeu a passkey: o Google também serve");
  await abrir({ desfazerCom: "agora_google", pedidos: doCanal });
  responder = (x) => { if (x.m === "POST") { lista = { ...lista, desfazerCom: "google" }; return Response.json({ error: "confirme", code: "reauth" }, { status: 403 }); } return servidor(x); };
  pedidos.length = 0;
  await tocar("Desfazer a exclusão"); await ate(() => /Passaram os 5 minutos/.test(T()));
  assert.ok(achar("Entrar de novo com o Google")); assert.deepEqual(pedidos.filter((x) => x.p.startsWith("/auth/login")), [], "não chama o Face ID");
  await abrir({ desfazerCom: "agora_google", pedidos: doCanal });
  await tocar("Desfazer a exclusão"); await ate(() => /Exclusão desfeita/.test(T()));
  assert.match(T(), /O uso voltou, como estava/);
});

test("desfeito, mas a conta segue parada por outro motivo: a tela não diz que o uso voltou", async () => {
  for (const [resta, frase] of [["bloqueio", /segue bloqueada a pedido/], ["revisao", /segue em revisão/]] as const) {
    await abrir({});
    responder = (x) => x.m === "POST" ? Response.json({ ok: true, resta }) : servidor(x);
    await tocar("Desfazer a exclusão"); await ate(() => /Exclusão desfeita/.test(T()));
    assert.match(T(), frase); assert.doesNotMatch(T(), /uso voltou|como estava/);
  }
});

test("na carência, 'Consultar um pedido' troca a tela, e voltar volta para a carência", async () => {
  lista = { desfazerCom: "agora", pedidos: [pedido()] }; responder = servidor; cookie = "conta-ana"; conta = null;
  const rota = (screen: string, query = {}) => ({ route: { screen, parts: [], query } });
  const no = document.createElement("div") as unknown as No; if (raiz) M.render(null, raiz); raiz = no;
  M.render(M.h(M.Entrar, rota("entrar", { modo: "carencia" })), no); await ate(() => /será apagada/.test(T()));
  M.render(M.h(M.Entrar, rota("pedido")), no); await ate(() => /Consultar exclusão/.test(T()));
  assert.match(T(), /Consultar exclusão/); assert.doesNotMatch(T(), /será apagada/);
  M.render(M.h(M.Entrar, rota("entrar", { modo: "carencia" })), no); await ate(() => /será apagada/.test(T()));
  assert.match(T(), /Sua conta será apagada/);
});

test("bloqueada a pedido: até quando, que nada é apagado, liberar antes; começou ou falhou: sem volta e com o contato", async () => {
  await abrir({ pedidos: [], bloqueadoAte: ATE });
  assert.match(T(), /Sua conta está bloqueada até 08\/01 às 12:00/); assert.match(T(), /Nada é apagado, e a conta volta sozinha/);
  await tocar("Liberar minha conta"); await ate(() => /Conta liberada/.test(T()));
  assert.deepEqual(pedidos.filter((x) => x.m === "POST").map((x) => x.p), ["/api/titular/bloqueio/liberar"]);
  for (const [estado, frase] of [["executando", /já começou/], ["falhou", /não terminou/]] as const) {
    await abrir({ pedidos: [pedido({ estado })] });
    assert.match(T(), frase); assert.ok(!achar("Desfazer")); assert.ok(achar("contato@exemplo.test"));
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
  assert.match(T(), /Sua conta está parada/); assert.ok(achar("Sair")); assert.ok(!achar("Desfazer"));

  await abrir({});
  responder = (x) => x.m === "POST" ? Response.json({ error: "mudou", code: "sem_volta" }, { status: 409 }) : servidor(x);
  cookie = "conta-bia";
  await tocar("Desfazer a exclusão"); await ate(() => /A conta mudou/.test(T()));
  assert.match(T(), /A conta mudou/); assert.ok(!achar("Desfazer"));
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
  await mudar("pd-cod", ` ${codigo.toUpperCase().slice(0, 16)} ${codigo.slice(16)} `, "input");
  assert.equal(porId("pd-cod").value, codigo.toUpperCase().slice(0, 16) + codigo.slice(16), "colado ou digitado, o campo tira os espaços"); await enviar();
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
  assert.match(M.textoDoPedido({ estado: "em_carencia", dia: "2026-12-10" })[1], /pelo contato.*só sai 48 horas ou mais depois da nossa resposta/);
  montar(M.h(M.Pedido, {}));
  await mudar("pd-cod", "abc", "input"); pedidos.length = 0; await enviar();
  assert.match(T(), /32 caracteres/); assert.equal(pedidos.length, 0);
  assert.equal(M.textoDaEspera("42"), "Muitas tentativas. Tente de novo em 42 s."); assert.equal(M.textoDaEspera("600"), "Muitas tentativas. Tente de novo em 10 min.");
  assert.doesNotMatch(M.textoDaEspera(null), /NaN|null/);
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
  assert.ok(T().indexOf("Pedido pelo contato") < T().indexOf("Cada pessoa tem o próprio perfil"), "o pedido pelo contato vem antes da lista de contas");
  extra = { pedidosAtrasados: 0, pedidosAtrasadosDias: 0 };
  montar(M.h(M.Pessoas, {})); await ate(() => /Registro de administração/.test(T()));
  assert.doesNotMatch(T(), /atrasado/);
});

const livre = { impede: { renovar_bloqueio: { code: "sem_bloqueio", erro: "esta conta não está bloqueada" } }, exclusaoEm: null, naoAntes: null };
const hojeSP = (menos = 0) => new Date(Date.now() - menos * 86400e3 - 3 * 3600e3).toISOString().slice(0, 10);
const comOpcoes = (op: object, outro: (x: Pedido) => Response | null = () => null) => (x: Pedido) => x.p.endsWith("/pedido/conferir") ? Response.json(op) : outro(x);
const escolher = async (id: string, email = "ana@exemplo.test") => { await mudar("pc-conta", id); await mudar("pc-email", email, "input"); await enviar(); await ate(() => !!porId("pc-acao")); };
const alertas = () => raiz!.todos().filter((e) => e.getAttribute("role") === "alert").map(texto).join(" ");

test("pedido pelo contato: sem o e-mail e sem prova não anda, a consequência com a data vem antes, e só o necessário é enviado", async () => {
  let relidas = 0;
  responder = comOpcoes(livre);
  montar(M.h(M.PedidoCanal, { pessoas: [pessoa(), pessoa({ id: "d1", nome: "Administração", role: "owner" })], onFeito: async () => { relidas++; } }));
  await ate(() => focado?.attrs.id === "pc-conta"); assert.equal(focado?.attrs.id, "pc-conta", "ao abrir, o foco vai ao primeiro campo");
  assert.doesNotMatch(texto(porId("pc-conta")), /Administração/); assert.match(texto(porId("pc-conta")), /último acesso/);
  await mudar("pc-conta", "u1"); await enviar();
  assert.match(alertas(), /Digite o e-mail do cadastro/); assert.deepEqual(pedidos, [], "só escolher a conta não consulta nada");
  assert.ok(!porId("pc-acao") && !porId("pc-prova"));
  responder = (x) => x.p.endsWith("/conferir") ? Response.json({ error: "o e-mail digitado não confere", code: "email_nao_confere", msg_humana: true }, { status: 400 }) : null;
  await mudar("pc-email", "outra@exemplo.test", "input"); await enviar(); await ate(() => /não confere/.test(alertas()));
  assert.match(alertas(), /não confere/); assert.ok(!porId("pc-acao"), "sem conferir, nada da conta aparece"); await ate(() => focado?.getAttribute("role") === "alert"); assert.equal(focado?.getAttribute("role"), "alert");
  responder = comOpcoes(livre); pedidos.length = 0;
  await escolher("u1"); await ate(() => focado?.attrs.id === "pc-acao"); assert.equal(focado?.attrs.id, "pc-acao", "conferida, o foco vai ao pedido");
  assert.deepEqual(pedidos.map((x) => [x.m, x.p, x.body]), [["POST", "/api/account/people/u1/pedido/conferir", { email: "ana@exemplo.test" }]], "o e-mail vai no corpo, não no endereço");
  await mudar("pc-email", "ana2@exemplo.test", "input"); assert.ok(!porId("pc-acao"), "mudou o e-mail: confere de novo");
  await escolher("u1"); pedidos.length = 0;
  await mudar("pc-acao", "eliminar_conta"); await enviar();
  assert.match(alertas(), /só o e-mail não basta/); assert.ok(!achar("Marcar para apagar"));
  await mudar("pc-prova", "segundo_canal");
  for (const [d, frase] of [["2099-01-01", /não pode ser no futuro/], [hojeSP(20), /mais de 15 dias/]] as const) { await mudar("pc-dia", d, "input"); await enviar(); assert.match(alertas(), frase); }
  await mudar("pc-dia", hojeSP(5), "input"); await enviar();
  assert.match(T(), /Os aparelhos de Ana saem agora/); assert.match(T(), /sem volta/); assert.match(T(), /pode desfazer/); assert.doesNotMatch(T(), /passa dos 15 dias/);
  await tocar("Cancelar"); await ate(() => focado?.attrs.id === "pc-ver"); assert.equal(focado?.attrs.id, "pc-ver", "ao cancelar, o foco volta ao botão");
  await enviar();
  let parou = 0;
  raiz!.porClasse("pc-confirma")[0]!.dispatch("keydown", { key: "Escape", preventDefault() {}, stopPropagation() { parou++; } } as any); await tick(); await tick();
  assert.ok(!achar("Marcar para apagar"), "Esc fecha a confirmação"); assert.equal(parou, 1, "e só ela"); assert.ok(porId("pc-acao"));
  await mudar("pc-dia", hojeSP(14), "input"); await enviar();
  assert.match(T(), /passa dos 15 dias do pedido/); assert.match(T(), /Explique o atraso na resposta/);
  assert.deepEqual(pedidos, [], "nada é escrito antes de confirmar");
  assert.equal(raiz!.todos().filter((e) => e.localName === "textarea" || e.attrs.type === "file" || e.attrs.type === "text").length, 0, "não há onde escrever sobre a pessoa nem anexar");
  responder = comOpcoes(livre, (x) => x.p.endsWith("/pedido") ? Response.json({ ok: true, naoAntes: ATE, codigo: "cd".repeat(16) }, { status: 201 }) : null);
  await tocar("Marcar para apagar"); await ate(() => /está parada/.test(T()));
  assert.match(T(), /Falta responder: ela sai 48 horas ou mais depois, nunca antes de 08\/01 às 12:00/);
  assert.deepEqual(pedidos.filter((x) => x.m === "POST").map((x) => [x.p, x.body]), [["/api/account/people/u1/pedido", { tipo: "eliminar_conta", prova: "segundo_canal", email: "ana@exemplo.test", recebidoEm: hojeSP(14) }]]);
  assert.equal(relidas, 1); assert.ok(!porId("pc-email"), "o e-mail digitado não fica na tela");
});

test("ao escolher a conta já aparece o que impede; num 409 a confirmação dá lugar ao erro", async () => {
  const espera = "A pessoa desfez uma exclusão desta conta: outra pelo contato só a partir de 20/01 às 10:00. Sem acesso? Use Resetar acesso: a pessoa entra e pede no app.";
  responder = comOpcoes({ ...livre, impede: { ...livre.impede, eliminar_conta: { code: "canal_em_espera", erro: espera } } });
  montar(M.h(M.PedidoCanal, { pessoas: [pessoa(), pessoa({ id: "u2", nome: " ANA " }), pessoa({ id: "u3", nome: "Bia" })], onFeito: async () => {} }));
  await escolher("u1");
  assert.match(T(), /outra pelo contato só a partir de 20\/01/); assert.match(T(), /Há 2 contas com o nome Ana/); assert.ok(!achar("Marcar para apagar"));
  assert.doesNotMatch(texto(porId("pc-acao")), /Apagar a conta/, "nem com outra prova");
  responder = comOpcoes(livre); await escolher("u1");
  await mudar("pc-acao", "eliminar_conta"); await mudar("pc-prova", "representante_legal"); await enviar(); assert.ok(achar("Marcar para apagar"));
  responder = comOpcoes({ impede: { eliminar_conta: { code: "pedido_em_andamento", erro: "esta conta já tem uma exclusão marcada para 08/01 às 12:00: a data não muda" } }, exclusaoEm: ATE, naoAntes: null },
    (x) => x.p.endsWith("/pedido") ? Response.json({ error: "esta conta já tem uma exclusão marcada", code: "pedido_em_andamento", msg_humana: true }, { status: 409 }) : null);
  await tocar("Marcar para apagar"); await ate(() => /já tem uma exclusão marcada/.test(alertas()));
  assert.ok(!achar("Marcar para apagar"), "a confirmação sai");
  assert.equal(focado?.getAttribute("role"), "alert");
  await ate(() => !!porId("pc-acao")); assert.match(T(), /marcada para 08\/01 às 12:00: a data não muda/);
  await escolher("u3"); assert.doesNotMatch(T(), /contas com o nome/);
});

test("falta responder: a resposta pronta com data, código e como desfazer, em destaque até marcar", async () => {
  const r = { assunto: "exclusao", prova: "procuracao", ate: ATE, codigo: "cd".repeat(16), recebidoEm: Date.UTC(2098, 11, 30, 3) };
  let people = [pessoa({ canalExclusaoEm: ATE, responder: [r] }), pessoa({ id: "u2", nome: "Bia" })];
  responder = (x) => x.p === "/api/account/people" ? Response.json({ fase: null, vagas: { texto: "2 de 5 vagas", pendentes: 0, livres: 3, cheio: false }, motivo: null, separada: true, people, invites: [], log: [], pedidosAtrasados: 1, pedidosAtrasadosDias: 0 })
    : x.p.endsWith("/respondido") ? (people = [pessoa({ canalExclusaoEm: ATE })], Response.json({ ok: true })) : null;
  montar(M.h(M.Pessoas, {})); await ate(() => /Falta responder/.test(T()));
  assert.match(T(), /^1 pedido de exclusão atrasado/, "atrasados em primeiro"); assert.match(T(), /docs\/18-direitos-do-titular\.md/);
  await tocar("Ver a resposta pronta"); await ate(() => !!raiz!.porClasse("pc-texto").length);
  const t = texto(raiz!.porClasse("pc-texto")[0]!);
  for (const x of ["cd".repeat(16), "08/01 às 12:00", "Desfazer a exclusão", "representante com procuração", "30/12/2098"]) assert.ok(t.includes(x), x);
  assert.match(T(), /e-mail do cadastro, mesmo que outra pessoa tenha pedido/); assert.match(T(), /sem isso a conta não é apagada/); assert.match(T(), /só é apagada 48 horas ou mais depois de você marcar/);
  await tocar("Já respondi"); await ate(() => !/Falta responder/.test(T()));
  assert.deepEqual(pedidos.filter((x) => x.m === "POST").map((x) => [x.p, x.body]), [["/api/account/people/u1/pedido/respondido", { assunto: "exclusao" }]]);
  assert.doesNotMatch(T(), /Falta responder/);
});

test("pedido pelo contato: a data mostrada é a do servidor (48 h no mínimo, nunca antes da desfeita) e cada conta só oferece o que cabe", () => {
  const agora = Date.UTC(2026, 11, 20, 15), p = pessoa(), T = (...a: any[]) => M.consequencia(...a)?.texto ?? null;
  assert.match(T(p, "eliminar_conta", "2026-12-06", agora, livre), /48 horas ou mais depois de você marcar “Já respondi”, e nunca antes de 22\/12 às 12:00\./);
  assert.match(T(p, "eliminar_conta", "2026-12-06", agora, { ...livre, naoAntes: agora + 5 * 86400e3 }), /nunca antes de 25\/12 às 12:00\./);
  assert.match(T(p, "bloquear_conta", "", agora, livre), /até 19\/01/);
  for (const d of ["2026-12-21", "2026-01-02"]) assert.equal(T(p, "eliminar_conta", d, agora, livre), null);
  assert.equal(T(pessoa({ createdAt: agora }), "eliminar_conta", "2026-12-19", agora, livre), null, "antes de a conta existir");
  assert.match(T(p, "desfazer_exclusao", "", agora, livre), /O uso volta/);
  assert.doesNotMatch(T(pessoa({ emRevisao: true }), "desfazer_exclusao", "", agora, livre), /O uso volta/);
  assert.doesNotMatch(T(pessoa({ bloqueadoAte: ATE }), "desfazer_exclusao", "", agora, livre), /O uso volta/);
  assert.doesNotMatch(T(pessoa({ emRevisao: true, bloqueadoAte: ATE }), "desfazer_bloqueio", "", agora, livre), /O uso volta/);
  const nao = (code: string) => ({ code, erro: code }), op = (impede: object, o = {}) => ({ ...livre, impede, ...o });
  assert.deepEqual(M.acoesDaPessoa(p, livre), ["eliminar_conta", "bloquear_conta"]);
  assert.deepEqual(M.acoesDaPessoa(pessoa({ canalExclusaoEm: ATE }), op({ eliminar_conta: nao("pedido_em_andamento"), bloquear_conta: nao("pedido_em_andamento"), renovar_bloqueio: nao("pedido_em_andamento") }, { exclusaoEm: ATE })), ["desfazer_exclusao"]);
  assert.deepEqual(M.acoesDaPessoa(pessoa({ bloqueadoAte: ATE, bloqueioRenovado: true }), op({ bloquear_conta: nao("ja_bloqueada"), renovar_bloqueio: nao("bloqueio_ja_renovado") })), ["eliminar_conta", "desfazer_bloqueio"]);
  assert.deepEqual(M.avisosDaConta(op({ bloquear_conta: nao("ja_bloqueada"), renovar_bloqueio: nao("sem_bloqueio"), eliminar_conta: nao("motivo") })), ["Motivo."]);
  assert.equal(M.comEsteNome([p, pessoa({ id: "u2", nome: "aná" }), pessoa({ id: "u3", nome: "Ana", role: "owner" })], p), 2);
});

test("bloqueio que acabou sozinho: a faixa avisa uma vez e o servidor é dispensado de repetir", async () => {
  M.S.account = { id: "conta-ana", bloqueioFim: Date.UTC(2026, 11, 20, 15) };
  M.avisarFimDoBloqueio(); M.avisarFimDoBloqueio(); await tick();
  montar(M.h(M.Faixa, {}));
  assert.match(T(), /O bloqueio da conta, pedido pelo contato, acabou em 20\/12/);
  assert.deepEqual(pedidos.map((x) => [x.m, x.p]), [["POST", "/api/titular/bloqueio/liberar"]]);
});

test("aviso da conta parada: a hora é a mesma do comprovante, com o minuto cortado (#619)", () => {
  const ate = ATE + 30_000, t = (o: object) => M.situacao(o, Date.now()).titulo;
  assert.equal(t({ pedido: pedido({ executarEm: ate }), bloqueadoAte: null }), "Sua conta será apagada em 08/01 às 12:00");
  assert.equal(t({ pedido: null, bloqueadoAte: ate }), "Sua conta está bloqueada até 08/01 às 12:00");
});

test("conta marcada em outro aparelho: o que for salvo espera na fila, e trocar de rota cai no aviso (#619)", async () => {
  M.perfilDaConta.atual = () => "conta-ana"; M.queue.length = 0;
  for (const code of ["conta_em_carencia", "conta_bloqueada"]) {
    nav.loc.hash = "#diario";
    responder = () => Response.json({ error: "parada", code }, { status: 423 });
    assert.equal(await M.send("PUT", "/api/checkin/2026-12-20", { sleepH: 7 }), null, `${code}: salvar não pode se perder calado`);
    assert.deepEqual(M.queue.map((q: any) => [q.path, q.conta]), [["/api/checkin/2026-12-20", "conta-ana"]], code);
    assert.match(nav.loc.hash, /^#entrar\?modo=carencia/);
    M.queue.length = 0;
  }
  // no uso real a confirmação derruba as sessões: o outro aparelho recebe 401, e o que ele salvar também não se perde
  nav.loc.hash = "#diario";
  responder = () => Response.json({ error: "não autorizado", code: "entrar" }, { status: 401 });
  M.perfilDaConta.atual = () => "conta-ana";
  assert.equal(await M.send("PUT", "/api/checkin/2026-12-20", { sleepH: 7 }), null);
  assert.equal(M.queue.length, 1); assert.match(nav.loc.hash, /^#entrar\?/);
  M.queue.length = 0;
  const g = globalThis as any, antes = { add: g.addEventListener, si: g.setInterval, agora: Date.now }, ouvintes: Record<string, (() => void)[]> = {};
  responder = () => Response.json({ version: 1 });
  g.addEventListener = (t: string, f: () => void) => { (ouvintes[t] ??= []).push(f); }; g.setInterval = () => 0;
  try {
    M.iniciarAtualizacao(async () => {}, () => false);
    await tick();
    Date.now = () => antes.agora() + 5000; // fora da janela de 1 s da conferência anterior
    pedidos.length = 0; nav.loc.hash = "#conta/dados/pedidos";
    responder = () => Response.json({ error: "parada", code: "conta_em_carencia" }, { status: 423 });
    for (const f of ouvintes.hashchange ?? []) f();
    await ate(() => /modo=carencia/.test(nav.loc.hash));
    assert.equal(pedidos[0]?.p, "/api/version");
    assert.match(nav.loc.hash, /^#entrar\?modo=carencia&volta=%23conta%2Fdados%2Fpedidos/);
  } finally { g.addEventListener = antes.add; g.setInterval = antes.si; Date.now = antes.agora; }
});

const escritas = () => pedidos.filter((x) => x.m !== "GET").map((x) => x.p);

test("aceite de texto novo: o registro feito com o app aberto fica na fila (#619)", async () => {
  M.perfilDaConta.atual = () => "conta-ana"; M.queue.length = 0; nav.loc.hash = "#diario";
  responder = () => Response.json({ error: "aceite os termos", code: "aceite" }, { status: 403 });
  assert.equal(await M.send("PUT", "/api/checkin/2026-12-20", { sleepH: 7 }), null);
  assert.deepEqual(M.queue.map((q: any) => [q.path, q.conta]), [["/api/checkin/2026-12-20", "conta-ana"]]);
  assert.match(nav.loc.hash, /^#entrar\?modo=aceite/);
  M.queue.length = 0;
});

test("a escrita nova não passa na frente do que ficou esperando na mesma conta; a aparência é à parte (#619)", async () => {
  M.perfilDaConta.atual = () => "conta-ana"; nav.loc.hash = "#treino";
  const sessao = () => ({ method: "POST", path: "/api/sessions", body: { id: "s1" }, conta: "conta-ana" });
  const presa = (x: Pedido) => x.p === "/api/sessions" ? Response.json({ error: "x", code: "aceite" }, { status: 403 }) : null;
  M.queue.length = 0; M.queue.push(sessao()); pedidos.length = 0; responder = presa;
  assert.equal(await M.send("POST", "/api/sessions/s1/sets", { kg: 10 }), null, "a série esperou a sessão");
  assert.deepEqual(M.queue.map((q: any) => q.path), ["/api/sessions", "/api/sessions/s1/sets"]);
  assert.deepEqual(escritas(), ["/api/sessions"], "a série nem saiu do aparelho");
  pedidos.length = 0;
  assert.notEqual(await M.send("PUT", "/api/preferencias", { tema: "lume" }), null, "a aparência não espera os registros");
  assert.ok(escritas().includes("/api/preferencias"));
  // o que é de outra conta, ou uma aparência parada, não segura ninguém
  M.queue.length = 0; M.queue.push({ ...sessao(), conta: "conta-bia" }, { method: "PUT", path: "/api/preferencias", body: {}, conta: "conta-ana" });
  responder = (x) => x.p === "/api/preferencias" ? Response.json({ error: "x" }, { status: 503 }) : null; pedidos.length = 0;
  assert.notEqual(await M.send("PUT", "/api/water/2026-12-20", { ml: 100 }), null);
  M.queue.length = 0;
});

test("ao abrir: o que ficou guardado sai depois do estado e a tela é relida (#619)", async () => {
  M.perfilDaConta.atual = () => "conta-ana"; nav.loc.hash = "#hoje";
  M.queue.length = 0; M.queue.push({ method: "PUT", path: "/api/water/2026-12-20", body: { ml: 200 }, conta: "conta-ana" });
  pedidos.length = 0; responder = (x) => x.p.startsWith("/api/state") ? Response.json({ error: "fora" }, { status: 503 }) : null;
  const doApp = () => pedidos.map((x) => x.p.split("?")[0]).filter((p) => p !== "/api/health");
  M.avisarAmbiente(); await ate(() => doApp().includes("/api/state"));
  assert.equal(M.queue.length, 0);
  assert.deepEqual(doApp(), ["/api/water/2026-12-20", "/api/state"], "enviou e releu");
  await tick(); pedidos.length = 0; M.avisarAmbiente(); await tick(); await tick();
  assert.deepEqual(doApp(), [], "sem nada guardado, nada é pedido");
});
