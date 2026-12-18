// #134 Tela Chat renderizada de verdade (Preact + DOM mínimo, empacotada com o esbuild do repo) no demo, com cada estado de
// IA simulado (?demo&ia=...) e pelo menos 2 IAs por estado: composer (+, microfone, enviar), rascunho sem IA, pedido da
// rotina com mini prompt, chave, ambos com o toggle, rotina de uma IA + chave de outra, faixa (cancelar e aplicar),
// "Fale com a IA" preenchido, anexo de tipo errado e XSS em mensagem e pedido. Dados fictícios.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#chat");
nav.loc.search = "?demo";
(globalThis as any).window = globalThis; // o microfone lê window.isSecureContext

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-chat-"));
  const out = join(dir, "chat.mjs");
  await build({
    stdin: {
      contents: `export { default as Chat } from "./src/screens/claude/index.tsx";
        export { chat, mudou, novaConversa, novaResposta } from "./src/screens/claude/conversa.ts";
        export { S } from "./src/lib/store/index.ts";
        export { perfilDaConta } from "./src/lib/api/index.ts";
        export * as C from "@ciclo/core/chat";
        export { VistaDesfazer } from "./src/lib/conversa/vista-desfazer.tsx";
        export { agendar, desfazerItem, pendentes, efetivarNaSaida } from "./src/lib/conversa/fila-desfazer.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

after(() => { if (raiz) M.render(null, raiz); if (toastRaiz) M.render(null, toastRaiz); });
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
let raiz: No;
let toastRaiz: No | null = null; // o toast de Desfazer é montado no app, fora da tela
async function abrir(search: string, query: Record<string, string> = {}, inbox: any[] = []) {
  if (raiz) M.render(null, raiz);
  if (toastRaiz) M.render(null, toastRaiz);
  toastRaiz = document.createElement("div") as unknown as No; M.render(M.h(M.VistaDesfazer, {}), toastRaiz);
  nav.loc.search = search; nav.loc.hash = "#chat";
  M.novaConversa(); M.S.inbox = inbox; M.S.ui.inboxDraft = "";
  raiz = document.createElement("div") as unknown as No;
  M.render(M.h(M.Chat, { route: { screen: "chat", parts: [], query } }), raiz);
  await tick(150); // os efeitos do Preact (assinaturas do estado) rodam depois do "quadro" (~100 ms sem requestAnimationFrame)
  return raiz;
}
// nenhum pedido fica "pendente" no fim (a resposta ilustrativa do demo chega em 900 ms)
afterEach(() => { for (const m of M?.S.inbox ?? []) if (m.status === "pendente") m.status = "descartado"; });
const els = (tag?: string) => raiz.todos().filter((e) => !tag || e.localName === tag);
function botao(rotulo: string, n: No = raiz) {
  const bs = n.todos().filter((e) => e.localName === "button" || e.localName === "a");
  const el = bs.find((e) => e.getAttribute("aria-label") === rotulo) ?? bs.find((e) => texto(e) === rotulo) ?? bs.find((e) => texto(e).startsWith(rotulo));
  assert.ok(el, `botão "${rotulo}" não existe em: ${texto(n).slice(0, 200)}`);
  return el;
}
const clicar = async (rotulo: string, n?: No) => { botao(rotulo, n).click(); await tick(); };
async function escrever(t: string) {
  const ta = els("textarea")[0]; assert.ok(ta, "sem o campo do composer");
  ta.value = t; ta.dispatch("input"); await tick();
}
async function enviar(t: string) {
  await escrever(t);
  // o DOM mínimo não tem `onsubmit`: o Preact registra o ouvinte como "Submit"
  const f = els("form")[0]; f.dispatch(f.ouvintes.submit ? "submit" : "Submit"); await tick(20);
}
const tela = () => texto(raiz);

test("composer: + e microfone com rótulo, enviar só com texto; chips de sugestão na conversa vazia preenchem sem enviar", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  for (const r of ["Mais: anexar foto ou PDF", "Falar a mensagem"]) assert.ok(botao(r), r);
  assert.ok(!els("button").some((b) => b.getAttribute("aria-label") === "Enviar"), "enviar sem texto");
  assert.ok(els("textarea")[0].getAttribute("aria-label"));
  assert.ok(raiz.porClasse("cv-composer")[0], "composer fixo");
  assert.equal(raiz.porClasse("cv-chip").length, 3, "as 3 sugestões");
  await clicar("O que treino hoje?");
  await tick(150); // os efeitos do Preact rodam depois do "quadro"
  assert.equal(M.S.ui.inboxDraft, "O que treino hoje?");
  assert.equal(raiz.porClasse("cv-eu").length, 0, "o chip não envia");
  assert.ok(botao("Enviar"), "com texto o microfone vira enviar");
  assert.equal(raiz.porClasse("cv-chip").length, 0, "com texto as sugestões saem da frente");
});

test("#406 composer: o '+' abre os atalhos do Chat (anexar, nova conversa) com rótulo", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  await clicar("Mais: anexar foto ou PDF");
  const itens = els("button").filter((b) => b.getAttribute("role") === "menuitem").map((b) => texto(b));
  assert.deepEqual(itens, ["Anexar foto ou PDF", "Nova conversa"]);
});

test("#406 bolhas: minha com horário e 'Lida' depois da resposta; a do Chat com avatar e 1ª linha em negrito; digitando…", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  await enviar("como foi minha semana?");
  const eu = raiz.porClasse("cv-eu")[0]; // #507 a bolha é a da Comida (lib/conversa)
  assert.match(texto(eu), /\d{2}:\d{2}/);
  assert.match(texto(eu), /Lida/);
  assert.ok(raiz.porClasse("cv-av").length >= 1, "sem o avatar");
  assert.ok(raiz.porClasse("ch-tit").length >= 1, "sem a 1ª linha em negrito");
  assert.match(tela(), /Hoje/, "sem o separador de dia");
  await abrir("?demo&ia=nenhum&rotina=claude");
  await enviar("oi");
  assert.match(texto(raiz.porClasse("ch-pensando")[0]), /digitando…/);
  await tick(1100);
});

test("#406 aprovar vale na hora (otimista) com Desfazer por 5 s; desfazer devolve a proposta", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  await enviar("hoje quero ombro");
  await clicar("Aprovar");
  assert.match(tela(), /aprovada/);
  assert.match(texto(toastRaiz!), /Treino do dia atualizado/, "o Desfazer não está no toast do app");
  assert.equal(M.pendentes(), 1);
  await clicar("Desfazer", toastRaiz!);
  assert.ok(!/aprovada/.test(tela()), "voltou aprovada");
  assert.ok(botao("Aprovar"), "o cartão não voltou");
  assert.equal(M.pendentes(), 0);
  assert.equal(texto(toastRaiz!), "", "o toast ficou");
});

test("#406 trocar de conversa com o Desfazer no ar não efetiva nem tira o toast; a fila segue até o prazo", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  await enviar("hoje quero ombro");
  await clicar("Aprovar");
  M.novaConversa(); M.mudou(); await tick(60);
  assert.equal(M.pendentes(), 1, "trocar de conversa efetivou ou perdeu o Desfazer");
  assert.match(texto(toastRaiz!), /Desfazer/);
  M.efetivarNaSaida(); await tick(5); // pagehide: sai tudo e a fila esvazia
  assert.equal(M.pendentes(), 0);
});

test("#406 pagehide: o POST sai com keepalive, mesma origem, JSON e a conta; no demo nada sai", async () => {
  const chamadas: { url: string; init: any }[] = [];
  const antigo = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any) => { chamadas.push({ url, init }); return new Response("{}"); }) as any;
  try {
    M.perfilDaConta.atual = () => "conta-ficticia";
    M.agendar({ id: "p1", texto: "Comida registrada", saida: { url: "/api/chat/propostas/p1/aprovar", corpo: { args: { texto: "ovo" } } }, desfazer() {}, efetivar: async () => {} }, 60_000);
    M.agendar({ id: "p2", texto: "demo", desfazer() {}, efetivar: async () => {} }, 60_000);
    M.efetivarNaSaida();
    assert.equal(chamadas.length, 1, "o item sem saída (demo) também saiu");
    const { url, init } = chamadas[0];
    assert.equal(url, "/api/chat/propostas/p1/aprovar");
    assert.equal(init.method, "POST"); assert.equal(init.keepalive, true); assert.equal(init.credentials, "same-origin");
    assert.equal(init.headers["Content-Type"], "application/json"); assert.equal(init.headers["X-Ciclo-Conta"], "conta-ficticia");
    assert.deepEqual(JSON.parse(init.body), { args: { texto: "ovo" } });
    assert.equal(M.pendentes(), 0);
  } finally { globalThis.fetch = antigo; M.perfilDaConta.atual = () => null; }
});

test("#406 o prazo vence: efetiva uma vez; desfazer antes do prazo não efetiva", async () => {
  let efetivou = 0, voltou = 0;
  M.agendar({ id: "a", texto: "x", desfazer: () => { voltou++; }, efetivar: async () => { efetivou++; } }, 20);
  M.agendar({ id: "b", texto: "y", desfazer: () => { voltou++; }, efetivar: async () => { efetivou++; } }, 20);
  M.desfazerItem("b");
  await tick(60);
  assert.equal(efetivou, 1); assert.equal(voltou, 1); assert.equal(M.pendentes(), 0);
});

test("#406 Enter envia; Shift+Enter e Enter durante a composição (IME) não enviam", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  const ta = els("textarea")[0];
  const tecla = (extra: Record<string, unknown>) => { const f = ta.ouvintes.keydown ?? ta.ouvintes.Keydown ?? []; assert.ok(f.length, "sem ouvinte de tecla"); return ta.dispatch(f === ta.ouvintes.keydown ? "keydown" : "Keydown", extra); };
  await escrever("oi, tudo bem?");
  let e = tecla({ key: "Enter", shiftKey: true, isComposing: false });
  await tick(20); assert.equal(e.defaultPrevented, false); assert.equal(M.chat.msgs.length, 0, "Shift+Enter enviou");
  e = tecla({ key: "Enter", shiftKey: false, isComposing: true });
  await tick(20); assert.equal(e.defaultPrevented, false); assert.equal(M.chat.msgs.length, 0, "Enter na composição enviou");
  e = tecla({ key: "a", shiftKey: false, isComposing: false });
  assert.equal(e.defaultPrevented, false);
  e = tecla({ key: "Enter", shiftKey: false, isComposing: false });
  await tick(30); assert.equal(e.defaultPrevented, true); assert.ok(M.chat.msgs.some((m: any) => m.papel === "usuario" && m.texto === "oi, tudo bem?"), "Enter não enviou");
});

test("#406 um foco por vez: Corrigir tira composer e sugestões; Voltar traz de volta", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  await enviar("hoje quero ombro");
  assert.ok(raiz.porClasse("cv-composer").length);
  await clicar("Corrigir"); await tick(150);
  assert.equal(raiz.porClasse("cv-composer").length, 0, "o composer ficou com o cartão em edição");
  await clicar("Voltar"); await tick(150);
  assert.equal(raiz.porClasse("cv-composer").length, 1, "o composer não voltou");
});

test("#406 aviso de falha da IA: ícone + palavra e 'Tentar de novo'", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  M.chat.msgs.push({ id: "f1", papel: "aviso", texto: "O assistente não respondeu agora. Sua mensagem está guardada.", criadaEm: Date.now(), tentar: true });
  M.mudou();
  await tick(60);
  assert.ok(raiz.porClasse("dica-atencao").length, "sem a dica de atenção");
  assert.ok(botao("Tentar de novo"));
});

for (const [rotina, nome] of [["claude", "Claude"], ["gemini", "Gemini"]] as const) {
  test(`estado nenhum (${nome}): pensando, mensagem fixa com o passo a passo; rascunho fica; nada vai para a rotina`, async () => {
    await abrir(`?demo&ia=nenhum&rotina=${rotina}`);
    await enviar("o que treino hoje?");
    assert.ok(raiz.porClasse("ch-pensando").length, "sem o digitando…");
    await tick(1100);
    assert.match(tela(), /ainda não conectou nenhuma IA/);
    const a = botao(`Configurar o ${nome}`);
    assert.equal(a.getAttribute("href"), "#perfil/ia");
    assert.equal(M.S.ui.inboxDraft, "o que treino hoje?", "o rascunho se perdeu");
    assert.equal(M.S.inbox.length, 0, "foi para a rotina");
    assert.ok(!els("a").some((x) => /^https?:/.test(x.getAttribute("href") ?? "")), "link externo no estado nenhum");
  });
}

test("estado só conector com IA que aceita texto na URL: vira pedido, faixa '1 pedido' e Abrir no <IA> com o mini prompt", async () => {
  await abrir("?demo&ia=conector&rotina=claude");
  await enviar("quero treinar ombro hoje");
  assert.equal(M.S.inbox.length, 1); assert.equal(M.S.inbox[0].text, "quero treinar ombro hoje");
  assert.equal(M.S.ui.inboxDraft, "");
  assert.match(tela(), /1 pedido na rotina/);
  assert.match(tela(), /Virou um pedido na rotina do Claude/);
  const a = botao("Abrir no Claude");
  const url = a.getAttribute("href")!;
  assert.ok(url.startsWith("https://claude.ai/new?q="), url);
  assert.equal(decodeURIComponent(url.split("?q=")[1]), M.C.MINI_PROMPT, "texto livre na URL");
  assert.equal(a.getAttribute("rel"), "noopener noreferrer");
});

test("estado só conector com IA sem texto na URL: bloco com o prompt + Copiar e 'Abrir no app' limpo (#140), sem o pedido em link", async () => {
  await abrir("?demo&ia=conector&rotina=chatgpt");
  await enviar("quero treinar ombro hoje");
  assert.equal(M.S.inbox.length, 1);
  assert.ok(botao("Copiar"));
  assert.match(tela(), /Abra o ChatGPT e cole/);
  assert.ok(texto(raiz.porClasse("ch-prompt")[0]).startsWith(M.C.MINI_PROMPT));
  // #140 "Abrir no app": a IA abre limpa, sem nada do pedido na URL; o pedido vai por Copiar e colar
  const externos = els("a").map((x) => x.getAttribute("href") ?? "").filter((h) => /^https?:/.test(h));
  assert.deepEqual(externos, ["https://chatgpt.com/"]);
  assert.equal(botao("Abrir no app").getAttribute("rel"), "noopener noreferrer");
});

test("mini prompt: texto livre (saúde, acento) não vai na URL; sugestão fixa vai", async () => {
  await abrir("?demo&ia=conector&rotina=claude");
  await enviar("tomo medicação e o joelho dói");
  const hrefs = () => els("a").map((x) => x.getAttribute("href") ?? "").filter((h) => /^https?:/.test(h)).map((h) => decodeURIComponent(h));
  assert.deepEqual(hrefs(), [`https://claude.ai/new?q=${M.C.MINI_PROMPT}`]);
  await abrir("?demo&ia=conector&rotina=chatgpt");
  await enviar("tomo medicação e o joelho dói");
  assert.equal(texto(raiz.porClasse("ch-prompt")[0]), M.C.MINI_PROMPT, "texto livre no bloco");
  await abrir("?demo&ia=conector&rotina=claude");
  await enviar("O que treino hoje?");
  assert.ok(hrefs()[0].endsWith('Pedido: "O que treino hoje?"'));
});

for (const [ia, nome] of [["gemini", "Gemini"], ["deepseek", "DeepSeek"]] as const) {
  test(`estado só chave (${nome}): topo com a IA, mensagem guardada, nada na rotina`, async () => {
    await abrir(`?demo&ia=chave&chave=${ia}`);
    assert.match(tela(), new RegExp(`${nome} · modelo padrão`));
    await enviar("como foi minha semana?");
    assert.equal(M.S.inbox.length, 0);
    // #89 a chave responde na hora (no demo, uma proposta ilustrativa com Aprovar / Corrigir / Pedir alteração)
    assert.match(tela(), /Proposta · Treino de/); assert.match(tela(), /Aprovar/); assert.match(tela(), /Pedir alteração/);
    assert.equal(M.chat.conversaId != null, true, "não entrou no histórico");
    assert.ok(!raiz.porClasse("ch-faixa").length, "faixa sem pedidos");
  });
}

test("estado ambos: o padrão é a chave; o toggle manda para a rotina da outra IA", async () => {
  await abrir("?demo&ia=ambos&rotina=claude&chave=gemini");
  assert.match(tela(), /Gemini · modelo padrão/);
  await enviar("primeira");
  assert.equal(M.S.inbox.length, 0, "o padrão foi para a rotina");
  // #507 o toggle é o Liga (role="switch") da #516
  const liga = botao("Mandar para a rotina do Claude");
  assert.equal(liga.getAttribute("role"), "switch"); assert.equal(liga.getAttribute("aria-checked"), "false");
  liga.click(); await tick();
  await enviar("segunda");
  assert.equal(M.S.inbox.length, 1); assert.equal(M.S.inbox[0].text, "segunda");
});

test("rotina de uma IA + chave de outra: 2 pedidos esperando não bloqueiam a conversa; cancelar um", async () => {
  const ag = Date.now();
  await abrir("?demo&ia=ambos&rotina=chatgpt&chave=gemini", {}, [
    { id: "p1", text: "pedido um", status: "pendente", created_at: ag - 2000, tier: "haiku" },
    { id: "p2", text: "pedido dois", status: "pendente", created_at: ag - 1000, tier: "haiku" },
  ]);
  assert.match(tela(), /2 pedidos na rotina/);
  assert.ok(!raiz.porClasse("ch-pedido").length, "a faixa começa recolhida");
  await enviar("conversa com a chave");
  assert.match(tela(), /Proposta · Treino de/);
  assert.equal(M.S.inbox.length, 2, "a conversa virou pedido");
  await clicar("Ver 2 pedidos na rotina");
  assert.equal(raiz.porClasse("ch-pedido").length, 2);
  assert.match(texto(raiz.porClasse("ch-pedido")[0]), /para ChatGPT/);
  await clicar("Cancelar", raiz.porClasse("ch-pedido")[0]);
  assert.equal(M.S.inbox.find((m: any) => m.id === "p2").status, "descartado");
  assert.match(tela(), /1 pedido na rotina/);
});

test("faixa: Aplicar aplica a proposta e o pedido sai da faixa; sem pedidos a faixa some", async () => {
  await abrir("?demo&ia=conector&rotina=claude", {}, [
    { id: "r1", text: "corta para 30 min", status: "respondido", created_at: Date.now(), tier: "haiku", response: "Cortei para caber em 30 min.", change: { minutes: 30 } },
  ]);
  await clicar("Ver 1 pedido na rotina");
  assert.match(tela(), /Cortei para caber em 30 min/);
  await clicar("Aplicar");
  assert.equal(M.S.inbox[0].status, "aplicado");
  assert.equal(M.S.ui.minutes, 30);
  await tick();
  assert.ok(!raiz.porClasse("ch-faixa").length, "a faixa continuou sem pedidos");
});

test("Fale com a IA: o Chat abre com o pedido escrito no composer (não enviado) e o texto sai da URL", async () => {
  nav.loc.hash = "#chat?texto=x";
  await abrir("?demo&ia=conector&rotina=claude", { texto: M.C.pedidoFale("trocar_exercicio", "Elevação lateral") });
  await tick();
  assert.equal(M.S.ui.inboxDraft, "Troque o exercício Elevação lateral de hoje");
  assert.equal(M.S.inbox.length, 0, "foi enviado sozinho");
  assert.equal(nav.loc.hash, "#chat");
});

test("ataque: XSS em mensagem e em pedido vira texto (nenhum elemento criado)", async () => {
  const xss = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
  await abrir("?demo&ia=chave&chave=gemini", {}, [{ id: "x1", text: xss, status: "pendente", created_at: Date.now(), tier: "haiku" }]);
  await enviar(xss);
  await clicar("Ver 1 pedido na rotina");
  assert.ok(!els("img").length && !els("script").length, "o texto virou HTML");
  assert.ok(tela().includes(xss));
});

test("ataque: anexo de tipo errado é recusado; foto entra", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  const inp = els("input").find((e) => e.getAttribute("type") === "file")!;
  assert.ok(inp.getAttribute("accept")!.includes("application/pdf"));
  (inp as any).files = [{ name: "pagina.html", type: "text/html", size: 20 }]; inp.dispatch("change"); await tick();
  assert.equal(M.chat.anexo, null);
  (inp as any).files = [{ name: "prato.svg", type: "image/svg+xml", size: 20 }]; inp.dispatch("change"); await tick();
  assert.equal(M.chat.anexo, null);
  (inp as any).files = [{ name: "prato.jpg", type: "image/jpeg", size: 2000 }]; inp.dispatch("change"); await tick();
  assert.deepEqual(M.chat.anexo, { nome: "prato.jpg", tipo: "foto" });
  assert.ok(botao("Tirar o anexo"));
});

// ---------- #89 propostas da IA da chave: Aprovar / Corrigir / Pedir alteração (demo) ----------
test("#89 proposta no Chat: Corrigir edita as séries no card e Aprovar corrigido marca aprovada; Pedir alteração pede o texto", async () => {
  await abrir("?demo&ia=chave&chave=claude");
  await enviar("hoje quero ombro");
  assert.match(tela(), /Nada é gravado antes de você aprovar/);
  await clicar("Corrigir");
  const sel = els("select");
  assert.equal(sel.length, 3, "uma escolha de séries por exercício");
  sel[0].value = "5"; sel[0].dispatch("change"); await tick();
  await clicar("Aprovar corrigido");
  await tick(20);
  assert.match(tela(), /aprovada/);
  assert.ok(!raiz.todos().some((e) => e.localName === "button" && texto(e) === "Aprovar"), "aprovada não mostra os botões");
  await enviar("outra proposta");
  await clicar("Pedir alteração");
  const enviarAlt = raiz.todos().filter((e) => e.localName === "button" && texto(e) === "Pedir alteração").pop()!;
  assert.ok(enviarAlt.hasAttribute("disabled"), "sem texto não envia");
  M.efetivarNaSaida();
});

test("#89 faixa: pedido da rotina com proposta mostra o card (sem o Aplicar antigo); Aprovar aplica o pedido; texto da IA vira texto", async () => {
  const xss = "<img src=x onerror=alert(1)>";
  await abrir("?demo&ia=chave&chave=gemini", {}, [{
    id: "r9", text: "Revisão de domingo", status: "respondido", created_at: Date.now(), tier: "opus", response: `Revisão fictícia ${xss}`,
    change: { propostas: [{ id: "p9", ferramenta: "ciclo_comida_registrar", status: "pendente", criadoEm: Date.now(), args: { texto: "1 iogurte" }, previa: { tipo: "comida", data: "2026-11-22", refeicoes: [{ refeicao: "lanche", resumo: `iogurte ${xss}`, kcal: 120, proteina: 9 }], duvidas: [], escolha: false } }] },
  }]);
  await clicar("Ver 1 pedido na rotina");
  assert.match(tela(), /Lanche · 22\/11/);
  assert.ok(!raiz.todos().some((e) => e.localName === "img"), "nenhum elemento criado a partir do texto");
  assert.ok(!raiz.todos().some((e) => e.localName === "button" && texto(e) === "Aplicar"));
  await clicar("Aprovar", raiz.porClasse("cm-ref")[0]);
  await tick(20);
  assert.equal(M.S.inbox[0].status, "aplicado");
});

const comida = (registroDireto = false) => ({
  id: "ref-428", ferramenta: "ciclo_comida_registrar", status: "pendente", criadoEm: Date.now(), registroDireto,
  args: { texto: "1 ovo" }, previa: { tipo: "comida", data: "2026-11-22", escolha: false, duvidas: ["Quantidade de arroz?"],
    refeicoes: [{ refeicao: "almoco", hora: "~12:30", resumo: "ovo", kcal: 80, proteina: 6,
      itens: [{ nome: "Ovo <img>", texto: "1 ovo", key: null, g: 50, faixa: null, kcal: 80, prot: 6 }] }] },
});

test("#428 itens, anel e dúvidas usam o cartão da refeição; Corrigir abre o editor no cartão", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  M.novaResposta({ mensagem: { papel: "ia", texto: "" }, propostas: [comida()] });
  await tick();
  const card = raiz.porClasse("cm-ref")[0];
  assert.match(texto(card), /30% das kcal vêm da proteína/);
  assert.match(texto(card), /Ovo <img>.*50 g/);
  assert.match(texto(card), /Quantidade de arroz\?/);
  assert.equal(els("img").length, 0);
  await clicar("Corrigir", card);
  await tick(120);
  const editor = raiz.porClasse("cm-editando")[0];
  assert.ok(editor.todos().some((el) => el.localName === "textarea" && el.value === "1 ovo"));
  await clicar("Cancelar", editor);
  await clicar("Aprovar", raiz.porClasse("cm-ref")[0]);
  await clicar("Desfazer", toastRaiz!);
  assert.ok(botao("Aprovar", raiz.porClasse("cm-ref")[0]));
  assert.equal(M.pendentes(), 0);
});

test("#428 uma resposta nova pode registrar direto; Desfazer mantém a proposta para aprovação manual", async () => {
  await abrir("?demo&ia=chave&chave=gemini");
  M.novaResposta({ mensagem: { papel: "ia", texto: "" }, propostas: [comida(true)] });
  await tick();
  assert.match(texto(raiz.porClasse("cm-ref")[0]), /Registrando/);
  assert.equal(M.pendentes(), 1);
  await clicar("Desfazer", toastRaiz!);
  assert.ok(botao("Aprovar", raiz.porClasse("cm-ref")[0]));
  assert.equal(M.pendentes(), 0);
});

test("#507 o Chat não cria botão nem cartão: <button> cru e .card/.opt só em lib/ui; o chat.css não pinta superfície de botão ou cartão", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const dir = join(WEB, "src/screens/claude");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".tsx"))) {
    const src = readFileSync(join(dir, f), "utf8");
    assert.ok(!/<button\b/.test(src), `${f}: <button> próprio (use Botao, BotaoIcone, Linha ou Liga)`);
    assert.ok(!/class="(card|opt)\b/.test(src), `${f}: cartão ou opção do estilo antigo`);
  }
  const css = readFileSync(join(dir, "chat.css"), "utf8");
  for (const regra of css.match(/\.ch-[\w-]+[^{]*\{[^}]*\}/g) ?? []) {
    const corpo = regra.slice(regra.indexOf("{"));
    assert.ok(!(/background:var\(--sup\)/.test(corpo) && /border-radius/.test(corpo)), `superfície de cartão própria: ${regra.slice(0, 80)}`);
  }
  // o cartão da proposta é o Cartao da #504: o .ch-prop (sem sufixo) não pinta fundo, borda nem raio próprios
  for (const regra of css.match(/[^{}]*\.ch-prop(?![\w-])[^{]*\{[^}]*\}/g) ?? []) {
    const corpo = regra.slice(regra.indexOf("{"));
    assert.ok(!/(^|[{;])\s*(background|border|border-radius)\s*:/.test(corpo), `.ch-prop com superfície própria: ${regra.trim().slice(0, 100)}`);
  }
});
