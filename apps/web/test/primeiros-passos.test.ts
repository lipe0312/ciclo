// #71 Primeiros passos de uma conta nova, renderizados de verdade (Preact + DOM mínimo, empacotado com o esbuild do repo):
// nada marcado em nenhum passo, sugestão nunca marcada, resposta salva no aparelho e no PATCH do passo, recarregar não perde,
// trava com dica (Continuar nunca desabilitado), rota por id, Pular por agora, Gerar semana com o que falta em lista legível, erro com texto humano e o menu ⋯. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const HOJE_FICTICIO = "2026-11-14";
const CONTA = { id: "conta-ana", email: "ana.teste@exemplo.test", name: "Ana", sexo: "feminino", nascimento: "1996-11-15", alturaCm: 165, pesoKg: null, createdAt: 1 };

const nav = instalarNavegador("#primeiros-passos/0");
type Chamada = { method: string; path: string; body: any };
const chamadas: Chamada[] = [];
/** Rede ruim de propósito: 500, sem sinal ou pedido que fica no ar até `soltar()`. */
let falha: null | ((method: string, path: string) => "500" | "offline" | "presa" | null) = null, soltar: (como?: "500" | "offline" | "ok") => void = () => {};
let estado: Record<string, unknown> = {};
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  const method = init.method ?? "GET", body = init.body ? JSON.parse(String(init.body)) : undefined;
  chamadas.push({ method, path, body });
  const quebrada = falha?.(method, path);
  if (quebrada === "offline") throw new TypeError("Failed to fetch");
  if (quebrada === "presa") return new Promise<Response>((solta, rejeita) => {
    soltar = (como = "500") => (como === "offline" ? rejeita(new TypeError("Failed to fetch")) : solta(Response.json(como === "ok" ? { ok: true } : { error: "x" }, { status: como === "ok" ? 200 : 500 })));
  });
  if (quebrada) return Response.json({ error: "x" }, { status: 500 });
  if (path.startsWith("/api/state")) return Response.json(estado);
  // a semana só existe depois que os Primeiros passos concluem (antes o servidor responde "sem_perfil")
  if (path.startsWith("/api/week")) return Response.json(chamadas.some((c) => c.method === "PATCH" && c.path === "/api/account")
    ? { week: { weekStart: "2026-11-09", days: [], version: 1, versions: [] } } : { week: null, empty: "sem_perfil" });
  return Response.json({ ok: true });
};

let M: any, pacote = "";
/** O pacote carregado do zero: a memória da página some e o que está no aparelho fica (recarregar o app). */
const paginaNova = async (dir = mkdtempSync(join(tmpdir(), "ciclo-pp-"))) => {
  const out = join(dir, "pp.mjs"); writeFileSync(out, pacote);
  try { return await import(pathToFileURL(out).href); } finally { rmSync(dir, { recursive: true, force: true }); }
};
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-pp-"));
  const out = join(dir, "pp.mjs");
  await build({
    stdin: {
      contents: `export { default as PrimeirosPassos, PASSOS, mensagemErro, idadePendente } from "./src/screens/primeiros-passos/index.tsx";
        export { default as Mais } from "./src/screens/mais/index.tsx";
        export { BotaoMais } from "./src/lib/pilula/index.tsx";
        export { default as Perfil } from "./src/screens/perfil/index.tsx";
        export { salvarLugar } from "./src/lib/lugares/index.ts";
        export { acessoMaisNoTopo } from "./src/nav.ts";
        export { esquecerCenas } from "./src/screens/primeiros-passos/ritmo.tsx";
        export { S, C, rascunhoPP, loadServer, perfilSync } from "./src/lib/store/index.ts";
        export { patchPerfilConfirmado } from "./src/lib/api/perfil.ts";
        export { HttpError, queue, send, flush } from "./src/lib/api/index.ts";
        export { garantirSemana, getVazio } from "./src/screens/semana/estado.ts";
        export { limparNavegador } from "./src/screens/conta/comum.tsx";
        export { h, render } from "preact";
        export { CENA_MS, LEITURA_MS } from "./src/lib/cenas/dados.ts";
        export { closeSheet, isSheetOpen } from "./src/lib/folha/index.tsx";
        export { Toast, dispensarToast } from "./src/lib/aviso/toast.tsx";
        export { gerarTreinoComModal } from "./src/screens/treino/gerando.tsx";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  pacote = readFileSync(out, "utf8");
  M = await paginaNova(dir);
});

const tick = () => new Promise((r) => setTimeout(r, 5));
/** Espera a navegação assíncrona (salvar e depois ir). */
async function esperarRota(h: string, ms = 500) { for (const fim = Date.now() + ms; Date.now() < fim && nav.loc.hash !== h;) await tick(); return nav.loc.hash; }
/** Conta nova, sem nada respondido. */
function contaNova() {
  M.S.profile = M.C.perfilVazio(); M.S.pains = []; M.S.gyms = []; M.S.account = { ...CONTA }; M.S.onboarding = "pendente";
  localStorage.clear(); chamadas.length = 0; M.queue.length = 0;
  M.perfilSync.de = undefined; M.perfilSync.abertos = undefined; // #630 conta nova é página nova: nada do que a anterior enviou
  M.idadePendente.presa = false; M.idadePendente.txt = ""; M.idadePendente.passos?.clear(); // #565 só existe na memória da página
}
let raiz: No;
/** Abre o passo pelo id (#481) ou pelo número antigo. */
function abrir(passo: string | number) {
  if (raiz) M.render(null, raiz); // desmonta a tela anterior (efeitos pendentes não mexem na rota nova)
  nav.loc.hash = `#primeiros-passos/${passo}`;
  raiz = document.createElement("div") as unknown as No;
  M.render(M.h(M.PrimeirosPassos, { route: { screen: "primeiros-passos", parts: [String(passo)], query: {} } }), raiz);
  return raiz;
}
const redesenhar = () => { if (!nav.loc.hash.startsWith("#primeiros-passos/")) return; const p = nav.loc.hash.split("/")[1]; M.render(M.h(M.PrimeirosPassos, { route: { screen: "primeiros-passos", parts: [p], query: {} } }), raiz); };
const corpo = () => raiz.porClasse("pp-body")[0];
/** Rótulo (o <b>) de cada opção marcada: chip e segmento (aria-pressed) ou Escolha (aria-checked, #481). */
const marcados = (n: No = corpo()) => n.todos().filter((e) => e.getAttribute("aria-pressed") === "true" || e.getAttribute("aria-checked") === "true").map((e) => texto(e.todos().find((x) => x.localName === "b") ?? e));
function botao(rotulo: string, n: No = raiz) {
  const els = n.todos().filter((e) => e.localName === "button" || e.localName === "a");
  const el = els.find((e) => e.getAttribute("aria-label") === rotulo) ?? els.find((e) => texto(e) === rotulo) ?? els.find((e) => texto(e).startsWith(rotulo));
  assert.ok(el, `botão "${rotulo}" não existe`);
  return el;
}
const clicar = async (rotulo: string, n?: No) => { botao(rotulo, n).click(); await tick(); redesenhar(); };
const patches = () => chamadas.filter((c) => c.method === "PATCH" && c.path === "/api/profile").map((c) => c.body.data);

test("conta nova: nenhuma opção marcada em nenhum passo (nem o objetivo, os músculos, a comida ou o sexo do cadastro)", () => {
  for (const id of Object.keys(M.PASSOS).filter((x) => x !== "resumo")) {
    contaNova(); abrir(id);
    assert.deepEqual(marcados(), [], `passo ${id} com opção marcada`);
  }
  // com objetivo escolhido, o preset dos músculos aparece só como sugestão
  contaNova(); Object.assign(M.S.profile.goal, M.C.goalDefaults("bracos_ombros")); abrir("musculos");
  assert.equal(nav.loc.hash, "#primeiros-passos/musculos");
  assert.deepEqual(marcados(), [], "músculos marcados sozinhos");
  assert.ok(raiz.porClasse("sug").length >= 3, "sem os chips de sugestão");
  assert.ok(botao("Usar a sugestão"));
  assert.ok(raiz.porClasse("sug").every((e) => e.getAttribute("aria-pressed") === null), "sugestão não é botão marcado");
});

test("Usar a sugestão e Usar do cadastro só marcam quando a pessoa toca", async () => {
  contaNova(); Object.assign(M.S.profile.goal, M.C.goalDefaults("bracos_ombros")); abrir("musculos");
  await clicar("Usar a sugestão");
  assert.deepEqual(M.S.profile.subPriorities, M.C.goalPreset("bracos_ombros"));
  assert.ok(marcados().length >= 3);
  contaNova(); abrir("corpo");
  assert.match(texto(corpo()), /Do seu cadastro: feminino · \d+ anos · 165 cm/);
  await clicar("Usar do cadastro");
  assert.equal(M.S.profile.sex, "f"); assert.equal(M.S.profile.heightCm, 165); assert.equal(M.S.profile.weightKg, null, "peso não informado continua vazio");
  assert.deepEqual(marcados(), ["Feminino"]);
});

test("#344 a idade sugerida do cadastro usa o dia de São Paulo de agora (hojeCadastro), não o `today` fixo do carregamento", () => {
  const agora = Date.now;
  try {
    Date.now = () => Date.UTC(2030, 10, 14, 15, 0); // 14/11/2030 em SP: quem nasceu em 15/11/1996 tem 33 (com `today` de hoje seria outra idade)
    contaNova(); abrir("corpo");
    assert.match(texto(corpo()), /Do seu cadastro: feminino · 33 anos · 165 cm/);
  } finally { Date.now = agora; }
});

test("Comida e Seus dados básicos: o que a pessoa responde fica no aparelho e vai no PATCH do passo ao Continuar", async () => {
  contaNova(); abrir("comida"); // fora do caminho (#480), mas o link continua abrindo a tela
  await clicar("Leve", corpo());
  assert.equal(M.S.profile.diet.mode, "leve"); assert.deepEqual(marcados(), ["Leve"]);
  assert.deepEqual(M.rascunhoPP.ler(), { diet: { mode: "leve" } }, "gravado no aparelho na hora");
  await clicar("Continuar"); await tick();
  assert.deepEqual(patches().at(-1), { diet: { mode: "leve" } }, "PATCH só com o campo do passo");
  assert.equal(nav.loc.hash, "#primeiros-passos/objetivo", "fora do caminho, segue para o 1º que falta");

  contaNova(); abrir("corpo");
  await clicar("Masculino", corpo());
  const peso = corpo().todos().find((e) => e.attrs.id === "pp-weightKg")!;
  peso.value = "61,5"; peso.dispatch("input"); await tick(); redesenhar();
  const idade = corpo().todos().find((e) => e.attrs.id === "pp-age")!;
  idade.value = "17"; idade.dispatch("input"); await tick(); redesenhar();
  assert.equal(M.S.profile.weightKg, 61.5); assert.equal(M.S.profile.age, null, "17 anos: abaixo de IDADE_MINIMA não grava (#316)");
  assert.match(texto(corpo()), /O Ciclo é só para maiores de 18\./); // #481 a resposta não some em silêncio
  await clicar("Continuar"); await tick();
  assert.deepEqual(patches(), [], "#565 sem resposta sobre a idade, o passo não avança");
  assert.equal(nav.loc.hash, "#primeiros-passos/corpo");

  // #481 já tinha idade válida e digita menos de 18: a idade antiga sai do perfil (sem PATCH) e o aviso fica. #565 antes de enviar,
  // a tela pede para confirmar; só o "Sim" vai ao servidor.
  contaNova(); abrir("corpo");
  const idadeA = () => corpo().todos().find((e) => e.attrs.id === "pp-age")!;
  idadeA().value = "30"; idadeA().dispatch("input"); await tick(); redesenhar();
  assert.equal(M.S.profile.age, 30);
  chamadas.length = 0;
  idadeA().value = "16"; idadeA().dispatch("input"); await tick(); redesenhar();
  assert.equal(M.S.profile.age, null, "a idade antiga ficou no perfil");
  assert.equal(M.rascunhoPP.ler().age, undefined, "a idade antiga ficou no rascunho");
  idadeA().dispatch("Blur"); await tick(); redesenhar(); // mini-dom sem `onblur`: o Preact escuta "Blur"
  assert.match(texto(corpo()), /O Ciclo é só para maiores de 18\./);
  assert.match(texto(corpo()), /Confirme: você tem 16 anos\?/);
  await new Promise((r) => setTimeout(r, 800));
  assert.ok(!patches().some((p) => "age" in p), "sem confirmar, a idade menor não vai ao servidor");
  await clicar("Corrigir", corpo());
  assert.equal(idadeA().value, "", "Corrigir esvazia o campo");
  assert.doesNotMatch(texto(corpo()), /Confirme: você tem/);
  idadeA().value = "2"; idadeA().dispatch("input"); await tick(); redesenhar();
  assert.doesNotMatch(texto(corpo()), /Confirme: você tem/, "o 2 de 25 não pergunta enquanto digita");
  idadeA().value = "16"; idadeA().dispatch("input"); await tick(); redesenhar();
  await clicar("Sim, tenho 16", corpo());
  assert.deepEqual(chamadas.filter((c) => c.method === "PATCH" && c.path === "/api/profile" && "age" in c.body.data).map((c) => c.body), [{ data: { age: 16 }, confirmado: true }], "só a confirmação envia: a idade e o sinal de que a pessoa confirmou");
  assert.equal(M.S.profile.age, null); assert.equal(M.rascunhoPP.ler().age, undefined); assert.equal(M.queue.length, 0, "nada na fila offline");

  contaNova(); abrir("corpo");
  const idade18 = corpo().todos().find((e) => e.attrs.id === "pp-age")!;
  idade18.value = "18"; idade18.dispatch("input"); await tick(); redesenhar();
  assert.equal(M.S.profile.age, 18, "18 anos grava");
  assert.doesNotMatch(texto(corpo()), /maiores de 18|Use de/);
  await clicar("Continuar"); await tick();
  assert.equal(patches().at(-1)?.age, 18);
});

test("#565 idade de menor sem resposta trava Continuar, Pular e Gerar até corrigir para 18+; nada é enviado", async () => {
  contaNova(); Object.assign(M.S.profile.goal, M.C.goalDefaults("bracos_ombros")); abrir("corpo");
  const idade = () => corpo().todos().find((e) => e.attrs.id === "pp-age")!;
  const digitar = async (v: string) => { idade().value = v; idade().dispatch("input"); await tick(); redesenhar(); };
  const nada = () => { assert.equal(M.S.onboarding, "pendente"); assert.ok(!chamadas.some((c) => c.method !== "GET" && (c.path === "/api/account" || "age" in (c.body?.data ?? {}))), JSON.stringify(chamadas)); };
  await digitar("16");
  await clicar("Continuar"); await tick();
  assert.equal(nav.loc.hash, "#primeiros-passos/corpo");
  assert.match(texto(raiz), /Confirme a sua idade ou corrija para 18 ou mais\./);
  await clicar("Pular por agora"); await tick(); nada();
  await clicar("Corrigir", corpo()); // apagar o campo não é resposta
  await clicar("Continuar"); await tick();
  assert.equal(nav.loc.hash, "#primeiros-passos/corpo"); nada();
  // em outro passo (e no resumo) também: o toque volta para a pergunta
  for (const passo of ["rotina", "resumo"]) {
    abrir(passo);
    await clicar(passo === "resumo" ? "Gerar a minha semana" : "Continuar"); await tick();
    assert.equal(nav.loc.hash, "#primeiros-passos/corpo", passo); nada();
  }
  abrir("corpo");
  await digitar("16"); abrir("corpo"); // reabrir o passo mantém o que estava no campo (só memória)
  assert.equal(idade().value, "16");
  assert.equal(M.rascunhoPP.ler().age, undefined);
  assert.ok(![...nav.mem.values()].some((v) => /"age":16/.test(v)), "a idade não fica no aparelho");
  await digitar("26");
  await clicar("Continuar"); await tick();
  assert.equal(nav.loc.hash, "#primeiros-passos/resumo");
  assert.ok(patches().some((p) => p.age === 26));
});

test("#659 recarregar não tira a pergunta da idade: Continuar, Pular e Gerar seguem presos; no aparelho só a marca, nunca a idade", async () => {
  const velho = M;
  const digitar = async (v: string) => { const e = corpo().todos().find((x) => x.attrs.id === "pp-age")!; e.value = v; e.dispatch("input"); await tick(); redesenhar(); };
  const sairDoCampo = async () => { corpo().todos().find((x) => x.attrs.id === "pp-age")!.dispatch("Blur"); await tick(); redesenhar(); };
  /** Página nova, mesmo aparelho: o servidor devolve a conta e a idade antiga, que nunca foi trocada. */
  const recarregar = async (conta: Record<string, unknown> = CONTA) => {
    raiz = undefined as unknown as No; // recarregar não desmonta a tela: nada roda na página que sai
    const perfil = { ...velho.C.perfilVazio(), goal: velho.C.goalDefaults("shape_v"), level: 1, places: ["casa"], daysUsual: ["seg", "qua"], daysTarget: 2, minutes: 45, age: 30 };
    M = await paginaNova();
    estado = { account: { ...conta }, profile: perfil, onboarding: "pendente", pains: [], gyms: [] };
    await M.loadServer(); M.S.account = { ...conta }; M.S.onboarding = "pendente"; M.S.gyms = [];
    chamadas.length = 0;
  };
  const guardado = () => JSON.stringify([...nav.mem.entries()].filter(([k]) => k.startsWith("ciclo:pp")));
  try {
    contaNova(); abrir("corpo"); await digitar("30"); await digitar("16");
    assert.equal(localStorage.getItem("ciclo:pp-idade"), null, "ainda no campo: digitar não marca o aparelho");
    await sairDoCampo();
    assert.deepEqual(JSON.parse(localStorage.getItem("ciclo:pp-idade")!), { "conta-ana": true });
    assert.doesNotMatch(guardado(), /16/, "a idade digitada não fica no aparelho");
    await recarregar();
    for (const [passo, toque] of [["rotina", "Continuar"], ["rotina", "Pular por agora"], ["resumo", "Gerar a minha semana"]]) {
      abrir(passo); await clicar(toque); await tick();
      assert.equal(nav.loc.hash, "#primeiros-passos/corpo", `${toque} em ${passo}`);
    }
    abrir("corpo");
    assert.equal(corpo().todos().find((e) => e.attrs.id === "pp-age")!.value, "", "nem a idade digitada nem a antiga");
    assert.match(texto(raiz), /Informe a sua idade para continuar\./);
    assert.doesNotMatch(texto(raiz), /Confirme a sua idade/, "com o campo vazio não há o que confirmar");
    await clicar("Masculino", corpo()); await new Promise((r) => setTimeout(r, 800));
    assert.deepEqual(chamadas.filter((c) => c.method !== "GET"), [], "nada vai ao servidor, nem a marca");

    // outra conta no mesmo aparelho não herda a pergunta
    M.S.account = { ...CONTA, id: "conta-bia" };
    assert.equal(M.idadePendente.presa, false); assert.equal(M.idadePendente.txt, "");
    // nem apaga a da primeira: a marca é por conta, e o rascunho da outra não a toca
    M.rascunhoPP.gravar({ minutes: 50 }); M.idadePendente.presa = true; M.rascunhoPP.marcarIdade(true); M.idadePendente.presa = false; M.rascunhoPP.limpar();
    M.S.account = { ...CONTA };
    assert.equal(M.idadePendente.presa, true);

    // informar 18 ou mais solta, e a marca sai junto
    await digitar("26");
    assert.equal(M.idadePendente.presa, false);
    assert.equal(localStorage.getItem("ciclo:pp-idade"), null);
    await clicar("Continuar"); await tick();
    assert.equal(nav.loc.hash, "#primeiros-passos/resumo");
    assert.ok(!chamadas.some((c) => JSON.stringify(c.body ?? {}).includes("pp-idade")), "a marca nunca é enviada");

    // sair (ou apagar a conta) limpa o aparelho
    abrir("corpo"); await digitar("15"); await sairDoCampo();
    M.limparNavegador(); assert.equal(localStorage.getItem("ciclo:pp-idade"), null);
    await recarregar();
    assert.equal(M.idadePendente.presa, false, "sair apaga a marca");

    // com o campo ainda aberto, recarregar pode soltar (o adulto que parou no 2 de 25); sair do passo ou tentar avançar já marca
    abrir("corpo"); await digitar("2"); await recarregar();
    assert.equal(M.idadePendente.presa, false);
    for (const toque of ["Voltar uma pergunta", "Continuar", "Pular por agora"]) {
      M.idadePendente.presa = false; abrir("corpo"); await digitar("15"); await clicar(toque); await recarregar();
      assert.equal(M.idadePendente.presa, true, toque);
    }
  } finally { if (raiz) M.render(null, raiz); raiz = undefined as unknown as No; M = velho; estado = {}; contaNova(); }
});

test("#659 confirmar a idade tira a marca do aparelho; sem conexão ela fica; o rascunho enviado no meio não a leva", async () => {
  contaNova(); abrir("corpo");
  const digitar = async (v: string) => { const e = corpo().todos().find((x) => x.attrs.id === "pp-age")!; e.value = v; e.dispatch("input"); await tick(); redesenhar(); };
  const marca = () => !!JSON.parse(localStorage.getItem("ciclo:pp-idade") ?? "null")?.["conta-ana"];
  await digitar("16"); corpo().todos().find((x) => x.attrs.id === "pp-age")!.dispatch("Blur"); await tick(); redesenhar();
  M.rascunhoPP.limpar(); assert.equal(marca(), true, "um envio que terminou não limpa a pergunta");
  falha = () => "offline"; await clicar("Sim, tenho 16", corpo()); falha = null;
  assert.equal(marca(), true, "sem conexão nada foi confirmado");
  const rede = globalThis.fetch;
  (globalThis as any).fetch = async () => Response.json({ error: "x", code: "conta_revisao" }, { status: 423 });
  try { await clicar("Sim, tenho 16", corpo()); await tick(); } finally { (globalThis as any).fetch = rede; }
  assert.equal(marca(), false, "confirmada: a conta já está em revisão no servidor");
  assert.equal(M.idadePendente.presa, true, "esta página segue presa até a tela da revisão");
  M.render(null, raiz); raiz = undefined as unknown as No;
  assert.equal(marca(), false, "a tela da revisão desmonta o campo e não marca de novo");
  M.idadePendente.presa = false; M.idadePendente.txt = "";
});

test("#659 presa ao avançar: foco e rolagem vão ao campo da idade ou à confirmação, acima do rodapé; sair do campo só rola", async () => {
  const P = No.prototype as any, g = globalThis as any, focoAntes = P.focus, rolarAntes = g.scrollTo, mmAntes = g.matchMedia;
  const focados: string[] = [], rolou: any[] = [];
  // tela de 844: campo em 700-750, confirmação em 760-960, rodapé em 700
  const lugar: Record<string, [number, number]> = { "pp-num": [700, 750], "conf-idade": [760, 960], "pp-cta": [700, 844] };
  const acha = (n: any, sel: string) => n.todos().find((e: any) => sel[0] === "#" ? e.attrs.id === sel.slice(1) : e.className.split(" ").includes(sel.slice(1))) ?? null;
  P.focus = function (this: No) { focados.push(this.attrs.id || this.className); };
  P.closest = function (this: any, sel: string) { let n = this; while (n && !n.className.split(" ").includes(sel.slice(1))) n = n.parentNode; return n; };
  P.querySelector = function (this: any, sel: string) { return acha(this, sel); };
  P.getBoundingClientRect = function (this: No) { const [top, bottom] = lugar[this.className.split(" ")[0]] ?? [0, 0]; return { top, bottom }; };
  g.scrollY = 0; g.scrollTo = (o: any) => { if (typeof o === "object") rolou.push(o); };
  const espera = () => new Promise((r) => setTimeout(r, 130));
  const idade = () => corpo().todos().find((x) => x.attrs.id === "pp-age")!;
  const digitar = async (v: string) => { idade().value = v; idade().dispatch("input"); await tick(); redesenhar(); };
  const zerar = async () => { await espera(); focados.length = 0; rolou.length = 0; };
  // #649 o app foca e rola num setTimeout depois do redesenho: espera o efeito chegar, não um tempo
  const rolada = () => ate(() => rolou.length > 0, "a rolagem");
  try {
    // a confirmação nasce atrás do rodapé: rola o que falta e o foco fica onde está
    contaNova(); abrir("corpo"); await digitar("9"); await zerar();
    idade().dispatch("Blur"); await rolada();
    assert.deepEqual(rolou.at(-1), { top: 960 + 16 - 700, behavior: "smooth" }); assert.deepEqual(focados, []);
    // saiu para a altura, que a confirmação empurrou para baixo: o campo em uso também fica acima do rodapé
    lugar["pp-num"] = [970, 1020]; (document as any).activeElement = corpo().todos().find((x) => x.attrs.id === "pp-heightCm"); await zerar();
    idade().dispatch("Blur"); await rolada();
    assert.equal(rolou.at(-1).top, 1020 + 16 - 700); assert.deepEqual(focados, []);
    lugar["pp-num"] = [700, 750]; (document as any).activeElement = null;
    // tentar avançar com ela aberta: o foco vai à confirmação
    for (const toque of ["Continuar", "Pular por agora"]) {
      await zerar(); await clicar(toque); await rolada();
      assert.deepEqual(focados, ["conf-idade"], toque); assert.equal(rolou.at(-1).top, 276, toque);
    }
    // campo vazio: o foco vai ao campo; sem movimento, a rolagem é direta
    await clicar("Corrigir", corpo()); await zerar();
    g.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    await clicar("Continuar"); await rolada();
    assert.deepEqual(focados, ["pp-age"]); assert.deepEqual(rolou.at(-1), { top: 750 + 16 - 700, behavior: "auto" });
    // acima da tela (a pessoa rolou para baixo): volta até ele
    lugar["pp-num"] = [-200, -150]; g.scrollY = 500; await zerar(); await clicar("Continuar"); await rolada();
    assert.equal(rolou.at(-1).top, 500 - 272);
    // já à vista: não rola
    lugar["pp-num"] = [300, 350]; await zerar(); await clicar("Continuar"); await ate(() => focados.length > 0, "o foco"); await espera();
    assert.deepEqual(focados, ["pp-age"]); assert.deepEqual(rolou, []);
    // de outro passo e do resumo: chega à pergunta com o foco nela, não no título
    lugar["pp-num"] = [700, 750];
    for (const [passo, toque] of [["rotina", "Pular por agora"], ["resumo", "Gerar a minha semana"]]) {
      abrir(passo); await zerar(); await clicar(toque); await rolada();
      assert.equal(nav.loc.hash, "#primeiros-passos/corpo"); assert.equal(focados.at(-1), "pp-age", passo); assert.equal(rolou.length, 1, passo);
    }
    // voltar ao passo por conta própria não leva o foco nem rola
    abrir("rotina"); await zerar(); nav.loc.hash = "#primeiros-passos/corpo"; redesenhar(); await espera();
    assert.ok(!focados.includes("pp-age")); assert.deepEqual(rolou, []);
  } finally {
    M.render(null, raiz); raiz = undefined as unknown as No;
    P.focus = focoAntes; g.scrollTo = rolarAntes; g.matchMedia = mmAntes; (document as any).activeElement = null; delete g.scrollY; delete P.closest; delete P.querySelector; delete P.getBoundingClientRect;
    M.idadePendente.presa = false; M.idadePendente.txt = "";
  }
});

test("#659 18 ou mais solta, mesmo acima do limite que grava (90)", async () => {
  contaNova(); abrir("corpo");
  const digitar = async (v: string) => { const e = corpo().todos().find((x) => x.attrs.id === "pp-age")!; e.value = v; e.dispatch("input"); await tick(); redesenhar(); };
  await digitar("9"); assert.equal(M.idadePendente.presa, true);
  await digitar("95");
  assert.equal(M.idadePendente.presa, false); assert.equal(M.S.profile.age, null, "95 não grava");
  assert.match(texto(corpo()), /Use de /);
  await clicar("Continuar"); await tick();
  assert.equal(nav.loc.hash, "#primeiros-passos/resumo");
});

test("#659 a marca feita em outra aba vale no toque: Pular, Continuar e Gerar não concluem a conta", async () => {
  for (const [passo, toque] of [["rotina", "Pular por agora"], ["rotina", "Continuar"], ["resumo", "Gerar a minha semana"]]) {
    respondido(); abrir(passo); await tick(); chamadas.length = 0;
    localStorage.setItem("ciclo:pp-idade", JSON.stringify({ "conta-ana": true })); // a outra aba; esta não redesenhou
    await clicar(toque); await tick();
    assert.equal(nav.loc.hash, "#primeiros-passos/corpo", toque);
    assert.equal(M.S.onboarding, "pendente", toque);
    assert.deepEqual(chamadas.filter((c) => c.method !== "GET"), [], toque);
  }
  // a outra aba marca com o Pular já no ar
  respondido(); abrir("rotina"); await tick(); chamadas.length = 0;
  falha = (m, path) => { if (m === "PATCH" && path === "/api/profile") localStorage.setItem("ciclo:pp-idade", JSON.stringify({ "conta-ana": true })); return null; };
  await clicar("Pular por agora"); await new Promise((r) => setTimeout(r, 40)); falha = null;
  assert.equal(M.S.onboarding, "pendente"); assert.ok(!chamadas.some((c) => c.path === "/api/account"));
  M.idadePendente.presa = false;
});

test("#565 com a pergunta da idade aberta nada é enviado (Voltar, altura, peso, outro passo); depois de 18+ vai o que ficou", async () => {
  contaNova(); M.S.account.sexo = null; Object.assign(M.S.profile.goal, M.C.goalDefaults("bracos_ombros")); abrir("corpo");
  const campo = (id: string) => corpo().todos().find((e) => e.attrs.id === id)!;
  const digitar = async (id: string, v: string) => { campo(id).value = v; campo(id).dispatch("input"); await tick(); redesenhar(); };
  const escritas = () => chamadas.filter((c) => c.method !== "GET");
  const debounce = () => new Promise((r) => setTimeout(r, 800));
  await digitar("pp-age", "16");
  await digitar("pp-heightCm", "170"); await digitar("pp-weightKg", "60"); await clicar("Masculino", corpo());
  await debounce();
  assert.deepEqual(escritas(), [], "altura, peso e sexo esperam");
  await clicar("Voltar uma pergunta"); await tick();
  assert.equal(nav.loc.hash, "#primeiros-passos/dores");
  abrir("experiencia"); await clicar("Voltar uma pergunta"); await debounce();
  M.S.profile.level = null; abrir("experiencia");
  corpo().todos().find((e) => e.getAttribute("aria-checked") !== null)!.click(); await debounce();
  assert.deepEqual(escritas(), [], "nada de outro passo sai");
  abrir("dores"); await clicar("Lombar", corpo()); await clicar("Nenhuma dor", corpo()); await debounce();
  assert.deepEqual(escritas(), [], "dor também espera: o toque não marca nem envia");
  assert.deepEqual(M.S.pains, []);
  abrir("corpo");
  await digitar("pp-age", "26"); await debounce();
  const enviados = Object.assign({}, ...patches());
  assert.equal(enviados.age, 26); assert.equal(enviados.heightCm, 170); assert.equal(enviados.weightKg, 60);
  assert.notEqual(enviados.level, undefined, "o que ficou esperando de outro passo vai junto");
  assert.deepEqual(chamadas.filter((c) => c.path === "/api/account/perfil").map((c) => c.body), [{ sexo: "masculino" }], "o sexo da conta completa depois");
});

test("recarregar no meio do passo: o rascunho do aparelho volta por cima do que o servidor tem", async () => {
  contaNova(); abrir("objetivo");
  await clicar("Braços e ombros maiores", corpo());
  estado = { account: CONTA, onboarding: "pendente", profile: { level: 1 }, gyms: [], week: {} };
  M.S.profile = M.C.perfilVazio(); // o que sobra depois de recarregar a página
  await M.loadServer();
  assert.equal(M.S.profile.goal.id, "bracos_ombros"); assert.equal(M.S.profile.goal.statement, M.C.goalDefaults("bracos_ombros").statement); assert.equal(M.S.profile.level, 1);
  abrir("objetivo");
  assert.deepEqual(marcados(), ["Braços e ombros maiores"]);
  // outra conta no mesmo aparelho não herda o rascunho
  M.S.profile = M.C.perfilVazio();
  M.S.account = null; // sessão nova após a recarga
  estado = { account: { ...CONTA, id: "conta-bia", email: "bia.teste@exemplo.test" }, onboarding: "pendente", profile: {}, gyms: [], week: {} };
  await M.loadServer();
  assert.equal(M.S.profile.goal.id, "");
});

test("#481 rota por id: o número antigo abre o passo certo, a conta nova abre no acolhimento e o caminho muda com as respostas", async () => {
  contaNova(); abrir(4); await tick();
  assert.equal(texto(raiz.porClasse("pp-q")[0]), M.C.TEXTO_PASSOS_PP.onde.title, "link antigo #primeiros-passos/4 abre o passo onde");
  contaNova(); abrir("abertura");
  assert.equal(texto(raiz.porClasse("pp-q")[0]), M.C.TEXTO_PASSOS_PP.abertura.title, "conta nova abre o acolhimento");
  assert.match(texto(raiz), /Perfil de treino · 1 de 11/);
  await clicar("Começar"); assert.equal(nav.loc.hash, "#primeiros-passos/objetivo");
  await clicar("Braços e ombros maiores", corpo());
  assert.match(texto(raiz), /2 de 12/, "o objetivo com músculos põe o passo Músculos no caminho");
  await clicar("Continuar"); assert.equal(nav.loc.hash, "#primeiros-passos/barreira");
  await clicar("Falta de tempo", corpo()); assert.equal(M.S.profile.barreira, "tempo");
  await clicar("Continuar"); assert.equal(nav.loc.hash, "#primeiros-passos/experiencia");
  await clicar("Menos de 1 ano", corpo()); await clicar("Continuar"); assert.equal(nav.loc.hash, "#primeiros-passos/onde");
  await clicar("Casa", corpo()); assert.match(texto(raiz), /5 de 12/, "marcar Casa não muda o total");
  assert.doesNotMatch(texto(raiz), /tem em casa|equipamentos/i, "o onboarding não fala da pergunta que saiu");
  assert.deepEqual(M.S.gyms.map((g: { id: string; equipment: string[] }) => [g.id, g.equipment]), [["casa", []]], "sem perguntar, a Casa nasce com o peso do corpo");
  await clicar("Continuar"); assert.equal(nav.loc.hash, "#primeiros-passos/rotina");
  abrir("acompanhar");
  await clicar("Comida", corpo()); await clicar("Sono", corpo()); assert.deepEqual(M.S.profile.acompanhar, ["comida", "sono"]);
  await clicar("Só o treino por enquanto", corpo()); assert.deepEqual(M.S.profile.acompanhar, []);
  abrir("casa"); // fora do caminho, segue no link próprio
  await clicar("Halteres", corpo()); assert.deepEqual(M.S.profile.equipamentos, ["halteres"]);
  assert.deepEqual(M.S.gyms.map((g: { id: string; equipment: string[] }) => [g.id, g.equipment]), [["casa", ["halteres"]]]);
});

test("#653 desmarcar o último músculo não sai do passo; rascunho retomado em rotina sem experiência volta a perguntar", async () => {
  contaNova(); Object.assign(M.S.profile.goal, M.C.goalDefaults("constancia")); M.S.profile.subPriorities = ["ombro_lat"]; M.S.profile.priorities = M.C.prioritiesFromSubs(["ombro_lat"]);
  abrir("musculos"); await tick();
  const n = /\d+ de \d+/.exec(texto(raiz))![0];
  await clicar(corpo().todos().map((e) => e.getAttribute("aria-label")).find((a) => a?.startsWith("Tirar "))!, corpo());
  assert.deepEqual(M.S.profile.subPriorities, []);
  assert.equal(texto(raiz.porClasse("pp-q")[0]), M.C.TEXTO_PASSOS_PP.musculos.title);
  assert.ok(texto(raiz).includes(n), "o total não muda");
  await clicar("Continuar"); assert.equal(nav.loc.hash, "#primeiros-passos/dores");

  contaNova(); Object.assign(M.S.profile.goal, M.C.goalDefaults("forca")); abrir("rotina"); await tick();
  assert.equal(texto(raiz.porClasse("pp-q")[0]), M.C.TEXTO_PASSOS_PP.rotina.title, "link direto abre o pedido");
  // retomada: a rota sem passo (Mais → Perfil de treino) usa o passo salvo no aparelho, que é rotina
  M.render(null, raiz); nav.loc.hash = "#primeiros-passos"; raiz = document.createElement("div") as unknown as No;
  M.render(M.h(M.PrimeirosPassos, { route: { screen: "primeiros-passos", parts: [], query: {} } }), raiz);
  assert.equal(texto(raiz.porClasse("pp-q")[0]), M.C.TEXTO_PASSOS_PP.experiencia.title);
});

test("#653 barreira e acompanhar desmarcam para 'sem resposta' e o PATCH apaga; só 'Só o treino' grava []", async () => {
  contaNova(); abrir("barreira"); await tick();
  await clicar("Falta de tempo", corpo()); await clicar("Falta de tempo", corpo());
  assert.equal(M.S.profile.barreira, null);
  assert.deepEqual(marcados(), []);
  await clicar("Continuar"); await tick();
  assert.equal(patches().at(-1)?.barreira, null);
  abrir("acompanhar"); await tick();
  await clicar("Comida", corpo()); await clicar("Comida", corpo());
  assert.equal(M.S.profile.acompanhar, null);
  assert.deepEqual(marcados(), []);
  await clicar("Só o treino por enquanto", corpo()); assert.deepEqual(M.S.profile.acompanhar, []);
  await clicar("Só o treino por enquanto", corpo()); assert.equal(M.S.profile.acompanhar, null);
  await clicar("Continuar"); await tick();
  assert.equal(patches().at(-1)?.acompanhar, null);
});

test("#653 Continuar numa tela fora do caminho leva a dores, não ao resumo", async () => {
  for (const [passo, botaoNm] of [["casa", "Continuar"], ["comida", "Continuar"], ["12", "Continuar"], ["iaacesso", "Continuar"]]) {
    contaNova();
    Object.assign(M.S.profile.goal, M.C.goalDefaults("forca"));
    Object.assign(M.S.profile, { level: 1, daysUsual: ["seg"], daysTarget: 1, minutes: 45, places: ["casa"] });
    abrir(passo); await tick();
    if (passo === "12") await esperarRota("#primeiros-passos/casa"); // o número antigo vira o id antes do toque
    await clicar(botaoNm); await esperarRota("#primeiros-passos/dores");
    assert.equal(nav.loc.hash, "#primeiros-passos/dores", passo);
  }
});

test("#653 Perfil de treino mostra as duas respostas e leva às telas", async () => {
  contaNova(); M.S.onboarding = "concluido"; Object.assign(M.S.profile, { barreira: "enjoo", acompanhar: ["comida", "sono"] });
  if (raiz) M.render(null, raiz);
  raiz = document.createElement("div") as unknown as No;
  M.render(M.h(M.Perfil, { route: { screen: "perfil", parts: [], query: {} } }), raiz);
  const link = (h: string) => raiz.todos().find((e) => e.getAttribute("href") === h)!;
  assert.match(texto(link("#primeiros-passos/barreira")), /Enjoar do treino/);
  assert.match(texto(link("#primeiros-passos/acompanhar")), /Comida, sono/);
});

test("#653 salvar a Casa sem marcar nada grava 'nada' no perfil", async () => {
  contaNova(); M.S.onboarding = "concluido";
  await M.salvarLugar(null, { name: "Casa", kind: "casa", equipment: [], busyHours: [], weekdays: [] });
  assert.deepEqual(M.S.profile.equipamentos, []);
  assert.deepEqual(patches().at(-1), { equipamentos: [] });
});

test("#653 'Não uso IA' não liga o teste grátis sozinho; quem já tinha salvo mantém", async () => {
  contaNova(); abrir("ia"); await tick();
  await clicar("Não uso IA", corpo());
  assert.deepEqual(M.S.profile.ia, { usa: [], principal: null, testarGratis: false });
  M.S.profile.ia = { usa: [], principal: null, testarGratis: true }; abrir("ia"); await tick();
  await clicar("Não uso IA", corpo());
  assert.equal(M.S.profile.ia.testarGratis, true);
});

test("#659 Sua IA: a opção marcada tem a marca das outras perguntas; o teste grátis avisa antes de usar", async () => {
  contaNova(); abrir("ia"); await tick();
  const opcao = (t: string) => botao(t, corpo());
  assert.equal(opcao("Claude").porClasse("esc-marca")[0].todos().length, 0, "sem escolha, a marca está vazia");
  await clicar("Claude", corpo());
  assert.equal(opcao("Claude").getAttribute("aria-checked"), "true");
  assert.ok(opcao("Claude").porClasse("esc-marca")[0].todos().length > 0, "a marca ganha o ✓");
  await clicar("Não uso IA", corpo());
  assert.doesNotMatch(texto(corpo()), /guardar e usar/, "seguir sem IA não pede aviso");
  await clicar("Quero testar grátis", corpo());
  assert.match(texto(corpo()), /No uso grátis, o provedor da IA pode guardar e usar o que você envia\. Treino e comida são dados de saúde/);
  assert.match(readFileSync(join(WEB, "../../docs/legal/privacidade.md"), "utf8"), /\*\*Uso grátis\.\*\*[^\n]*assistente de IA[^\n]*\*\*guardar e usar\*\*/, "o mesmo que a Política diz");
});

test("Continuar nunca fica desabilitado: com a trava, a dica vira atenção e não avança; Voltar mantém o que foi respondido", async () => {
  contaNova(); abrir("objetivo");
  assert.notEqual((botao("Continuar") as unknown as { disabled?: boolean }).disabled, true, "Continuar nunca desabilitado");
  assert.ok(!raiz.porClasse("pp-trava")[0].className.split(" ").includes("on"), "antes do toque a dica é neutra");
  await clicar("Continuar");
  assert.equal(nav.loc.hash, "#primeiros-passos/objetivo", "não avança sem objetivo");
  const trava = raiz.porClasse("pp-trava")[0];
  assert.ok(trava.className.split(" ").includes("on"), `a dica não virou atenção (${trava.className})`);
  assert.equal(trava.getAttribute("role"), "alert");
  assert.match(texto(trava), /Escolha um objetivo para continuar\./);
  abrir("experiencia"); await clicar("Menos de 1 ano", corpo());
  assert.equal(raiz.porClasse("pp-trava").length, 0, "respondido: sem trava");
  await clicar("Continuar"); assert.equal(nav.loc.hash, "#primeiros-passos/onde");
  abrir("onde"); await clicar("Voltar uma pergunta");
  assert.equal(nav.loc.hash, "#primeiros-passos/experiencia"); abrir("experiencia");
  assert.deepEqual(marcados(), ["Menos de 1 ano"]);
});

test("Pular por agora: salva o respondido, marca 'pulado', conclui e vai para o Hoje (sem PUT do perfil inteiro)", async () => {
  contaNova(); abrir("experiencia");
  await clicar("Mais de 3 anos", corpo());
  await clicar("Pular por agora");
  assert.equal(await esperarRota("#hoje"), "#hoje");
  assert.deepEqual(patches(), [{ level: 3 }, { meta: { checkup: "pulado" } }]);
  assert.ok(chamadas.some((c) => c.method === "PATCH" && c.path === "/api/account" && c.body.onboarding === "concluido"));
  assert.ok(!chamadas.some((c) => c.method === "PUT" && c.path === "/api/profile"), "nunca o perfil inteiro");
  assert.equal(M.S.onboarding, "concluido");
});

test("Gerar semana: sem o mínimo, mostra a lista do que falta; com ele, gera sem corpo nem comida", async () => {
  contaNova(); abrir("resumo");
  await clicar("Gerar a minha semana"); await tick(); redesenhar();
  const falta = raiz.porClasse("pp-falta")[0];
  assert.ok(falta, "sem a lista do que falta");
  assert.match(texto(falta), /Objetivo.*Há quanto tempo você treina.*Dias em que você treina.*Duração do treino.*Academia, casa ou os dois/);
  assert.ok(!/deve ser|goal\.id/.test(texto(raiz)));
  assert.equal(chamadas.length, 0, "nada vai ao servidor");

  // o app abriu antes de existir semana (a casca carrega a semana no boot): o Hoje guardou "sem semana"
  await M.garantirSemana(true); assert.ok(M.getVazio(), "sem semana antes de concluir"); chamadas.length = 0;
  Object.assign(M.S.profile.goal, M.C.goalDefaults("bracos_ombros"), { statement: "Ombros largos para o verão (teste)" });
  Object.assign(M.S.profile, { level: 1, daysUsual: ["seg", "qua", "sex"], daysTarget: 3, minutes: 60, places: ["academia"] });
  abrir("resumo");
  assert.match(texto(raiz), /Você disse, o app faz/);
  assert.match(texto(raiz), /Braços e ombros maiores.*3 dias, 60 min/);
  // #655 dois toques seguidos: uma geração só; a tela de carregamento segura até as 6 etapas passarem
  const primeiro = clicar("Gerar a minha semana"), segundo = clicar("Gerar a minha semana"); // antes de a tela redesenhar
  await primeiro; await segundo;
  for (let i = 0; i < 100 && !chamadas.some((c) => c.path.startsWith("/api/week")); i++) await tick();
  await tick(); redesenhar();
  assert.equal(nav.loc.hash, "#primeiros-passos/resumo", "a semana não aparece de vez"); assert.equal(M.S.onboarding, "pendente");
  assert.equal(await esperarRota("#hoje", 15000), "#hoje");
  assert.equal(M.S.onboarding, "concluido");
  const ordem = chamadas.map((c) => `${c.method} ${c.path.replace(/\d{4}-\d{2}-\d{2}/, "D")}`);
  assert.deepEqual(ordem, ["PATCH /api/profile", "PUT /api/gyms/acad1", "PUT /api/day-plan/D", "PATCH /api/account", "GET /api/week?date=D"]);
  assert.equal(M.getVazio(), null, "o Hoje não pode abrir vazio depois de gerar a semana (ficava com o 'sem semana' do boot)");
  const p = chamadas[0].body.data;
  assert.equal(p.goal.statement, "Ombros largos para o verão (teste)"); assert.equal(p.meta.checkup, "feito"); assert.equal(p.sex, undefined); assert.equal(p.diet, undefined);
  assert.ok(chamadas[2].body.plan.items.length > 0, "treino de hoje com exercícios");
});

test("erro na tela: só texto humano (nunca o texto técnico do validador)", () => {
  const tecnico = new M.HttpError("goal.id deve ser bracos_ombros|massa_geral", 400, { error: "goal.id deve ser …" });
  assert.equal(M.mensagemErro(tecnico), "Não deu para salvar agora. Tente de novo.");
  const humano = new M.HttpError("Não deu para salvar: confira objetivo.", 400, { error: "x", code: "perfil_invalido" });
  assert.equal(M.mensagemErro(humano), "Não deu para salvar: confira objetivo.");
  assert.equal(M.mensagemErro(new TypeError("Failed to fetch")), "Não deu para salvar agora. Tente de novo.");
});

test("menu ⋯ com o checkup pendente: abre o Mais e mostra só o que abre (voltar aos Primeiros passos e Conta)", async () => {
  contaNova();
  assert.equal(M.C.telaComCheckupPendente("mais", true), "mais");
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Mais, {}), r);
  const links = r.todos().filter((e) => e.localName === "a").map((a) => a.getAttribute("href"));
  assert.deepEqual(links, ["#primeiros-passos", "#primeiros-passos", "#conta"]); // #432 o 1º é a saída ‹ Perfil de treino
  [...new Set(links)].forEach((h) => assert.equal(M.C.telaComCheckupPendente(h!.slice(1), true), h === "#conta" ? "conta" : "primeiros-passos"));
  M.S.onboarding = "concluido"; M.render(M.h(M.Mais, {}), r);
  assert.equal(r.porClasse("linha").length, 8); // (#432 linha, não .sec) o Chat (#399, saiu da barra) + os 6 destinos + "Instalar o app" (#175); o Sobre (#171) vem depois, fora da lista
  const hrefs = r.todos().filter((e) => e.localName === "a").map((a) => a.getAttribute("href"));
  assert.ok(hrefs.includes("#chat"), "o Chat saiu da pílula e tem de estar em Mais");
  for (const d of ["#evolucao", "#corpo", "#academias", "#perfil", "#conta", "#vida"]) assert.ok(hrefs.includes(d), `${d} em Mais`);
  void HOJE_FICTICIO;
});

test("#399 Primeiros passos pendentes escondem a pílula: o botão Mais no topo mantém o acesso a Mais e Conta", () => {
  assert.equal(M.acessoMaisNoTopo("primeiros-passos", false), true);
  assert.equal(M.acessoMaisNoTopo("hoje", false), false, "com a pílula visível não precisa do botão");
  assert.equal(M.acessoMaisNoTopo("primeiros-passos", true), false, "conta de administração tem só a Conta");
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.BotaoMais, { screen: "primeiros-passos", adm: false }), r);
  const a = r.todos().find((e) => e.localName === "a")!;
  assert.equal(a.getAttribute("href"), "#mais"); assert.equal(a.getAttribute("aria-label"), "Mais opções");
  const r2 = document.createElement("div") as unknown as No;
  M.render(M.h(M.BotaoMais, { screen: "hoje", adm: false }), r2);
  assert.equal(r2.todos().filter((e) => e.localName === "a").length, 0, "com a pílula visível o botão não aparece");
});

test("#185 ia e iaacesso voltam do rascunho no meio de cada passo e enviam só ia no PATCH", async () => {
  contaNova();
  const escolha = "ia", acesso = "iaacesso"; // #481 rota por id; as #653 ia está no caminho; iaacesso abre no próprio link
  const iaAntiga = { usa: [], principal: null, testarGratis: true };
  estado = { account: CONTA, onboarding: "pendente", profile: { ia: iaAntiga }, gyms: [], week: {} };
  await M.loadServer();
  abrir(escolha);
  await clicar("Claude", corpo());
  const ia = { usa: [{ provedor: "claude", acesso: [] }], principal: "claude" };
  M.S.profile = M.C.perfilVazio();
  await M.loadServer();
  assert.deepEqual(M.S.profile.ia, ia);
  await clicar("Continuar");
  assert.deepEqual(patches(), [{ ia }]);

  estado.profile = { ia };
  abrir(acesso);
  await clicar("Assinatura", corpo());
  M.S.profile = M.C.perfilVazio();
  await M.loadServer();
  const iaComAcesso = { ...ia, usa: [{ provedor: "claude", acesso: ["assinatura"] }] };
  assert.deepEqual(M.S.profile.ia, iaComAcesso);
  await clicar("Continuar");
  assert.deepEqual(patches(), [{ ia }, { ia: iaComAcesso }]);
});

test("#185 a fila só reidrata e reenvia o perfil da sua conta", async () => {
  contaNova();
  const fetchAnterior = globalThis.fetch;
  const operacoes: { conta: string | null; dados: unknown }[] = [];
  let offline = true, sessao = CONTA.id;
  globalThis.fetch = async (url, init) => {
    if (url !== "/api/profile") return fetchAnterior(url, init);
    if (offline) throw new TypeError("offline");
    const conta = new Headers(init?.headers).get("X-Ciclo-Conta");
    if (sessao !== conta) return Response.json({ code: "conta_mudou" }, { status: 409 });
    operacoes.push({ conta, dados: JSON.parse(String(init?.body)).data });
    return Response.json({ ok: true });
  };
  try {
    const data = { saude: ["red_s"] };
    await M.send("PUT", "/api/profile", { data });
    M.queue.push({ method: "PATCH", path: "/api/profile", body: { data: { minutes: 145 } } }); // fila anterior à #185
    offline = false;
    sessao = "conta-bia"; // outra aba mudou o cookie, esta aba ainda mostra a Ana
    await assert.rejects(M.patchPerfilConfirmado({ iaGuia: {} }), (e: any) => e.status === 409);
    assert.equal(M.queue.length, 2, "a confirmação ignora as entradas antigas sem dono");
    M.S.account = null; // nova página, outro login no mesmo navegador
    estado = { account: { id: "conta-bia" }, profile: {}, gyms: [], week: {} };
    await M.loadServer();
    assert.equal(M.S.profile.saude, undefined);
    assert.equal(M.S.profile.minutes, null);
    await M.flush();
    assert.deepEqual(operacoes, []);
    assert.equal(M.queue.length, 1, "a operação da Ana aguarda a conta dela");
    M.S.account = null;
    sessao = CONTA.id;
    estado = { ...estado, account: CONTA };
    await M.loadServer();
    assert.deepEqual(M.S.profile.saude, data.saude);
    await M.flush();
    assert.deepEqual(operacoes, [{ conta: CONTA.id, dados: data }]);
    assert.equal(M.queue.length, 0);
  } finally {
    globalThis.fetch = fetchAnterior;
  }
});

test("#185 confirmar Sua IA esvazia apenas os PUT/PATCH do perfil da conta, na ordem", async () => {
  contaNova();
  const item = (method: string, path: string, data: unknown, contaEsperada?: string) => ({
    method, path, body: { data, contaEsperada },
  });
  const outraRota = item("POST", "/api/pains", { region: "ombro" }, CONTA.id); // #619 item sem dono não sai
  const outraConta = item("PATCH", "/api/profile", { minutes: 35 }, "conta-bia");
  M.queue.push(outraRota, item("PUT", "/api/profile", { minutes: 45 }, CONTA.id), outraConta,
    item("PATCH", "/api/profile", { minutes: 55 }, CONTA.id));
  const ia = { usa: [], testarGratis: false };
  await M.patchPerfilConfirmado({ ia });
  assert.deepEqual(chamadas.map(c => [c.method, c.path, c.body.data]), [
    ["PUT", "/api/profile", { minutes: 45 }], ["PATCH", "/api/profile", { minutes: 55 }], ["PATCH", "/api/profile", { ia }],
  ]);
  assert.deepEqual(M.queue, [outraRota, outraConta]);
  await M.flush();
  assert.equal(chamadas.at(-1)?.path, outraRota.path, "o flush geral mantém o comportamento anterior");
  assert.deepEqual(M.queue, [outraConta]);
});

test("aviso de instalar no 1º passo (#320): botão ghost em elemento próprio depois da frase (coluna no CSS), sem estilo inline; só no passo 0; o tutorial devolve ao passo", async () => {
  contaNova(); abrir("abertura");
  const aviso = raiz.porClasse("pp-instalar")[0];
  assert.ok(aviso, "sem o aviso de instalar no passo 0");
  assert.match(texto(aviso), /Quer o Ciclo na tela de início\?.*Veja como instalar o app/);
  const link = botao("Veja como instalar o app", aviso);
  assert.ok(link.className.split(/\s+/).includes("botao") && link.className.split(/\s+/).includes("texto"));
  const filhos = aviso.childNodes.filter((c) => c.nodeType === 1);
  assert.equal(filhos.length, 2, "frase e botão são dois blocos");
  assert.ok(filhos[0].className.includes("pp-instalar-t") && /Quer o Ciclo/.test(texto(filhos[0])), "a frase vem primeiro");
  assert.equal(filhos[1], link, "o botão vem depois da frase, fora dela");
  assert.match(readFileSync(join(WEB, "src/app.css"), "utf8"), /\.pp-instalar\{[^}]*flex-direction:column/, "o CSS empilha frase e botão");
  assert.equal(link.getAttribute("href"), "#mais/instalar/primeiros-passos");
  assert.ok(!aviso.todos().some((e) => e.hasAttribute("style")) && !aviso.hasAttribute("style"), "sem style inline");
  abrir("objetivo");
  assert.equal(raiz.porClasse("pp-instalar").length, 0, "só no 1º passo");
});

test("Pular por agora do tutorial volta aos Primeiros passos quando foi de lá que abriu, e a Mais nos outros casos (#320)", async () => {
  for (const [parts, esperado] of [[["instalar", "primeiros-passos"], "#primeiros-passos"], [["instalar"], "#mais"]] as const) {
    nav.loc.hash = `#mais/${parts.join("/")}`;
    const r = document.createElement("div") as unknown as No;
    M.render(M.h(M.Mais, { route: { screen: "mais", parts: [...parts], query: {} } }), r);
    const pular = r.todos().find((e) => e.localName === "button" && texto(e) === "Pular por agora");
    assert.ok(pular, "tutorial não abriu");
    pular.click(); await tick();
    assert.equal(nav.loc.hash, esperado);
    M.render(null, r);
  }
});

test("#481 LGPD: o rascunho de saúde dos Primeiros passos (ciclo:pp-rascunho e ciclo:pp) some ao sair e ao apagar a conta", async () => {
  contaNova(); abrir("dores");
  M.rascunhoPP.gravar({ weightKg: 70, sex: "f" });
  localStorage.setItem("ciclo:pp", JSON.stringify({ step: "corpo", semDor: true }));
  assert.ok(localStorage.getItem("ciclo:pp-rascunho"), "o rascunho existe antes");
  M.limparNavegador();
  assert.equal(localStorage.getItem("ciclo:pp-rascunho"), null, "rascunho de saúde ficou no aparelho");
  assert.equal(localStorage.getItem("ciclo:pp"), null, "passo e 'Nenhuma dor' ficaram no aparelho");
  assert.deepEqual(M.rascunhoPP.ler(), {});
  // os dois caminhos que saem da conta passam por limparNavegador
  const fonte = (f: string) => readFileSync(join(WEB, "src/screens/conta", f), "utf8");
  assert.match(fonte("comum.tsx"), /export async function sair\(\)[\s\S]*?limparNavegador\(\)/, "Sair não limpa o aparelho");
  assert.match(fonte("apagar-conta.tsx"), /function limparTudo\(\)[\s\S]*?limparNavegador\(\)[\s\S]*?\/confirmar`[\s\S]*?limparTudo\(\);/, "Apagar conta não limpa o aparelho");
});

test("#570 Corpo: 'Prefiro não dizer' fica marcado, grava sex 'n' no passo e o Continuar segue", async () => {
  contaNova(); abrir("corpo");
  assert.deepEqual(corpo().todos().filter((e) => e.localName === "button" && e.getAttribute("aria-pressed") !== null).map((e) => texto(e)).slice(0, 3), ["Masculino", "Feminino", "Prefiro não dizer"]);
  await clicar("Prefiro não dizer", corpo());
  assert.equal(M.S.profile.sex, "n"); assert.deepEqual(marcados(), ["Prefiro não dizer"]);
  await clicar("Continuar"); await tick();
  assert.deepEqual(patches().at(-1), { sex: "n" });
  assert.equal(await esperarRota("#primeiros-passos/resumo"), "#primeiros-passos/resumo");
});

// ---------- #655/#656 reação, cenas entre perguntas e transição ----------
const quadro = () => raiz.porClasse("pp-quadro")[0];
const titulos = () => raiz.porClasse("pp-q").map((e) => texto(e));
const cenaNaTela = () => raiz.todos().find((e) => e.getAttribute("data-cena"))?.getAttribute("data-cena") ?? null;
const reacaoNaTela = () => raiz.porClasse("pp-reacao").map((e) => texto(e)).join(" ");
/** Os efeitos do Preact (e o pacote das cenas) chegam depois de um quadro. */
const assentar = async () => { await new Promise((r) => setTimeout(r, 120)); redesenhar(); await tick(); };
const andar = async (rotulo: string) => { await clicar(rotulo); await assentar(); };
function respondido() {
  contaNova(); M.esquecerCenas();
  Object.assign(M.S.profile.goal, M.C.goalDefaults("shape_v"));
  Object.assign(M.S.profile, { level: 1, places: ["casa"], daysUsual: ["seg", "qua"], daysTarget: 2, minutes: 45, subPriorities: ["ombro_lat"] });
}

test("#655 a reação aparece ao marcar, na própria pergunta; antes não há nada, e a seguinte não repete a frase", async () => {
  contaNova(); M.esquecerCenas(); Object.assign(M.S.profile.goal, M.C.goalDefaults("forca")); abrir("barreira"); await tick();
  assert.equal(reacaoNaTela(), "", "sem resposta, silêncio");
  const vaga = () => raiz.porClasse("pp-vaga")[0];
  assert.equal(vaga().getAttribute("aria-live"), "polite", "a região existe antes do toque, para o leitor de tela anunciar");
  await clicar("Falta de tempo", corpo());
  const r = M.C.reacaoPP("barreira", M.S.profile);
  for (const t of [r.acolhe, r.linha, r.apoio]) assert.ok(reacaoNaTela().includes(t), t);
  assert.equal(raiz.porClasse("pp-cta")[0].porClasse("pp-reacao").length, 0, "no conteúdo, depois das opções: o rodapé fixo nunca cobre uma opção");
  assert.equal(quadro().porClasse("pp-reacao").length, 1);
  await andar("Continuar");
  assert.equal(reacaoNaTela(), "", "pergunta nova sem resposta: sem reação");
  assert.equal(texto(raiz.porClasse("pp-abre")[0]), M.C.retomadaPP("experiencia", M.S.profile));
  assert.ok(!texto(raiz).includes(r.acolhe));
});

test("#655 resposta desmarcada: a reação sai na hora, sem vaga preenchida nem frase antiga", async () => {
  for (const [passo, campo, valor] of [["barreira", "barreira", "tempo"], ["acompanhar", "acompanhar", ["sono"]]] as const) {
    contaNova(); M.esquecerCenas(); (M.S.profile as any)[campo] = valor; abrir(passo); await tick();
    const antes = reacaoNaTela(); assert.ok(antes, passo);
    assert.equal(raiz.porClasse("pp-salvo").length, 0, "a reação ocupa o lugar do aviso de rascunho; o botão não se move");
    (M.S.profile as any)[campo] = undefined; redesenhar(); await tick();
    assert.equal(reacaoNaTela(), "", passo);
    assert.equal(raiz.porClasse("pp-vaga")[0].childNodes.length, 0, "vaga vazia (o CSS a tira da grade)");
    assert.ok(!texto(raiz).includes(antes));
    assert.equal(raiz.porClasse("pp-salvo").length, 1);
  }
});

const cartao = () => raiz.porClasse("pp-reacao")[0];
const parada = () => cartao().className.split(" ").includes("parada");

test("#655 várias escolhas: o cartão da reação é o mesmo a cada toque (não pisca); numa escolha só, resposta nova entra de novo", async () => {
  for (const [passo, toques] of [["acompanhar", ["Comida", "Sono", "Água", "Comida", "Só o treino por enquanto"]], ["onde", ["Casa", "Academia", "Casa"]]] as const) {
    contaNova(); M.esquecerCenas(); abrir(passo); await tick();
    await clicar(toques[0], corpo());
    const primeiro = cartao();
    for (const t of toques.slice(1)) { await clicar(t, corpo()); assert.equal(cartao(), primeiro, `${passo}: ${t} remontou o cartão`); assert.ok(!parada()); }
  }
  contaNova(); M.esquecerCenas(); abrir("barreira"); await tick();
  await clicar("Falta de tempo", corpo()); const antes = cartao();
  await clicar("Manter a constância", corpo()); assert.notEqual(cartao(), antes, "outra resposta: entra de novo");
});

test("#655 voltar a uma pergunta já respondida mostra a reação parada; marcar outra coisa volta a animar", async () => {
  contaNova(); M.esquecerCenas(); Object.assign(M.S.profile.goal, M.C.goalDefaults("constancia")); abrir("barreira"); await assentar();
  await clicar("Falta de tempo", corpo()); assert.ok(!parada(), "acabou de marcar");
  await andar("Continuar"); await andar("Voltar uma pergunta");
  assert.ok(parada(), "já estava respondida");
  await clicar("Manter a constância", corpo()); assert.ok(!parada());
  await clicar("Falta de tempo", corpo()); assert.ok(!parada(), "marcar de novo a primeira também responde");
  M.S.profile.acompanhar = ["sono"]; abrir("acompanhar"); await assentar();
  assert.ok(parada()); await clicar("Comida", corpo()); assert.ok(parada(), "em várias escolhas o cartão segue o mesmo, sem reanimar");
  const pp = readFileSync(join(WEB, "src", "screens", "primeiros-passos", "pp.css"), "utf8");
  assert.match(pp, /\.pp-reacao:not\(\.parada\)/);
});

test("#655 dores e corpo: subtítulo, frase de dados de saúde e alerta de dor forte seguem; a reação não toma o lugar deles", async () => {
  contaNova(); M.esquecerCenas(); abrir("dores"); await tick();
  await clicar("Nenhuma dor", corpo());
  assert.match(reacaoNaTela(), /sem dor/);
  assert.ok(texto(raiz).includes(M.C.TEXTO_PASSOS_PP.dores.sub));
  await clicar("Lombar", corpo()); await clicar("Forte", corpo());
  assert.ok(texto(raiz).includes(M.C.AVISO_DOR_FORTE_PP));
  assert.equal(reacaoNaTela(), "", "com dor forte só o alerta fala");
  abrir("corpo"); await clicar("Masculino", corpo());
  assert.ok(texto(raiz).includes(M.C.FRASE_CORPO_SAUDE)); assert.ok(texto(raiz).includes(M.C.TEXTO_PASSOS_PP.corpo.sub));
  assert.equal(reacaoNaTela(), "");
  M.S.pains = [];
});

test("#656 ida entra da direita, volta da esquerda, primeira abertura parada; o foco vai ao título a cada troca e nunca na primeira", async () => {
  contaNova(); M.esquecerCenas();
  const focados: string[] = [], original = No.prototype.focus;
  No.prototype.focus = function (this: No) { if (this.localName === "h1") focados.push(texto(this)); };
  try {
    Object.assign(M.S.profile.goal, M.C.goalDefaults("constancia")); abrir("objetivo"); await assentar();
    assert.equal(quadro().getAttribute("data-dir"), "nenhuma"); assert.deepEqual(focados, []);
    const botaoAntes = raiz.porClasse("pp-cta")[0], topoAntes = raiz.porClasse("topo-passos")[0];
    await andar("Continuar");
    assert.equal(quadro().getAttribute("data-dir"), "ida");
    assert.deepEqual(focados, [M.C.TEXTO_PASSOS_PP.barreira.title]);
    assert.equal(raiz.porClasse("pp-cta")[0], botaoAntes, "o botão não remonta"); assert.equal(raiz.porClasse("topo-passos")[0], topoAntes, "nem o progresso");
    await andar("Voltar uma pergunta");
    assert.equal(quadro().getAttribute("data-dir"), "volta");
    assert.equal(focados.at(-1), M.C.TEXTO_PASSOS_PP.objetivo.title);
  } finally { No.prototype.focus = original; }
});

test("#656 toques rápidos em Continuar e Voltar chegam ao passo certo sem perder resposta", async () => {
  contaNova(); M.esquecerCenas(); Object.assign(M.S.profile.goal, M.C.goalDefaults("constancia")); abrir("barreira"); await assentar();
  await clicar("Falta de tempo", corpo());
  const b = botao("Continuar"); b.click(); b.click(); await tick(); redesenhar();
  assert.equal(nav.loc.hash, "#primeiros-passos/experiencia", "dois toques antes de redesenhar não pulam pergunta");
  await clicar("Voltar uma pergunta"); await clicar("Continuar"); await clicar("Voltar uma pergunta");
  assert.equal(nav.loc.hash, "#primeiros-passos/barreira");
  assert.deepEqual(marcados(), ["Falta de tempo"]);
});

test("#655 cena depois de 'onde': no lugar da pergunta, com as respostas reais; um toque pula; Voltar nunca a traz de volta", async () => {
  respondido(); abrir("onde"); await assentar();
  await andar("Continuar");
  assert.equal(nav.loc.hash, "#primeiros-passos/rotina");
  assert.equal(cenaNaTela(), "em-casa");
  assert.deepEqual(titulos(), [], "a pergunta só entra depois");
  assert.ok(botao("Continuar"), "o Continuar fica no lugar");
  assert.equal(raiz.porClasse("pp-trava").length, 0, "durante a cena não cobra a pergunta que ainda não apareceu");
  await andar("Continuar");
  assert.equal(nav.loc.hash, "#primeiros-passos/rotina", "o toque pula a cena, não a pergunta");
  assert.equal(cenaNaTela(), null); assert.deepEqual(titulos(), [M.C.TEXTO_PASSOS_PP.rotina.title]);
  await andar("Voltar uma pergunta");
  assert.equal(nav.loc.hash, "#primeiros-passos/onde"); assert.equal(cenaNaTela(), null);
  await andar("Continuar");
  assert.equal(cenaNaTela(), null, "uma vez só"); assert.deepEqual(titulos(), [M.C.TEXTO_PASSOS_PP.rotina.title]);
});

test("#655 a semana toca depois da rotina e a de IA depois de 'além do treino'; Voltar no meio sai sem empurrar; foco depois dos músculos", async () => {
  respondido(); abrir("rotina"); await assentar();
  await andar("Continuar");
  assert.equal(nav.loc.hash, "#primeiros-passos/acompanhar"); assert.equal(cenaNaTela(), "sua-semana");
  await andar("Continuar");
  assert.equal(cenaNaTela(), null, "uma cena só: depois dela vem a pergunta");
  assert.deepEqual(titulos(), [M.C.TEXTO_PASSOS_PP.acompanhar.title]);
  await andar("Continuar");
  assert.equal(nav.loc.hash, "#primeiros-passos/ia"); assert.equal(cenaNaTela(), "sua-ia");
  await andar("Voltar uma pergunta");
  assert.equal(nav.loc.hash, "#primeiros-passos/acompanhar"); assert.equal(cenaNaTela(), null);
  await new Promise((r) => setTimeout(r, 400)); redesenhar();
  assert.equal(nav.loc.hash, "#primeiros-passos/acompanhar", "a cena deixada para trás não empurra");
  await andar("Continuar");
  assert.equal(cenaNaTela(), null, "já apareceu"); assert.deepEqual(titulos(), [M.C.TEXTO_PASSOS_PP.ia.title]);
  abrir("musculos"); await assentar(); await andar("Continuar");
  assert.equal(cenaNaTela(), "seu-foco"); assert.match(texto(raiz), /ombro/i);
  // recarregar no meio (a tela monta de novo): abre na pergunta, sem cena
  abrir("dores"); await assentar();
  assert.equal(cenaNaTela(), null); assert.deepEqual(titulos(), [M.C.TEXTO_PASSOS_PP.dores.title]);
});

test("#655 a cena termina e dá lugar à pergunta sozinha", async () => {
  respondido(); abrir("onde"); await assentar();
  await andar("Continuar"); assert.equal(cenaNaTela(), "em-casa");
  await new Promise((r) => setTimeout(r, M.CENA_MS.alto + M.LEITURA_MS.alto + 300)); redesenhar(); await tick();
  assert.equal(cenaNaTela(), null); assert.deepEqual(titulos(), [M.C.TEXTO_PASSOS_PP.rotina.title]);
});

test("#655 Resumo: só em casa e sem equipamento vê a linha honesta, com o link para contar o que tem", async () => {
  respondido(); abrir("resumo"); await tick();
  assert.ok(texto(raiz).includes(M.C.AVISO_PESO_DO_CORPO_PP));
  assert.equal(botao(M.C.LINK_PESO_DO_CORPO_PP).getAttribute("href"), "#primeiros-passos/casa");
  M.S.profile.equipamentos = ["halteres"]; abrir("resumo"); await tick();
  assert.ok(!texto(raiz).includes(M.C.AVISO_PESO_DO_CORPO_PP));
});

test("#656 a tela não anima duas vezes; o movimento é só transform e opacity e some com reduzir movimento", () => {
  const app = readFileSync(join(WEB, "src", "app.css"), "utf8"), pp = readFileSync(join(WEB, "src", "screens", "primeiros-passos", "pp.css"), "utf8");
  assert.match(app, /\.view\.on\.view\[aria-label="primeiros-passos"\]\[data-dir\]\[data-par\]\{animation:esmaece/);
  for (const [, corpoKf] of pp.matchAll(/@keyframes pp-(?:entra|sobe|some)\{((?:[^{}]*\{[^{}]*\})+)\}/g)) {
    for (const [, decl] of corpoKf.matchAll(/\{([^{}]*)\}/g)) for (const d of decl.split(";").filter(Boolean)) assert.match(d, /^(opacity|transform):/, d);
  }
  const ritmo = pp.slice(pp.indexOf("/* ---- #656"));
  const semMovimento = ritmo.slice(0, ritmo.indexOf("@media (prefers-reduced-motion:no-preference)"));
  assert.doesNotMatch(semMovimento, /animation|transition/, "toda animação do ritmo só vale sem reduzir movimento");
});

// ---------- #655 a geração da semana: nova tentativa, outra geração em curso, folha fechada e leitura que falha ----------
const HOJE = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
let avisos: No;
/** Só o aviso aberto: o já fechado continua na árvore e enganaria a espera. */
const aviso = () => (avisos ? avisos.porClasse("show").map((e) => texto(e)).join(" ") : "");
async function montarAvisos() {
  M.dispensarToast(); await tick();
  if (!avisos) { avisos = document.createElement("div") as unknown as No; M.render(M.h(M.Toast, null), avisos as never); }
}
async function ate(cond: () => unknown, msg: string, ms = 15000) {
  for (const fim = Date.now() + ms; Date.now() < fim; await tick()) if (cond()) return;
  assert.fail(`${msg} (aviso: ${aviso()})`);
}
const tocarAviso = async (rotulo: string) => { botao(rotulo, avisos).click(); await tick(); redesenhar(); };
const escritas = () => chamadas.filter((c) => c.method !== "GET" && !c.path.startsWith("/api/uso")).map((c) => `${c.method} ${c.path.replace(/\d{4}-\d{2}-\d{2}/, "D")}`);
/** Rede ruim: o pedido fica no ar, a pessoa fecha a folha e só depois ele falha (o erro vai para o aviso). */
const gerarEFalhar = async (presa: (method: string, path: string) => boolean, como: "500" | "offline" = "500") => {
  respondido(); await montarAvisos(); abrir("resumo");
  let foi = false;
  falha = (m, path) => (!foi && presa(m, path) ? (foi = true, "presa") : null);
  await clicar("Gerar a minha semana"); await ate(() => foi, "o pedido não saiu");
  M.closeSheet(); await tick(); soltar(como);
  await ate(() => /Tentar de novo/.test(aviso()), "sem o aviso com Tentar de novo");
  falha = null; chamadas.length = 0;
};

test("#565 'Tentar de novo' passa pela trava de idade: com 15 digitado nada sai e a pessoa vai à pergunta", async () => {
  await gerarEFalhar((_m, path) => path.startsWith("/api/day-plan"));
  abrir("corpo");
  const idade = corpo().todos().find((e) => e.attrs.id === "pp-age")!;
  idade.value = "15"; idade.dispatch("input"); await tick(); redesenhar();
  assert.equal(M.idadePendente.presa, true); chamadas.length = 0;
  abrir("rotina");
  await tocarAviso("Tentar de novo"); await new Promise((r) => setTimeout(r, 60)); redesenhar();
  assert.deepEqual(escritas(), [], "nada vai ao servidor nem a conta é concluída");
  assert.equal(M.S.onboarding, "pendente");
  assert.equal(nav.loc.hash, "#primeiros-passos/corpo");
  assert.match(aviso(), /Confirme a sua idade ou corrija para 18 ou mais\./);
  assert.equal(M.isSheetOpen(), false);
  M.idadePendente.presa = false; M.idadePendente.txt = "";
});

test("#565 idade de menor digitada com o envio no ar: a conta não é concluída", async () => {
  respondido(); await montarAvisos(); abrir("resumo");
  falha = (_m, path) => (path.startsWith("/api/day-plan") ? "presa" : null);
  await clicar("Gerar a minha semana"); await ate(() => chamadas.some((c) => c.path.startsWith("/api/day-plan")), "o pedido não saiu");
  M.closeSheet(); await tick(); falha = null; abrir("corpo");
  const idade = corpo().todos().find((e) => e.attrs.id === "pp-age")!;
  idade.value = "15"; idade.dispatch("input"); await tick(); redesenhar(); chamadas.length = 0;
  // o motivo vem do envio barrado (com "Tentar de novo"), não de um aviso que sobrou na tela
  soltar("ok"); await ate(() => /Confirme a sua idade[^]*Tentar de novo/.test(aviso()), "sem o motivo");
  assert.deepEqual(escritas(), []); assert.equal(M.S.onboarding, "pendente");
  M.idadePendente.presa = false; M.idadePendente.txt = "";
});

test("'Tentar de novo' valida de novo e calcula o treino com as respostas do momento", async () => {
  await gerarEFalhar((_m, path) => path.startsWith("/api/day-plan"));
  M.S.profile.daysUsual = []; abrir("corpo");
  await tocarAviso("Tentar de novo"); await new Promise((r) => setTimeout(r, 60)); redesenhar();
  assert.deepEqual(escritas(), []); assert.equal(nav.loc.hash, "#primeiros-passos/rotina", "leva à pergunta que falta");
  assert.match(aviso(), /Falta responder: dias em que você treina/i);

  await gerarEFalhar((_m, path) => path.startsWith("/api/day-plan"));
  M.S.profile.minutes = 20;
  await tocarAviso("Tentar de novo");
  await ate(() => chamadas.some((c) => c.path.startsWith("/api/day-plan")), "sem o treino de hoje");
  const plano = chamadas.find((c) => c.path.startsWith("/api/day-plan"))!.body.plan;
  assert.ok(plano.setsTotal <= M.C.capDeSeries(20), `plano velho: ${plano.setsTotal} séries para 20 min`);
  await ate(() => M.S.onboarding === "concluido", "não concluiu");
});

test("'Tentar de novo' de um aviso antigo, com outra semana já gerando: diz isso e não pede duas vezes", async () => {
  await gerarEFalhar((_m, path) => path.startsWith("/api/day-plan"));
  await ate(() => /Tentar de novo/.test(aviso()), "sem o aviso");
  falha = (_m, path) => (path === "/api/profile" ? "presa" : null);
  abrir("resumo"); await clicar("Gerar a minha semana"); await ate(() => chamadas.length, "a 2ª não começou");
  M.closeSheet(); await tick();
  await tocarAviso("Tentar de novo");
  await ate(() => /Já estou gerando a sua semana\./.test(aviso()), "sem a explicação certa");
  assert.doesNotMatch(aviso(), /Gerar treino/);
  assert.equal(chamadas.filter((c) => c.path === "/api/profile").length, 1);
  falha = null; soltar(); await new Promise((r) => setTimeout(r, 40)); M.closeSheet(); await tick();
});

test("com um 'Gerar treino' em curso, 'Gerar a minha semana' explica e não fica preso; e o inverso", async () => {
  respondido(); await montarAvisos(); abrir("resumo");
  let cancela = (_e: unknown) => {}, pedidos = 0;
  const treino = { pedir: () => { pedidos++; return new Promise<{ week: unknown }>((_r, n) => { cancela = n; }); }, adotar: () => {}, pendente: () => {} };
  await M.gerarTreinoComModal(HOJE(), treino); M.closeSheet(); await tick(); chamadas.length = 0;
  await clicar("Gerar a minha semana"); await new Promise((r) => setTimeout(r, 60)); redesenhar();
  assert.match(aviso(), /Ainda estou gerando o seu treino\. Quando terminar, toque em Gerar a minha semana\./);
  assert.equal(botao("Gerar a minha semana").hasAttribute("disabled"), false);
  assert.deepEqual(escritas(), []);
  cancela(new Error("fim do teste")); await tick(); M.closeSheet(); await tick();

  falha = (_m, path) => (path === "/api/profile" ? "presa" : null);
  await clicar("Gerar a minha semana"); await ate(() => chamadas.length, "a semana não começou");
  M.closeSheet(); await tick();
  assert.equal(await M.gerarTreinoComModal(HOJE(), treino), false);
  assert.equal(pedidos, 1, "o treino não começa por cima");
  await ate(() => /Ainda estou gerando a sua semana\. Quando terminar, toque em Gerar treino\./.test(aviso()), "sem a explicação");
  falha = null; soltar(); await new Promise((r) => setTimeout(r, 40)); M.closeSheet(); await tick();
});

test("fechou a folha: o botão do resumo reabre; fora do resumo, avisa 'Semana gerada' com 'Ver' sem puxar", async () => {
  respondido(); await montarAvisos(); abrir("resumo");
  await clicar("Gerar a minha semana"); await ate(() => M.isSheetOpen(), "sem a folha");
  M.closeSheet(); await tick(); redesenhar();
  assert.equal(M.isSheetOpen(), false);
  assert.equal(botao("Gerando…").hasAttribute("disabled"), false);
  await clicar("Gerando…"); assert.equal(M.isSheetOpen(), true, "reabre a mesma geração");
  M.closeSheet(); await tick(); abrir("corpo"); chamadas.length = 0;
  await ate(() => M.S.onboarding === "concluido", "não concluiu");
  redesenhar();
  assert.equal(nav.loc.hash, "#primeiros-passos/corpo", "quem saiu do resumo não é puxado");
  await ate(() => /Semana gerada.*Ver/.test(aviso()), "sem o aviso com Ver");
  await tocarAviso("Ver");
  assert.equal(await esperarRota("#hoje"), "#hoje");
});

test("Pular com a semana sendo gerada (mesmo voltando de outra tela) espera e não grava 'pulado' por cima", async () => {
  respondido(); await montarAvisos(); abrir("resumo");
  falha = (_m, path) => (path.startsWith("/api/day-plan") ? "presa" : null);
  await clicar("Gerar a minha semana"); await ate(() => chamadas.some((c) => c.path.startsWith("/api/day-plan")), "o pedido não saiu");
  M.closeSheet(); await tick(); abrir("dores"); chamadas.length = 0;
  await clicar("Pular por agora"); await tick();
  assert.deepEqual(escritas(), []); assert.equal(nav.loc.hash, "#primeiros-passos/dores");
  await ate(() => /Ainda estou gerando a sua semana\./.test(aviso()), "sem a explicação");
  falha = null; soltar("ok"); await ate(() => M.S.onboarding === "concluido", "não concluiu");
  assert.equal(M.S.profile.meta.checkup, "feito");
});

test("Pular com a semana já salva (só a leitura falhou) vai para o Hoje sem marcar 'pulado'", async () => {
  await gerarEFalhar((m, path) => m === "GET" && path.startsWith("/api/week"), "500");
  abrir("resumo"); chamadas.length = 0;
  await clicar("Pular por agora");
  assert.equal(await esperarRota("#hoje"), "#hoje");
  assert.deepEqual(escritas(), []); assert.equal(M.S.onboarding, "concluido"); assert.equal(M.S.profile.meta.checkup, "feito");
});

test("conta concluída e só a leitura falhou: diz que a semana foi salva; tentar de novo só lê", async () => {
  for (const [quebra, resto] of [["500", "Tente de novo."], ["offline", "Sem conexão. Confira o sinal e tente de novo."]] as const) {
    await gerarEFalhar((m, path) => m === "GET" && path.startsWith("/api/week"), quebra);
    assert.ok(aviso().includes(`A semana foi salva e falta carregar. ${resto}`), aviso());
    assert.doesNotMatch(aviso(), /Não deu para gerar/);
    await tocarAviso("Tentar de novo");
    await ate(() => M.S.onboarding === "concluido", "não carregou");
    assert.deepEqual(escritas(), [], "só leu a semana");
    assert.ok(chamadas.some((c) => c.path.startsWith("/api/week")));
    assert.equal(await esperarRota("#hoje"), "#hoje"); await tick();
  }
});

test("#655 leitor de tela: a cena é anunciada ao entrar, numa região que já existia, e some do anúncio ao sair", async () => {
  respondido(); abrir("rotina"); await assentar();
  const regiao = () => raiz.porClasse("pp-anuncio")[0];
  assert.equal(regiao().getAttribute("aria-live"), "polite"); assert.equal(texto(regiao()), "");
  const antes = regiao();
  await andar("Continuar");
  assert.equal(regiao(), antes, "a mesma região (senão o anúncio se perde)");
  assert.match(texto(regiao()), /^Sua semana com 2 treinos de 45 min.*até cerca de 15 séries/);
  await andar("Continuar");
  assert.equal(cenaNaTela(), null); assert.equal(texto(regiao()), "");
});

test("#655 'Ver de novo' repete a cena inteira: não avança, e só segue quando a repetição termina", async () => {
  respondido(); abrir("onde"); await assentar();
  await andar("Continuar"); assert.equal(cenaNaTela(), "em-casa");
  const estadoDaCena = () => raiz.todos().find((e) => e.getAttribute("data-cena"))?.getAttribute("data-estado");
  const esperar = async (ms: number) => { await new Promise((r) => setTimeout(r, ms)); redesenhar(); };
  await esperar(M.CENA_MS.alto + 200); assert.equal(estadoDaCena(), "final");
  // o toque no botão chega também ao invólucro (o DOM de teste não borbulha: dispara os dois, na ordem do navegador)
  const involucro = raiz.porClasse("pp-cena")[0];
  botao("Ver de novo a cena do lugar de treino").click(); involucro.dispatch("click");
  await esperar(M.LEITURA_MS.alto + 300);
  assert.equal(cenaNaTela(), "em-casa", "o tempo de leitura da 1ª vez não empurra a repetição");
  assert.equal(estadoDaCena(), "tocando");
  await esperar(M.CENA_MS.alto + M.LEITURA_MS.alto);
  assert.equal(cenaNaTela(), null, "terminou a repetição: segue");
});
