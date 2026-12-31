// #70 `npm run e2e -- <roteiro>` (ou e2e:primeiro-acesso, e2e:pular): roteiro de tela no Chrome headless, sem túnel, num cenário local.
// Sobe `dev:cenario vazio` sozinho (porta 8793, banco próprio em .wrangler/cenarios/vazio) e o derruba no fim; com CICLO_URL=http://localhost:PORTA
// usa um cenário vazio que você já subiu (e o reseta antes). Falha NO PRIMEIRO passo errado e diz qual.
// Só localhost. Roteiro manual equivalente: docs/11-testar-antes-de-subir.md
import { CENARIOS, ROOT, comandos, urlAbertura } from "./cenarios/index.mjs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { abrirChrome, sleep } from "./cenarios/cdp.mjs";
import { subirCenarioFilho } from "./cenarios/processo.mjs";
import { emCI, umaVezMais } from "./cenarios/estavel.mjs";
import { medeToque } from "../apps/web/src/lib/dicas/doherty.ts"; // #417 dica 9: roda na página por String(medeToque)

const PORTA = Number(process.env.CENARIO_PORTA) || 8793;
const ROTEIROS = { "primeiro-acesso": primeiroAcesso, "convite-novo": conviteNovo, "convite-tema": conviteTema, "convite-app": conviteApp, instalar, pular, "treino-atual": treinoAtual, "treino-cartao": treinoCartao, "treino-abas": treinoAbas, navegacao, comida, chat, "sem-academia": semAcademia, teclado, diario, dores, conta, evolucao, transicao };
/** Cenário de cada roteiro (padrão: vazio). #74: o "Meu treino atual" roda na conta em uso (semi). */
const CENARIO_DO = { "treino-atual": "semi", "treino-abas": "semi", navegacao: "semi", evolucao: "semi", "treino-cartao": "semi", transicao: "semi" };
const CENARIO = CENARIO_DO[process.argv[2]] ?? "vazio";
const nome = process.argv[2];
if (!ROTEIROS[nome]) { console.error(`✖ roteiro: ${Object.keys(ROTEIROS).join(" | ")}`); process.exit(2); }
const BASE = (process.env.CICLO_URL ?? `http://localhost:${PORTA}`).replace(/\/$/, "");
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) { console.error("✖ só roda em localhost"); process.exit(2); }
const CTRL = Number(process.env.CENARIO_CTRL_PORTA) || Number(new URL(BASE).port || 80) + 4; // controle do cenário (reset)

let n = 0;
async function passo(titulo, fn, c) {
  n++;
  try { await fn(); } catch (e) { console.log(`✖ ${n}. ${titulo}\n    ${e.message}`); e.impresso = true; throw e; }
  const erros = c.consola; // #71: nenhum erro de console é tolerado
  if (erros.length) { const m = `console com erro/aviso: ${erros[0].texto.slice(0, 200)}`; console.log(`✖ ${n}. ${titulo}\n    ${m}`); throw Object.assign(new Error(m), { impresso: true }); }
  c.consola.length = 0;
  console.log(`✔ ${n}. ${titulo}`);
}
const igual = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: veio ${JSON.stringify(a)}, esperado ${JSON.stringify(b)}`); };
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };

async function subir() {
  if (process.env.CICLO_URL) { // cenário vazio já no ar: reseta
    const r = await fetch(`http://127.0.0.1:${CTRL}/reset`, { method: "POST", headers: { "x-ciclo-cenario": "reset" } }).catch(() => null);
    if (!r?.ok) throw new Error(`não achei o dev:cenario ${CENARIO} no ar (npm run dev:cenario -- ${CENARIO})`);
    return () => {};
  }
  // #164 grupo próprio, morte do grupo e espera da porta recusar: scripts/cenarios/processo.mjs (o mesmo do e2e:mcp)
  const { filho, log: lerLog, parar } = subirCenarioFilho({ cenario: CENARIO, porta: PORTA, ctrl: CTRL });
  const fim = Date.now() + 300_000; // #74 o semi grava 2 semanas de treinos pela API (limite de escritas por minuto)
  while (!lerLog().includes("Resetar:") && Date.now() < fim && filho.exitCode === null) await sleep(300);
  if (!lerLog().includes("Resetar:")) { await parar(); throw new Error(`o cenário ${CENARIO} não subiu:\n${lerLog().split("\n").slice(-15).join("\n")}`); }
  // o Worker avisa "Resetar:" antes de servir os arquivos do app: sem esperar o / responder 200, o 1º passo pega 404 (instável)
  for (let i = 0; i < 150 && (await fetch(`${BASE}/`).then((r) => r.status, () => 0)) !== 200; i++) await sleep(200);
  return parar;
}

const marcados = (c, raiz = ".pp-body") => c.ev(`[...document.querySelectorAll('${raiz} [aria-pressed="true"], ${raiz} [aria-checked="true"]')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim())`);
/** #481 o passo é o id da rota (#primeiros-passos/objetivo); o assistente de Academias não usa isto. */
const passoAtual = async (c) => (await c.hash()).split("/")[1] ?? "";
/** #655 entre algumas perguntas toca uma cena curta: confere que ela apareceu, pula com o Continuar (um toque cada) e espera a pergunta. */
async function pularCenas(c, ids) {
  for (const id of ids) {
    ok(await c.esperar(`!!document.querySelector('.pp-cena [data-cena="${id}"]')`, 6000), `sem a cena ${id}`);
    await c.clicar("Continuar", ".pp-cta");
  }
  ok(await c.esperar("!document.querySelector('.pp-cena') && !!document.querySelector('.pp-q')", 4000), "a pergunta não entrou depois da cena");
}
/** #655 "Gerar a minha semana": passa pela tela de carregamento (esperada pelo estado, sem tempo fixo) e só então chega no Hoje. */
async function gerarSemanaPelaTela(c) {
  await c.clicar("Gerar a minha semana");
  ok(await c.esperar("document.querySelector('.sheet.open .gd-folha #sheetTitle, .sheet.open #sheetTitle')?.textContent === 'Gerando sua semana'", 8000), "sem a tela de carregamento");
  ok(await c.esperar("document.querySelectorAll('.gd-et').length === 6 && !!document.querySelector('.gd-a')", 15000), "as etapas não mostraram o que saiu das respostas");
  ok(await c.esperar("location.hash === '#hoje' && !document.querySelector('.sheet.open')", 30000), `não chegou no Hoje (tela: ${(await c.texto()).replace(/\s+/g, " ").slice(-140)} · console: ${c.consola.map((x) => x.texto.slice(0, 140)).join(" | ")})`);
}
/** #649 a folha só cresce do elemento tocado depois que o movimento (lib/folha, baixado 300 ms após montar) está de pé; antes disso
 *  ela abre direto, sem View Transition. O sinal é o arrasto ligado na própria .sheet (ouvinte de touchstart). */
async function esperarMovimentoDaFolha(c) {
  const ligado = async () => {
    const objectId = (await c.send("Runtime.evaluate", { expression: "document.querySelector('.sheet')" })).result?.result?.objectId;
    if (!objectId) return false;
    const r = await c.send("DOMDebugger.getEventListeners", { objectId });
    await c.send("Runtime.releaseObject", { objectId });
    return !!r.result?.listeners?.some((l) => l.type === "touchstart");
  };
  for (const fim = Date.now() + 15_000; !(await ligado()); await sleep(100)) ok(Date.now() < fim, "o movimento da folha não ligou em 15 s");
}
const titulo = (c) => c.ev("document.querySelector('.pp-q')?.textContent ?? ''");
async function escrever(c, seletor, valor) {
  const r = await c.ev(`(() => { const el = document.querySelector(${JSON.stringify(seletor)}); if (!el) return false;
    const set = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set; set.call(el, ${JSON.stringify(valor)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  return r;
}
const abrirNoCenario = async (c, tela) => { // #77 até 3 tentativas: a primeira navegação do Chrome recém-aberto às vezes perde o redirecionamento
  for (let t = 0; t < 5; t++) {
    // o `vite build --watch` do cenário (sem emptyOutDir) reconstrói o dist no lugar; "/" pode dar 404 (chrome-error) por alguns segundos
    for (let i = 0; i < 100 && (await fetch(`${BASE}/`).then((r) => r.status, () => 0)) !== 200; i++) await sleep(200);
    const nav = await c.send("Page.navigate", { url: urlAbertura(CENARIO, tela, new URL(BASE).port) }); await sleep(300);
    // #181 espera o CONTEÚDO da tela (`.view.on > *`), não só a casca: com o Chrome frio o chunk da tela chega depois do hash
    if (await c.esperar(`location.hash === '#${tela}' && document.querySelector('.pp, .view.on > *')`)) return;
    if (nav.result?.errorText) { const u = urlAbertura(CENARIO, tela, new URL(BASE).port); const r = await fetch(u, { redirect: "manual" }).catch((e) => ({ status: e.message })); console.log(`  (tentativa ${t + 1}: ${nav.result.errorText} · fetch ${r.status} ${(await r.text?.().catch(() => ""))?.slice(0, 120)})`); }
  }
};

const OBJETIVO = "Braços e ombros maiores", FOCO = "Ombros largos para o verão (teste)";

// ---- #173 convite e cadastro enxuto ----
// O servidor de auth do cenário não tem convite nem passkey de verdade: o Worker é trocado por um stub de `fetch` só nas rotas /auth/* do convite
// (e só enquanto o hash é #convite). O navegador, o Preact e a passkey são de verdade: um autenticador virtual do Chrome (CDP WebAuthn).
const CONVITE = "ABCD-EFGH-IJKL-MNOP";
const UA_INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0.0 (iPhone14,5; iOS 17_4)";
const UA_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const STUB_CONVITE = `(() => {
  const orig = window.fetch.bind(window); window.__corpos = [];
  const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  const b64 = 'AAAAAAAAAAAAAAAAAAAAAA';
  window.fetch = (u, i) => {
    const path = new URL(typeof u === 'string' ? u : u.url, location.href).pathname;
    if (!location.hash.startsWith('#convite') || (!path.startsWith('/auth/') && path !== '/api/preferencias' && path !== '/api/account')) return orig(u, i);
    const body = i && i.body ? JSON.parse(i.body) : null;
    if (path === '/api/account') return Promise.resolve(json({ account: { id: 'u-cenario-1' } })); // #398 a conta de origem do PUT da preferência
    if (path === '/api/preferencias') { if (i && i.method === 'PUT') { window.__corpos.push({ path, body }); return Promise.resolve(json({ ok: true, preferencias: body })); } return Promise.resolve(json({ preferencias: { tema: 'reishi', modo: 'escuro', vidro: 'padrao', graf: 'auto' } })); } // #398 o passo 2 grava a escolha (a conta do cenário é de mentira)
    if (path === '/auth/status') return Promise.resolve(json({ bootstrap: false, turnstile: null, vagas: { usadas: 3, max: 50, teto: 50 }, google: true }));
    if (path === '/auth/convite') { window.__corpos.push({ path, body }); return Promise.resolve(json({ reset: false, nome: 'Bia', emailMascarado: '… @exemplo.com', por: 'Dona Teste', expiresAt: Date.now() + 3 * 86400000 + 4 * 3600000 + 60000, fimTestes: '2027-01-31' })); }
    if (path === '/auth/register/options') { window.__corpos.push({ path, body });
      return Promise.resolve(json({ challengeId: 'c' + window.__corpos.length, options: { challenge: b64, rp: { id: location.hostname, name: 'Ciclo' }, user: { id: b64, name: 'bia@exemplo.com', displayName: 'Bia Teste' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, attestation: 'none', excludeCredentials: [] } })); }
    if (path === '/auth/register') { const ultimo = window.__corpos.filter((c) => c.path === '/auth/register/options').pop();
      return Promise.resolve(json(ultimo && ultimo.body && ultimo.body.convite ? { conta: 'u-cenario-1', codigos: ['AAAA-BBBB-CC', 'DDDD-EEEE-FF', 'GGGG-HHHH-JJ', 'KKKK-LLLL-MM', 'NNNN-PPPP-QQ', 'RRRR-SSSS-TT', 'UUUU-VVVV-WW', 'XXXX-YYYY-ZZ'] } : {})); }
    return orig(u, i);
  };
})()`;
async function prepararConvite(c, ua) {
  await c.send("Page.addScriptToEvaluateOnNewDocument", { source: STUB_CONVITE });
  await c.send("Emulation.setUserAgentOverride", { userAgent: ua });
}
async function abrirConvite(c) {
  await c.abrir("about:blank"); // navegação nova de verdade (só o hash mudar não recarrega o app)
  await c.abrir(`${BASE}/#convite/${CONVITE}`);
  ok(await c.esperar("document.querySelector('.en-casca .cad-form, .cad-app')", 15000), `o link do convite não abriu (${(await c.texto()).slice(0, 120)})`);
}
/** #376 Os passos do aceite montados do catálogo: hoje (itens novos desligados) termos e privacidade + 18+. Em cada um: nenhuma caixa marcada
 *  ao abrir, nenhuma caixa de item desligado, Continuar com algo faltando não avança e põe o foco na primeira caixa que falta. */
const PASSOS_ACEITE = ["Termos e privacidade", "Sua idade"];
const PALAVRA_ACEITE = { "Termos e privacidade": "Termos", "Sua idade": "Idade" }; // #433 "Passo 1 de 3 · Termos" no topo
const ITENS_EM_VIGOR = ["termos", "privacidade", "maior18"];
async function passarAceite(c) {
  // #376 a medição é opcional e hoje não está em vigor: o passo não aparece (se aparecer, escolhe "Agora não", tão fácil quanto aceitar)
  ok(!PASSOS_ACEITE.includes("Medição de uso"), "a lista de hoje não pode ter a medição");
  for (const [k, titulo] of PASSOS_ACEITE.entries()) {
    ok(await c.esperar(`document.querySelector('#app h1')?.textContent === ${JSON.stringify(titulo)}`, 6000), `sem o passo "${titulo}" (${(await c.texto()).replace(/\s+/g, " ").slice(0, 160)})`);
    ok((await c.texto()).includes(`Passo 1 de 3 · ${PALAVRA_ACEITE[titulo]}`), `${titulo}: sem a contagem do passo (${k + 1})`);
    const itens = await c.ev("[...document.querySelectorAll('#app input[type=checkbox]')].map((i) => [i.dataset.item, i.checked])");
    ok(itens.length > 0 && itens.every(([i, m]) => ITENS_EM_VIGOR.includes(i) && !m), `${titulo}: caixa marcada ou de item desligado (${JSON.stringify(itens)})`);
    ok(!(await c.texto()).includes("Marque para continuar."), `${titulo}: erro antes de tocar em Continuar`);
    await c.clicar("Continuar"); // #433 o botão não fica apagado: mostra o que falta em linha e leva até lá
    ok((await c.texto()).includes("Marque para continuar."), `${titulo}: sem o erro em linha`);
    igual(await c.ev("document.activeElement?.dataset?.item ?? null"), itens[0][0], `${titulo}: o foco não foi para a primeira caixa que falta`);
    ok((await c.ev("document.querySelector('#app h1')?.textContent")) === titulo, `${titulo}: avançou com caixa faltando`);
    await c.ev("[...document.querySelectorAll('#app input[type=checkbox]')].forEach((i) => i.click())");
    await c.clicar("Continuar");
  }
  if (await c.ev("document.querySelector('#app h1')?.textContent === 'Medição de uso'")) { await c.clicar("Agora não", ".cad-seg"); await c.clicar("Continuar"); }
  ok(await c.esperar("document.body.innerText.includes('Como você quer entrar?')", 6000), "não chegou ao passo de entrar");
  ok(!(await c.texto()).includes("Medição de uso") && !(await c.ev("!!document.querySelector('.cad-seg')")), "a medição (fora de vigor) apareceu no cadastro");
}
const desabilitado = (c, rotulo) => c.ev(`(() => { const b = [...document.querySelectorAll('#app button')].find((x) => x.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(rotulo)})); return b ? b.disabled : null; })()`);

/** Do link a "conta criada" em 3 telas, no navegador de verdade; depois o cartão do 2º jeito de entrar.
 *  #204 roteiro próprio (`e2e:convite-novo`): troca o UA, instala o stub de fetch e liga o autenticador virtual, e isso
 *  não pode vazar para os Primeiros passos (cada roteiro roda num Chrome novo). */
async function conviteNovo(c) {
  await c.send("WebAuthn.enable", {});
  await c.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await prepararConvite(c, UA_SAFARI);
  await passo("convite: o link abre a tela do convite (1 de 3)", async () => {
    await abrirConvite(c);
    const t = await c.texto();
    ok(t.includes("Seu treino, sua comida e seu descanso no mesmo lugar.") && t.includes("Convite para o piloto"), "sem o título do convite");
    ok(t.includes("Dona Teste convidou você, Bia."), "sem quem convidou");
    ok(t.includes("Grátis · sem fins financeiros · demonstração · fase de testes até 31 de janeiro de 2027"), "sem o selo do piloto com a data");
    ok(/O convite vale até .+ às \d{2}:\d{2}/.test(t) && /Faltam 3 dias e 4 h/.test(t), "sem a validade e a contagem");
    igual(await c.ev("document.querySelectorAll('.en-dicas li').length"), 3, "linhas do que o app faz");
    igual(await c.ev("document.querySelectorAll('#app .botao.pri').length"), 1, "um .pri só");
    ok(await c.ev("document.querySelector('#app .botao.pri').getBoundingClientRect().height >= 56"), "o .pri do convite tem 56 px");
    igual(await c.ev("[...document.querySelectorAll('#app a')].find((a) => a.textContent.trim() === 'Por que é seguro')?.getAttribute('href')"), "#seguranca", "link 'Por que é seguro'");
    ok(t.includes("Já tenho conta · Entrar"), "sem o Já tenho conta");
    igual(await c.ev("document.documentElement.getAttribute('data-tema') + '/' + document.documentElement.getAttribute('data-modo')"), "reishi/escuro", "o convite abre em Reishi escuro");
  }, c);
  await passo("convite: Aceitar o convite abre o cadastro enxuto com a dica do domínio", async () => {
    await c.clicar("Aceitar o convite");
    const t = await c.texto();
    ok(t.includes("Passo 1 de 3") && t.includes("… @exemplo.com"), "sem a dica do domínio");
    ok(!t.includes("bia@exemplo.com"), "endereço completo na prévia");
    igual(await c.ev("document.querySelector('#app input[type=email]')?.value"), "", "e-mail inicial");
    igual(await c.ev("[...document.querySelectorAll('#app label')].filter((l) => /sexo|nascimento|cpf/i.test(l.textContent)).length"), 0, "campo que não é do cadastro enxuto");
    igual(await c.ev("document.querySelectorAll('#app input[type=checkbox]').length"), 0, "#376 o aceite não fica junto dos dados da conta");
  }, c);
  await passo("convite (#433): Continuar sem e-mail e sobrenome mostra o erro em linha e leva ao primeiro campo", async () => {
    igual(await desabilitado(c, "Continuar"), false, "Continuar apagado (P9: não desabilitar)");
    igual(await c.ev("getComputedStyle(document.querySelector('#cad-email')).fontSize"), "16px", "campo de 16 px");
    await c.clicar("Continuar");
    const t = await c.texto();
    ok(t.includes("Digite o e-mail que recebeu o convite.") && t.includes("Digite o seu sobrenome."), "sem o erro em linha");
    igual(await c.ev("document.activeElement?.id"), "cad-email", "o foco não foi ao primeiro campo inválido");
    ok(await escrever(c, "#cad-sobre", "Teste"), "sem o campo Sobrenome");
    ok(await escrever(c, "#cad-email", "bia@exemplo.com"), "sem o campo de e-mail");
    await c.clicar("Continuar");
  }, c);
  await passo("convite (#376): o aceite em passos curtos, só com itens em vigor, cada um com Voltar e nada marcado; a saúde na caixa gravada", async () => {
    await passarAceite(c);
    igual(await estoura(c), false, "rolagem lateral");
    await c.clicar("Voltar");
    ok(await c.esperar("document.querySelector('#app h1')?.textContent === 'Sua idade'", 4000), "Voltar não voltou um passo");
    igual(await c.ev("[...document.querySelectorAll('#app input[type=checkbox]')].every((i) => i.checked)"), true, "Voltar perdeu o que foi marcado");
    await c.clicar("Voltar");
    ok((await c.texto()).includes("Li e aceito os Termos do piloto, e consinto com o uso dos meus dados de saúde"), "a frase da saúde saiu da caixa gravada");
    await c.clicar("Continuar"); await c.clicar("Continuar");
    ok(await c.esperar("document.body.innerText.includes('Como você quer entrar?')", 4000), "não voltou ao passo de entrar");
    igual(await desabilitado(c, "Criar conta com Face ID"), false, "Face ID desabilitado com tudo marcado");
    igual(await desabilitado(c, "Continuar com o Google"), false, "Google desabilitado com tudo marcado");
  }, c);
  await passo("convite: Face ID cria a conta com maior18 e sem sexo nem nascimento; abre os códigos (3 de 3)", async () => {
    await c.clicar("Criar conta com Face ID");
    ok(await c.esperar("document.querySelector('.codigos')", 10000), `não chegou aos códigos (${(await c.texto()).slice(0, 160)})`);
    const o = (await c.ev("window.__corpos.find((x) => x.path === '/auth/register/options')?.body")) ?? {};
    igual(o.maior18, true, "maior18");
    igual(o.itens, { termos: true, privacidade: true, maior18: true }, "#376 um item por caixa, só os em vigor");
    ok(!("aceite" in o), "#376 o corpo antigo (um clique para tudo) saiu");
    igual(o.convite, CONVITE, "convite");
    igual(o.email, "bia@exemplo.com", "e-mail digitado");
    ok(!("sexo" in o) && !("nascimento" in o), "sexo ou nascimento ainda vão no cadastro");
    ok((await c.texto()).includes("Conta criada"), "conta criada");
  }, c);
  await passo("convite (#398): depois dos códigos vem 'Personalize o seu tema' (passo 2 de 3) com Reishi marcado e Pular; escolher e Continuar grava", async () => {
    await c.clicar("Continuar"); // #433 sem marcar "Já guardei os códigos", o Continuar só explica o que falta
    ok((await c.texto()).includes("Marque para continuar.") && (await c.texto()).includes("Guarde seus códigos de recuperação"), "os códigos fecharam sem marcar");
    await c.ev("document.querySelector('#app input[data-item=guardei]').click()");
    await c.clicar("Continuar");
    ok(await c.esperar("document.body.innerText.includes('Personalize o seu tema')", 8000), `sem o passo do tema (${(await c.texto()).slice(0, 160)})`);
    const t = await c.texto();
    const minusculo = t.toLowerCase(); // o rótulo "Vidro" é caixa alta por CSS
    ok(t.toLowerCase().includes("passo 2 de 3") && t.includes("Pular") && t.includes("Continuar com Reishi") && t.includes("Claro") && t.includes("Escuro"), `faltam peças do passo 2 (${t.replace(/\s+/g, " ").slice(0, 200)})`);
    ok(!t.includes("Automático") && !minusculo.includes("vidro") && !minusculo.includes("gráficos"), "#433 Automático, Vidro e Gráficos ficam na Conta (D-05)");
    ok(await c.ev("(() => { const r = document.querySelector('.tm-rodape').getBoundingClientRect(), m = document.querySelector('.tm-modo').getBoundingClientRect(); return m.bottom <= r.top + 1; })()"), "#433 o rodapé cobre o seletor");
    igual(await c.ev("[...document.querySelectorAll('.tm-op')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.querySelector('b').textContent)"), ["Reishi"], "Reishi marcado ao abrir");
    igual(await c.ev("document.documentElement.getAttribute('data-tema') + '/' + document.documentElement.getAttribute('data-modo')"), "reishi/escuro", "abre em Reishi escuro");
    igual(await c.ev("document.documentElement.scrollWidth > innerWidth + 1"), false, "rolagem lateral");
    await c.clicar("Lume", ".tm-ops");
    ok(await c.esperar("document.documentElement.getAttribute('data-tema') === 'lume'", 4000), "o tema não repintou ao vivo");
    ok((await c.texto()).includes("Continuar com Lume"), "o botão não passou a dizer Lume");
    await c.clicar("Claro", ".tm-modo");
    ok(await c.esperar("document.documentElement.getAttribute('data-modo') === 'claro'", 4000), "o modo claro não aplicou");
    await c.clicar("Continuar com Lume");
    ok(await c.esperar("document.body.innerText.includes('Adicione um 2º jeito de entrar')", 8000), `Continuar não seguiu (${(await c.texto()).slice(0, 160)})`);
    const g = await c.ev("window.__corpos.filter((x) => x.path === '/api/preferencias').pop()?.body");
    igual(g, { tema: "lume", modo: "claro", vidro: "padrao", graf: "auto" }, "preferência gravada");
  }, c);
  await passo("convite: depois do 2º jeito vem 'Adicione um 2º jeito de entrar', com 'Agora não' sempre visível", async () => {
    const t = await c.texto();
    ok(t.includes("Adicione um 2º jeito de entrar") && t.includes("Criar passkey em outro aparelho") && t.includes("Conectar o Google") && t.includes("Agora não"), "sem o cartão do 2º jeito");
    await c.clicar("Criar passkey em outro aparelho"); // outra passkey (o autenticador virtual atende)
    ok(await c.esperar("document.body.innerText.includes('agora você entra de dois jeitos')", 10000), `a 2ª passkey não foi criada (${(await c.texto()).slice(0, 160)})`);
    await c.clicar("Continuar");
  }, c);
  await passo("convite (#175): depois do 2º jeito vem 'Instale o Ciclo no iPhone' e 'Pular por agora' leva aos Primeiros passos", async () => {
    ok(await c.esperar("document.body.innerText.includes('Instale o Ciclo no iPhone')", 6000), `sem a tela de instalar (${(await c.texto()).slice(0, 160)})`);
    await c.clicar("Pular por agora");
    await c.esperar("location.hash === '#hoje'", 8000); await c.esperar("document.readyState === 'complete'", 8000);
  }, c);
  await passo("re-aceite (#376) pela rota real: versão nova dos termos fica pendente; o que mudou, uma caixa por item; aceitar grava no servidor e libera", async () => {
    // a conta do cenário passa a ter aceitado uma versão antiga dos dois textos (só inserção, como o histórico real): fica com aceite pendente
    const sql = (texto) => { const cmd = comandos(CENARIO, { porta: PORTA, ctrl: CTRL }); const arq = join(ROOT, ".wrangler", `e2e-376-${process.pid}.sql`);
      writeFileSync(arq, texto + ";\n", { mode: 0o600 });
      try { const out = execFileSync("npx", cmd.sql(arq), { cwd: join(ROOT, "apps/worker"), encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }); return JSON.parse(out.slice(out.indexOf("[")))[0]?.results ?? []; } finally { rmSync(arq, { force: true }); } };
    const uid = sql(`SELECT id FROM user WHERE email LIKE '${CENARIOS[CENARIO].slug}@%' LIMIT 1`)[0]?.id;
    ok(uid && /^[\w-]+$/.test(uid), "sem a conta do cenário");
    sql(`INSERT INTO consent (user_id, doc, versao, aceito_em, acao, controle) VALUES ('${uid}', 'termos', '2000-01-01', ${Date.now()}, 'aceito', 'cadastro'), ('${uid}', 'privacidade', '2000-01-01', ${Date.now()}, 'aceito', 'cadastro')`);
    await c.send("Emulation.setUserAgentOverride", { userAgent: UA_SAFARI });
    await c.abrir("about:blank"); await c.abrir(urlAbertura(CENARIO, "hoje", new URL(BASE).port));
    await c.esperar("document.readyState === 'complete' && !!document.querySelector('#app *')", 15000);
    // o usuário de dev do cenário não passa pela guarda da sessão (o 403 aceite é coberto no teste do Worker): aqui, o servidor vê os pendentes
    igual((await c.ev("fetch('/api/account/consents').then((r) => r.json())")).pendentes, ["termos", "privacidade"], "o servidor não viu o aceite pendente");
    await c.abrir(`${BASE}/#entrar?modo=aceite&volta=${encodeURIComponent("#hoje")}`); // o que o app faz ao receber o 403 aceite (paraEntrar)
    ok(await c.esperar("document.body.innerText.includes('Antes de continuar')", 15000), `a conta pendente não caiu no re-aceite (${await c.hash()} · ${(await c.texto()).replace(/\s+/g, " ").slice(0, 160)})`);
    c.consola.length = 0; // o 403 aceite da carga do Hoje é o gatilho esperado
    const t = await c.texto();
    ok(t.includes("Termos do piloto") && t.includes("Política de privacidade") && t.includes("Este texto tem uma versão nova"), "sem os itens pendentes");
    ok(t.includes("Termos e Privacidade agora têm caixas separadas"), "#376 sem o resumo do que mudou nos Termos");
    igual(await c.ev("[...document.querySelectorAll('#app a')].filter((a) => a.textContent.trim() === 'Ler o texto completo').map((a) => a.getAttribute('href'))"), ["#termos", "#privacidade"], "link de cada item");
    igual(await c.ev("[...document.querySelectorAll('#app input[type=checkbox]')].map((i) => i.checked)"), [false, false], "caixa marcada ao abrir");
    ok(t.includes("Exportar meus dados") && t.includes("Apagar minha conta"), "sem exportar e apagar");
    igual(await desabilitado(c, "Aceitar e continuar"), true, "aceitar antes de marcar");
    await c.ev("[...document.querySelectorAll('#app input[type=checkbox]')].forEach((i) => i.click())");
    await c.clicar("Aceitar e continuar");
    // volta ao #hoje, que manda a conta do cenário (sem onboarding) aos Primeiros passos: basta ter saído do re-aceite
    ok(await c.esperar("!location.hash.startsWith('#entrar') && !document.body.innerText.includes('Antes de continuar')", 10000), `não saiu do re-aceite (${await c.hash()})`);
    igual((await c.ev("fetch('/api/account/consents').then((r) => r.json())")).pendentes, [], "o servidor ainda vê pendente");
    const ultimas = sql(`SELECT doc, versao, controle FROM consent WHERE user_id = '${uid}' AND acao = 'aceito' ORDER BY id DESC LIMIT 2`);
    igual(ultimas.map((l) => [l.doc, l.controle]).sort(), [["privacidade", "reaceite"], ["termos", "reaceite"]], "gravado como re-aceite");
    ok(ultimas.every((l) => l.versao !== "2000-01-01"), "gravou a versão antiga");
  }, c);
}

/** #398 O passo 2 de 3 pelo outro lado: tocar num tema e depois "Pular" mantém Reishi escuro e não grava nada. */
async function conviteTema(c) {
  await c.send("WebAuthn.enable", {});
  await c.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await prepararConvite(c, UA_SAFARI);
  await passo("tema: até os códigos de recuperação com o convite de teste", async () => {
    await abrirConvite(c);
    await c.clicar("Aceitar o convite");
    ok(await escrever(c, "#cad-sobre", "Teste") && await escrever(c, "#cad-email", "bia@exemplo.com"), "não deu para preencher o cadastro");
    await c.clicar("Continuar");
    await passarAceite(c);
    await c.clicar("Criar conta com Face ID");
    ok(await c.esperar("document.querySelector('.codigos')", 10000), "não chegou aos códigos");
    await c.ev("document.querySelector('#app input[data-item=guardei]').click()");
    await c.clicar("Continuar");
    ok(await c.esperar("document.body.innerText.includes('Personalize o seu tema')", 8000), "sem o passo do tema");
  }, c);
  await passo("tema: tocar em Musgo repinta; Pular volta ao Reishi escuro, não grava e segue para o 2º jeito", async () => {
    await c.clicar("Musgo", ".tm-ops");
    ok(await c.esperar("document.documentElement.getAttribute('data-tema') === 'musgo'", 4000), "o tema não repintou");
    await c.clicar("Pular");
    ok(await c.esperar("document.body.innerText.includes('Adicione um 2º jeito de entrar')", 8000), "Pular não seguiu");
    igual(await c.ev("document.documentElement.getAttribute('data-tema') + '/' + document.documentElement.getAttribute('data-modo')"), "reishi/escuro", "Pular mantém o padrão");
    igual(await c.ev("window.__corpos.filter((x) => x.path === '/api/preferencias').length"), 0, "Pular não grava nada");
  }, c);
}

// ---- #175 Instale o app: tutorial por aparelho, [Instalar app] com beforeinstallprompt falso e app instalado (standalone) ----
const UA_ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.6312.99 Mobile Safari/537.36";
const STANDALONE = `(() => { const mm = window.matchMedia.bind(window);
  window.matchMedia = (q) => { const r = mm(q); return /display-mode:\\s*standalone/.test(q) ? new Proxy(r, { get: (t, k) => (k === 'matches' ? true : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) }) : r; }; })()`;
let standaloneId = "";
// o Chrome headless dispara o beforeinstallprompt de verdade (o manifesto é instalável); só o evento falso do teste passa
const SEM_AVISO_REAL = `window.addEventListener('beforeinstallprompt', (e) => { if (!e.__falso) { e.preventDefault(); e.stopImmediatePropagation(); } }, true)`;
const estoura = (c) => c.ev("document.documentElement.scrollWidth > window.innerWidth + 1");
async function instalar(c) {
  await passo("app instalado (standalone emulado), sem sessão: 'Bem-vindo de volta', sem convite, vagas nem tutorial", async () => {
    // o CDP não emula display-mode: o matchMedia do app instalado é simulado antes de qualquer script da página
    const { result } = await c.send("Page.addScriptToEvaluateOnNewDocument", { source: STANDALONE });
    standaloneId = result.identifier;
    await c.abrir("about:blank"); await c.abrir(`${BASE}/#entrar`);
    ok(await c.esperar("document.body.innerText.includes('Bem-vindo de volta')", 10000), `sem o bem-vindo (${(await c.texto()).slice(0, 140)})`);
    const t = await c.texto();
    ok(t.includes("Toque para entrar") && t.includes("Face ID / digital"), "sem o texto ou o botão do Face ID / digital");
    ok(!t.includes("Tenho um convite") && !t.includes("vagas") && !t.includes("Instale o Ciclo"), "apareceu convite, vagas ou tutorial no app instalado");
  }, c);
  await passo("app instalado: Mais → Instalar o app não abre o tutorial", async () => {
    await c.abrir("about:blank"); await c.abrir(`${BASE}/api/dev/user?u=${CENARIOS[CENARIO].slug}&t=${encodeURIComponent("mais/instalar")}`);
    await c.esperar("document.querySelector('.view.on > *')", 10000);
    const t = await c.texto();
    ok(t.includes("O resto do app abre") && !t.includes("Instalar o app") && !t.includes("Instale o Ciclo") && !t.includes("Pular por agora"), `o item ou o tutorial apareceu no app instalado (${t.slice(0, 100)})`);
  }, c);
  await passo("fora do app instalado, a tela de entrada continua com o convite", async () => {
    await c.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: standaloneId });
    await c.abrir("about:blank"); await c.abrir(`${BASE}/#entrar`);
    ok(await c.esperar("document.body.innerText.includes('Tenho um convite')", 10000), "sumiu o convite no navegador");
    ok(!(await c.texto()).includes("Bem-vindo de volta"), "bem-vindo apareceu no navegador");
  }, c);
  await passo("Android Chrome sem o aviso do navegador: passos pelo menu ⋮, sem botão, com Pular por agora", async () => {
    await c.send("Emulation.setUserAgentOverride", { userAgent: UA_ANDROID });
    await c.send("Page.addScriptToEvaluateOnNewDocument", { source: SEM_AVISO_REAL });
    await abrirNoCenario(c, "mais/instalar");
    ok(await c.esperar("document.body.innerText.includes('Instale o Ciclo no Android')", 8000), `sem o tutorial do Android (${(await c.texto()).slice(0, 140)})`);
    const t = await c.texto();
    ok(t.includes("menu ⋮") && t.includes("Instalar app") && t.includes("Pular por agora"), "faltam os passos pelo menu ou o Pular");
    igual(await c.ev("[...document.querySelectorAll('.ins button')].filter((b) => b.textContent.trim() === 'Instalar app').length"), 0, "botão Instalar app sem o aviso do navegador");
    igual(await estoura(c), false, "rolagem lateral");
  }, c);
  await passo("Android Chrome com beforeinstallprompt falso: o botão aparece e chama prompt()", async () => {
    await c.ev(`(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.__falso = true; window.__prompts = 0;
      e.prompt = () => { window.__prompts++; return Promise.resolve(); }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); })()`);
    ok(await c.esperar("[...document.querySelectorAll('.ins button')].some((b) => b.textContent.trim() === 'Instalar app')", 4000), "o botão Instalar app não apareceu");
    ok(await c.ev("[...document.querySelectorAll('.ins button')].find((b) => b.textContent.trim() === 'Instalar app').getBoundingClientRect().height >= 44"), "botão com menos de 44 px");
    await c.clicar("Instalar app");
    ok(await c.esperar("window.__prompts === 1 && document.body.innerText.includes('o Ciclo foi instalado')", 4000), "prompt() não foi chamado ou a tela não confirmou");
    await c.clicar("Continuar");
    ok(await c.esperar("location.hash === '#mais'", 4000), `Continuar não voltou ao Mais (${await c.hash()})`);
  }, c);
  await passo("iPhone Safari: passo a passo do Compartilhar, 4 passos, sem rolagem lateral", async () => {
    await c.send("Emulation.setUserAgentOverride", { userAgent: UA_SAFARI });
    await c.abrir("about:blank"); await c.abrir(`${BASE}/api/dev/user?u=${CENARIOS[CENARIO].slug}&t=${encodeURIComponent("mais/instalar")}`);
    ok(await c.esperar("document.body.innerText.includes('Instale o Ciclo no iPhone')", 10000), "sem o tutorial do iPhone");
    const t = await c.texto();
    ok(t.includes("Compartilhar") && t.includes("Adicionar à Tela de Início") && t.includes("Abrir como App Web") && t.includes("toque em Entrar"), "faltam os passos do iPhone");
    igual(await c.ev("document.querySelectorAll('.ins-passo svg.ins-ico').length"), 4, "ícones SVG próprios dos 4 passos");
    igual(await estoura(c), false, "rolagem lateral");
  }, c);
  await passo("Pular por agora volta ao Mais", async () => {
    await c.clicar("Pular por agora");
    ok(await c.esperar("location.hash === '#mais'", 4000), `não voltou ao Mais (${await c.hash()})`);
  }, c);
}

/** Convite aberto dentro do Instagram: só o aviso; Copiar link copia o link; no Safari de verdade o convite abre. */
async function conviteApp(c) {
  await prepararConvite(c, UA_INSTAGRAM);
  await passo("Instagram: o link do convite mostra só o aviso para abrir no Safari ou no Chrome", async () => {
    await abrirConvite(c);
    const t = await c.texto();
    ok(t.includes("Para criar sua conta com segurança, abra este link no Safari (iPhone) ou no Chrome (Android)"), `sem o aviso (${t.slice(0, 120)})`);
    ok(t.includes("toque em ••• → Abrir no navegador"), "sem a dica do iPhone");
    igual(await c.ev("document.querySelectorAll('#app input, #app form').length"), 0, "campo ou formulário no aviso");
    ok(!t.includes("Aceitar o convite") && !t.includes("Convite para o piloto"), "o resto da tela não ficou escondido");
    igual(await c.ev("performance.getEntriesByType('resource').filter((r) => r.name.includes('/auth/convite')).length"), 0, "gastou uma tentativa do convite");
  }, c);
  await passo("Instagram: Copiar link copia de verdade o link do convite", async () => {
    await c.send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"], origin: new URL(BASE).origin });
    await c.send("Emulation.setFocusEmulationEnabled", { enabled: true }); // o Chrome sem janela só deixa copiar com a página em foco
    await c.clicar("Copiar link");
    ok(await c.esperar("document.body.innerText.includes('Link copiado')", 4000), `o botão não confirmou a cópia (${(await c.texto()).slice(0, 200)})`);
    const copiado = await c.ev("navigator.clipboard.readText().catch(() => null)");
    if (copiado !== null) igual(copiado, `${BASE}/#convite/${CONVITE}`, "link copiado");
  }, c);
  await passo("Safari de verdade: o mesmo link abre a tela do convite, sem o aviso", async () => {
    await c.send("Emulation.setUserAgentOverride", { userAgent: UA_SAFARI });
    await abrirConvite(c);
    ok(await c.esperar("document.body.innerText.includes('Seu treino, sua comida e seu descanso no mesmo lugar.')", 8000), "o convite não abriu no Safari");
    ok(!(await c.texto()).includes("abra este link no Safari"), "o aviso apareceu no Safari");
  }, c);
}

async function primeiroAcesso(c) {
  // #481 caminho adaptativo: rota por id, abertura só na conta nova, Continuar nunca desabilitado (trava com dica), "N de M" que muda com as respostas
  await passo("abre no acolhimento dos Primeiros passos, já logado na conta do cenário", async () => {
    await abrirNoCenario(c, "primeiros-passos/abertura");
    igual(await c.hash(), "#primeiros-passos/abertura", `tela (${await c.ev("location.href")} · ${(await c.texto()).replace(/\s+/g, " ").slice(0, 100)})`);
    await c.esperar("document.querySelector('.pp-q')");
    ok((await titulo(c)).includes("Vamos montar"), "não abriu o acolhimento");
    ok(/1 de 11/.test(await c.texto()), "contagem inicial (abertura + 9 perguntas + resumo)");
    const st = await c.ev("fetch('/api/account').then((r) => r.json())");
    ok(st.account?.name === "Ana" && st.onboarding === "pendente", "a conta do cenário não é a logada");
    await c.clicar("Começar"); igual(await passoAtual(c), "objetivo", "passo");
  }, c);
  await passo("1. Objetivo: nada marcado ao abrir", async () => igual(await marcados(c), [], "objetivo pré-marcado"), c);
  await passo("1. Continuar sem objetivo não avança: a dica vira atenção (o botão nunca fica desabilitado)", async () => {
    ok(await c.ev("!document.querySelector('.pp-cta .botao.pri').disabled"), "Continuar desabilitado");
    await c.clicar("Continuar"); igual(await passoAtual(c), "objetivo", "avançou sem objetivo");
    ok(await c.esperar("!!document.querySelector('.pp-trava.on[role=alert]')"), "a dica não virou atenção");
  }, c);
  await passo("1. escolhe um objetivo: o caminho ganha Músculos (2 de 12)", async () => {
    await c.clicar(OBJETIVO, ".pp-body");
    ok((await marcados(c)).some((t) => t.includes(OBJETIVO)), "o objetivo não ficou marcado");
    ok(/2 de 12/.test(await c.texto()), "contagem não mudou com o objetivo");
  }, c);
  await passo("2. avança e volta: o passo anterior reabre com a resposta", async () => {
    await c.clicar("Continuar"); igual(await passoAtual(c), "barreira", "passo"); await c.clicar("Voltar uma pergunta"); igual(await passoAtual(c), "objetivo", "passo");
    ok((await marcados(c)).some((t) => t.includes(OBJETIVO)), "objetivo se perdeu ao voltar");
  }, c);
  await passo("3. recarrega no meio do fluxo: volta no mesmo passo, com as respostas", async () => {
    await c.clicar("Continuar"); await c.recarregar(); await c.esperar("document.querySelector('.pp-q')");
    igual(await passoAtual(c), "barreira", "passo depois de recarregar");
    await c.clicar("Voltar uma pergunta");
    if (!(await marcados(c)).length) await c.clicar(OBJETIVO, ".pp-body"); // a recarga pode chegar antes do PATCH
    ok((await marcados(c)).some((t) => t.includes(OBJETIVO)), "objetivo se perdeu ao recarregar");
    await c.clicar("Continuar"); igual(await passoAtual(c), "barreira", "passo");
  }, c);
  await passo("3. link por id (musculos) e link antigo por número (#primeiros-passos/2) abrem o passo certo", async () => {
    await c.abrir(`${BASE}/#primeiros-passos/musculos`); await c.esperar("location.hash === '#primeiros-passos/musculos' && !!document.querySelector('.prio-list, .mc-lista')", 8000);
    await c.abrir(`${BASE}/#primeiros-passos/2`); await c.esperar("location.hash === '#primeiros-passos/experiencia'", 8000);
    igual(await passoAtual(c), "experiencia", "passo do link antigo");
  }, c);
  await passo("4. O que atrapalha: nada marcado; um toque e segue", async () => {
    await c.abrir(`${BASE}/#primeiros-passos/barreira`); await c.esperar("document.querySelector('.pp-q')?.textContent.includes('atrapalha')", 8000);
    igual(await marcados(c), [], "barreira pré-marcada");
    await c.clicar("Falta de tempo", ".pp-body"); await c.clicar("Continuar"); igual(await passoAtual(c), "experiencia", "passo");
  }, c);
  await passo("4. Experiência: nada marcado; responde", async () => {
    igual(await marcados(c), [], "experiência pré-marcada");
    await c.clicar("Menos de 1 ano", ".pp-body"); await c.clicar("Continuar"); igual(await passoAtual(c), "onde", "passo");
  }, c);
  await passo("5. Onde: nada marcado; Academia só tira 'O que tem em casa' do caminho", async () => {
    igual(await marcados(c), [], "onde pré-marcado");
    await c.clicar("Academia", ".pp-body"); ok(/5 de 12/.test(await c.texto()), "contagem");
    await c.clicar("Continuar"); igual(await passoAtual(c), "rotina", "passo"); await pularCenas(c, ["em-casa"]);
  }, c);
  await passo("6. Rotina: nada marcado; marca seg, qua e sex nos anéis e a duração", async () => {
    igual(await marcados(c), [], "rotina pré-marcada");
    for (const d of ["Segunda", "Quarta", "Sexta"]) await c.clicar(d, ".pp-body");
    ok((await c.texto()).includes("3 dias por semana"), "sem a contagem dos dias");
    await c.clicar("Continuar"); igual(await passoAtual(c), "rotina", "seguiu sem a duração");
    await c.clicar("Aumentar duração do treino", ".pp-body"); ok((await c.texto()).includes("60 min"), "duração não começou em 60 min");
    await c.clicar("Continuar"); igual(await passoAtual(c), "acompanhar", "passo"); await pularCenas(c, ["sua-semana"]);
  }, c);
  await passo("7. Além do treino: marca várias; 'Só o treino' limpa", async () => {
    igual(await marcados(c), [], "pré-marcado");
    await c.clicar("Só o treino por enquanto", ".pp-body"); igual(await marcados(c), ["Só o treino por enquanto"], "só o treino");
    await c.clicar("Comida", ".pp-body"); await c.clicar("Sono", ".pp-body"); igual(await marcados(c), ["Comida", "Sono"], "várias");
    await c.clicar("Continuar"); igual(await passoAtual(c), "ia", "passo"); await pularCenas(c, ["sua-ia"]);
  }, c);
  await passo("7. Sua IA: a pergunta está no caminho e o Continuar segue sem resposta", async () => {
    ok((await titulo(c)).includes("inteligência artificial"), "sem a pergunta de IA");
    await c.clicar("Continuar"); igual(await passoAtual(c), "musculos", "passo");
  }, c);
  await passo("7. Músculos: nada pré-marcado (a sugestão é só sugestão); marca 2 e a ordem fica", async () => {
    igual(await marcados(c), [], "músculos pré-marcados");
    await c.clicar("Ombro", ".mc-lista"); await c.clicar("Bíceps", ".mc-lista");
    igual(await c.ev("[...document.querySelectorAll('.prio-list .prio-nm')].map((e) => e.textContent)"), ["Ombro", "Bíceps"], "ordem das prioridades");
    await c.clicar("Continuar"); igual(await passoAtual(c), "dores", "passo"); await pularCenas(c, ["seu-foco"]);
  }, c);
  await passo("8. Dores: ombro forte mostra o aviso; Nenhuma dor limpa e segue", async () => {
    igual(await marcados(c), [], "dores pré-marcadas");
    await c.clicar("Ombro", ".pp-body"); await c.clicar("Direito", ".pp-body"); await c.clicar("Forte", ".pp-body");
    ok(await c.esperar("(document.querySelector('.pp-body')?.innerText ?? '').includes('pede um profissional de saúde')"), "sem o aviso de dor forte");
    await c.clicar("Nenhuma dor", ".pp-body"); ok((await marcados(c)).some((t) => t.includes("Nenhuma dor")), "Nenhuma dor não ficou marcada");
    await c.clicar("Continuar"); igual(await passoAtual(c), "corpo", "passo");
  }, c);
  await passo("9. Corpo: a frase de dados de saúde em destaque; nada marcado; responde", async () => {
    ok((await c.texto()).includes("são dados de saúde"), "sem a frase de dados de saúde");
    igual(await marcados(c), [], "corpo pré-marcado");
    ok((await c.texto()).includes("Prefiro não dizer"), "#570 sem a opção Prefiro não dizer no sexo");
    await c.clicar("Prefiro não dizer", ".pp-body"); igual(await marcados(c), ["Prefiro não dizer"], "#570 Prefiro não dizer não ficou marcado");
    await c.clicar("Continuar"); igual(await passoAtual(c), "resumo", "passo");
  }, c);
  await passo("10. Resumo: 'Você disse, o treino faz' com o objetivo e a prévia do primeiro treino", async () => {
    const t = await c.texto();
    ok(/Você disse, o app faz/i.test(t) && /braços e ombros maiores/i.test(t) && /Falta de tempo/.test(t) && /Comida e sono/.test(t), `sem o eco das respostas (${t.replace(/\s+/g, " ").slice(0, 200)})`);
    ok(/primeiro treino/i.test(t), "sem a prévia do primeiro treino");
  }, c);
  await passo("11. Gerar semana termina sem erro e o Hoje mostra o treino", async () => {
    await gerarSemanaPelaTela(c);
    const st = await c.ev("fetch('/api/state?date=' + new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())).then((r) => r.json())");
    ok(st.onboarding === "concluido", "Primeiros passos não foi concluído");
    // #139 o roteiro marca seg, qua e sex (passo Rotina). Em dia de descanso não há treino de hoje, e isso é certo.
    const dow = await c.ev("new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short' }).format(new Date())");
    if (["Mon", "Wed", "Fri"].includes(dow)) ok(st.dayPlan?.plan?.items?.length > 0, "o servidor não tem o treino de hoje");
    // sem recarregar: o Hoje tem de sair do começo vazio sozinho (antes ficava "Seu Hoje está vazio" até o F5)
    ok(await c.esperar("!(document.querySelector('#app')?.innerText ?? '').includes('Seu Hoje está vazio') && (document.querySelector('#app')?.innerText ?? '').includes('O caminho até aqui')", 10000), `o Hoje continua vazio (${(await c.texto()).replace(/\s+/g, " ").slice(0, 160)})`);
  }, c);
  await passo("10. Mais (pílula): cada item abre a tela que diz", async () => {
    await c.clicar("Mais", ".bottom");
    igual(await c.hash(), "#mais", "menu");
    const itens = await c.ev("[...document.querySelectorAll('.view.on a.linha')].map((a) => [a.textContent.trim(), a.getAttribute('href')])");
    ok(itens.length >= 4, `só ${itens.length} itens no Mais`);
    for (const [nm, href] of itens) {
      await c.abrir(`${BASE}/${href}`); await c.esperar("document.querySelector('.view.on')");
      igual(await c.hash(), href, `${nm}: destino`);
      ok((await c.esperar("document.querySelector('.view.on')?.innerText.trim().length > 10")), `${nm}: a tela abriu vazia`);
      await c.abrir(`${BASE}/#mais`); await c.esperar("location.hash === '#mais'");
    }
  }, c);
  await boasVindas(c);
}

// #73 O cartão "Sua semana está pronta" some sozinho e não volta: depois de "Dispensar" e depois de registrar uma série.
const HOJE_JS = "new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())";
const CARTAO = "Sua semana está pronta";
const PASSOS = "Seus próximos passos"; // #482 o cartão que troca o de boas-vindas enquanto faltar IA, aparelhos, comida ou o Perfil
const temPassos = (c) => c.ev(`!!document.querySelector('.hm-prox-passos') && [...document.querySelectorAll('.hm-avisos>div')].some((d) => d.offsetParent && d.querySelector('.hm-prox-passos'))`);
const titulosPassos = (c) => c.ev("[...document.querySelectorAll('.hm-prox-passos .linha b')].map((b) => b.textContent.trim())");
const temCartao = (c) => c.ev(`(document.querySelector('#app')?.innerText ?? '').includes(${JSON.stringify(CARTAO)})`);
const homePronta = (c) => c.esperar("location.hash === '#hoje' && (document.querySelector('#app')?.innerText ?? '').includes('O caminho até aqui')", 10000);
const boasVindasServidor = (c) => c.ev(`fetch('/api/home?date=' + ${HOJE_JS}).then((r) => r.json()).then((j) => j.home.boasVindas)`);

// #431 a Hoje mostra UM aviso por vez e a falta de um dia anterior vem antes das boas-vindas (conta criada no meio da semana tem os dias
// de antes como falta): responde cada uma com "Folga planejada" até o slot liberar. Nada de ler texto escondido: o cartão tem de ficar visível.
const avisoVisivel = (c) => c.ev("[...document.querySelectorAll('.hm-avisos>div')].find((d) => d.offsetParent)?.innerText ?? ''");
async function responderFaltas(c) {
  for (let i = 0; i < 7; i++) {
    const t = await avisoVisivel(c);
    // conta criada no fim da semana (sexta a domingo): se hoje é o último dia de treino, o "Só sobrou hoje?" (compensatório) vem antes das
    // boas-vindas. Depende da data em que o roteiro roda: responde como a pessoa faria, "Deixar a semana fechar assim", e volta à Hoje.
    if (/Só sobrou hoje\?/.test(t)) {
      await c.abrir(`${BASE}/#semana`);
      ok(await c.esperar("[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Deixar a semana fechar assim')", 10000), "a Semana não mostrou a oferta do compensatório");
      await c.clicar("Deixar a semana fechar assim");
      ok(await c.esperar("![...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Deixar a semana fechar assim')", 8000), "a oferta do compensatório não saiu");
      await c.abrir(`${BASE}/#hoje`); ok(await homePronta(c), "o Hoje não voltou");
      continue;
    }
    if (!/Não deu\?/.test(t)) return;
    if (i) await sleep(600); // duas faltas (quinta em diante): o aviso ignora toque por ARMAR_MS (500 ms) depois de gravar a anterior (#695)
    await c.ev("[...document.querySelectorAll('.hm-avisos button')].find((b) => b.offsetParent && b.textContent.trim() === 'Folga planejada')?.click()");
    ok(await c.esperar(`(${JSON.stringify(t)}) !== ([...document.querySelectorAll('.hm-avisos>div')].find((d) => d.offsetParent)?.innerText ?? '')`, 8000), `a falta não saiu do slot (${t.slice(0, 80)})`);
  }
}

async function boasVindas(c) {
  await passo("11. #482 Hoje: 'Seus próximos passos' (no lugar do 'Sua semana está pronta') aparece depois dos Primeiros passos, abaixo do treino de hoje", async () => {
    await c.abrir(`${BASE}/#hoje`);
    ok(await homePronta(c), `o Hoje não carregou (${(await c.texto()).replace(/\s+/g, " ").slice(0, 160)})`);
    await responderFaltas(c);
    ok(await temPassos(c), `sem o cartão de próximos passos (slot: ${JSON.stringify(await c.ev("[...document.querySelectorAll('.hm-avisos>div')].map((d) => (d.offsetParent ? '*' : '') + d.innerText.slice(0, 60))"))}; servidor: ${JSON.stringify(await boasVindasServidor(c))})`);
    ok(!(await temCartao(c)), "o 'Sua semana está pronta' e os próximos passos ao mesmo tempo (um aviso por vez)");
    igual(await boasVindasServidor(c), "mostrar", "boasVindas no servidor (o cartão só fica atrás dos próximos passos)");
    const t = await titulosPassos(c);
    ok(t.length >= 1 && t.length <= 3, `1 a 3 itens, veio ${JSON.stringify(t)}`);
    ok(t.includes("Conectar a sua IA"), `a IA não foi respondida nos Primeiros passos, o item tem de estar: ${JSON.stringify(t)}`);
    ok(t.includes("Como você quer registrar a comida?"), `a comida não foi respondida, o item tem de estar: ${JSON.stringify(t)}`);
  }, c);
  await passo("11. #431/#544 Proteína sem registro: o toque abre a folha de baixo (não leva à Comida) com UM botão de registro, e fechar volta à Hoje", async () => {
    const rot = "[...document.querySelectorAll('.met')].find((b) => (b.getAttribute('aria-label') ?? '').startsWith('Proteína:'))";
    ok(await c.esperar(`!!${rot}`, 8000), "sem a caixa de Proteína");
    ok(/^Proteína: sem registro hoje/.test(await c.ev(`${rot}.getAttribute('aria-label')`)), `a conta nova já tem proteína hoje: ${await c.ev(`${rot}.getAttribute('aria-label')`)}`);
    // #544 o cartão NASCE do box: o gancho registra quem tinha o view-transition-name "folha" quando a transição começou
    await c.send("Emulation.setFocusEmulationEnabled", { enabled: true }); // sem foco o navegador pula a transição
    // #649 no automático, máquina carregada mede < 28 fps e o app cai no Econômico, que abre a folha sem transição (certo no app):
    // a prova do #544 vale no Alto, então a preferência é fixada (e a recarga vale para a conta e para o aparelho)
    ok(await c.ev("fetch('/api/preferencias', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ graf: 'alto' }) }).then((r) => r.ok)"), "não gravou os gráficos no Alto");
    await c.ev("localStorage.setItem('ciclo:aparencia', JSON.stringify({ ...JSON.parse(localStorage.getItem('ciclo:aparencia') ?? '{}'), graf: 'alto', nivel: 'alto' }))");
    await c.recarregar(); ok(await homePronta(c), "o Hoje não recarregou no Alto");
    ok(await c.esperar(`!!${rot} && document.documentElement.getAttribute('data-graf') === 'alto'`, 8000), "a caixa de Proteína não voltou no Alto");
    await esperarMovimentoDaFolha(c);
    ok(await c.ev("(() => { const o = document.startViewTransition?.bind(document); if (!o) return false; window.__vts = []; document.startViewTransition = (f) => { window.__vts.push([...document.querySelectorAll('.met')].find((e) => e.style.viewTransitionName === 'folha')?.getAttribute('aria-label') ?? null); return o(f); }; return true; })()"), "o navegador não tem View Transition");
    await c.ev(`${rot}.click()`);
    ok(await c.esperar("!!document.querySelector('.sheet .met-det') && /Registrar comida/.test(document.querySelector('.sheet').innerText) && !/Registrar 30 g/.test(document.querySelector('.sheet').innerText)", 8000), "a folha não abriu com o botão Registrar comida");
    ok(/^Proteína:/.test((await c.ev("window.__vts?.[0] ?? ''")) ?? ""), `#544 o cartão não nasceu do box de Proteína (origem da transição: ${await c.ev("JSON.stringify(window.__vts ?? null)")})`);
    ok(await c.esperar("(() => { const r = document.querySelector('.sheet').getBoundingClientRect(); return r.top > 120 && innerHeight - r.bottom < 40; })()", 4000), "#586 a folha não está ancorada embaixo (ficou no topo)");
    igual(await c.hash(), "#hoje", "o toque mudou de tela");
    await c.ev("document.querySelector('.sheet [aria-label=\"Fechar\"]').click()");
    ok(await c.esperar("!document.querySelector('.sheet .met-det')", 5000), "a folha não fechou");
    // #586 em 1280 segue a regra da lib/folha para tela larga: ancorada embaixo (a 24 px do fundo), sem cobrir o topo
    await c.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    ok(await c.esperar("matchMedia('(min-width:1100px)').matches && !!document.querySelector('.dash .hm-mets-s')", 5000), "a Hoje não ficou em 2 colunas no 1280");
    await c.ev(`${rot}.click()`);
    ok(await c.esperar("!!document.querySelector('.sheet .met-det')", 8000), "a folha não abriu no 1280");
    ok(await c.esperar("(() => { const r = document.querySelector('.sheet').getBoundingClientRect(); return r.top > 300 && Math.abs(innerHeight - r.bottom - 24) <= 4; })()", 5000), `#586 no 1280 a folha não está embaixo: ${await c.ev("JSON.stringify(document.querySelector('.sheet').getBoundingClientRect())")}`);
    await c.ev("document.querySelector('.sheet [aria-label=\"Fechar\"]').click()");
    ok(await c.esperar("!document.querySelector('.sheet .met-det')", 5000), "o cartão não fechou no 1280");
    await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    // #629 o matchMedia muda antes de a tela redesenhar: espera a coluna única; aí o cartão tem de estar lá, sem sumir na troca
    ok(await c.esperar("!matchMedia('(min-width:1100px)').matches && !document.querySelector('.dash')", 5000), "o 390 não voltou");
    ok(await c.ev(`(() => { const t = document.querySelector('#app').innerText; return t.indexOf('Séries da semana') >= 0 && t.indexOf('Séries da semana') < t.indexOf(${JSON.stringify(PASSOS)}); })()`), "o treino de hoje não está acima do cartão");
  }, c);
  await passo("11. #482 escolher a comida na folha tira o item sem recarregar e grava o modo no servidor", async () => {
    await c.ev("[...document.querySelectorAll('.hm-prox-passos .linha')].find((e) => e.textContent.includes('registrar a comida'))?.click()");
    ok(await c.esperar("!!document.querySelector('.sheet [role=radio]') && document.querySelectorAll('.sheet [role=radio]').length === 3", 5000), "a folha da comida não abriu com as 3 opções");
    await c.ev("[...document.querySelectorAll('.sheet [role=radio]')].find((e) => e.textContent.includes('Leve')).click()");
    ok(await c.esperar("!document.querySelector('.sheet [role=radio]')", 5000), "a folha não fechou depois da escolha");
    ok(!(await titulosPassos(c)).includes("Como você quer registrar a comida?"), "o item da comida continua na lista");
    ok(await c.esperar("fetch('/api/state?date=' + " + HOJE_JS + ").then((r) => r.json()).then((j) => j.profile?.diet?.mode === 'leve')", 8000), "o servidor não gravou diet.mode");
    await c.recarregar(); ok(await homePronta(c), "o Hoje não recarregou");
    ok(await c.esperar("!!document.querySelector('.hm-prox-passos .linha')", 8000), "o cartão não voltou ao recarregar"); // #649 o título da Hoje chega antes do cartão
    ok(!(await titulosPassos(c)).includes("Como você quer registrar a comida?"), "a comida respondida voltou ao recarregar");
  }, c);
  await passo("11. #482 'Lembrar depois' esconde os próximos passos e o 'Sua semana está pronta' volta ao slot", async () => {
    await c.clicar("Lembrar depois", ".hm-prox-passos");
    ok(await c.esperar("!document.querySelector('.hm-prox-passos')", 5000), "os próximos passos continuam na tela");
    ok(await c.esperar(`(document.querySelector('#app')?.innerText ?? '').includes(${JSON.stringify(CARTAO)})`, 5000), "o cartão de boas-vindas não voltou ao slot");
    await c.recarregar(); ok(await homePronta(c), "o Hoje não recarregou");
    ok(!(await temPassos(c)), "o 'Lembrar depois' não valeu depois de recarregar (7 dias)");
  }, c);
  await passo("11. ✕ Dispensar: o cartão some, o servidor grava e ele não volta ao recarregar", async () => {
    // #629 espera o ✕ VISÍVEL antes do toque: homePronta confere o título da Hoje, não o cartão
    ok(await c.esperar("[...document.querySelectorAll('[aria-label=\"Dispensar o cartão de boas-vindas\"]')].some((b) => b.offsetParent)", 10000), `o ✕ do cartão não apareceu (${(await c.texto()).replace(/\s+/g, " ").slice(0, 200)})`);
    await c.clicar("Dispensar o cartão de boas-vindas");
    ok(await c.esperar(`!(document.querySelector('#app')?.innerText ?? '').includes(${JSON.stringify(CARTAO)})`, 3000), "o cartão continua na tela");
    ok(await c.esperar(`fetch('/api/home?date=' + ${HOJE_JS}).then((r) => r.json()).then((j) => j.home.boasVindas === 'oculto')`, 5000), "o servidor não gravou a dispensa");
    await c.recarregar(); ok(await homePronta(c), "o Hoje não recarregou");
    ok(!(await temCartao(c)), "o cartão voltou ao recarregar");
  }, c);
  await passo("11. em outro aparelho (sem o cache do navegador) o cartão também não volta", async () => {
    await c.ev("localStorage.clear()"); await c.recarregar(); ok(await homePronta(c), "o Hoje não recarregou");
    ok(!(await temCartao(c)), "o cartão voltou sem o cache do aparelho");
  }, c);
  await passo("12. outra conta com o checkup feito: os próximos passos aparecem (sem IA) e o servidor diz 'mostrar'", async () => {
    // perfil e academias da 1ª conta (sem academia o servidor responde "sem_academia" e o Hoje fica no começo vazio, que é o certo)
    const { profile: perfil, gyms } = await c.ev(`fetch('/api/state?date=' + ${HOJE_JS}).then((r) => r.json()).then((j) => ({ profile: j.profile, gyms: j.gyms }))`);
    // #629 sai do app ANTES de trocar de usuário: com o app da 1ª conta aberto, a conferência de versão vê outra conta e recarrega a
    // página (#360, certo no app), destruindo o que o roteiro estivesse avaliando nela. A 2ª conta é montada daqui, pela mesma API.
    await c.abrir("about:blank");
    const outra = { "x-dev-user": "cenario-vazio-serie" };
    await c.send("Network.setExtraHTTPHeaders", { headers: outra });
    const j = async (m, p, b) => { const r = await fetch(`${BASE}${p}`, { method: m, headers: { ...outra, "Content-Type": "application/json" }, body: b && JSON.stringify(b) }); if (!r.ok) throw new Error(`${m} ${p} → ${r.status}`); return r.json(); };
    ok((gyms ?? []).length > 0, "a 1ª conta não tem academia para copiar");
    await j("PUT", "/api/profile", { data: perfil });
    for (const g of gyms) await j("PUT", `/api/gyms/${encodeURIComponent(g.id)}`, { name: g.name, kind: g.kind, equipment: g.equipment, busyHours: g.busyHours });
    await j("PATCH", "/api/account", { onboarding: "concluido" });
    const email = (await j("GET", "/api/account")).account?.email;
    ok(String(email).startsWith("cenario-vazio-serie@"), `não trocou de conta (${email})`);
    await c.send("Storage.clearDataForOrigin", { origin: new URL(BASE).origin, storageTypes: "local_storage" });
    await c.abrir(`${BASE}/#hoje`); ok(await homePronta(c), `o Hoje da 2ª conta não carregou (${(await c.texto()).replace(/\s+/g, " ").slice(0, 160)})`);
    igual(await boasVindasServidor(c), "mostrar", "boasVindas no servidor");
    await responderFaltas(c);
    ok(await temPassos(c), "sem os próximos passos na 2ª conta (perfil copiado, sem IA)");
    ok((await titulosPassos(c)).includes("Conectar a sua IA"), "a 2ª conta não tem IA e o item não apareceu");
  }, c);
  await passo("12. registra uma série: o cartão some e não volta ao recarregar", async () => {
    const st = await c.ev(`(async () => { const j = async (m, p, b) => { const r = await fetch(p, { method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); if (!r.ok) throw new Error(m + ' ' + p + ' → ' + r.status); return r.json(); };
      const s = await j('POST', '/api/sessions', { date: ${HOJE_JS}, plan: { name: 'teste e2e', items: [] } });
      await j('POST', '/api/sessions/' + s.id + '/sets', { exerciseId: 'Cable_Seated_Lateral_Raise', setNo: 1, kg: 6, reps: 12 });
      await j('POST', '/api/sessions/' + s.id + '/finish', { feedback: { feel: 'bom' } }); return 'ok'; })()`);
    igual(st, "ok", "série registrada");
    igual(await boasVindasServidor(c), "oculto", "boasVindas no servidor depois da série");
    const documentoAnterior = await c.ev("performance.timeOrigin");
    await c.abrir(`${BASE}/#hoje`); await c.recarregar();
    ok(await c.esperar(`performance.timeOrigin > ${documentoAnterior}`) && await homePronta(c), "o Hoje não recarregou");
    ok(await c.esperar(`!(document.querySelector('#app')?.innerText ?? '').includes(${JSON.stringify(CARTAO)})`), "o cartão continua depois da 1ª série");
    ok(await temPassos(c), "#482 os próximos passos não dependem do 1º treino: o que falta responder segue na Hoje");
  }, c);
}

async function pular(c) {
  await passo("abre direto em Primeiros passos (passo 1), já logado", async () => {
    await abrirNoCenario(c, "primeiros-passos/0");
    ok(await c.esperar("/^#primeiros-passos\\/(0|objetivo)$/.test(location.hash)", 8000), `tela ${await c.hash()}`); // #481 o número antigo vira o id
    // #139 o topo dos Primeiros passos troca "Sair" por "Pular por agora" só depois que /api/account responde (onboarding pendente)
    ok(await c.esperar("!!document.querySelector('#app .tp-pular[aria-label^=Pular]')", 8000),
      `não há 'Pular por agora' no passo 1 (topo: ${(await c.ev("document.querySelector('.topo-passos')?.innerText ?? '-'")).replace(/\s+/g, " ")})`);
  }, c);
  await passo("toca em Pular por agora e o app continua de pé", async () => {
    await c.clicar("Pular por agora"); await sleep(1500);
    ok(await c.ev("!!document.querySelector('#app .app')"), "o app saiu do ar");
  }, c);
  await passo("vai para o Hoje (vazio), sem ficar preso nos Primeiros passos", async () => {
    ok(await c.esperar("location.hash === '#hoje'", 8000), `ficou em ${await c.hash()}`);
    const st = await c.ev("fetch('/api/account').then((r) => r.json())");
    igual(st.onboarding, "concluido", "onboarding");
  }, c);
  await passo("#63 Hoje vazio (sem treino aleatório) com 'Montar meu primeiro treino' e 'Completar Perfil de treino'", async () => {
    ok(await c.esperar("(document.querySelector('#app')?.innerText ?? '').includes('Montar meu primeiro treino')", 8000), "sem o começo guiado");
    const t = await c.texto();
    ok(t.includes("Completar Perfil de treino"), "sem o secundário");
    ok(!(await c.ev("!!document.querySelector('.hm-dia')")), "apareceu um treino no Hoje vazio");
  }, c);
}

// ---------- #139 teclado: digitar letra a letra (teclas de verdade via CDP) não tira o foco do campo nem perde letra ----------
async function digitarLetraALetra(c, seletor, texto) {
  ok(await c.esperar(`!!document.querySelector(${JSON.stringify(seletor)})`, 8000), `campo ${seletor} não apareceu`);
  await sleep(300); // #527 o campo-ponte passa o foco ao real logo depois de montar: a 1ª letra não pode cair no ponte
  await c.ev(`(() => { const el = document.querySelector(${JSON.stringify(seletor)}); el.focus(); el.select?.(); })()`);
  if (await c.ev(`!!document.querySelector(${JSON.stringify(seletor)}).value`)) { // #527 campo já vazio (água sem valor): nada a apagar
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
  }
  for (const [i, ch] of [...texto].entries()) {
    await c.send("Input.insertText", { text: ch }); await sleep(60);
    const foco = await c.ev(`document.activeElement === document.querySelector(${JSON.stringify(seletor)})`);
    if (!foco) throw new Error(`${seletor}: perdeu o foco na letra ${i + 1} ("${ch}"); foco em ${await c.ev("document.activeElement?.outerHTML.slice(0, 80) ?? 'nada'")}`);
  }
  await sleep(300);
  igual(await c.ev(`document.querySelector(${JSON.stringify(seletor)}).value`), texto, `${seletor}: valor final`);
  ok(await c.ev(`document.activeElement === document.querySelector(${JSON.stringify(seletor)})`), `${seletor}: perdeu o foco depois de digitar`);
}
const NOME_ACAD = "Academia do Bairro";

async function teclado(c) {
  await passo("Primeiros passos: a idade (Seus dados básicos) aceita letra a letra sem perder o foco", async () => {
    await abrirNoCenario(c, "primeiros-passos/corpo"); // #481 o foco do objetivo saiu da tela (preview D-06); o campo de texto que sobrou é o dos números
    ok(await c.esperar("!!document.querySelector('#app .tp-pular[aria-label^=Pular]')", 8000), `tela: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 120)}`);
    await digitarLetraALetra(c, "#pp-heightCm", "172");
    // conta nova fica presa nos Primeiros passos: pula para abrir as outras telas
    await c.clicar("Pular por agora"); ok(await c.esperar("location.hash === '#hoje'", 8000), "não foi para o Hoje");
  }, c);
  await passo("Academias (assistente da 1ª vez): o nome aceita letra a letra", async () => {
    await c.abrir(`${BASE}/#academias`);
    ok(await c.esperar("location.hash === '#academias' && !!document.querySelector('.pp')", 8000), `o assistente de Academias não abriu (${await c.hash()}: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 120)})`);
    await c.clicar("Continuar");
    await digitarLetraALetra(c, "#ass-nome", NOME_ACAD);
    // #739 app morto no meio: o assistente volta no mesmo passo, com o nome
    await esconder(c);
    await c.recarregar();
    ok(await c.esperar(`document.querySelector('#ass-nome')?.value === ${JSON.stringify(NOME_ACAD)}`, 10000), "o assistente não voltou no passo do nome");
  }, c);
  await passo("Academias (passo a passo completo): o nome aceita letra a letra", async () => {
    await c.abrir(`${BASE}/#academias/novo`);
    await digitarLetraALetra(c, "#lug-nome", "Casa da Praia");
  }, c);
  await passo("Perfil de treino: o texto livre (dia típico) aceita letra a letra", async () => {
    await c.abrir(`${BASE}/#perfil/comida`);
    await digitarLetraALetra(c, "textarea[aria-label='Dia típico']", "café com ovo");
  }, c);
}

// ---------- #739 interrupções: esconder e voltar (ligação, outro app) e recarregar no meio (app morto) ----------
const esconder = (c) => c.ev("Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))");
const voltarAoApp = (c) => c.ev("delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('focus'))");
const escreverEm = (c, seletor, texto) => c.ev(`(() => { const t = document.querySelector(${JSON.stringify(seletor)}); t.focus(); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(t), 'value').set.call(t, ${JSON.stringify(texto)}); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const valorDe = (c, seletor) => c.ev(`document.querySelector(${JSON.stringify(seletor)})?.value ?? null`);
const RASCUNHOS = "(localStorage.getItem('ciclo:v1:rascunhos') ?? '')";

// ---------- #139 sem academia: Primeiros passos → Gerar semana → faixa; cadastrar a 1ª academia e refazer → a faixa some ----------
const semanaApi = (c) => c.ev(`fetch('/api/week?date=' + ${HOJE_JS}).then((r) => r.json())`);
async function semAcademia(c) {
  await passo("conta sem academia: pula os Primeiros passos e volta para responder (assim nenhum lugar é criado)", async () => {
    await abrirNoCenario(c, "primeiros-passos/0");
    ok(await c.esperar("!!document.querySelector('#app .tp-pular[aria-label^=Pular]')", 8000), "sem 'Pular por agora'");
    await c.clicar("Pular por agora");
    ok(await c.esperar("location.hash === '#hoje'", 8000), "não foi para o Hoje");
    await c.abrir(`${BASE}/#primeiros-passos/0`); await c.esperar("document.querySelector('.pp')");
    igual(await c.ev("fetch('/api/gyms').then((r) => r.json()).then((j) => j.gyms.length)"), 0, "academias");
  }, c);
  await passo("responde o básico (objetivo, casa, 7 dias, 60 min, experiência) e marca halteres em 'O que você tem em casa'", async () => {
    // #653 caminho: objetivo → atrapalha → experiência → onde → rotina → cuidar → IA → músculos → dores → corpo → resumo
    await c.esperar("location.hash === '#primeiros-passos/objetivo'", 8000);
    await c.clicar(OBJETIVO, ".pp-body"); await c.clicar("Continuar");
    igual(await passoAtual(c), "barreira", "passo"); await c.clicar("Continuar"); // o que atrapalha (opcional)
    igual(await passoAtual(c), "experiencia", "passo"); await c.clicar("Menos de 1 ano", ".pp-body"); await c.clicar("Continuar");
    igual(await passoAtual(c), "onde", "passo"); await c.clicar("Casa", ".pp-body"); await c.clicar("Continuar");
    igual(await passoAtual(c), "rotina", "passo"); await pularCenas(c, ["em-casa"]);
    for (const d of ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"]) await c.clicar(d, ".pp-body");
    await c.clicar("Aumentar duração do treino", ".pp-body"); await c.clicar("Continuar");
    igual(await passoAtual(c), "acompanhar", "passo"); await pularCenas(c, ["sua-semana"]); await c.clicar("Continuar"); // além do treino (opcional)
    igual(await passoAtual(c), "ia", "passo"); await pularCenas(c, ["sua-ia"]); await c.clicar("Continuar"); // IA (opcional)
    igual(await passoAtual(c), "musculos", "passo"); await c.clicar("Continuar"); // músculos (opcional)
    igual(await passoAtual(c), "dores", "passo (a pergunta de casa saiu do caminho)");
    await c.abrir(`${BASE}/#primeiros-passos/casa`); // a tela segue no link próprio
    await c.esperar("location.hash === '#primeiros-passos/casa' && !!document.querySelector('.pp-chips')", 8000);
    await c.clicar("Halteres", ".pp-body");
    ok((await marcados(c)).some((t) => t.includes("Halteres")), "halteres não ficou marcado");
    await c.clicar("Continuar"); igual(await passoAtual(c), "dores", "sair da tela de casa não pula dores");
    await c.clicar("Continuar"); await c.clicar("Continuar"); // dores e corpo (opcionais)
    igual(await passoAtual(c), "resumo", "passo (Resumo)");
  }, c);
  await passo("Gerar semana funciona sem academia e o perfil guardou os equipamentos", async () => {
    await gerarSemanaPelaTela(c);
    const st = await c.ev(`fetch('/api/state?date=' + ${HOJE_JS}).then((r) => r.json())`);
    igual(st.profile.equipamentos, ["halteres"], "equipamentos no perfil");
    ok((await semanaApi(c)).week, "a semana não foi gerada");
  }, c);
  await passo("Semana: a faixa 'peso corporal e o que você marcou' aparece, com os dois CTAs", async () => {
    await c.abrir(`${BASE}/#semana`);
    ok(await c.esperar("!!document.querySelector('.sem-academia, .sem-nota-academia')", 10000), "sem a faixa sem academia");
    const t = await c.ev("document.querySelector('.sem-academia, .sem-nota-academia').innerText");
    ok(t.includes("peso corporal e o que você marcou"), `texto da faixa: ${t}`);
    ok(t.includes("Cadastrar academia") && t.includes("Refazer a semana"), "faltam os CTAs");
  }, c);
  await passo("cadastra a 1ª academia pelo assistente e a página dela oferece 'Refazer a semana' na hora", async () => {
    await c.abrir(`${BASE}/#academias`);
    ok(await c.esperar("location.hash === '#academias' && !!document.querySelector('.pp')", 8000), "o assistente não abriu");
    ok(await c.esperar("(document.querySelector('.pp-body')?.innerText ?? '').includes('Academia completa')", 8000), "sem o passo do tipo");
    await c.clicar("Academia completa", ".pp-body"); await c.clicar("Continuar");
    await digitarLetraALetra(c, "#ass-nome", NOME_ACAD); await c.clicar("Continuar");
    ok(await c.esperar("(document.querySelector('.pp-q')?.textContent ?? '').includes('Onde fica')", 8000), "não chegou no passo do mapa");
    await c.clicar("Pular"); // mapa (opcional)
    ok(await c.esperar("(document.querySelector('.pp-q')?.textContent ?? '').includes('Em quais dias')", 8000), "não chegou no passo dos dias");
    await c.clicar("Salvar lugar");
    ok(await c.esperar("/^#academias\\/[a-z0-9_-]+$/.test(location.hash) && !!document.querySelector('.lug-refazer')", 10000), `sem a oferta (${await c.hash()}: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 200)})`);
    // F-11 (#252): mídia de aparelho em stand-by: a página do lugar e a do aparelho não oferecem anexar nem listar mídia
    const g = (await c.hash()).replace("#academias/", "");
    ok(await c.ev("/Aparelhos/.test(document.querySelector('.view.on')?.innerText ?? '')"), "a página do lugar não renderizou");
    ok(await c.ev("!document.querySelector('input[type=file]') && !document.querySelector('.view.on .media, .view.on .lug-midias, .view.on .lug-midia') && !/\\d+ mídia\\(s\\)|Gravar/.test(document.querySelector('.view.on')?.innerText ?? '')"), "a página do lugar NÃO mostra mídia de aparelho (mostrou)");
    await c.abrir(`${BASE}/#academias/${g}/aparelho/halteres`); await c.esperar("location.hash.includes('/aparelho/') && !!document.querySelector('.view.on h1')", 8000);
    ok(await c.ev("/Exercícios que usam/.test(document.querySelector('.view.on')?.innerText ?? '')"), "a página do aparelho não renderizou (título/exercícios que usam)");
    ok(await c.ev("!document.querySelector('input[type=file]') && !/Sua mídia|Da galeria|Gravar/.test(document.querySelector('.view.on')?.innerText ?? '')"), "a página do aparelho NÃO mostra mídia de aparelho (mostrou)");
    await c.abrir(`${BASE}/#academias/${g}`); await c.esperar("!!document.querySelector('.lug-refazer')", 8000); // volta para o passo seguinte
  }, c);
  await passo("Refazer a semana: a semana passa a usar a academia e a faixa some", async () => {
    await c.clicar("Refazer a semana", ".lug-refazer");
    ok(await c.esperar("!document.querySelector('.lug-refazer')", 15000), "a oferta não sumiu depois de refazer");
    const w = (await semanaApi(c)).week, hoje = await c.ev(HOJE_JS);
    const abertos = w.days.filter((d) => d.date >= hoje && d.plan?.items?.length);
    ok(abertos.length && abertos.every((d) => d.gymId), `dias abertos sem a academia nova: ${JSON.stringify(abertos.map((d) => [d.date, d.kind, d.gymId]))}`);
    await c.abrir(`${BASE}/#semana`); await c.esperar("location.hash === '#semana' && !!document.querySelector('.view.on h1')");
    await sleep(500);
    ok(!(await c.ev("!!document.querySelector('.sem-academia, .sem-nota-academia')")), "a faixa sem academia continua");
  }, c);
  await passo("Mídia de exercício segue no detalhe; a antiga de aparelho não aparece na pausa", async () => {
    // #277: sem o POST (recusado com 403 na pausa), a mídia antiga de aparelho entra direto no banco local do cenário
    const sql = (texto) => { const cmd = comandos(CENARIO, { porta: PORTA, ctrl: CTRL }); const arq = join(ROOT, ".wrangler", `e2e-277-${process.pid}.sql`);
      writeFileSync(arq, texto + ";\n", { mode: 0o600 });
      try { const out = execFileSync("npx", cmd.sql(arq), { cwd: join(ROOT, "apps/worker"), encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }); return JSON.parse(out.slice(out.indexOf("[")))[0]?.results ?? []; } finally { rmSync(arq, { force: true }); } };
    const u = sql("SELECT u.id AS u, g.id AS g FROM user u JOIN gym g ON g.user_id = u.id LIMIT 1")[0];
    ok(u && /^[\w-]+$/.test(u.u) && /^[\w-]+$/.test(u.g), "sem conta/lugar no banco do cenário");
    sql(`INSERT INTO media (user_id, id, kind, r2_key, mime, bytes, equipment_id, gym_id, note, created_at) VALUES ('${u.u}', 'e2e277-ap', 'foto', 'u/${u.u}/e2e277-ap', 'image/png', 1, 'halteres', '${u.g}', 'antiga fictícia', ${Date.now()})`);
    let idMidia = null;
    try {
      idMidia = await c.ev(`fetch('/api/media?exerciseId=Incline_Dumbbell_Press&note=regulagem%20fict%C3%ADcia', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (ch) => ch.charCodeAt(0)) }).then((r) => r.json()).then((j) => j.id ?? null)`);
      ok(idMidia, "não semeou a mídia de exercício");
      await c.abrir(`${BASE}/?m=277#treino/exercicio/Incline_Dumbbell_Press`);
      ok(await c.esperar(`(() => { const i = document.querySelector('.view.on img[src="/api/media/${idMidia}"]'); return !!i && i.complete && i.naturalWidth > 0; })()`, 10000), "a mídia de exercício não carregou no detalhe");
      await c.abrir(`${BASE}/?m=278#academias/${u.g}`); await c.esperar("/Aparelhos/.test(document.querySelector('.view.on')?.innerText ?? '')", 10000);
      ok(await c.ev("!!document.querySelector('.view.on .lug-ap') && !/\\d+ mídia\\(s\\)|Gravar/.test(document.querySelector('.view.on')?.innerText ?? '') && !document.querySelector('.view.on .lug-midia')"), "a mídia antiga de aparelho apareceu na página do lugar");
      await c.abrir(`${BASE}/?m=279#academias/${u.g}/aparelho/halteres`); await c.esperar("/Exercícios que usam/.test(document.querySelector('.view.on')?.innerText ?? '')", 10000);
      ok(await c.ev("!document.querySelector('.view.on .lug-midia, .view.on input[type=file]') && !/Sua mídia|Da galeria|Gravar/.test(document.querySelector('.view.on')?.innerText ?? '')"), "a mídia antiga de aparelho apareceu na página do aparelho");
    } finally {
      // não há rota para apagar mídia solta: limpa as duas linhas no banco do cenário (o objeto no R2 local some no reset)
      sql(`DELETE FROM media WHERE id = 'e2e277-ap'${idMidia && /^[\\w-]+$/.test(idMidia) ? ` OR id = '${idMidia}'` : ""}`);
    }
  }, c);
}

// #74 "Meu treino atual" (cenário semi): sem cadastro a geração segue igual; cadastrando "A: Ombro" com o crucifixo inverso
// apoiado no banco (que não é o padrão do gerador), a semana passa a usar ele.
const CRUCIFIXO = "Bent_Over_Dumbbell_Rear_Delt_Raise_With_Head_On_Bench";
const hojeSP = "new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())";
/** Treino de hoje da semana com foco em ombro posterior (o dia de hoje está sempre aberto no semi). */
const diaComPosterior = (c) => c.ev(`(async () => { const d = ${hojeSP};
  const r = await fetch('/api/week/day/' + d, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'gerar', today: d, opts: { focus: ['post'], minutes: 90 } }) });
  const w = (await r.json()).week; return (w?.days.find((x) => x.date === d)?.plan?.items ?? []).map((i) => i.exerciseId); })()`);

async function treinoAtual(c) {
  let antes = [];
  await passo("abre o Treino da conta em uso; há o atalho opcional 'Registrar meu treino atual'", async () => {
    await abrirNoCenario(c, "treino");
    ok(await c.esperar("document.querySelector('#app')?.innerText.includes('Registrar meu treino atual')", 10000), `sem o atalho no Treino (${await c.ev("location.href")}: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 300)} · console: ${c.consola.map((x) => x.texto.slice(0, 200)).join(" | ")})`);
  }, c);
  await passo("sem cadastro, a semana continua sendo gerada (e não usa o crucifixo apoiado no banco)", async () => {
    antes = await diaComPosterior(c);
    ok(antes.length >= 3, `treino de hoje vazio: ${JSON.stringify(antes)}`);
    ok(!antes.includes(CRUCIFIXO), "o padrão já era o crucifixo apoiado: o roteiro não prova nada");
  }, c);
  await passo("o atalho abre o Meu treino atual; nada marcado ao abrir", async () => {
    await c.clicar("Registrar meu treino atual");
    ok(await c.esperar("location.hash === '#perfil/treino-atual' && !!document.querySelector('.ta')"), `tela: ${await c.hash()}`);
    igual(await marcados(c, ".ta"), [], "pré-marcado");
  }, c);
  await passo("#93 a conta já passou pelos Primeiros passos: sem 'Você já treina?'; 'Adicionar treino' cria o Treino A; só grupos grandes", async () => {
    ok(!(await c.ev("document.querySelector('.ta')?.innerText.includes('Você já treina?')")), "perguntou de novo o que os Primeiros passos já responderam");
    await c.clicar("Adicionar treino", ".ta");
    const grupos = await c.ev("[...document.querySelectorAll('.ta-grupos .chip')].map((b) => b.textContent.trim())");
    igual(grupos, ["Peito", "Costas", "Ombro", "Bíceps", "Tríceps", "Pernas", "Abdômen"], "grupos");
  }, c);
  await passo("monta 'A: Ombro': nome A e o grupo Ombro, com a lista por popularidade e foto", async () => {
    ok(await escrever(c, "#ta-nome-0", "A"), "sem o campo do nome");
    await c.clicar("Ombro", ".ta-grupos");
    ok(await c.esperar("document.querySelectorAll('#ta-g-ombro .ta-ex .sem-foto').length >= 4"), "sem a lista do grupo com o ícone sem-foto");
    ok(await c.ev("document.querySelectorAll('img[src*=\"/img/ex/\"]').length === 0"), "ainda há img de /img/ex");
  }, c);
  await passo("'Digite você mesmo' acha o crucifixo inverso apoiado (busca em tudo) e Enter adiciona", async () => {
    await c.clicar("Não achou? Digite você mesmo", "#ta-g-ombro");
    ok(await escrever(c, "#ta-0-ombro-in", "crucifixo inverso apoiado"), "sem o campo de busca");
    ok(await c.esperar("document.querySelector('#ta-0-ombro-in')?.getAttribute('aria-expanded') === 'true' && document.querySelectorAll('#ta-0-ombro-lb [role=option]').length > 0"), "sem sugestões");
    await c.ev("document.querySelector('#ta-0-ombro-in').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
    ok(await c.esperar("document.querySelector('.ta-sel')?.innerText.includes('Crucifixo inverso apoiado no banco')"), "o exercício não entrou no treino");
  }, c);
  await passo("a cobertura marca Ombro como informado", async () => {
    ok(await c.ev("document.querySelector('.ta-cob-c.on')?.textContent.includes('Ombro')"), "Ombro sem ✓");
  }, c);
  await passo("'Salvar e refazer a semana' grava o perfil e abre a Semana", async () => {
    await c.clicar("Salvar e refazer a semana");
    ok(await c.esperar("location.hash === '#semana'", 15000), `ficou em ${await c.hash()}`);
    const st = await c.ev(`fetch('/api/state?date=' + ${hojeSP}).then((r) => r.json())`);
    igual(st.profile?.treinoAtual, { divisoes: [{ nome: "A", grupos: ["ombro"], exercicios: [{ id: CRUCIFIXO }] }] }, "treinoAtual salvo");
  }, c);
  await passo("a semana gerada usa o crucifixo inverso que ela já faz", async () => {
    const depois = await diaComPosterior(c);
    ok(depois.includes(CRUCIFIXO), `não usou: ${JSON.stringify(depois)}`);
  }, c);
  // #93 o treino atual sobrevive a recarregar, ao sync e a outra tela gravando o perfil
  await passo("recarrega a página: o treino atual continua (não volta ao zero)", async () => {
    await c.abrir(urlAbertura(CENARIO, "perfil/treino-atual", new URL(BASE).port));
    ok(await c.esperar("location.hash === '#perfil/treino-atual' && !!document.querySelector('.ta-sel')", 15000), "a tela voltou sem o treino cadastrado");
    ok(await c.ev("document.querySelector('.ta-sel')?.innerText.includes('Crucifixo inverso apoiado no banco')"), "sumiu o crucifixo");
  }, c);
  await passo("outra tela grava o perfil (PUT sem treinoAtual, como o cache antigo): o servidor mantém o treino", async () => {
    const r = await c.ev(`(async () => { const st = await fetch('/api/state?date=' + ${hojeSP}).then((r) => r.json()); const { treinoAtual, ...resto } = st.profile;
      const put = await fetch('/api/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: resto }) });
      const dep = await fetch('/api/state?date=' + ${hojeSP}).then((r) => r.json()); return { s: put.status, t: dep.profile?.treinoAtual }; })()`);
    igual(r.s, 200, "PUT"); ok(r.t?.divisoes?.[0]?.exercicios?.length === 1, `treino apagado pelo PUT: ${JSON.stringify(r.t)}`);
  }, c);
  await passo("cadastra o Treino B com 3 exercícios, 'Concluir Treino B' grava e avisa 'Treino B salvo'; recarregar mantém A e B", async () => {
    await c.clicar("Adicionar treino", ".ta-tabs");
    await c.clicar("Costas", ".ta-grupos");
    ok(await c.esperar("document.querySelectorAll('#ta-g-costas .ta-ex').length >= 3"), "sem a lista de costas");
    await c.ev("(() => { document.querySelectorAll('#ta-g-costas .ta-ex')[0].click(); })()");
    await c.ev("(() => { document.querySelectorAll('#ta-g-costas .ta-ex')[1].click(); })()");
    await c.ev("(() => { document.querySelectorAll('#ta-g-costas .ta-ex')[2].click(); })()");
    await c.clicar("Concluir Treino B");
    ok(await c.esperar("document.body.innerText.includes('Treino B salvo')", 8000), "sem o aviso 'Treino B salvo'");
    await sleep(2000); // além do debounce de 600 ms e do sync
    const st = await c.ev(`fetch('/api/state?date=' + ${hojeSP}).then((r) => r.json())`);
    igual(st.profile?.treinoAtual?.divisoes?.map((d) => [d.nome, d.exercicios.length]), [["A", 1], ["Treino B", 3]], "treinos no servidor");
    await c.abrir(urlAbertura(CENARIO, "perfil/treino-atual", new URL(BASE).port));
    ok(await c.esperar("document.querySelectorAll('.ta-tabs [role=tab]').length === 2", 15000), "recarregar perdeu um treino");
  }, c);
}

// #77 Treino ↔ Semana: as vistas só trocam de tela (nunca abrem folha), a atual fica marcada e o voltar da Semana respeita a origem.
// #557 as abas viraram o título seletor: a vista atual está escrita ao lado do título; escolher é abrir o menu e tocar a vista.
const abaMarcada = (c) => c.ev("[...document.querySelectorAll('.abas-treino .tit-sel-v')].map((a) => a.textContent.trim())");
/** Abre o menu do título seletor dentro de `raiz` e escolhe a vista pelo rótulo (o menu é role=menu com itens menuitemradio). */
async function vistasDe(c, raiz) {
  await c.ev(`document.querySelector(${JSON.stringify(raiz + " .tit-sel-bt")}).click()`);
  ok(await c.esperar(`!!document.querySelector(${JSON.stringify(raiz + " .menu")})`, 4000), `o menu de ${raiz} não abriu`);
  await new Promise((r) => setTimeout(r, 450)); // a entrada do menu vai de 0,95 a 1 em 250 ms: mede depois dela
  const r = await c.ev(`(() => { const b = document.querySelector(${JSON.stringify(raiz + " .tit-sel-bt")}), it = [...document.querySelectorAll(${JSON.stringify(raiz + " [role=menuitemradio]")})];
    return { n: it.length, atual: it.find((e) => e.getAttribute('aria-checked') === 'true')?.textContent, expandido: b.getAttribute('aria-expanded'), popup: b.getAttribute('aria-haspopup'), alvo: Math.min(...it.map((e) => Math.round(e.getBoundingClientRect().height))), foco: document.activeElement?.textContent }; })()`);
  ok(r.expandido === "true" && r.popup === "menu" && r.alvo >= 44 && r.foco === r.atual, `menu do título: ${JSON.stringify(r)}`);
  await c.ev("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
  ok(await c.esperar(`!document.querySelector(${JSON.stringify(raiz + " .menu")}) && document.activeElement === document.querySelector(${JSON.stringify(raiz + " .tit-sel-bt")})`, 4000), "Esc não fechou o menu e devolveu o foco ao título");
  return r;
}
async function vista(c, raiz, rotulo) {
  await c.ev(`document.querySelector(${JSON.stringify(raiz + " .tit-sel-bt")}).click()`);
  ok(await c.esperar(`!!document.querySelector(${JSON.stringify(raiz + " .menu")})`, 4000), `o menu de ${raiz} não abriu`);
  await c.clicar(rotulo, `${raiz} .menu`);
}
const temFolha = (c) => c.ev("!!document.querySelector('.sheet.open, dialog[open]')");
async function naTela(c, hash, aba) {
  ok(await c.esperar(`location.hash === ${JSON.stringify(hash)} && !!document.querySelector('.abas-treino .tit-sel-bt')`, 10000), `URL: veio ${await c.hash()}, esperado ${hash} (${await c.ev("location.href")} · ${(await c.texto()).replace(/\s+/g, " ").slice(0, 120)})`);
  igual(await abaMarcada(c), [aba], `aba marcada em ${hash}`);
  ok(!(await temFolha(c)), `abriu uma folha em ${hash}`);
}
async function navegacao(c) {
  await passo("abre o Treino: aba Hoje marcada, sem voltar no topo", async () => {
    await abrirNoCenario(c, "treino");
    await naTela(c, "#treino", "Hoje");
    ok(!(await c.ev("!!document.querySelector('.top .voltar')")), "o Treino (raiz) não tem voltar");
  }, c);
  await passo("toca na aba Semana: abre #semana com a mesma barra e Semana marcada", async () => {
    await vista(c, ".abas-treino", "Semana"); await naTela(c, "#semana", "Semana");
    igual(await c.ev("document.querySelector('.top .voltar')?.getAttribute('aria-label')"), "Voltar para Treino", "voltar da Semana");
  }, c);
  await passo("da Semana, toca na aba Exercícios: #treino/exercicios com Exercícios marcada", async () => {
    await vista(c, ".abas-treino", "Exercícios"); await naTela(c, "#treino/exercicios", "Exercícios");
  }, c);
  await passo("voltar (topo) de Exercícios: Treino com a aba Hoje marcada", async () => {
    await c.clicar("Voltar para Treino", ".top"); await naTela(c, "#treino", "Hoje");
  }, c);
  await passo("Treino → Semana → voltar: volta para o Treino (não para a Hoje da barra inferior)", async () => {
    await vista(c, ".abas-treino", "Semana"); await naTela(c, "#semana", "Semana");
    await c.clicar("Voltar para Treino", ".top"); await naTela(c, "#treino", "Hoje");
  }, c);
  await passo("caminho direto (Hoje → Ver semana inteira) abre a mesma Semana e o voltar leva de volta ao Hoje", async () => {
    await c.abrir(`${BASE}/#hoje`); ok(await c.esperar("location.hash === '#hoje' && (document.querySelector('#app')?.innerText ?? '').includes('Ver semana inteira')", 10000), "o Hoje não carregou");
    await c.clicar("Ver semana inteira"); await naTela(c, "#semana", "Semana");
    await c.clicar("Voltar para Hoje", ".top");
    ok(await c.esperar("location.hash === '#hoje'"), `voltou para ${await c.hash()}`);
  }, c);
  await passo("#525 Hoje: 'Trocar dia' abre a folha com 4 opções em rádio e um só .pri (falha se o botão não aparecer)", async () => {
    // garante o dia: hoje precisa ter treino aberto (no cenário semi o dia de hoje está sempre aberto); a Hoje relê a semana ao abrir
    // gerar vira treino também o dia de folga (fim de semana); exige 200 para o passo conferir de verdade
    const gerado = await c.ev(`(async () => { const d = ${hojeSP}; const r = await fetch('/api/week/day/' + d, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'gerar', today: d, opts: {} }) });
      const w = (await r.json()).week; return { status: r.status, dia: w?.days?.find((x) => x.date === d)?.status }; })()`);
    igual(gerado, { status: 200, dia: "hoje" }, "gerar o treino de hoje pela API do cenário");
    // a página já está em #hoje (passo anterior): sem recarregar, o app segue com a semana lida antes do POST (hoje de folga no fim de semana)
    await c.recarregar();
    await c.abrir(`${BASE}/#hoje`); ok(await c.esperar("location.hash === '#hoje' && (document.querySelector('#app')?.innerText ?? '').includes('Ver semana inteira')", 10000), "o Hoje não carregou");
    const trocar = "[...document.querySelectorAll('.hm-semana button')].find((b) => b.textContent.trim() === 'Trocar dia')";
    ok(await c.esperar(`!!${trocar}`, 8000), "o botão 'Trocar dia' não apareceu (o cenário deveria ter treino aberto hoje)");
    await c.ev(`${trocar}.click()`);
    ok(await c.esperar("document.querySelectorAll('.sheet .trd-op input[type=radio]').length === 4", 8000), "a folha não abriu com as 4 opções");
    igual(await c.ev("document.querySelectorAll('.sheet .botao.pri').length"), 1, "a folha deve ter um só .pri");
    await c.ev("document.querySelector('.sheet [aria-label=\"Fechar\"]').click()");
    ok(await c.esperar("!document.querySelector('.sheet .trd')", 5000), "a folha não fechou");
  }, c);
  await passo("Semana aberta direto (sem origem no app): o voltar leva ao Treino", async () => {
    await c.abrir(urlAbertura(CENARIO, "semana", new URL(BASE).port));
    await naTela(c, "#semana", "Semana");
    await c.ev("sessionStorage.clear()"); await c.recarregar(); await naTela(c, "#semana", "Semana");
    await c.clicar("Voltar para Treino", ".top"); await naTela(c, "#treino", "Hoje");
  }, c);
  await lateralRetratil(c);
  await tempoEmSegundos(c);
  await salvarSuaIa(c);
  await pumpAoTerminar(c); // termina um treino, e os passos da Sua IA não dependem desse estado
  await voltarSuave(c); // #523 a volta é o espelho da ida (antes do elástico, que troca o UA)
  await elasticoNasTelas(c); // por último: troca o UA e liga o toque emulado (desfeitos no fim)
}

// #417 dica 4: o elástico em 390 px, no topo e no fim de Hoje, Treino e Comida. Chrome mobile (toque emulado + UA Android): o do app
// liga, estica com o dedo (√dy × 3) e volta ao soltar. WebKit (UA do iPhone; o motor é o Chrome, então confere a decisão e o CSS): o do
// app não liga e o overscroll da página fica livre para o nativo (não duplica nem some).
async function elasticoNasTelas(c) {
  const ua0 = (await c.send("Browser.getVersion")).result.userAgent;
  const MAIN = "document.querySelector('.app>.main')";
  const toque = (type, y) => c.send("Input.dispatchTouchEvent", { type, touchPoints: y == null ? [] : [{ x: 195, y }] });
  // um ponto da página (fora de campo, folha, barra e de contêiner com rolagem própria) perto de `y`: é a página que tem de esticar.
  // Folga de 24 px: o toque do Chrome "ajusta" o alvo para o controle mais perto
  const livre = (y) => c.ev(`(() => { const FORA = '.sheet,.pilula,.side,input,textarea,select,button,a,[data-sem-elastico]';
    const proprio = (e) => { for (; e && e !== document.body; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return true; return false; };
    for (let d = 0; d < 300; d += 10) for (const yy of [${y} + d, ${y} - d]) if ([-24, 0, 24].every((k) => { const e = document.elementFromPoint(195, yy + k); return e && !e.closest(FORA) && !proprio(e); })) return yy;
    return ${y}; })()`);
  /** #591 a tela ainda assenta depois do 1º desenho (imagens, listas, fontes): se o layout anda entre achar o ponto livre e tocar, o toque
   *  cai em contêiner/controle e o app (certo) não estica. Espera 5 quadros seguidos iguais: alturas da página e do .main e o topo do
   *  1º filho do .wrap (uma lista pode andar sem mudar a altura). Vem ANTES do ponta(): crescer depois tiraria a página da borda. */
  const assentar = async () => {
    let ult = "", quietos = 0;
    for (let i = 0; i < 60 && quietos < 5; i++) {
      const h = await c.ev("new Promise((r) => requestAnimationFrame(() => { const m = document.querySelector('.app>.main'); r([document.scrollingElement.scrollHeight, m.scrollHeight, Math.round((m.querySelector('.wrap > *') ?? m).getBoundingClientRect().top)].join(':')); }))");
      quietos = h === ult ? quietos + 1 : 0; ult = h; await sleep(30);
    }
  };
  /** Puxa de y0 a y1 e, com o dedo parado, lê o deslocamento do .main; depois solta. */
  const puxa = async (y0, y1) => {
    const p = await livre(y0); y1 += p - y0; y0 = p;
    await toque("touchStart", y0);
    for (let i = 1; i <= 6; i++) { await toque("touchMove", y0 + ((y1 - y0) * i) / 6); await sleep(16); }
    const r = await c.ev(`(() => { const m = ${MAIN}, e = document.elementFromPoint(195, ${y1}); return { classe: m.classList.contains('elastico'), y: parseFloat((getComputedStyle(m).translate.split(' ')[1]) ?? '0') || 0,
      y0: ${y0}, alvo: e ? e.tagName + '.' + e.className : null, outro: document.querySelector('.elastico:not(.main)')?.className ?? null }; })()`);
    await toque("touchEnd");
    return r;
  };
  const ponta = (fim) => c.ev(`(() => { const r = document.scrollingElement; r.scrollTop = ${fim ? "r.scrollHeight" : "0"}; return r.scrollTop; })()`);
  await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  try {
    for (const [motor, ua] of [["Chrome mobile", UA_ANDROID], ["WebKit", UA_SAFARI]]) {
      await c.send("Emulation.setUserAgentOverride", { userAgent: ua });
      for (const tela of ["hoje", "treino", "comida"]) {
        await passo(`dica 4 · ${motor} em 390 px: elástico no topo e no fim de ${tela}`, async () => {
          await c.abrir("about:blank"); await abrirNoCenario(c, tela);
          if (motor === "WebKit") {
            ok(await c.esperar("document.documentElement.classList.contains('elastico-nativo')", 6000), "o nativo não foi liberado");
            igual(await c.ev("getComputedStyle(document.documentElement).overscrollBehaviorY"), "auto", "overscroll do html no WebKit");
            ok(!(await c.ev("document.documentElement.classList.contains('elastico-on')")), "o elástico do app ligou junto com o nativo");
            await ponta(false); const r = await puxa(300, 460);
            ok(!r.classe && r.y === 0, `o app esticou por cima do nativo: ${JSON.stringify(r)}`);
            return;
          }
          ok(await c.esperar("document.documentElement.classList.contains('elastico-on')", 6000), "o elástico do app não ligou");
          ok(!(await c.ev("document.documentElement.classList.contains('elastico-nativo')")), "liberou o nativo no Chrome");
          for (const fim of [false, true]) {
            await assentar(); await ponta(fim);
            let r = await puxa(fim ? 560 : 300, fim ? 400 : 460);
            // #591 se mesmo assim o gesto não pegou, repete SÓ o gesto (uma vez) e deixa o diagnóstico da 1ª no log e na annotation do run
            if (!r.classe) {
              const d = `${tela} ${fim ? "fim" : "topo"}: 1º gesto não esticou, repetindo ${JSON.stringify(r)}`;
              console.log(`  (${d})`); console.log(`::warning title=e2e instável (navegacao)::${d}`);
              await assentar(); await ponta(fim); r = await puxa(fim ? 560 : 300, fim ? 400 : 460);
            }
            ok(r.classe && (fim ? r.y < -10 : r.y > 10), `${fim ? "fim" : "topo"}: não esticou (${JSON.stringify(r)})`);
            ok(await c.esperar(`(() => { const m = ${MAIN}; return !m.classList.contains('elastico') && !m.classList.contains('elastico-solta') && !m.style.getPropertyValue('--elastico'); })()`, 4000), `${fim ? "fim" : "topo"}: não voltou ao soltar`);
          }
        }, c);
      }
    }
  } finally {
    await c.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await c.send("Emulation.setUserAgentOverride", { userAgent: ua0 });
  }
}

// #418 Lateral retrátil em 1280: recolher e abrir (aria-expanded, largura 98/274, escolha guardada no aparelho) e a grade segue o contêiner.
async function lateralRetratil(c) {
  const tam = (w) => c.send("Emulation.setDeviceMetricsOverride", { width: w, height: 844, deviceScaleFactor: 1, mobile: w < 700 });
  const lat = () => c.ev("JSON.stringify([document.documentElement.dataset.lateral, Math.round(document.querySelector('.side')?.getBoundingClientRect().width ?? 0), document.querySelector('.side-btn')?.getAttribute('aria-expanded'), document.documentElement.scrollWidth <= innerWidth])");
  // sonda da grade nova (§12.1): 3 cartões numa .grade-cartoes[data-col="3"] dentro da casca; conta as colunas e vê se o último estica
  const grade = () => c.ev(`(() => { let g = document.getElementById('sonda-grade'); if (!g) { g = document.createElement('div'); g.id = 'sonda-grade'; g.className = 'grade-cartoes'; g.dataset.col = '3';
    for (let i = 0; i < 3; i++) { const d = document.createElement('div'); d.className = 'cartao'; d.textContent = 'Cartão ' + (i + 1); g.append(d); } document.querySelector('.main > .wrap').append(g); }
    const n = getComputedStyle(g).gridTemplateColumns.split(' ').length, u = g.lastElementChild.getBoundingClientRect().width, t = g.getBoundingClientRect().width;
    const m = document.querySelector('.main'), cs = getComputedStyle(m), w = Math.round(m.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    return JSON.stringify({ n, estica: Math.abs(u - t) < 1, w }); })()`);
  await passo("1280: recolhe e abre a lateral pelo botão de 44 px", async () => {
    await tam(1280); await c.ev("localStorage.removeItem('ciclo:lateral')"); await c.abrir(`${BASE}/#hoje`);
    ok(await c.esperar("!!document.querySelector('.side-btn')", 10000), "o botão da lateral não apareceu");
    igual(await lat(), JSON.stringify(["aberta", 274, "true", true]), "aberta");
    await c.clicar("Menu lateral", ".side"); ok(await c.esperar("document.documentElement.dataset.lateral === 'recolhida'"), "não recolheu");
    await sleep(900); igual(await lat(), JSON.stringify(["recolhida", 98, "false", true]), "recolhida");
    igual(await c.ev("localStorage.getItem('ciclo:lateral')"), "recolhida", "escolha guardada");
    await c.recarregar(); ok(await c.esperar("!!document.querySelector('.side-btn')", 10000), "recarregou sem o botão");
    igual(await lat(), JSON.stringify(["recolhida", 98, "false", true]), "a escolha vale depois de recarregar");
    await c.clicar("Menu lateral", ".side"); await sleep(900);
    igual(await lat(), JSON.stringify(["aberta", 274, "true", true]), "abriu de novo");
  }, c);
  await passo("1440: recolher a lateral reorganiza a grade pelo contêiner (2 colunas + órfão esticado → 3 colunas)", async () => {
    // 1440 e não 1280: com a barra de rolagem da CI (~15 px) o contêiner em 1280 recolhida fica abaixo de 1100 px
    await tam(1440); await sleep(300);
    const aberta = JSON.parse(await grade());
    ok(aberta.w >= 760 && aberta.w < 1100, `aberta: contêiner de ${aberta.w} px deveria ficar entre 760 e 1100`);
    igual(`${aberta.n}|${aberta.estica}`, "2|true", "aberta: 2 colunas e o 3º cartão (órfão) estica pela linha");
    await c.clicar("Menu lateral", ".side"); await sleep(900);
    const recolhida = JSON.parse(await grade());
    ok(recolhida.w >= 1100, `recolhida: contêiner de ${recolhida.w} px deveria passar de 1100`);
    igual(`${recolhida.n}|${recolhida.estica}`, "3|false", "recolhida: 3 colunas, sem órfão");
    await c.clicar("Menu lateral", ".side"); await sleep(900);
    await c.ev("localStorage.removeItem('ciclo:lateral')"); await tam(390);
  }, c);
}

// #250 Série por tempo só em segundos: registra "90" na timeline (prancha), vê "90 s" e corrige para 120 pela tela.
async function tempoEmSegundos(c) {
  const serieNoServidor = (id) => c.ev(`fetch('/api/sessions/${id}').then((r) => r.json()).then((j) => (j.sets ?? j.session?.sets ?? []).map((x) => x.segundos))`);
  let sid;
  await passo("tempo em segundos: sessão com prancha; o stepper do cartão tem o número e o sufixo s", async () => {
    sid = await c.ev(`(async () => { const id = crypto.randomUUID(); const r = await fetch('/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, date: ${HOJE_JS}, startedAt: Date.now(), plan: { name: 'Prancha e2e', mode: 'normal', groups: [], prehab: [], why: [], dropped: [], missing: [], cap: 4, setsTotal: 2, estMinutes: 5, weekClosePct: 0, suggestCompensatory: false, perMuscle: { core: 1 }, items: [{ exerciseId: 'Plank', nm: 'Prancha', muscle: 'core', kind: 'isolado', sets: 2, reps: [30, 45], rest: 45, alts: [] }] } }) }); if (!r.ok) throw new Error('sessão ' + r.status); return id; })()`);
    await abrirNoCenario(c, "treino");
    ok(await c.esperar("[...document.querySelectorAll('button,a')].some((b) => /Começar|Continuar|Retomar/.test(b.textContent))", 12000), `sem botão: ${JSON.stringify(c.consola).slice(0, 400)} ${(await c.ev("location.hash + ' | ' + document.body.innerText")).replace(/\s+/g, " ").slice(0, 500)}`);
    await c.ev("[...document.querySelectorAll('button,a')].find((b) => /Começar|Continuar|Retomar/.test(b.textContent))?.click()");
    // #420 o modo treino abre na lista de cartões: o exercício abre do próprio cartão
    if (await c.esperar("!!document.querySelector('.mt-barra .botao.pri')", 6000)) await c.ev("document.querySelector('.mt-barra .botao.pri')?.click()");
    if (await c.esperar("!document.querySelector('.b-aberto') && !!document.querySelector('.b-card')", 3000)) await c.ev("document.querySelector('.b-card.atual, .b-card')?.click()");
    ok(await c.esperar("!!document.querySelector('.b-aberto .pv[aria-label^=\"Tempo:\"]')", 12000), "sem o stepper de tempo no cartão");
    igual(await c.ev("document.querySelector('.b-aberto .pv b small')?.textContent.trim()"), "s", "sufixo");
    ok(!(await c.ev("!!document.querySelector('.tl-set, .tl-seg')")), "as linhas antigas de tempo continuam no cartão");
  }, c);
  const ate = async (cond, msg, ms = 8000) => { // espera o servidor pela condição (sem sleep fixo)
    const fim = Date.now() + ms; let v;
    while (Date.now() < fim) { v = await serieNoServidor(sid); if (cond(v)) return v; await sleep(150); }
    throw new Error(`${msg}: o servidor tem ${JSON.stringify(v)}`);
  };
  const semAudio = () => { for (let i = c.consola.length - 1; i >= 0; i--) if (/AudioContext/.test(c.consola[i].texto)) c.consola.splice(i, 1); }; // o clique do roteiro não é um gesto de verdade
  await passo("o tempo sugerido vem como número puro e é aceito ao concluir sem editar", async () => {
    const sug = await c.ev("document.querySelector('.b-aberto .pv b').firstChild.textContent.trim()");
    ok(/^\d{1,4}$/.test(sug), `sugestão não é número puro: ${JSON.stringify(sug)}`);
    // #417 dica 9 (Doherty): do toque ao quadro seguinte < 100 ms e do toque à série marcada no DOM < 400 ms (ação otimista)
    // até 3 medidas (máquina carregada atrasa um quadro): entre elas, desfaz a série sem medir
    const ck1 = "document.querySelector('.b-aberto [data-feito]')", feita = "!!document.querySelectorAll('.b-aberto .s-chip')[0]?.classList.contains('feita')";
    let t;
    for (let i = 0; i < 3 && !(t && t.primeiro < 100 && t.resultado < 400); i++) {
      if (await c.ev(feita)) { // desfaz a série sem medir: toca no chip 1 e em Desfazer
        await c.ev("document.querySelectorAll('.b-aberto .s-chip')[0].click()"); await c.ev("document.querySelector('.b-aberto .b-acoes .botao.perigo')?.click()"); await c.esperar(`!(${feita})`);
        await c.esperar(`!!${ck1}`, 4000);
      }
      t = await c.ev(`(${String(medeToque)})(() => ${ck1}?.click(), () => ${feita})`);
      ok(await c.esperar(feita), "série 1 não concluiu com o tempo sugerido");
    }
    ok(t && t.primeiro < 100 && t.resultado < 400, `Doherty: primeiro retorno e resultado (ms) ${JSON.stringify(t)}`);
    semAudio();
    await ate((v) => v.includes(Number(sug)), "o servidor não tem o tempo sugerido");
  }, c);
  await passo("digita 90 na série 2 e conclui: o servidor guarda 90", async () => {
    await c.ev("[...document.querySelectorAll('.b-aberto .botao')].find((b) => b.innerText.startsWith('Começar série'))?.click()"); // pula o descanso
    ok(await c.esperar("!!document.querySelector('.b-aberto [data-feito]') && document.querySelectorAll('.b-aberto .s-chip')[1]?.classList.contains('atual')", 6000), "a série 2 não ficou na vez");
    await c.ev("(() => { document.querySelector('.b-aberto .pv[aria-label^=\"Tempo:\"]').click(); })()");
    ok(await c.esperar("!!document.querySelector('.pv-in')", 3000), "o tempo não abriu para digitar");
    await c.ev("(() => { const i = document.querySelector('.pv-in'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '90'); i.dispatchEvent(new Event('input', { bubbles: true })); })()");
    await sleep(150); await c.ev("(() => { const i = document.querySelector('.pv-in'); i.dispatchEvent(new Event('blur')); })()");
    ok(await c.esperar("document.querySelector('.b-aberto .pv b')?.firstChild.textContent.trim() === '90'", 3000), `o stepper não mostra 90: ${await c.ev("document.querySelector('.b-aberto')?.innerText.replace(/\\s+/g, ' ').slice(0, 300)")}`);
    await c.ev("document.querySelector('.b-aberto [data-feito]')?.click()");
    ok(await c.esperar("document.querySelectorAll('.b-aberto .s-chip')[1]?.classList.contains('feita')", 4000), "série 2 não concluiu");
    semAudio();
    await ate((v) => v.includes(90), "o servidor não tem 90 s");
  }, c);
  await passo("corrige para 120 pela folha Corrigir e o servidor guarda 120", async () => {
    await c.ev(`fetch('/api/sessions/' + ${JSON.stringify(sid)} + '/finish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ feedback: { feel: 'bom' } }) })`);
    await abrirNoCenario(c, "treino");
    ok(await c.esperar("[...document.querySelectorAll('button')].some((b) => /Corrigir séries/.test(b.textContent))", 12000), "sem o botão Corrigir séries");
    await c.ev("[...document.querySelectorAll('button')].find((b) => /Corrigir séries/.test(b.textContent))?.click()");
    ok(await c.esperar("!!document.querySelector('.sheet .corr-chips .s-chip:nth-child(2)')", 12000), "a folha Corrigir não abriu com as séries por tempo");
    await c.ev("document.querySelector('.sheet .corr-chips .s-chip:nth-child(2)').click()");
    ok(await c.esperar("document.querySelector('.sheet .corr-passos .campo-n-v')?.textContent.trim() === '90 s'", 3000), "a folha não mostra 90 na série 2");
    await c.ev("document.querySelector('.sheet .corr-passos .campo-n-v').click()");
    ok(await c.esperar("!!document.querySelector('.sheet .campo-n-in')", 3000), "o campo não abriu para digitar");
    await c.ev("(() => { const i = document.querySelector('.sheet .campo-n-in'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '120'); i.dispatchEvent(new Event('input', { bubbles: true })); })()");
    await sleep(150); await c.ev("document.querySelector('.sheet .campo-n-in').dispatchEvent(new Event('blur'))");
    await ate((v) => v.includes(120), "o servidor não tem 120 s");
    ok(!(await c.texto()).includes("mm:ss"), "a tela pede mm:ss");
  }, c);
}

// #251 Pump em 5 níveis: ao terminar, a folha mostra os 5 níveis; tocar "fraco" grava 0.5 no feedback do servidor.
async function pumpAoTerminar(c) {
  const NIVEIS = ["muito fraco", "fraco", "normal", "forte", "muito forte"];
  await passo("pump: a folha Terminar mostra os 5 níveis do músculo", async () => {
    await c.ev(`(async () => { const id = crypto.randomUUID(); const r = await fetch('/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, date: ${HOJE_JS}, startedAt: Date.now(), plan: { name: 'Pump e2e', mode: 'normal', groups: [], prehab: [], why: [], dropped: [], missing: [], cap: 4, setsTotal: 2, estMinutes: 5, weekClosePct: 0, suggestCompensatory: false, perMuscle: { core: 1 }, items: [{ exerciseId: 'Plank', nm: 'Prancha', muscle: 'core', kind: 'isolado', sets: 2, reps: [30, 45], rest: 45, alts: [] }] } }) }); if (!r.ok) throw new Error('sessão ' + r.status); const s = await fetch('/api/sessions/' + id + '/sets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ exerciseId: 'Plank', setNo: 1, segundos: 40 }) }); if (!s.ok) throw new Error('série ' + s.status); return id; })()`); // #704 o pump só pergunta de músculo com série
    await abrirNoCenario(c, "treino");
    ok(await c.esperar("[...document.querySelectorAll('button,a')].some((b) => /Começar|Continuar|Retomar/.test(b.textContent))", 12000), "sem botão para abrir o treino");
    await c.ev("[...document.querySelectorAll('button,a')].find((b) => /Começar|Continuar|Retomar/.test(b.textContent))?.click()");
    ok(await c.esperar("[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Terminar')", 12000), "sem o botão Terminar");
    for (let t = 0; t < 4 && !(await c.ev("!!document.querySelector('.sheet .seg.pump')")); t++) { // o 1º toque pode cair antes de a tela hidratar
      await c.clicar("Terminar");
      await c.esperar("!!document.querySelector('.sheet .seg.pump')", 3000);
    }
    ok(await c.ev("!!document.querySelector('.sheet .seg.pump')"), `a folha não mostrou o pump: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 300)}`);
    igual(await c.ev("[...document.querySelector('.sheet .seg.pump').querySelectorAll('button')].map((b) => b.textContent.trim())"), NIVEIS, "níveis de pump");
  }, c);
  await passo("pump: tocar 'fraco' e salvar grava 0.5 no feedback do servidor", async () => {
    await c.clicar("fraco", ".sheet .seg.pump");
    igual(await c.ev("document.querySelector('.sheet .seg.pump button[aria-pressed=true]')?.textContent.trim()"), "fraco", "nível marcado");
    await c.clicar("Salvar e encerrar", ".sheet");
    const lerPump = `fetch('/api/account/export').then((r) => r.json()).then((j) => { const f = (j.session ?? []).map((x) => { try { return JSON.parse(x.feedback ?? 'null'); } catch { return null; } }).filter((x) => x?.pump); return f.length ? f[f.length - 1].pump : null; })`;
    const fim = Date.now() + 8000; let v = null;
    while (Date.now() < fim && !v) { v = await c.ev(lerPump); if (!v) await sleep(200); }
    igual(v, { core: 0.5 }, "pump gravado");
  }, c);
}

/** #388 Cada IA da lista da Sua IA é uma linha que abre o guia numa folha (a linha começa pelo nome da IA). */
async function abrirGuiaDaLista(c, nomeIa) {
  const achou = await c.ev(`(() => { const l = [...document.querySelectorAll('.sia-lista .linha')].find((x) => x.querySelector('.lin-txt b')?.textContent.trim().startsWith(${JSON.stringify(nomeIa)})); if (!l) return false; l.click(); return true; })()`);
  ok(achou, `faltou a linha do ${nomeIa} na lista das IAs`);
  await sleep(250);
}

async function salvarSuaIa(c) {
  const abrir = async () => {
    await c.ev("location.hash = '#perfil/ia'");
    ok(await c.esperar("!!document.querySelector('.sia .sia-principal-linha')"), "Sua IA não abriu");
  };
  // #388 as escolhas (Qual IA / Como usa) ficam numa folha aberta pela linha "Sua IA principal"
  const garantirEscolha = async () => {
    if (await c.ev("!!document.querySelector('.sheet.open .sia-campo')")) return;
    // uma folha de outra tela ainda fechando (navegação recente) engole o toque: repete
    let abriu = false;
    for (let t = 0; t < 4 && !abriu; t++) {
      await c.esperar("!document.querySelector('.sheet.open')", 1500);
      await c.ev("document.querySelector('.sia .sia-principal-linha').click()");
      abriu = !!(await c.esperar("!!document.querySelector('.sheet.open .sia-campo')", 1500));
    }
    ok(abriu, "a folha das escolhas não abriu");
  };
  const fecharFolha = async () => {
    await c.ev("document.querySelector('.sheet.open [aria-label=\"Fechar\"]')?.click()");
    ok(await c.esperar("!document.querySelector('.sheet.open')"), "a folha não fechou");
  };
  const selecionar = async (nome, grupo = ".sheet .escolhas") => { await garantirEscolha(); await c.clicar(nome, grupo); };
  const confirmar = () => c.clicar("Salvar mudanças", ".sia-salvar");
  const barra = () => c.ev("!!document.querySelector('.sia-salvar')");
  const perfilServidor = `fetch('/api/state?date=' + ${HOJE_JS}).then((r) => r.json()).then((s) => s.profile)`;
  const salvo = () => c.ev(`${perfilServidor}.then((p) => p.ia ?? null)`);
  const esperado = { usa: [{ provedor: "claude", acesso: ["assinatura"] }, { provedor: "gemini", acesso: ["gratis"] }], principal: "claude" };
  const marcado = async () => {
    await garantirEscolha();
    igual(await marcados(c, ".sheet .sia-campo"), ["Claude", "Gemini", "Claude", "AssinaturaVocê paga o plano mensal (Plus, Pro…).", "GratuitaUsa a versão grátis, com limite."], "seleção da Sua IA");
    ok(!(await barra()), "a barra aparece sem alteração");
  };
  await passo("Sua IA só exibe a barra ao editar e exige principal para duas IAs", async () => {
    await abrir();
    ok(!(await barra()), "a barra já aparece ao abrir");
    await selecionar("Claude"); await selecionar("Gemini");
    await selecionar("Assinatura", ".sheet .sia-como fieldset:nth-of-type(1)");
    await selecionar("Gratuita", ".sheet .sia-como fieldset:nth-of-type(2)");
    await confirmar();
    ok((await c.texto()).includes("Escolha qual é a principal"), "salvou sem principal");
    igual(await salvo(), null, "rascunho chegou ao servidor");
    await selecionar("Claude", ".sheet .sia-principal");
  }, c);
  await passo("barra da Sua IA em 390 e 1280 px tem alvos de 44 px e libera as abas", async () => {
    await fecharFolha(); // com a folha aberta o fundo encolhe (0,94) e as medidas da barra mudam
    for (const width of [390, 1280, 390]) {
      await c.send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: width === 390 });
      ok(await c.esperar(`(() => {
        const barra = document.querySelector('.sia-salvar').getBoundingClientRect();
        const abas = document.querySelector('.bottom').getBoundingClientRect();
        const alvos = [...document.querySelectorAll('.sia-salvar button')].map((b) => b.getBoundingClientRect());
        return innerWidth === ${width} && document.documentElement.scrollWidth <= innerWidth && barra.left >= 0 && barra.right <= innerWidth
          && (!abas.height || barra.bottom <= abas.top) && alvos.every((b) => b.width >= 44 && b.height >= 44);
      })()`), `barra ou alvo fora do esperado em ${width} px`);
    }
  }, c);
  await passo("Sua IA espera o PATCH 200 e mantém a escolha diante de um GET iniciado antes", async () => {
    await c.ev(`fetch('/api/account').then((r) => r.json()).then(({ account }) => {
      const conta = account.id;
      localStorage.setItem('ciclo:pp-rascunho', JSON.stringify({ conta, data: { ia: { usa: [], testarGratis: true } } }));
    })`);
    await c.ev(`(() => {
      const original = window.fetch;
      window.fetch = async (url, init) => {
        if (url === '/api/version') {
          return new Response(JSON.stringify({ version: 1000000 }), { headers: { 'Content-Type': 'application/json' } });
        }
        if (url.startsWith('/api/state?') && !window.liberarEstado) {
          const res = await original(url, init);
          await new Promise((resolve) => { window.liberarEstado = resolve; });
          return res;
        }
        if (url === '/api/profile' && init?.method === 'PATCH') {
          window.patchIa = JSON.parse(init.body);
          await new Promise((resolve) => { window.liberarIa = resolve; });
        }
        return original(url, init);
      };
      window.restaurarFetch = () => { window.fetch = original; };
      window.dispatchEvent(new Event('focus'));
    })()`);
    ok(await c.esperar("!!window.liberarEstado"), "GET anterior não iniciou");
    await confirmar();
    ok(await c.esperar("!!window.liberarIa && document.querySelector('.sia-salvar .pri')?.disabled"), "o botão não aguardou o PATCH");
    ok(!(await c.texto()).includes("Sua IA foi salva"), "confirmou antes do 200");
    igual(await c.ev("window.patchIa"), { data: { ia: esperado } }, "o PATCH contém mais que a escolha de IA");
    await c.ev("window.liberarIa()");
    ok(await c.esperar("document.querySelector('.toast.show')?.textContent === 'Sua IA foi salva'"), "faltou confirmação do servidor");
    ok(await c.ev("!JSON.parse(localStorage.getItem('ciclo:pp-rascunho') ?? 'null')?.data?.ia"), "sobrou uma escolha antiga dos Primeiros passos");
    await c.ev("window.restaurarFetch(); window.liberarEstado()");
    ok(await c.esperar("!document.querySelector('.sia-salvar')"), "barra não sumiu depois do 200");
    await c.esperar("!document.querySelector('.toast.show')");
    await marcado();
  }, c);
  await passo("recarrega com Claude assinatura + Gemini grátis e descarta rascunho da recarga", async () => {
    await c.recarregar(); await abrir(); await marcado();
    await selecionar("Gemini");
    ok(await barra(), "não percebeu a alteração");
    await c.recarregar(); await abrir(); await marcado();
  }, c);
  await passo("erro HTTP e offline mantêm o rascunho, sem confirmação nem fila", async () => {
    await selecionar("Gemini");
    for (const falha of ["new Response(null, { status: 500 })", "Promise.reject(new TypeError('Sem conexão (teste)'))"]) {
      await c.ev(`(() => {
        const original = window.fetch;
        window.fetch = (url, init) => url === '/api/profile' && init?.method === 'PATCH' ? Promise.resolve(${falha}) : original(url, init);
        window.restaurarFetch = () => { window.fetch = original; };
      })()`);
      await confirmar();
      ok(await c.esperar("document.querySelector('.sia-salvar [role=alert]')?.textContent === 'Não salvou. Tente de novo.'"), "não mostrou falha");
      ok(!(await c.texto()).includes("Sua IA foi salva"), "confirmou sem salvar");
      igual(await c.ev("JSON.parse(localStorage.getItem('ciclo:v1:queue') ?? '[]')"), [], "enfileirou a escolha sem avisar");
      await c.ev("window.restaurarFetch()");
    }
    igual(await salvo(), esperado, "a falha mudou o perfil remoto");
  }, c);
  await passo("sair da Sua IA abre a folha; fechar mantém a edição e descartar libera a navegação", async () => {
    const tecla = async (key, windowsVirtualKeyCode, modifiers = 0) => {
      for (const type of ["keyDown", "keyUp"]) await c.send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode, modifiers });
    };
    const foco = () => c.ev("document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent.trim()");
    await fecharFolha(); // a folha das escolhas, se ainda aberta, guardaria o foco de origem dela
    await c.ev("document.querySelector('.top .voltar').focus(); location.hash = '#perfil/rotina'");
    ok(await c.esperar("document.querySelector('.sheet.open #sheetTitle')?.textContent === 'Salvar as mudanças da Sua IA?'"), "não pediu para salvar");
    igual(await foco(), "Fechar", "foco inicial da folha");
    await tecla("Tab", 9, 8);
    igual(await foco(), "Descartar", "Shift+Tab volta à última ação da folha");
    await tecla("Tab", 9);
    igual(await foco(), "Fechar", "Tab da última ação volta à primeira");
    await tecla("Tab", 9);
    igual(await foco(), "Salvar", "Tab percorre as ações da folha");
    await tecla("Escape", 27);
    ok(await c.esperar("location.hash === '#perfil/ia' && !!document.querySelector('.sia-salvar')"), "fechar perdeu o rascunho");
    igual(await foco(), "Voltar para Perfil", "Escape restaura o foco de origem");
    await c.ev("location.hash = '#perfil/rotina'");
    ok(await c.esperar("!!document.querySelector('.sheet.open')"), "não abriu a folha de novo");
    await c.clicar("Descartar", ".sheet");
    ok(await c.esperar("document.querySelector('.perfil-detalhe h1')?.textContent === 'Sua semana'"), "não navegou após descartar");
  }, c);
  await passo("editar a duração em outra tela, recarregar e rever a Sua IA preserva a configuração", async () => {
    await c.clicar("Aumentar duração do treino", ".perfil-detalhe .campo-n"); // #558 Sua semana: de 15 em 15 (60 → 75 min)
    ok(await c.esperar(`${perfilServidor}.then((p) => p.minutes === 75)`), "o PUT da duração não terminou");
    await abrir(); await c.recarregar(); await abrir(); await marcado();
    igual(await salvo(), esperado, "o PUT de outra tela sobrescreveu a escolha de IA");
  }, c);
  await passo("Salvar ao trocar de aba espera o PUT em voo e só navega após gravar a Sua IA", async () => {
    await c.ev("location.hash = '#perfil/rotina'");
    ok(await c.esperar("document.querySelector('.perfil-detalhe h1')?.textContent === 'Sua semana'"), "Rotina não abriu");
    await c.ev(`(() => {
      const original = window.fetch;
      window.fetch = async (url, init) => {
        if (url === '/api/profile' && init?.method === 'PUT') await new Promise((resolve) => { window.liberarPut = resolve; });
        if (url === '/api/profile' && init?.method === 'PATCH') window.patchIniciou = true;
        return original(url, init);
      };
      window.restaurarFetch = () => { window.fetch = original; };
    })()`);
    await c.clicar("Aumentar duração do treino", ".perfil-detalhe .campo-n"); // #558 75 → 90 min
    ok(await c.esperar("!!window.liberarPut"), "o PUT não iniciou");
    await abrir(); await selecionar("Gemini");
    await c.clicar("Hoje", ".bottom");
    ok(await c.esperar("!!document.querySelector('.sheet.open')"), "não perguntou ao trocar de aba");
    await c.clicar("Salvar", ".sheet");
    ok(await c.ev("!!document.querySelector('.sia-salvar .pri:disabled') && !window.patchIniciou"), "não esperou o PUT em voo");
    await c.ev("window.restaurarFetch(); window.liberarPut()");
    ok(await c.esperar("document.querySelector('.view')?.getAttribute('aria-label') === 'hoje'"), "não navegou após salvar");
    const perfil = await c.ev(perfilServidor);
    igual(perfil.minutes, 90, "perdeu a edição da Rotina");
    igual(perfil.ia, { ...esperado, usa: esperado.usa.slice(0, 1) }, "o PUT interferiu no salvamento da Sua IA");
  }, c);
  await passo("guias ficam fechados em cartões; erro no checklist restaura o progresso salvo", async () => {
    await abrir();
    ok(await c.esperar("!!document.querySelector('.sia-lista')"), "faltou a lista das IAs");
    ok((await c.texto()).includes("Falta configurar · 1 min"), "faltou o estado inicial do conector");
    igual(await c.ev("document.querySelectorAll('.sia .sia-checklist').length"), 0, "o guia ficou aberto na página");
    await selecionar("Gemini");
    ok((await c.texto()).includes("falta a chave"), "faltou o estado da chave do Gemini");
    await abrirGuiaDaLista(c, "Claude");
    ok(await c.esperar("document.querySelectorAll('.sheet.open .sia-passos input').length === 4"), "faltaram os passos na folha");
    await c.ev(`(() => {
      const original = window.fetch;
      window.fetch = (url, init) => url === '/api/profile' && init?.method === 'PATCH'
        ? Promise.resolve(new Response(null, { status: 500 })) : original(url, init);
      window.restaurarFetch = () => { window.fetch = original; };
    })()`);
    await c.ev("document.querySelector('.sheet.open .sia-passos input').click()");
    ok(await c.esperar("document.querySelector('.sia-checklist .sia-erro')?.textContent === 'Não salvou o progresso. Tente de novo.'"), "não mostrou falha do checklist");
    igual(await c.ev("document.querySelector('.sheet.open .sia-passos input').checked"), false, "deixou um passo marcado após o erro");
    await c.ev("window.restaurarFetch()");
  }, c);
  await passo("checklist salva sozinho, preserva a seleção em rascunho e indica que falta a chamada", async () => {
    // #341 só clica com o checklist livre (sem PATCH em voo, que ignoraria o toque); a conferência de versão não recarrega por cima (atualizar/regras)
    ok(await c.esperar("!document.querySelector('.sheet.open .sia-checklist').disabled"), "o checklist continuou ocupado após o erro simulado");
    await c.ev("document.querySelector('.sheet.open .sia-passos input').click()");
    ok(await c.esperar(`${perfilServidor}.then((p) => p.iaGuia?.claude_conector?.passos?.length === 1)`), "não salvou o passo individual");
    ok(await c.esperar("!document.querySelector('.sheet.open .sia-checklist').disabled"), "não confirmou o passo individual na folha");
    const perfil = await c.ev(perfilServidor);
    igual(perfil.iaGuia.claude_conector, { passos: [0] }, "o checklist gravou o progresso errado");
    igual(perfil.ia.usa, esperado.usa.slice(0, 1), "o checklist salvou a seleção ainda em rascunho");
    ok(await barra(), "o checklist descartou o rascunho da seleção");
    await c.clicar("Já fiz tudo", ".sheet");
    ok(await c.esperar(`${perfilServidor}.then((p) => p.iaGuia?.claude_conector?.feitoEm === ${HOJE_JS})`), "não guardou a data da conclusão");
    ok(await c.esperar("!document.querySelector('.sheet.open .sia-checklist').disabled"), "não confirmou a conclusão na folha");
    await c.clicar("Fechar", ".sheet");
    ok((await c.texto()).includes("Você marcou como feito, mas o Ciclo ainda não recebeu chamada"), "faltou o estado de feito sem chamada");
  }, c);
  await passo("outro navegador abre o checklist concluído e o cartão distingue um conector ativo", async () => {
    const outro = await abrirChrome({ usuario: CENARIOS[CENARIO].slug });
    try {
      await abrirNoCenario(outro, "perfil/ia");
      ok(await outro.esperar("!!document.querySelector('.sia-lista')"), "Sua IA não abriu na outra sessão");
      await abrirGuiaDaLista(outro, "Claude");
      ok(await outro.esperar("document.querySelectorAll('.sheet.open .sia-passos input:checked').length === 4"), "os passos não chegaram à outra sessão");
      await outro.clicar("Fechar", ".sheet");
      await outro.ev(`(() => {
        const original = window.fetch;
        window.fetch = (url, init) => url === '/api/account/ia'
          ? Promise.resolve(Response.json({ conector: 'ativo', chaves: [] })) : original(url, init);
        window.dispatchEvent(new Event('focus'));
      })()`);
      ok(await outro.esperar("document.querySelector('.sia-lista .sia-ia-linha .dica')?.textContent === 'Conectado: o Claude já chamou o Ciclo'"), "faltou o estado conectado na linha do Claude");
      await abrirGuiaDaLista(outro, "Claude");
      ok(!(await outro.texto()).includes("Assim que a sua IA chamar o Ciclo"), "a folha mostrou aviso de conector pendente após a chamada");
      igual(outro.consola, [], "console da outra sessão");
    } finally { await outro.fechar(); }
  }, c);
  await passo("o guia de chave do ChatGPT abre na folha, com os passos e o botão Cadastrar a chave", async () => {
    await selecionar("ChatGPT");
    await selecionar("Chave de API", ".sheet .sia-como fieldset:nth-of-type(3)");
    await abrirGuiaDaLista(c, "ChatGPT");
    ok(await c.esperar("document.querySelector('.sheet.open .sia-passos input')"), "o guia de chave do ChatGPT não abriu");
    ok(await c.esperar("[...document.querySelectorAll('.sheet.open button')].some((b) => b.textContent.trim() === 'Cadastrar a chave')"), "faltou o botão Cadastrar a chave no guia");
    await c.clicar("Fechar", ".sheet");
  }, c);
  await passo("#388 o título da Sua IA é um seletor: Chaves de API e Avançado na rota, e a lista e o 'Mande para a sua IA' em Conectar", async () => {
    ok(await c.esperar("!!document.querySelector('.sia-mandar .cx-url') && document.querySelectorAll('.sia-lista .linha').length === 5"), "faltou o cartão Mande ou a lista das 5 IAs");
    ok((await c.texto()).includes("Plano mínimo: Pago (Plus)"), "faltou o plano mínimo do ChatGPT");
    const vistaPeloTitulo = async (rotulo, hash) => {
      await c.ev("document.querySelector('.sia .tit-sel-bt').click()");
      ok(await c.esperar("!!document.querySelector('.menu-item')"), "o menu das vistas não abriu");
      await c.clicar(rotulo, ".menu");
      ok(await c.esperar(`location.hash === ${JSON.stringify(hash)}`), `a rota não foi para ${hash}`);
      ok(await c.esperar(`document.querySelector('.sia .tit-sel-v')?.textContent === ${JSON.stringify(rotulo)}`), `o título não mostra ${rotulo}`);
    };
    await vistaPeloTitulo("Chaves de API", "#perfil/ia/chaves");
    ok(await c.esperar("document.querySelectorAll('.sia-chaves .chv-lista .linha').length >= 4 && !document.querySelector('.sia-lista')"), "a vista Chaves não abriu");
    await c.clicar("Cadastrar uma chave", ".sia-chaves");
    ok(await c.esperar("!!document.querySelector('.sheet.open #chv-prov') && document.querySelector('.sheet.open #chv-chave')?.type === 'password'"), "o cadastro não abriu na folha, com o campo da chave em password");
    await c.clicar("Fechar", ".sheet");
    await vistaPeloTitulo("Avançado", "#perfil/ia/avancado");
    ok(await c.esperar("document.querySelectorAll('.sia-av .linha').length === 4"), "a vista Avançado não abriu");
    await vistaPeloTitulo("Conectar", "#perfil/ia");
    ok(await c.esperar("!!document.querySelector('.sia-lista')"), "a vista Conectar não voltou");
  }, c);
}

// #134 Chat no ?demo com cada estado de IA simulado (2 IAs por estado), em 390 px: composer com +, microfone e enviar
// de 44 px, acima da barra inferior, sem rolagem lateral e visível com o "teclado" aberto (viewport encolhida).
async function chat(c) {
  const abrirChat = async (q) => {
    for (let i = 0; i < 100 && (await fetch(`${BASE}/`).then((r) => r.status, () => 0)) !== 200; i++) await sleep(200);
    await c.abrir(`${BASE}/?demo&${q}#chat`);
    ok(await c.esperar("!!document.querySelector('.cv-composer textarea')", 10000), `o Chat não abriu (${q})`);
  };
  const enviarTexto = async (t) => {
    await escrever(c, ".cv-composer textarea", t);
    await c.ev("document.querySelector('.cv-composer').requestSubmit()"); await sleep(300);
  };
  const medidas = () => c.ev(`(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect();
    const bs = ['[aria-label="Mais: anexar foto ou PDF"]', '[aria-label="Falar a mensagem"]'].map((s) => { const b = r('.cv-composer ' + s); return b ? [Math.round(b.width), Math.round(b.height)] : null; });
    const campo = r('.cv-composer textarea'), chips = [...document.querySelectorAll('.cv-chip')].map((x) => { const b = x.getBoundingClientRect(); return [Math.round(b.height), Math.round(b.left), Math.round(b.right)]; });
    const comp = r('.cv-composer'), barra = r('nav.bottom, .bottom');
    return { bs, chips, campoPx: parseFloat(getComputedStyle(document.querySelector('.cv-composer textarea')).fontSize), compTopo: comp.top, compFim: comp.bottom, altura: innerHeight, barraTopo: barra && getComputedStyle(document.querySelector('.bottom')).display !== 'none' ? barra.top : null,
      lateral: document.documentElement.scrollWidth > innerWidth + 1 }; })()`);
  await passo("390: composer com + e microfone de 44 px, campo de 16 px, no máximo 3 sugestões de 44 px sem rolagem lateral, acima da barra", async () => {
    await abrirChat("ia=chave&chave=gemini");
    const m = await medidas();
    for (const b of m.bs) ok(b && b[0] >= 44 && b[1] >= 44, `toque menor que 44 px: ${JSON.stringify(m.bs)}`);
    ok(m.campoPx >= 16, `campo abaixo de 16 px (zoom no iOS): ${m.campoPx}`);
    ok(m.chips.length >= 1 && m.chips.length <= 3, `sugestões fora de 1 a 3: ${m.chips.length}`);
    for (const [h, l, r] of m.chips) ok(h >= 44 && l >= 0 && r <= 390 + 1, `chip fora da tela ou menor que 44 px: ${JSON.stringify(m.chips)}`);
    ok(m.compFim <= m.altura + 1, `composer passa da tela: ${JSON.stringify(m)}`);
    ok(m.barraTopo == null || m.compFim <= m.barraTopo + 1, `a barra inferior cobre o composer: ${JSON.stringify(m)}`);
    ok(!m.lateral, "rolagem lateral em 390 px");
  }, c);
  await passo("teclado aberto (viewport de 390×420): o composer continua inteiro na tela e o campo com foco", async () => {
    await c.ev("document.querySelector('.cv-composer textarea').focus()");
    await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 420, deviceScaleFactor: 1, mobile: true }); await sleep(300);
    const m = await medidas();
    ok(m.compTopo >= 0 && m.compFim <= m.altura + 1, `o composer saiu da tela com o teclado: ${JSON.stringify(m)}`);
    igual(await c.ev("document.activeElement?.classList.contains('cv-campo')"), true, "o campo perdeu o foco");
    await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await sleep(200);
  }, c);
  for (const [rotina, nome] of [["claude", "Claude"], ["gemini", "Gemini"]]) {
    await passo(`estado nenhum (${nome}): digitando…, mensagem fixa e o rascunho fica no composer`, async () => {
      await abrirChat(`ia=nenhum&rotina=${rotina}`);
      await enviarTexto("o que treino hoje?");
      ok(await c.esperar("(document.querySelector('.ch-pensando')?.innerText ?? '').includes('digitando')", 1500), "sem o 'digitando…'");
      ok(await c.esperar("(document.querySelector('.ch-thread')?.innerText ?? '').includes('ainda não conectou nenhuma IA')", 4000), "sem a mensagem fixa");
      ok((await c.texto()).includes(`Configurar o ${nome}`), "sem o botão para Perfil → Sua IA");
      igual(await c.ev("document.querySelector('.cv-composer textarea').value"), "o que treino hoje?", "rascunho");
    }, c);
  }
  for (const [rotina, nome, link] of [["claude", "Claude", true], ["chatgpt", "ChatGPT", false]]) {
    await passo(`estado só conector (${nome}): vira pedido na faixa e o mini prompt ${link ? "abre com o prompt fixo" : "vem para copiar"}`, async () => {
      await abrirChat(`ia=conector&rotina=${rotina}`);
      await enviarTexto("quero treinar ombro hoje");
      // o demo guarda os pedidos do passo anterior no aparelho: a faixa conta todos
      ok(await c.esperar("/\\d+ pedidos? na rotina/.test(document.querySelector('.ch-faixa')?.innerText ?? '') && (document.querySelector('.ch-thread')?.innerText ?? '').includes('Virou um pedido')", 4000), "sem a faixa de pedidos");
      const externos = await c.ev("[...document.querySelectorAll('.ch-thread a[href^=\"http\"]')].map((a) => a.textContent.trim())");
      if (link) igual(externos, [`Abrir no ${nome}`], "link do mini prompt");
      else { igual(externos, ["Abrir no app"], "IA sem prompt na URL só abre o app limpo (#140), sem o pedido"); ok((await c.texto()).includes("Copiar"), "sem o Copiar"); }
    }, c);
  }
  for (const [ia, nome] of [["gemini", "Gemini"], ["deepseek", "DeepSeek"]]) {
    await passo(`estado só chave (${nome}): a IA no topo e nada vai para a rotina`, async () => {
      await abrirChat(`ia=chave&chave=${ia}`);
      ok((await c.texto()).includes(`${nome} · modelo padrão`), "sem a IA no topo");
      await enviarTexto("como foi minha semana?");
      ok(await c.esperar("(document.querySelector('.ch-thread')?.innerText ?? '').includes('Proposta · Treino de')", 4000), "não foi pela chave (#89: o demo responde com uma proposta)");
      ok(!(await c.texto()).includes("Virou um pedido"), "virou pedido");
    }, c);
  }
  await passo("estado ambos (rotina do Claude + chave do Gemini): o padrão é a chave, o toggle manda para a rotina", async () => {
    await abrirChat("ia=ambos&rotina=claude&chave=gemini");
    await enviarTexto("primeira");
    ok(await c.esperar("(document.querySelector('.ch-thread')?.innerText ?? '').includes('Proposta · Treino de')", 4000), "o padrão não foi a chave (#89: o demo responde com uma proposta)");
    await c.ev("document.querySelector('.cv-rodape .ch-rotina [role=switch]').click()"); // #507 o toggle é o Liga
    await enviarTexto("segunda");
    ok(await c.esperar("(document.querySelector('.ch-thread')?.innerText ?? '').includes('Virou um pedido na rotina do Claude')", 4000), "o toggle não mandou para a rotina");
    ok(/\d+ pedidos? na rotina/.test(await c.ev("document.querySelector('.ch-faixa')?.innerText ?? ''")), "sem a faixa");
  }, c);
  await passo("#406 tocar numa sugestão escreve sem enviar; enviar mostra minha bolha com horário e a do Chat com cartão de ação", async () => {
    await abrirChat("ia=chave&chave=gemini");
    await c.ev("document.querySelector('.cv-chip').click()"); await sleep(200);
    igual(await c.ev("document.querySelector('.cv-composer textarea').value"), "O que treino hoje?", "o chip não preencheu o campo");
    igual(await c.ev("document.querySelectorAll('.cv-eu').length"), 0, "o chip enviou sozinho");
    ok(await c.ev("!!document.querySelector('[aria-label=\"Enviar\"]')"), "com texto o microfone não virou enviar");
    await c.ev("document.querySelector('.cv-composer').requestSubmit()");
    ok(await c.esperar("!!document.querySelector('.ch-prop')", 4000), "sem o cartão de ação");
    ok(await c.ev("/\\d{2}:\\d{2}/.test(document.querySelector('.cv-eu')?.innerText ?? '')"), "minha bolha sem horário");
    ok(await c.ev("(document.querySelector('.cv-eu')?.innerText ?? '').includes('Lida')"), "minha bolha sem 'Lida'");
    ok(await c.ev("!!document.querySelector('.cv-av svg')"), "sem o avatar");
    ok(await c.ev("!document.querySelector('.ch-thread img, .ch-thread script')"), "texto virou HTML");
  }, c);
  await passo("#406 aplicar o cartão vale na hora com Desfazer; desfazer devolve o cartão; um foco por vez ao corrigir", async () => {
    await c.clicar("Corrigir", ".ch-prop");
    ok(await c.esperar("!document.querySelector('.cv-composer')", 2000), "o composer ficou com o cartão em edição");
    await c.clicar("Voltar", ".ch-prop");
    ok(await c.esperar("!!document.querySelector('.cv-composer')", 2000), "o composer não voltou");
    await c.clicar("Aprovar", ".ch-prop");
    ok(await c.esperar("(document.querySelector('.cv-desfazer')?.innerText ?? '').includes('Desfazer')", 4000), "sem o Desfazer no toast do app");
    ok(await c.esperar("!!document.querySelector('.cv-desfazer button')", 4000), "sem o Desfazer");
    await c.clicar("Desfazer", ".cv-desfazer");
    ok(await c.esperar("[...document.querySelectorAll('.ch-prop button')].some((b) => b.innerText.trim() === 'Aprovar')", 2000), "o desfazer não devolveu o cartão");
    await c.clicar("Aprovar", ".ch-prop");
    ok(await c.esperar("!document.querySelector('.cv-desfazer') && (document.querySelector('.ch-prop')?.innerText ?? '').includes('aprovada')", 7000), "o Desfazer não saiu depois de 5 s");
  }, c);
}

// ---------- #254 Diário: checkout com histórico sugere a água; digitar "2,5" e salvar grava 2500 ml ----------
// #536 se o Diário não carregar (esqueleto sem texto), a mensagem do passo 2 mostra a rota e o texto da tela
async function diario(c) {
  let hoje = ""; // a data da tela, guardada uma vez: virar a meia-noite no meio do roteiro não muda o dia verificado
  let base = null; // data base avaliada uma vez: dia(-1), dia(-2) derivam dela (sem virada de meia-noite)
  const dia = async (n) => { base ??= await c.ev(HOJE_JS); const d = new Date(`${base}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
  await passo("histórico de 3 dias com 2 L de água; pula os Primeiros passos", async () => {
    await abrirNoCenario(c, "primeiros-passos/0");
    ok(await c.esperar("!!document.querySelector('#app .tp-pular[aria-label^=Pular]')", 8000), `tela: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 120)}`); // espera o botão renderizar (Chrome frio no CI)
    await c.clicar("Pular por agora"); ok(await c.esperar("location.hash === '#hoje'", 8000), "não foi para o Hoje");
    for (const n of [-1, -2, -3]) igual(await c.ev(`fetch('/api/checkout/' + ${JSON.stringify(await dia(n))}, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trained: false, waterMl: 2000 }) }).then((r) => r.status)`), 200, `PUT do checkout (${n} d)`);
    await c.recarregar(); // o Diário só vê o histórico semeado depois de carregar de novo
    ok(await c.esperar("location.hash === '#hoje' && !!document.querySelector('.view.on > *')", 8000), "o Hoje não voltou depois de recarregar");
  }, c);
  await passo("checkout de hoje mostra a água vazia e o botão 'Usar a média · 2 L' (#527), sem gravar", async () => {
    await c.abrir(`${BASE}/#diario/checkout`);
    ok(await c.esperar("!!document.querySelector('#checkout .campo-n-v')", 10000), `sem o campo de água (${await c.ev("location.hash")} · ${(await c.ev("document.querySelector('#checkout')?.innerText ?? document.querySelector('#app')?.innerText ?? ''")).replace(/\s+/g, " ").slice(0, 300)})`);
    ok(await c.esperar("document.querySelector('#checkout .campo-n-v')?.textContent.trim() === '—'", 5000), `visor: ${await c.ev("document.querySelector('#checkout .campo-n-v')?.textContent")}`);
    ok(await c.esperar("(document.querySelector('#checkout')?.innerText ?? '').includes('Usar a média · 2 L')", 5000), "sem o botão 'Usar a média · 2 L'");
    hoje = await c.ev(HOJE_JS);
    igual(await c.ev(`fetch('/api/diario?from=${hoje}&to=${hoje}').then((r) => r.json()).then((j) => j.checkouts.find((x) => x.date === '${hoje}')?.waterMl ?? null)`), null, "a sugestão não pode gravar água no servidor");
  }, c);
  await passo("digitar 2,5 + Enter e Salvar checkout grava 2500 ml", async () => {
    await c.ev("document.querySelector('#checkout .campo-n-v').click()");
    await digitarLetraALetra(c, "#checkout .campo-n-in", "2,5");
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    ok(await c.esperar("document.querySelector('#checkout .campo-n-v')?.textContent.includes('2,5 L')", 3000), "o visor não mostrou 2,5 L");
    await c.clicar("Salvar checkout");
    ok(await c.esperar(`fetch('/api/diario?from=${hoje}&to=${hoje}').then((r) => r.json()).then((j) => j.checkouts.find((x) => x.date === '${hoje}')?.waterMl === 2500)`, 6000), "o servidor não gravou 2500 ml");
  }, c);
  await passo("cardio abre a folha (sem <select>), Pronto grava tipo e minutos e o calendário traz 7 dias | 30 dias (#527)", async () => {
    await c.abrir(`${BASE}/#diario/checkout`);
    ok(await c.esperar("!!document.querySelector('#checkout .dia-lin-cardio')", 10000), "sem a linha de cardio");
    igual(await c.ev("document.querySelectorAll('#checkout select').length"), 0, "ainda há <select> no checkout");
    await c.ev("document.querySelector('#checkout .dia-lin-cardio').click()");
    ok(await c.esperar("!!document.querySelector('.sheet.open .dia-chips')", 5000), "a folha do cardio não abriu");
    await c.ev("[...document.querySelectorAll('.sheet.open .dia-chip')].find((b) => b.textContent.startsWith('Pular corda')).click()");
    ok(await c.esperar("(document.querySelector('.sheet.open')?.innerText ?? '').includes('20 min')", 3000), "sem os minutos depois de escolher o tipo");
    ok(await c.ev("(() => { const b = [...document.querySelectorAll('.sheet.open button')].find((x) => x.textContent.trim() === 'Pronto'); const r = b?.getBoundingClientRect(); return !!r && r.bottom <= innerHeight && r.height >= 44; })()"), "o Pronto da folha ficou cortado em 390");
    await c.clicar("Pronto");
    ok(await c.esperar("!document.querySelector('.sheet.open') && (document.querySelector('#checkout .dia-lin-cardio')?.innerText ?? '').includes('Pular corda · 20 min')", 5000), "a linha não mostrou o cardio escolhido");
    await c.clicar("Atualizar checkout");
    ok(await c.esperar(`fetch('/api/diario?from=${hoje}&to=${hoje}').then((r) => r.json()).then((j) => { const k = j.checkouts.find((x) => x.date === '${hoje}'); return k?.cardio?.type === 'Rope_Jumping' && k.cardio.minutes === 20; })`, 6000), "o servidor não gravou o cardio (Rope_Jumping, 20 min)");
    await c.ev("document.querySelector('.dia-so-celular').click()");
    ok(await c.esperar("[...document.querySelectorAll('.sheet.open .seg button')].some((b) => b.textContent === '7 dias')", 5000), "a folha do calendário não trouxe o segmento 7 dias | 30 dias");
    await c.ev("[...document.querySelectorAll('.sheet.open .seg button')].find((b) => b.textContent === '7 dias').click()");
    ok(await c.esperar("document.querySelectorAll('.sheet.open .cal-grid .cal-dia').length === 7", 3000), "em 7 dias a grade não tem 7 dias");
    await c.ev("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  }, c);
  await passo("check-in completo salva no servidor, recolhe com a prontidão e o atalho abre a conversa de ontem", async () => {
    await c.abrir(`${BASE}/#diario`);
    ok(await c.esperar("!!document.querySelector('#checkin [aria-label=\"Sono\"]')", 10000), "sem o check-in aberto");
    for (const [grupo, texto] of [["Sono", "8h"], ["Energia", "ok"], ["Dor muscular", "1 · leve"], ["Estresse", "baixo"], ["Comida ontem", "normal"]]) {
      ok(await c.ev(`(() => { const b = [...document.querySelectorAll('#checkin [aria-label="${grupo}"] button')].find((x) => x.textContent.trim() === ${JSON.stringify(texto)}); b?.click(); return !!b; })()`), `sem a opção ${grupo} ${texto}`);
    }
    const ontem = await dia(-1);
    ok(await c.ev(`!!document.querySelector('#checkin a[href="#comida/${ontem}"]')`), "o atalho 'Ver a conversa de ontem' não aponta para a data de ontem");
    await c.clicar("Salvar check-in");
    ok(await c.esperar(`fetch('/api/diario?from=${hoje}&to=${hoje}').then((r) => r.json()).then((j) => { const k = (j.checkins ?? []).find((x) => x.date === '${hoje}'); return !!k && k.sleepH === 8 && k.energy === 2 && k.soreness === 1 && k.stress === 1 && k.food === 0; })`, 8000), "o servidor não gravou o check-in completo");
    ok(await c.esperar("(document.querySelector('#checkin')?.innerText ?? '').includes('Prontidão')", 5000), "o check-in não recolheu com a prontidão");
    await c.clicar("Editar");
    ok(await c.esperar("!!document.querySelector('#checkin a[href^=\"#comida/\"]')", 5000), "sem o atalho ao editar");
    await c.ev(`document.querySelector('#checkin a[href="#comida/${ontem}"]').click()`);
    ok(await c.esperar(`location.hash === '#comida/${ontem}'`, 5000), `o atalho foi para ${await c.ev("location.hash")}`);
  }, c);
  await passo("#739 nota do checkout e folha do cardio sobrevivem a esconder, voltar e recarregar; o botão segue alcançável com a tela baixa", async () => {
    await c.abrir(`${BASE}/#diario/checkout`);
    ok(await c.esperar("!!document.querySelector('#coNote')", 10000), "sem o checkout");
    await escreverEm(c, "#coNote", "dia corrido (fictício)");
    await c.ev("document.querySelector('#checkout .dia-lin-cardio').click()");
    ok(await c.esperar("!!document.querySelector('.sheet.open #coSteps')", 5000), "a folha do cardio não abriu");
    await escreverEm(c, "#coSteps", "4321");
    await esconder(c); await voltarAoApp(c);
    igual([await valorDe(c, "#coNote"), await valorDe(c, "#coSteps")], ["dia corrido (fictício)", "4321"], "depois de esconder e voltar");
    await esconder(c);
    await c.recarregar();
    ok(await c.esperar("document.querySelector('.sheet.open #coSteps')?.value === '4321'", 10000), "a folha do cardio não voltou com os passos");
    igual(await valorDe(c, "#coNote"), "dia corrido (fictício)", "a nota depois de recarregar");
    ok(await c.esperar("document.querySelector('#checkout').innerText.includes('Rascunho recuperado')", 4000), "sem o aviso de rascunho recuperado");
    await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 480, deviceScaleFactor: 1, mobile: true });
    const alcanca = (sel) => c.ev(`(() => { const b = ${sel}; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const a = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.height >= 44 && b.contains(a); })()`);
    ok(await alcanca("[...document.querySelectorAll('.sheet.open button')].find((x) => x.textContent.trim() === 'Pronto')"), "com a tela baixa o Pronto da folha não é alcançável");
    await c.clicar("Fechar", ".sheet.open");
    ok(await c.esperar("!document.querySelector('.sheet.open')", 5000), "a folha não fechou");
    ok(await alcanca("document.querySelector('#checkout .dia-acao')"), "com a tela baixa o botão do checkout não é alcançável");
    await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    ok(!(await c.ev(RASCUNHOS)).includes("4321"), "fechar a folha devia apagar o rascunho dela");
    await c.clicar("Descartar rascunho do checkout", "#checkout");
    ok(await c.esperar(`document.querySelector('#coNote').value === '' && ${RASCUNHOS} === ''`, 4000), `descartar devia limpar: ${await c.ev(RASCUNHOS)}`);
  }, c);
}


// ---------- #419 Evolução: gráficos Sólido arredondado (mola dentro dos tetos, aria-label com frase, tabela, reduzir movimento) ----------
async function evolucao(c) {
  // maior "fim" (atraso + duração) entre as animações de gráfico em curso, em ms (ignora as que acabaram)
  const MEDE = `(() => { let m = 0, n = 0; let quem = ''; for (const a of document.querySelectorAll('.evo-lista')[0].getAnimations({ subtree: true })) { const el = a.effect.target; if (!el?.closest || !el.closest('.gr-fig') || !/(^| )gr-/.test(el.getAttribute('class') ?? '')) continue; const t = a.effect.getComputedTiming(); n++; if (Number(t.endTime) > m) { m = Number(t.endTime); quem = a.animationName + ' ' + el.getAttribute('class') + ' ' + el.getAttribute('style'); } } return { fim: Math.round(m), n, quem }; })()`;
  await passo("Evolução > Treino abre com gráficos e botões repetir e tabela de 44 px", async () => {
    await abrirNoCenario(c, "evolucao/treino");
    ok(await c.esperar("!!document.querySelector('.evo-lista .gr-card .gr-fig')", 12000), "sem gráfico");
    // #649 o cartão pelo nome, não pela ordem: o 1º de Força (#610 tirou o de séries desta aba; em 14 dias "Dias treinados" é só tabela)
    ok(await c.esperar("!!document.querySelector('.evo-lista .gr-card:has(.gr-fig) [aria-label^=\\\"Ver Força: \\\"]')", 8000), "sem o cartão de Força");
    await c.ev("document.querySelector('.evo-lista .gr-card:has(.gr-fig) [aria-label^=\\\"Ver Força: \\\"]').closest('.gr-card').setAttribute('data-e2e', '')");
    const m = await c.ev("(() => { const b = [...document.querySelector('.gr-card[data-e2e]').querySelectorAll('.gr-bts .botao-icone')].map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }); return { b, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; })()");
    ok(m.b.length === 2 && m.b.every(([w, h]) => w >= 44 && h >= 44), `botões menores que 44 px: ${JSON.stringify(m.b)}`);
    ok(m.sw <= m.cw, `rolagem lateral em 390: ${m.sw} > ${m.cw}`);
  }, c);
  await passo("Alto: toda animação do gráfico termina em até 900 ms", async () => {
    await c.ev("document.documentElement.setAttribute('data-graf', 'alto')");
    await c.ev("(() => { const b = document.querySelector('.gr-card[data-e2e]').querySelector('[aria-label^=\"Repetir\"]'); b.click(); })()");
    await sleep(60);
    const r = await c.ev(MEDE);
    ok(r.n > 0, "nenhuma animação de gráfico rodando");
    ok(r.fim <= 900, `a subida termina em ${r.fim} ms (teto 900): ${r.quem}`);
  }, c);
  await passo("Econômico: até 320 ms, sem escalonar", async () => {
    await c.ev("document.documentElement.setAttribute('data-graf', 'eco')");
    await c.ev("document.querySelector('.gr-card[data-e2e]').querySelector('[aria-label^=\"Repetir\"]').click()");
    await sleep(60);
    const r = await c.ev(MEDE);
    ok(r.n > 0 && r.fim <= 320, `no Econômico terminou em ${r.fim} ms (teto 320): ${r.quem}`);
  }, c);
  await passo("reduzir movimento deixa o gráfico parado", async () => {
    await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await c.ev("document.querySelector('.gr-card[data-e2e]').querySelector('[aria-label^=\"Repetir\"]').click()");
    await sleep(60);
    igual(await c.ev("document.querySelectorAll('.evo-lista')[0].getAnimations({ subtree: true }).filter((a) => a.effect.getComputedTiming().endTime > 0 && a.playState === 'running').length"), 0, "animações rodando com reduzir movimento");
    await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  }, c);
  await passo("o gráfico tem aria-label em frase e o botão tabela troca por <table> com os mesmos números", async () => {
    const r = await c.ev("(() => { const f = document.querySelector('.gr-card[data-e2e]'); return { aria: f.querySelector('svg[role=img]')?.getAttribute('aria-label') ?? '', grupo: f.querySelector('.gr-fig')?.getAttribute('aria-label') ?? '' }; })()");
    ok(/^Força: .+: \d{1,2} de \S+ \d+(,\d)? kg/.test(r.aria), `aria-label do gráfico: ${r.aria.slice(0, 100)}`);
    ok(/Toque ou arraste/.test(r.grupo), `aria-label da régua: ${r.grupo.slice(0, 100)}`);
    await c.ev("document.querySelector('.gr-card[data-e2e]').querySelector('[aria-label^=\"Ver\"][aria-pressed]').click()");
    ok(await c.esperar("!!document.querySelector('.gr-card[data-e2e]').querySelector('table.gr-tab tbody tr') && !document.querySelector('.gr-card[data-e2e]').querySelector('.gr-fig')", 3000), "a tabela não substituiu o gráfico");
    const linhas = await c.ev("[...document.querySelector('.gr-card[data-e2e]').querySelectorAll('table.gr-tab tbody tr')].map((tr) => [...tr.children].map((x) => x.textContent.trim().replace(/\\s+/g, ' ')))");
    ok(linhas.length >= 2, `tabela com ${linhas.length} linhas`);
    // "os mesmos números": cada linha (rótulo + valor) é um par do aria-label do gráfico, e o gráfico não tem par que a tabela não tenha
    const pares = linhas.filter(([, val]) => val !== "sem registro").map(([rot, val]) => `${rot} ${val}`); // a linha só diz os dias com valor
    const falta = pares.filter((p) => !r.aria.includes(p));
    ok(falta.length === 0, `a tabela tem linhas que o gráfico não diz: ${JSON.stringify(falta.slice(0, 3))} | gráfico: ${r.aria.slice(0, 160)}`);
    const dig = (t) => (t.match(/\d+(?:,\d+)?/g) ?? []).join("|");
    const apos = r.aria.slice(r.aria.indexOf(": ") + 2).replace(/; meta .*$/, ""); // a meta é uma linha do gráfico, não uma linha da tabela
    ok(dig(apos) === dig(pares.join(", ")), `números do gráfico (${dig(apos)}) diferem dos da tabela (${dig(pares.join(", "))})`);
    // voltar ao gráfico mantém o mesmo texto de leitura
    await c.ev("document.querySelector('.gr-card[data-e2e]').querySelector('[aria-label^=\"Ver\"][aria-pressed]').click()");
    ok(await c.esperar("!!document.querySelector('.gr-card[data-e2e]').querySelector('.gr-fig')", 3000), "o gráfico não voltou");
    igual(await c.ev("document.querySelector('.gr-card[data-e2e]').querySelector('svg[role=img]')?.getAttribute('aria-label') ?? ''"), r.aria, "o gráfico mudou depois de ir e voltar da tabela");
    await c.ev("document.querySelector('.gr-card[data-e2e]').querySelector('[aria-label^=\"Ver\"][aria-pressed]').click()");
  }, c);
  await passo("Mês (por dia, sem gráfico) mantém a tabela por dia", async () => {
    await c.clicar("Período", ".evo-filtros"); // #528 o período é um botão que abre a folha
    await c.clicar("Mês", ".sheet");
    ok(await c.esperar("!!document.querySelector('.evo-lista .gr-card')", 12000), `sem cartões na semana: ${(await c.texto()).replace(/\s+/g, " ").slice(150, 700)}`);
    const t = await c.ev("(() => { const c = document.querySelectorAll('.gr-card')[0]; return { tab: !!c.querySelector('table.gr-tab tbody tr'), tit: c.querySelector('.kicker')?.textContent }; })()");
    ok(t.tab, `Presença/Dias treinados por dia sem tabela (${t.tit})`);
  }, c);
  // #424 cabeçalho, abas e períodos num só padrão; Por músculo: lista → detalhe → "‹ Evolução"; Ver no mapa ↔ Ver em lista; tabela
  await passo("cabeçalho: voltar diz Treino (não Hoje), a pílula marca Treino (não Mais) e abas e períodos são o mesmo chip", async () => {
    await abrirNoCenario(c, "evolucao/treino");
    ok(await c.esperar("!!document.querySelector('.evo-lista .gr-card')", 12000), "Evolução sem cartões");
    const m = await c.ev("(() => ({ voltar: document.querySelector('.voltar span')?.textContent, pil: [...document.querySelectorAll('nav.pilula a')].findIndex((a) => a.getAttribute('aria-current') === 'page'),  pers: document.querySelectorAll('.evo-per-bt').length, chips: document.querySelectorAll('.evo-top .chip').length }))()");
    igual(m.voltar, "Treino", "texto do voltar");
    igual(m.pil, 1, "item marcado da pílula (1 = Treino)");
    const vs = await vistasDe(c, ".evo-vis");
    ok(vs.n === 5 && vs.atual === "Treino" && m.pers === 1 && m.chips === 0, `#557 visões ${vs.n}/${vs.atual} (título seletor), botão de período ${m.pers}, chips ${m.chips}`);
  }, c);
  await passo("#528 a Evolução abre em Por músculo: kicker do período (#610: 3 meses) e lista no alto, visões num Seg e o período numa folha", async () => {
    await abrirNoCenario(c, "evolucao");
    ok(await c.esperar("document.querySelectorAll('.mu-lin').length >= 1", 12000), `sem linhas de músculo: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 400)}`);
    const m = await c.ev("(() => ({ k: document.querySelector('.mu-k')?.textContent ?? '', h1: [...document.querySelectorAll('h1')].map((h) => h.textContent),  y: Math.round(document.querySelector('.mu-lin').getBoundingClientRect().top), chv: document.querySelectorAll('.mu-lin .lin-chv').length, lin: document.querySelectorAll('.mu-lin').length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))()");
    ok(/^3 meses · .+ · séries por /.test(m.k) && m.h1.length === 1 && m.h1[0].replace(/\s+/g, ' ').trim() === 'Evolução Músculos', `cabeçalho: ${JSON.stringify([m.k, m.h1])}`);
    const vs = await vistasDe(c, '.evo-vis');
    ok(vs.n === 5 && vs.atual === 'Músculos' && m.chv === m.lin && m.sw <= m.cw, `#557 visões ${vs.n}/${vs.atual}, chevrons ${m.chv}/${m.lin}, rolagem ${m.sw}>${m.cw}`);
    ok(m.y <= 420, `a lista começa em y=${m.y} (esperado ≤ 420 em 390)`);
    await vista(c, ".evo-vis", "Treino");
    ok(await c.esperar("!!document.querySelector('.evo-per-bt') && location.hash.startsWith('#evolucao/treino')", 8000), "o Seg não levou ao Treino");
    await vista(c, ".evo-vis", "Músculos");
    ok(await c.esperar("document.querySelectorAll('.mu-lin').length >= 1", 8000), "o Seg não voltou aos Músculos");
  }, c);
  await passo("#667 Por músculo: em 3 meses, lista sem meta e mapa pelo recomendado; na Semana, a meta; Ver no mapa ↔ Ver em lista", async () => {
    await abrirNoCenario(c, "evolucao/musculo");
    ok(await c.esperar("document.querySelectorAll('.mu-lin').length >= 1", 12000), `sem linhas de músculo: ${(await c.texto()).replace(/\s+/g, " ").slice(150, 600)}`);
    const l = await c.ev("(() => { const r = document.querySelector('.mu-lin').getBoundingClientRect(); return { h: Math.round(r.height), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, t: document.querySelector('.mu-lin').innerText.replace(/\\s+/g, ' ') }; })()");
    ok(l.h >= 44 && l.sw <= l.cw, `linha ${l.h}px, rolagem lateral ${l.sw} > ${l.cw}`);
    ok(/\d+ séries/.test(l.t) && !/\d+ de \d+|meta/.test(l.t), `3 meses: linha sem total ou com a meta desta semana: ${l.t}`);
    await c.clicar("Ver no mapa");
    ok(await c.esperar("document.querySelectorAll('svg.mu-mapa').length === 2 && !document.querySelector('.mu-lin')", 4000), "o mapa não trocou a lista por Frente e Costas lado a lado");
    ok((await c.ev("document.querySelectorAll('.mu-leg li').length")) === 4, "a legenda do mapa não tem 4 degraus");
    ok(await c.ev("(() => { const [a, b] = [...document.querySelectorAll('svg.mu-mapa')].map((s) => s.getBoundingClientRect()); return Math.abs(a.top - b.top) < 4 && b.left > a.right - 2 && !document.querySelector('.mu-mapa-c .linha'); })()"), "Frente e Costas não estão lado a lado, ou a lista dos músculos se repete no mapa");
    const mapa = "document.querySelector('.mu-mapa-c').innerText + [...document.querySelectorAll('svg.mu-mapa')].map((s) => s.getAttribute('aria-label')).join(' ')";
    const rec = await c.ev(mapa);
    ok(/contra o recomendado para você hoje/.test(rec) && !/meta(?!de)/.test(rec), `3 meses: o mapa não diz que a referência é o recomendado: ${rec.slice(0, 260)}`);
    ok(await c.ev("document.querySelectorAll('svg.mu-mapa .cp-d1, svg.mu-mapa .cp-d2, svg.mu-mapa .cp-d3').length > 0"), "3 meses: nenhum músculo pintado no mapa");
    // #528 abrir um músculo estando no mapa e voltar leva de volta ao mapa
    await c.ev("location.hash = '#evolucao/musculo/ombro'");
    ok(await c.esperar("location.hash === '#evolucao/musculo/ombro' && document.querySelectorAll('.mu-detalhe .gr-card').length >= 1", 8000), "o detalhe não abriu a partir do mapa");
    await c.ev("document.querySelector('.voltar').click()");
    ok(await c.esperar("document.querySelectorAll('svg.mu-mapa').length === 2 && !document.querySelector('.mu-lin')", 5000), "voltar do detalhe não devolveu ao mapa");
    // na Semana (o mapa escolhido continua) a referência é a meta, e a lista diz "N de N séries"
    await c.ev("location.hash = '#evolucao/musculo?p=semana'");
    ok(await c.esperar("/^Semana/.test(document.querySelector('.mu-k')?.textContent ?? '') && document.querySelectorAll('svg.mu-mapa').length === 2", 8000), "a Semana não abriu no mapa");
    const sem = await c.ev(mapa);
    ok(/meta batida/.test(sem) && !/recomendado/.test(sem), `Semana: o mapa não usa a meta: ${sem.slice(0, 260)}`);
    await c.clicar("Ver em lista");
    ok(await c.esperar("!!document.querySelector('.mu-lin')", 4000), "a lista não voltou");
    ok(await c.ev("[...document.querySelectorAll('.mu-lin')].some((x) => /\\d+ de \\d+ séries/.test(x.innerText))"), "Semana: nenhuma linha com total e meta");
  }, c);
  await passo("Por músculo: detalhe com cartões e tabela, e voltar para Evolução", async () => {
    await abrirNoCenario(c, "evolucao/musculo");
    ok(await c.esperar("document.querySelectorAll('.mu-lin').length >= 1", 12000), "sem linhas de músculo");
    // cada músculo da lista abre o detalhe; ao menos um traz TODOS os cartões (#610): "Séries", "Força: …" (e1RM) e "Último treino: …" série a série
    const hrefs = await c.ev("[...document.querySelectorAll('.mu-lin a.linha')].map((a) => a.getAttribute('href'))");
    ok(hrefs.length >= 1, "sem links de detalhe");
    let completo = null;
    for (const h of hrefs) {
      await c.ev(`location.hash = ${JSON.stringify(h)}`);
      // #649 o cabeçalho já é do músculo pedido e os cartões estão de pé (antes era um tempo fixo)
      ok(await c.esperar(`location.hash === ${JSON.stringify(h)} && !!document.querySelector('.mu-detalhe .mu-h') && document.querySelectorAll('.mu-detalhe .gr-card').length >= 1`, 8000), `o detalhe não abriu: ${await c.hash()}`);
      const d = await c.ev(`(() => { const raiz = document.querySelector('.mu-detalhe'), r = raiz.getBoundingClientRect(), cards = [...raiz.querySelectorAll('.gr-card')];
        const tit = (c) => (c.querySelector('.kicker')?.textContent ?? '').trim(), txt = (c) => c.innerText.replace(/\\s+/g, ' ');
        const ser = cards.find((c) => tit(c) === 'Séries'), e1 = cards.find((c) => tit(c).startsWith('Força: ')), ult = cards.find((c) => c.classList.contains('mu-exc') && tit(c).startsWith('Último treino: '));
        // #528 o último treino em barras pareadas, nunca tabela
        return { visivel: r.width > 100 && r.height > 100 && getComputedStyle(raiz).display !== 'none', serie: !!ser?.querySelector('svg[role=img]') && /\\d+ séries?/.test(txt(ser)), e1: !!e1?.querySelector('svg[role=img]') && /\\d+(,\\d)? kg/.test(txt(e1)) && /e1RM/.test(txt(e1)),
          carga: !!ult && /\\d+(,\\d)? kg × \\d+/.test(txt(ult)) && /melhor série do último treino/.test(txt(ult)), ultimo: !!ult && ult.querySelectorAll('.gr-pa li').length >= 1 && ult.querySelectorAll('.gr-pa .gr-pa-s').length >= 1 && !ult.querySelector('.gr-pa table') && !!ult.querySelector('.sem-foto'),
          voltar: document.querySelector('.voltar span')?.textContent }; })()`);
      ok(d.visivel, `o detalhe de ${h} não está visível`);
      igual(d.voltar, "Evolução", "texto do voltar no detalhe");
      if (d.serie && d.e1 && d.carga && d.ultimo) { completo = { h, d }; break; }
    }
    ok(completo, "nenhum músculo mostrou o detalhe completo (séries, e1RM com número, melhor série do último treino e o treino série a série)");
    await c.ev("document.querySelector('.mu-detalhe .gr-card [aria-label^=\"Ver\"][aria-pressed]').click()");
    ok(await c.esperar("!!document.querySelector('.mu-detalhe .gr-card table.gr-tab tbody tr')", 3000), "o botão tabela não mostrou a tabela do cartão de séries");
    // #528 pareamento: cada série tem a barra do último e a do anterior (na mesma escala), e a tendência do volume no título
    ok(await c.ev("(() => { const l = [...document.querySelectorAll('.mu-detalhe .mu-exc .gr-pa li')]; return l.length >= 1 && l.every((x) => x.querySelector('.gr-pa-s.ult')) && l.some((x) => x.querySelector('.gr-pa-s.ant')) && /barra = carga × reps/.test(document.querySelector('.mu-exc .gr-pa').innerText); })()"), "as barras pareadas (último e anterior por série) não apareceram");
    // a troca para tabela no cartão de força: a tabela traz o e1RM, e as barras do último treino continuam
    const forca = "[...document.querySelectorAll('.mu-detalhe [aria-label^=\"Ver Força: \"]')][0]";
    await c.ev(forca + ".click()");
    ok(await c.esperar("!!" + forca + "?.closest('.gr-card').querySelector('table.gr-tab tbody tr') && !!document.querySelector('.mu-detalhe .mu-exc .gr-pa .gr-pa-s')", 3000), "o botão tabela do cartão de força não trocou o gráfico pela tabela (ou as barras sumiram)");
    await c.ev("document.querySelector('.voltar').click()");
    ok(await c.esperar("location.hash === '#evolucao/musculo' && !!document.querySelector('.mu-lin')", 5000), `o voltar não levou à lista: ${await c.hash()}`);
  }, c);
}

// #420 Modo treino B: o cartão abre do da lista, "Feito" registra o fantasma do último treino sem digitar, mexer deixa o valor sólido,
// corrigir e desfazer uma série feita, trocar de exercício e sair salvando.
// #430 Abas do Treino sem desenho próprio: gerar (etapas reais, cancelar na leitura sem gravar, POST atrasado com as etapas na tela),
// busca da biblioteca (≤ 6 e "Ver todos", sem rolagem lateral) e cardio (apagar com o POST ainda pendente e Desfazer, sem duplicar).
async function treinoAbas(c) {
  const naFolha = (cond) => `(() => { const f = document.querySelector('.sheet.open'); return !!f && (${cond}); })()`;
  await passo("Gerar outro treino sai do ⋯ da lista do dia (não há botão solto na Hoje)", async () => {
    await abrirNoCenario(c, "treino");
    ok(await c.esperar("!!document.querySelector('[aria-label=\"Mais opções do treino\"]')", 10000), "sem o ⋯ do treino");
    ok(!(await c.ev("[...document.querySelectorAll('#app button')].some((b) => b.textContent.trim() === 'Gerar outro treino')")), "o botão solto 'Gerar outro treino' voltou para a Hoje");
    await c.clicar("Mais opções do treino");
    ok(await c.esperar(naFolha("f.innerText.includes('Gerar outro treino')"), 6000), "o ⋯ não oferece Gerar outro treino");
    await c.clicar("Gerar outro treino", ".sheet");
    ok(await c.esperar(naFolha("!!f.querySelector('.ger-folha') && f.innerText.includes('Quais aparelhos estão livres')"), 6000), "a folha de perguntas não abriu");
  }, c);
  await passo("Gerar → etapas reais (sem barra) → Cancelar na leitura: a resposta do GET é descartada e nada é gravado", async () => {
    await c.ev(`(() => {
      const original = window.fetch; window.postsDia = 0; window.getsSemana = 0;
      window.fetch = async (url, init) => {
        const u = String(url);
        if (u.startsWith('/api/week?') && window.segurarSemana) { window.getsSemana++; const r = await original(url, init); await new Promise((ok) => { window.liberarSemana = ok; }); return r; }
        if (u.startsWith('/api/week/day/') && init?.method === 'POST') { window.postsDia++; if (window.segurarPost) await new Promise((ok) => { window.liberarPost = ok; }); }
        return original(url, init);
      };
      window.restaurarFetch = () => { window.fetch = original; };
      window.segurarSemana = true;
    })()`);
    const cacheSemana = "Object.keys(localStorage).filter((k) => k.includes(':semana:')).map((k) => localStorage.getItem(k)).join('|')";
    const versao = await c.ev(cacheSemana);
    await c.clicar("Gerar outro treino", ".sheet .ger-folha");
    ok(await c.esperar(naFolha("f.querySelectorAll('.ger-et').length >= 3 && f.innerText.includes('Lendo sua semana')"), 4000), "as etapas não apareceram");
    ok(!(await c.ev("!!document.querySelector('.sheet [role=progressbar], .sheet progress')")), "o Gerando tem barra de progresso");
    await c.clicar("Cancelar", ".sheet");
    ok(await c.esperar(naFolha("f.innerText.includes('Quais aparelhos estão livres')"), 3000), "Cancelar não voltou às perguntas");
    await c.ev("window.liberarSemana?.()"); await sleep(600);
    igual(await c.ev("window.postsDia"), 0, "cancelar ainda mandou o POST de gerar");
    ok(await c.ev(naFolha("f.innerText.includes('Quais aparelhos estão livres')")), "a resposta descartada mudou a folha");
    ok((await c.ev(cacheSemana)) === versao, "a leitura cancelada gravou a semana no aparelho");
  }, c);
  await passo("POST atrasado: as etapas seguem na tela com o Cancelar travado e a nota; ao voltar, a folha fecha e avisa", async () => {
    await c.ev("window.segurarSemana = false; window.segurarPost = true");
    await c.clicar("Gerar outro treino", ".sheet .ger-folha");
    ok(await c.esperar(naFolha("!!window.liberarPost && f.querySelectorAll('.ger-et.agora').length >= 2 && f.innerText.includes('não dá mais para cancelar')"), 8000), "sem as etapas do servidor ou sem a nota");
    ok(await c.ev(naFolha("[...f.querySelectorAll('button')].some((b) => b.textContent.includes('Cancelar') && b.getAttribute('aria-disabled') === 'true')")), "o Cancelar não ficou travado com o pedido no servidor");
    await c.ev("window.liberarPost()");
    ok(await c.esperar("!document.querySelector('.sheet.open') && document.body.innerText.includes('Treino gerado de novo')", 10000), "a folha não fechou com o aviso");
    igual(await c.ev("window.postsDia"), 1, "POSTs de gerar");
    await c.ev("window.restaurarFetch()");
  }, c);
  await passo("busca da biblioteca: no máximo 6 com 'Ver todos', filtros sem rolagem lateral em 390 e limpar", async () => {
    await c.abrir(`${BASE}/#treino/exercicios?q=rosca`);
    ok(await c.esperar("document.querySelectorAll('.bib-lista .linha').length > 0", 10000), "a busca não listou");
    igual(await c.ev("document.querySelectorAll('.bib-lista .linha').length"), 6, "resultados visíveis");
    ok(await c.ev("document.scrollingElement.scrollWidth <= innerWidth"), "rolagem lateral na biblioteca");
    await c.clicar("Ver todos");
    ok(await c.esperar("document.querySelectorAll('.bib-lista .linha').length > 6", 3000), "'Ver todos' não abriu o resto");
    await c.clicar("Limpar busca e filtros");
    ok(await c.esperar("location.hash === '#treino/exercicios' && document.querySelector('input[type=search]').value === ''", 3000), `limpar não zerou: ${await c.hash()}`);
  }, c);
  await passo("cardio: apagar com o POST pendente espera o POST e não duplica; Desfazer reposta uma vez só", async () => {
    await c.abrir(`${BASE}/#treino/cardio`);
    ok(await c.esperar("document.body.innerText.includes('Registrar sessão')", 10000), "o Cardio não abriu");
    const hoje = () => c.ev(`fetch('/api/cardio?limit=200').then((r) => r.json()).then((j) => j.cardio.filter((x) => x.date === ${HOJE_JS}).length)`);
    const antes = await hoje();
    await c.ev(`(() => { const original = window.fetch; window.fetch = async (url, init) => {
      if (url === '/api/cardio' && init?.method === 'POST' && !window.liberarCardio) await new Promise((ok) => { window.liberarCardio = ok; });
      return original(url, init); }; window.restaurarFetch = () => { window.fetch = original; }; })()`);
    await c.clicar("Registrar");
    ok(await c.esperar("!!window.liberarCardio", 3000), "o POST do cardio não saiu");
    await c.ev("document.querySelector('.cd-reg button[aria-label^=\"Apagar\"]').click()");
    await sleep(300);
    await c.ev("window.liberarCardio()");
    await sleep(1200);
    igual(await hoje(), antes, "o apagar com o POST pendente deixou a sessão no servidor");
    ok(await c.esperar("!!document.querySelector('.toast-acao')", 3000), "sem o Desfazer");
    await c.ev("document.querySelector('.toast-acao').click()");
    const fim = Date.now() + 6000; let n; while (Date.now() < fim) { n = await hoje(); if (n === antes + 1) break; await sleep(200); }
    igual(n, antes + 1, "o Desfazer não repostou uma vez só");
    await sleep(800); igual(await hoje(), antes + 1, "o Desfazer duplicou");
    await c.ev("window.restaurarFetch()");
  }, c);
}

async function treinoCartao(c) {
  const SUPINO = "Barbell_Bench_Press_-_Medium_Grip", REMADA = "Bent_Over_Barbell_Row";
  const item = (exerciseId, nm, muscle) => ({ exerciseId, nm, muscle, kind: "livre", sets: 4, reps: [6, 10], rest: 8, alts: [] });
  const plano = { name: "Cartão e2e", mode: "normal", groups: [], prehab: [], why: [], dropped: [], missing: [], cap: 8, setsTotal: 8, estMinutes: 30, weekClosePct: 0, suggestCompensatory: false, perMuscle: { peito: 1, costas: 1 }, items: [item(SUPINO, "Supino reto com barra", "peito"), item(REMADA, "Remada curvada com barra", "costas")] };
  const seriesNoServidor = (id) => c.ev(`fetch('/api/sessions/${id}').then((r) => r.json()).then((j) => (j.sets ?? j.session?.sets ?? []).filter((x) => x.exerciseId === '${SUPINO}').map((x) => x.setNo + ':' + x.kg + 'x' + x.reps))`);
  const ate = async (cond, msg, id, ms = 8000) => { const fim = Date.now() + ms; let v; while (Date.now() < fim) { v = await seriesNoServidor(id); if (cond(v)) return v; await sleep(150); } throw new Error(`${msg}: o servidor tem ${JSON.stringify(v)}`); };
  let sid;
  await passo("semeia o último treino (60×8, 60×8, 62,5×6, 60×7) e a sessão de hoje; abre o cartão do Supino", async () => {
    await abrirNoCenario(c, "treino"); // a semente roda na página do app (no about:blank não há fetch relativo nem crypto.randomUUID)
    sid = await c.ev(`(async () => {
      const j = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => { if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); });
      const ant = crypto.randomUUID(); await j('/api/sessions', { id: ant, date: '2026-01-05', startedAt: Date.now() - 7 * 86400000, plan: ${JSON.stringify(plano)} });
      for (const [i, [kg, reps]] of [[60, 8], [60, 8], [62.5, 6], [60, 7]].entries()) await j('/api/sessions/' + ant + '/sets', { exerciseId: '${SUPINO}', muscle: 'peito', setNo: i + 1, kg, reps, rir: null });
      await j('/api/sessions/' + ant + '/finish', { feedback: { feel: 'bom' } });
      const id = crypto.randomUUID(); await j('/api/sessions', { id, date: ${HOJE_JS}, startedAt: Date.now(), plan: ${JSON.stringify(plano)} }); return id; })()`);
    await c.abrir("about:blank"); await abrirNoCenario(c, "treino"); // o app relê a semana do servidor, já com a sessão aberta
    ok(await c.esperar("[...document.querySelectorAll('button,a')].some((b) => /Começar|Continuar|Retomar/.test(b.textContent))", 12000), "sem botão para abrir o treino");
    await c.ev("[...document.querySelectorAll('button,a')].find((b) => /Começar|Continuar|Retomar/.test(b.textContent))?.click()");
    ok(await c.esperar("document.querySelectorAll('.b-card').length === 2 || !!document.querySelector('.b-aberto')", 12000), "a lista de cartões não apareceu: " + await c.ev("location.hash + ' · ' + document.querySelectorAll('.b-card').length + ' · ' + (document.querySelector('.b-sess')?.innerText ?? '')"));
    if (!(await c.ev("!!document.querySelector('.b-aberto')"))) await c.ev("document.querySelector('.b-card')?.click()");
    ok(await c.esperar("!!document.querySelector('.b-aberto .passos')", 8000), "o cartão do exercício não abriu");
  }, c);
  await passo("o fantasma vem do último treino e 'Feito' registra sem digitar", async () => {
    ok(await c.esperar("(document.querySelector('.ult3-s')?.innerText ?? '').replace(/\\s+/g, ' ').includes('62,5×6')", 8000), "sem o último treino série a série");
    ok(await c.esperar("document.querySelectorAll('.passo.fantasma').length === 2", 5000), "os campos não vieram em fantasma");
    igual(await c.ev("document.querySelector('.passo .pv b')?.innerText.replace(/\\s+/g, ' ').trim()"), "60 kg", "carga fantasma da série 1");
    await c.ev("window.__vib = 0; navigator.vibrate = () => { window.__vib++; return true; }"); // antes do 1º Feito
    await c.clicar("Feito", ".b-acoes");
    await ate((v) => v.includes("1:60x8"), "o Feito não registrou o fantasma 60×8", sid);
    ok(await c.esperar("document.querySelectorAll('.s-chip.feita').length === 1", 4000), "o chip 1 não ficou feito");
  }, c);
  await passo("#421 descanso: Feito → anel no palco → +15 → pausa/continua → Começar série 2 leva o foco ao Feito; nada vibra", async () => {
    ok(await c.esperar("!!document.querySelector('.ex-palco .desc .ad-v')", 4000), "o anel não apareceu no palco");
    ok(!(await c.ev("!!document.querySelector('.b-aberto .tl-rest')")), "a faixa antiga do descanso continua na tela do exercício");
    const larg = await c.ev("document.querySelector('.desc').offsetWidth");
    igual(larg, 170, "o anel tem 170 px");
    const seg = () => c.ev("(() => { const [m, s] = document.querySelector('.desc .ad-n b').innerText.split(':').map(Number); return m * 60 + s; })()");
    const antes = await seg();
    await c.clicar("+15", ".b-acoes");
    ok(await c.esperar("(() => { const [m, s] = document.querySelector('.desc .ad-n b').innerText.split(':').map(Number); return m * 60 + s; })() >= " + (antes + 10), 3000), `o +15 não aumentou o tempo (antes ${antes} s)`);
    await c.ev("document.querySelector('.desc').click()");
    ok(await c.esperar("document.querySelector('.desc')?.getAttribute('aria-pressed') === 'true'", 3000), "tocar no anel não pausou");
    await c.ev("document.querySelector('.desc').click()");
    ok(await c.esperar("document.querySelector('.desc')?.getAttribute('aria-pressed') === 'false'", 3000), "tocar de novo não continuou");
    await c.clicar("Começar série 2", ".b-acoes");
    ok(await c.esperar("!document.querySelector('.desc') && document.activeElement?.hasAttribute('data-feito')", 3000), "o foco não foi ao Feito");
  }, c);
  await passo("#640 no fim do descanso: 'Vai!' no anel, depois 'Descanso acabou' e o foco no Feito; navigator.vibrate nunca chamado", async () => {
    await c.clicar("Feito", ".b-acoes");
    ok(await c.esperar("document.querySelector('.desc.vai .ad-n b')?.innerText === 'Vai!'", 14000), "o anel não virou Vai!");
    ok(await c.esperar("document.querySelector('.b-aberto .desc-faixa.fim')?.innerText.trim() === 'Descanso acabou'", 14000), "no fim o exercício aberto não avisou");
    ok(await c.esperar("!document.querySelector('.desc') && document.activeElement?.hasAttribute('data-feito')", 4000), "no fim o foco não foi ao Feito");
    ok(!/\bVai!/.test(await c.texto()), "o 'Vai!' não passou depois do anel");
    igual(await c.ev("window.__vib"), 0, "navigator.vibrate foi chamado");
    await c.ev("document.querySelectorAll('.s-chip')[1].click()");
    await c.clicar("Desfazer", ".b-acoes");
    ok(await c.esperar("document.querySelectorAll('.s-chip.feita').length === 1", 4000), "a série 2 não voltou");
  }, c);
  await passo("#421 −15 até zerar segue o mesmo fim: 'Vai!', 'Descanso acabou' e o foco no Feito", async () => {
    await c.clicar("Feito", ".b-acoes");
    ok(await c.esperar("!!document.querySelector('.ex-palco .desc')", 4000), "o anel não voltou");
    for (let i = 0; i < 2; i++) await c.ev("document.querySelector('.b-acoes.tres .mini')?.click()");
    ok(await c.esperar("!document.querySelector('.desc') && document.activeElement?.hasAttribute('data-feito')", 6000), "zerar com −15 não levou o foco ao Feito");
    await c.ev("document.querySelectorAll('.s-chip')[2].click()");
    await c.ev("document.querySelectorAll('.s-chip')[1].click()");
    await c.clicar("Desfazer", ".b-acoes");
    ok(await c.esperar("document.querySelectorAll('.s-chip.feita').length === 1", 4000), "a série 2 não voltou");
  }, c);
  await passo("mexer deixa o valor sólido; corrigir a série feita grava; Desfazer devolve", async () => {
    await c.ev("document.querySelectorAll('.s-chip')[0].click()");
    ok(await c.esperar("(document.querySelector('.b-tit p')?.innerText ?? '').includes('Editando a série 1')", 4000), "não entrou em edição da série 1");
    await c.ev("document.querySelector('.passo .pb[aria-label^=\"Mais\"]').click()");
    await ate((v) => v.includes("1:62.5x8"), "a correção da carga não gravou 62,5", sid);
    ok(!(await c.ev("document.querySelector('.passo').classList.contains('fantasma')")), "o valor mexido continua em fantasma");
    await c.clicar("Desfazer", ".b-acoes");
    await ate((v) => !v.some((x) => x.startsWith("1:")), "o Desfazer não apagou a série", sid);
    ok(await c.esperar("document.querySelectorAll('.s-chip.feita').length === 0", 4000), "o chip 1 continua feito");
  }, c);
  await passo("#422 cartão termina no Feito; e1RM oculto: 62,5 × 8 mostra o selo, mexer sem cair não repete, 60 tira", async () => {
    ok(!(await c.ev("!!document.querySelector('.b-aberto .refs, .b-aberto .mt-mais')")), "o bloco antigo de referências continua no cartão");
    ok(!(await c.ev("/e1RM/i.test(document.querySelector('.b-aberto')?.innerText.replace(/Novo recorde.*kg/, '') ?? '')")), "há e1RM visível fora do selo");
    const carga = () => c.ev("parseFloat(document.querySelector('.passo .pv b').innerText.replace(',', '.'))");
    for (let i = 0; i < 10 && (await carga()) > 60; i++) { await c.ev("document.querySelector('.passo .pb[aria-label^=\"Menos 2\"]').click()"); await sleep(120); }
    igual(await carga(), 60, "carga de volta a 60");
    ok(await c.esperar("!document.querySelector('.pr-selo')", 3000), "60 kg mostra o selo");
    await c.ev("document.querySelector('.passo .pb[aria-label^=\"Mais 2\"]').click()");
    ok(await c.esperar("(document.querySelector('.ex-palco .pr-selo')?.innerText ?? '').includes('Novo recorde · e1RM 79,2 kg')", 3000), "62,5 × 8 não mostrou o selo no palco");
    ok(await c.esperar("document.querySelector('.pr-selo')?.dataset.animou === '1'", 2000), "o selo não animou ao bater");
    await c.ev("document.querySelector('.passo .pb[aria-label^=\"Mais 1 rep\"]').click()"); await sleep(400);
    igual(await c.ev("document.querySelector('.pr-selo')?.dataset.animou"), "1", "mexer sem cair abaixo repetiu a animação");
    await c.ev("document.querySelector('.passo .pb[aria-label^=\"Menos 1 rep\"]').click()");
    await c.ev("document.querySelector('.passo .pb[aria-label^=\"Menos 2\"]').click()");
    ok(await c.esperar("!document.querySelector('.pr-selo')", 3000), "voltar a 60 não tirou o selo");
  }, c);
  await passo("#657 ponteiro no número: tocar sem arrastar abre o campo; arrastar muda o valor sem abrir; 62,5 exato", async () => {
    const carga = () => c.ev("document.querySelector('.passo .pv b')?.firstChild.textContent.trim()");
    const aberto = () => c.ev("!!document.querySelector('.pv-in')");
    await c.ev("document.querySelector('.passo .pb[aria-label^=\"Mais 2\"]').click()");
    ok(await c.esperar("document.querySelector('.passo .pv b')?.firstChild.textContent.trim() === '62,5'", 3000), `não chegou a 62,5: ${await carga()}`);
    const centro = () => c.ev("(() => { const r = document.querySelector('.passo .pv').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()");
    const rato = (type, x, y, buttons) => c.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1 });
    const q = await centro();
    await rato("mousePressed", q.x, q.y, 1);
    for (const dx of [20, 40, 20, 40]) { await rato("mouseMoved", q.x + dx, q.y, 1); await sleep(80); }
    await rato("mouseReleased", q.x + 40, q.y, 0);
    await sleep(200);
    ok(!(await aberto()), "arrastar abriu o campo");
    igual(await carga(), "67,5", "dois passos para a direita");
    await rato("mousePressed", q.x, q.y, 1);
    for (const dx of [-20, -40]) { await rato("mouseMoved", q.x + dx, q.y, 1); await sleep(80); }
    await rato("mouseReleased", q.x - 40, q.y, 0);
    await sleep(200);
    ok(!(await aberto()), "arrastar para trás abriu o campo");
    igual(await carga(), "62,5", "dois passos de volta, sem arredondar");
    await rato("mousePressed", q.x, q.y, 1); await rato("mouseReleased", q.x, q.y, 0);
    ok(await c.esperar("!!document.querySelector('.pv-in')", 3000), "tocar sem arrastar não abriu o campo");
    igual(await c.ev("document.querySelector('.pv-in').value"), "62,5", "o campo abre com o valor exato");
    await c.ev("document.querySelector('.pv-in').dispatchEvent(new Event('blur'))"); // sem janela em foco o headless não dispara o blur
    ok(await c.esperar("!document.querySelector('.pv-in')", 3000), "o campo não fechou");
    igual(await carga(), "62,5", "abrir e sair não muda o valor");
    await c.ev("document.querySelector('.passo .pb[aria-label^=\"Menos 2\"]').click()"); // volta a 60 para os passos seguintes
    ok(await c.esperar("document.querySelector('.passo .pv b')?.firstChild.textContent.trim() === '60'", 3000), "não voltou a 60");
  }, c);
  await passo("#765 Mudar a ordem pelo teclado: Enter move, o foco segue o exercício (na ponta, a seta oposta) e a folha fica aberta", async () => {
    await c.clicar("Voltar à lista do treino");
    ok(await c.esperar("!document.querySelector('.b-aberto')", 6000), "não voltou à lista");
    await c.clicar("Mudar a ordem");
    ok(await c.esperar("document.querySelectorAll('.sheet.open .ordem li').length === 2", 6000), "a folha Mudar a ordem não abriu");
    await sleep(900);
    const onde = () => c.ev("[document.activeElement?.getAttribute('aria-label') ?? '', document.querySelector('.ordem .ordem-nm')?.textContent ?? '', !!document.querySelector('.sheet.open')]");
    const enter = async () => { for (const type of ["keyDown", "keyUp"]) await c.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" ? { text: "\r" } : {}) }); await sleep(600); };
    await c.ev("document.querySelector('.ordem li button[aria-label^=Descer]').focus()");
    const [ini, primeiro] = await onde(), nome = ini.replace("Descer ", "");
    ok(primeiro.includes(nome), `foco inicial: ${ini} / ${primeiro}`);
    await enter();
    let [foco, topo, aberta] = await onde();
    ok(aberta && foco === `Subir ${nome}` && !topo.includes(nome), `depois de descer até o fim: ${JSON.stringify([foco, topo, aberta])}`);
    await enter();
    [foco, topo, aberta] = await onde();
    ok(aberta && foco === `Descer ${nome}` && topo.includes(nome), `depois de subir até o topo: ${JSON.stringify([foco, topo, aberta])}`);
    await c.clicar("Pronto", ".sheet");
    ok(await c.esperar("!document.querySelector('.sheet.open')", 4000), "a folha não fechou");
    await c.ev("document.querySelector('.b-card[data-i=\"0\"]').click()");
    ok(await c.esperar("!!document.querySelector('.b-aberto .passos')", 6000), "o cartão não reabriu");
  }, c);
  const titulo = "(document.querySelector('.b-tit h2')?.innerText ?? '')";
  const planoNoServidor = () => c.ev(`fetch('/api/sessions/${sid}').then((r) => r.json()).then((j) => j.plan.items.map((x) => x.exerciseId))`);
  await passo("#636 Trocar no exercício aberto: um toque abre as alternativas; a troca entra na sessão e no servidor", async () => {
    await c.clicar("Voltar à lista do treino");
    ok(await c.esperar("document.querySelectorAll('.b-card').length === 2 && !document.querySelector('.b-aberto')", 6000), "não voltou à lista");
    await c.ev("document.querySelector('.b-card[data-i=\"1\"]').click()");
    ok(await c.esperar(`${titulo}.includes('Remada')`, 6000), "a Remada não abriu");
    await c.clicar("Trocar exercício");
    ok(await c.esperar("document.querySelectorAll('.sheet.open .alt').length > 0", 6000), "a folha de troca não trouxe alternativas");
    const escolha = await c.ev("(() => { const a = [...document.querySelectorAll('.sheet .alt')].find((x) => !x.querySelector('button').disabled && x.querySelector('button').getAttribute('aria-disabled') !== 'true'); a.setAttribute('data-e2e', ''); return a.querySelector('h3').innerText; })()");
    await c.ev("document.querySelector('.sheet .alt[data-e2e] button').click()");
    ok(await c.esperar(`${titulo} === ${JSON.stringify(escolha)} && !document.querySelector('.sheet.open')`, 6000), `o cartão não mostrou ${escolha}: ${await c.ev(titulo)}`);
    const fim = Date.now() + 6000; let ids; while (Date.now() < fim) { ids = await planoNoServidor(); if (ids[1] !== REMADA) break; await sleep(200); }
    ok(ids[0] === SUPINO && ids[1] !== REMADA, `a troca não chegou ao servidor: ${ids}`);
  }, c);
  await passo("#636 teclado aberto: campo decimal, −/+ alinhados e Feito à vista no espaço que sobra; o toque registra o digitado", async () => {
    await c.send("Emulation.setFocusEmulationEnabled", { enabled: true }); // sem janela em foco o headless não dispara focusin
    await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 460, deviceScaleFactor: 1, mobile: true });
    await c.ev("(() => { document.querySelector('.passo .pv').click(); })()");
    ok(await c.esperar("document.activeElement?.classList.contains('pv-in') && !!document.querySelector('.mt-modo[data-teclado]')", 4000), "o campo não abriu focado, com a tela no modo teclado");
    igual(await c.ev("document.querySelector('.pv-in').getAttribute('inputmode')"), "decimal", "teclado numérico com decimal");
    const medidas = () => c.ev("(() => { const R = (e) => e.getBoundingClientRect(), meio = (e) => Math.round((R(e).top + R(e).bottom) / 2); const linha = document.querySelector('.passo'), i = linha.querySelector('.pv-in'), [m, p] = linha.querySelectorAll('.pb'), f = document.querySelector('.b-aberto [data-feito]'), card = document.querySelector('.b-aberto'); return { eixo: [meio(m), meio(p)], h: Math.round(R(linha).height), dentro: [m, i, p, f].every((e) => R(e).top >= 0 && R(e).bottom <= innerHeight && R(e).left >= 0 && R(e).right <= innerWidth), sobra: card.scrollHeight - card.clientHeight }; })()");
    const v = await medidas();
    ok(v.dentro && v.sobra <= 1 && v.eixo[0] === v.eixo[1], `registro cortado ou torto com o teclado: ${JSON.stringify(v)}`);
    await c.ev("(() => { const i = document.querySelector('.pv-in'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '41'); i.dispatchEvent(new Event('input', { bubbles: true })); })()");
    // toque de verdade (mousedown → click): o teclado não pode cair antes do toque valer
    const tocar = async (sel) => { const q = await c.ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      for (const type of ["mousePressed", "mouseReleased"]) await c.send("Input.dispatchMouseEvent", { type, ...q, button: "left", clickCount: 1 }); };
    await tocar(".passo .pb[aria-label^=\"Mais\"]");
    ok(await c.esperar("document.querySelector('.pv-in') && document.querySelector('.pv-in') === document.activeElement && parseFloat(document.querySelector('.pv-in').value.replace(',', '.')) > 41", 3000), "o + com o teclado aberto não partiu do digitado, ou fechou o teclado");
    const kg = await c.ev("parseFloat(document.querySelector('.pv-in').value.replace(',', '.'))");
    await tocar(".b-aberto [data-feito]");
    const q = `fetch('/api/sessions/${sid}').then((r) => r.json()).then((j) => j.sets.filter((x) => x.exerciseId !== '${SUPINO}').map((x) => x.kg))`;
    const fim = Date.now() + 8000; let kgs; while (Date.now() < fim) { kgs = await c.ev(q); if (kgs.includes(kg)) break; await sleep(200); }
    ok(kgs.includes(kg), `o Feito não registrou o digitado (${kg}): ${JSON.stringify(kgs)}`);
    ok(await c.esperar("!document.querySelector('.pv-in') && !document.querySelector('.mt-modo[data-teclado]')", 4000), "a tela não voltou ao normal depois do teclado");
    await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  }, c);
  await passo("#429 sem 'Abrir <exercício>' fixo; com série em andamento, só 'Continuar · série N'; a pílula some na sessão", async () => {
    await c.clicar("Voltar à lista do treino");
    ok(await c.esperar("document.querySelectorAll('.b-card').length === 2 && !document.querySelector('.b-aberto')", 6000), "não voltou à lista");
    ok(!(await c.ev("[...document.querySelectorAll('.mt-modo button')].some((b) => /^Abrir /.test(b.textContent.trim()))")), "o botão fixo 'Abrir <exercício>' voltou");
    ok(await c.ev("!document.querySelector('.app>.pilula') || getComputedStyle(document.querySelector('.app>.pilula')).display === 'none'"), "a pílula de navegação aparece durante a sessão");
    await c.ev("document.querySelector('.b-card[data-i=\"0\"]').click()");
    ok(await c.esperar("!!document.querySelector('.b-aberto .passos')", 6000), "o Supino não abriu");
    await c.clicar("Feito", ".b-acoes");
    ok(await c.esperar("document.querySelectorAll('.s-chip.feita').length === 1", 4000), "a série 1 do Supino não ficou feita");
    await c.clicar("Voltar à lista do treino");
    ok(await c.esperar("(document.querySelector('.mt-continuar')?.innerText ?? '').trim() === 'Continuar · série 2'", 6000), "sem o 'Continuar · série 2' curto");
  }, c);
  let tempoAntes = 0;
  const seg = (txt) => { const [m, s] = txt.split(':').map(Number); return m * 60 + s; };
  await passo("#522 minimizar: o treino segue em segundo plano; a mini-barra mostra exercício, tempo e descanso; a Comida funciona", async () => {
    await c.clicar("Minimizar treino: ele segue rodando na barra de baixo");
    ok(await c.esperar("location.hash === '#treino' && !document.querySelector('.mt-modo')", 6000), "minimizar não saiu do modo treino");
    ok(await c.esperar("(document.querySelector('.minibar-in')?.innerText ?? '').includes('Supino reto com barra')", 6000), "a mini-barra não mostra o exercício de agora");
    ok(await c.ev("/descanso \\d+:\\d+|Descanso acabou/.test(document.querySelector('.minibar-in').innerText)"), "a mini-barra não mostra o descanso");
    ok(await c.ev("getComputedStyle(document.querySelector('.app>.pilula')).display !== 'none'"), "a pílula não voltou fora do modo treino");
    tempoAntes = seg(await c.ev("document.querySelector('.minibar-in .tiny').innerText.split(' ')[0]"));
    await c.abrir(`${BASE}/#comida`);
    ok(await c.esperar("!!document.querySelector('.minibar-in') && !!document.querySelector('.cv-composer')", 8000), "na Comida a mini-barra ou a caixa de escrever sumiu");
    const sobre = await c.esperar("(() => { const m = document.querySelector('.minibar-in').getBoundingClientRect(), k = document.querySelector('.cv-composer').getBoundingClientRect(); return m.bottom <= k.top + 1 || m.top >= k.bottom - 1; })()", 4000);
    ok(sobre, "a mini-barra tapa a caixa de escrever da Comida");
    await c.ev("document.querySelector('.cv-composer textarea, .cv-composer input')?.focus()");
    ok(await c.esperar("getComputedStyle(document.querySelector('.app>.minibar')).opacity === '0'", 3000), "a mini-barra não some com o campo em foco: " + await c.ev("(document.activeElement?.outerHTML ?? '').slice(0, 80) + ' · ' + document.documentElement.className + ' · ' + getComputedStyle(document.querySelector('.app>.minibar')).opacity"));
    await c.ev("document.activeElement?.blur()");
  }, c);
  await passo("#522 esperar e voltar pela mini-barra: o tempo avançou e a série continua feita", async () => {
    await sleep(2200);
    ok(await c.esperar("getComputedStyle(document.querySelector('.app>.minibar')).opacity === '1'", 3000), "a mini-barra não voltou depois do campo");
    await c.ev("document.querySelector('.minibar-in').click()");
    ok(await c.esperar("location.hash.startsWith('#treino/ativo') && !!document.querySelector('.mt-modo')", 6000), "o toque na mini-barra não voltou ao treino");
    const t = seg(await c.ev("document.querySelector('.mt-prog .clock').innerText"));
    ok(t >= tempoAntes + 2, `o tempo não avançou (antes ${tempoAntes} s, agora ${t} s)`);
    await c.ev("document.querySelector('.b-card[data-i=\"0\"]').click()");
    ok(await c.esperar("document.querySelectorAll('.b-aberto .s-chip.feita').length === 1", 6000), "a série feita do Supino se perdeu");
    await c.clicar("Voltar à lista do treino");
  }, c);
  await passo("#522 descanso de outro exercício: faixa compacta com o contador, −15/+15 e Pular, na lista e no cartão da Remada", async () => {
    await c.ev("document.querySelector('.b-card[data-i=\"0\"]').click()");
    ok(await c.esperar("!!document.querySelector('.b-aberto .passos') && [...document.querySelectorAll('.b-acoes button')].some((b) => b.textContent.trim() === 'Feito')", 8000), "o Supino não abriu no Feito");
    await c.clicar("Feito", ".b-acoes");
    ok(await c.esperar("!!document.querySelector('.ex-palco .desc')", 4000), "sem o anel depois do Feito");
    for (let i = 0; i < 3; i++) await c.clicar("+15", ".b-acoes");
    await c.clicar("Voltar à lista do treino");
    ok(await c.esperar("!!document.querySelector('.mt .desc-faixa')", 4000), "a lista não mostra o descanso que corre");
    await c.ev("document.querySelector('.b-card[data-i=\"1\"]').click()");
    ok(await c.esperar("(document.querySelector('.b-aberto .desc-faixa')?.innerText ?? '').includes('Supino')", 6000), "o cartão da Remada não mostra o descanso do Supino");
    const t = () => c.ev("seg(document.querySelector('.desc-faixa .df-t b').innerText)".replace("seg(", "((x) => { const [m, s] = x.split(':').map(Number); return m * 60 + s; })("));
    const antes = await t();
    await c.clicar("Mais 15 segundos", ".b-aberto .desc-faixa");
    ok(await c.esperar(`(${"((x) => { const [m, s] = x.split(':').map(Number); return m * 60 + s; })"})(document.querySelector('.desc-faixa .df-t b').innerText) >= ${antes + 10}`, 3000), "o +15 da faixa não aumentou o descanso");
    await c.clicar("Pular", ".b-aberto .desc-faixa");
    ok(await c.esperar("!document.querySelector('.desc-faixa')", 3000), "o Pular não encerrou o descanso");
    await c.clicar("Voltar à lista do treino");
  }, c);
  await passo("#522 arrastar o modo treino para baixo minimiza; recarregar: a mini-barra volta com o tempo de antes", async () => {
    await c.ev(`(() => { const h = document.querySelector('.mt-topo .mt-prog'), r = h.getBoundingClientRect(), x = r.left + 10, y = r.top + 10;
      const ev = (t, yy, alvo) => alvo.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: yy }));
      ev('pointerdown', y, h); for (let d = 20; d <= 160; d += 20) ev('pointermove', y + d, window); ev('pointerup', y + 160, window); })()`);
    ok(await c.esperar("!!document.querySelector('.minibar-in')", 6000), "sem mini-barra depois de minimizar");
    await c.recarregar();
    ok(await c.esperar("!!document.querySelector('.minibar-in')", 12000), "a mini-barra não voltou depois de recarregar");
    const t = seg(await c.ev("document.querySelector('.minibar-in .tiny').innerText.split(' ')[0]"));
    ok(t >= tempoAntes + 2, `depois de recarregar o tempo zerou (${t} s)`);
  }, c);
  await passo("#522 a série escolhida (feita, em correção) e o que está sendo digitado sobrevivem ao recarregar e à volta pela mini-barra", async () => {
    await c.ev("document.querySelector('.minibar-in').click()");
    ok(await c.esperar("!!document.querySelector('.mt-modo')", 6000), "a mini-barra não voltou ao treino");
    await c.ev("document.querySelector('.b-card[data-i=\"0\"]').click()");
    ok(await c.esperar("!!document.querySelector('.b-aberto .s-chip.feita')", 6000), "o Supino não abriu com a série feita");
    await c.ev("document.querySelectorAll('.s-chip')[0].click()");
    ok(await c.esperar("(document.querySelector('.b-tit p')?.innerText ?? '').includes('Editando a série 1')", 4000), "não entrou na correção da série 1");
    // toque sem arrastar no valor das reps abre o campo de digitar (a captura do ponteiro sintético não existe: fica de fora)
    await c.ev("(() => { document.querySelectorAll('.passo .pv')[1].click(); })()");
    ok(await c.esperar("!!document.querySelector('.pv-in')", 3000), "o campo de reps não abriu para digitar");
    await c.ev("(() => { const i = document.querySelector('.pv-in'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '9'); i.dispatchEvent(new Event('input', { bubbles: true })); })()");
    await sleep(700);
    await c.recarregar();
    ok(await c.esperar("(document.querySelector('.b-tit p')?.innerText ?? '').includes('Editando a série 1')", 12000), "recarregar perdeu a série escolhida");
    igual(await c.ev("document.querySelector('.pv-in')?.value"), "9", "recarregar perdeu o que estava sendo digitado");
    await c.ev("document.querySelector('.pv-in').blur()");
    await c.clicar("Minimizar treino: ele segue rodando na barra de baixo");
    ok(await c.esperar("!!document.querySelector('.minibar-in')", 6000), "sem mini-barra depois de minimizar");
    await c.ev("document.querySelector('.minibar-in').click()");
    ok(await c.esperar("(document.querySelector('.b-tit p')?.innerText ?? '').includes('Editando a série 1')", 6000), "a volta pela mini-barra perdeu a série escolhida");
  }, c);
  // #429 remover a série pelo chip pendente, "não fiz" com Desfazer, Terminar segmentado e Corrigir numa folha
  const chips = "document.querySelectorAll('.b-aberto .s-trilha .s-chip:not(.s-mais)').length";
  const skipsNoServidor = () => c.ev(`fetch('/api/sessions/${sid}').then((r) => r.json()).then((j) => (j.skips ?? []).map((x) => x.exerciseId + ':' + x.reason).join(','))`);
  await passo("#429 chip da última série pendente: menu → Remover tira a série; Desfazer devolve", async () => {
    await c.ev("document.querySelector('.b-acoes .botao.pri:last-child')?.click()"); // sai da correção da série 1 ("Ir à série N")
    const n = await c.ev(chips);
    ok(await c.esperar("!!document.querySelector('.b-aberto .s-rem')", 8000), "a última série pendente não ganhou o chip com menu");
    await c.ev("document.querySelector('.b-aberto .s-rem').click()");
    ok(await c.esperar("!!document.querySelector('.menu [role=menuitem]')", 4000), "o chip não abriu o menu");
    ok((await c.ev("[...document.querySelectorAll('.menu [role=menuitem]')].map((b) => b.innerText).join('|')")).includes("Remover série"), "o menu do chip não tem Remover série");
    await c.ev("[...document.querySelectorAll('.menu [role=menuitem]')].find((b) => b.innerText.startsWith('Remover'))?.click()");
    ok(await c.esperar(`${chips} === ${n - 1}`, 4000), "Remover não tirou a série");
    ok(await c.esperar("(document.querySelector('.toast')?.innerText ?? '').includes('removida')", 4000), "sem o aviso com Desfazer");
    await c.ev("document.querySelector('.toast .toast-acao')?.click()");
    ok(await c.esperar(`${chips} === ${n}`, 4000), "o Desfazer não devolveu a série");
  }, c);
  await passo("#429 tocar no palco abre o Como fazer", async () => {
    await c.ev("document.querySelector('.b-aberto .ex-palco-bt')?.click()");
    ok(await c.esperar("(document.querySelector('.sheet')?.innerText ?? '').includes('Passo a passo')", 5000), "o palco não abriu o Como fazer");
    await c.ev("document.querySelector('.sheet [aria-label=\"Fechar\"]')?.click()");
    ok(await c.esperar("!document.querySelector('.sheet.open')", 4000), "a folha Como fazer não fechou");
  }, c);
  await passo("#429 Não fiz: motivo em chips, aviso com Desfazer (também no servidor)", async () => {
    await c.ev("document.querySelector('[aria-label^=\"Mais opções de\"]').click()");
    ok(await c.esperar("!!document.querySelector('.sheet .menu-item, .sheet .linha')", 4000), "o ⋯ do exercício não abriu");
    await c.ev("[...document.querySelectorAll('.sheet .linha')].find((b) => b.innerText.startsWith('Não fiz'))?.click()");
    ok(await c.esperar("!!document.querySelector('.sheet .chips')", 4000), "sem os motivos em chips");
    await c.clicar("Sem tempo", ".sheet");
    ok(await c.esperar("!!document.querySelector('.b-naofiz')", 4000), "o cartão não mostra o não fiz");
    ok((await c.ev("document.querySelector('.toast')?.innerText ?? ''")).includes("Desfazer"), "o aviso não traz o Desfazer");
    ok((await skipsNoServidor()).includes("sem_tempo"), "o servidor não recebeu o não fiz");
    await c.ev("document.querySelector('.toast .toast-acao')?.click()");
    ok(await c.esperar("!document.querySelector('.b-naofiz')", 4000), "o Desfazer não devolveu o exercício");
    igual(await skipsNoServidor(), "", "o Desfazer não limpou o servidor");
  }, c);
  await passo("#636 última série avança sozinha; 'Descanso acabou' fica (aberto e lista) até o toque", async () => {
    ok((await c.ev(titulo)).includes("Supino"), "esperava o Supino aberto: " + await c.ev(titulo));
    for (let i = 0; i < 8 && (await c.ev(titulo)).includes("Supino"); i++) {
      await c.ev("([...document.querySelectorAll('.b-acoes button')].find((b) => /^Começar série/.test(b.textContent.trim())) ?? document.querySelector('.b-aberto [data-feito]'))?.click()");
      await sleep(700);
    }
    ok(await c.esperar(`!!document.querySelector('.b-aberto') && !${titulo}.includes('Supino')`, 4000), "a última série não levou ao próximo exercício");
    ok(await c.ev("!!document.querySelector('.b-aberto .desc-faixa:not(.fim)')"), "o descanso não segue no próximo exercício");
    const fim = "(document.querySelector('.b-aberto .desc-faixa.fim')?.innerText ?? '').replace(/\\s+/g, ' ')";
    ok(await c.esperar(`${fim}.includes('Descanso acabou')`, 14000), "o descanso zerado não ficou avisado no exercício aberto");
    await sleep(2500);
    ok(await c.ev(`${fim}.trim() === 'Descanso acabou'`), "o aviso de descanso acabado sumiu sozinho, ou voltou o 'vai'");
    await c.clicar("Voltar à lista do treino");
    const selo = "(document.querySelector('.b-card.atual .b-vai')?.innerText ?? '').trim()";
    ok(await c.esperar(`!!document.querySelector('.mt .desc-faixa.fim') && ${selo} === 'vai'`, 4000), "a lista não avisa que o descanso acabou: " + await c.ev(selo));
    await c.ev("document.querySelector('.mt .desc-faixa.fim button').click()");
    ok(await c.esperar(`!document.querySelector('.desc-faixa') && ${selo} === 'vai'`, 4000), "o toque não dispensou o aviso");
  }, c);
  await passo("#429 Terminar: tudo segmentado (pump por músculo, esforço, dor); salva e o Corrigir é uma folha com chips e stepper", async () => {
    await c.ev("[...document.querySelectorAll('.mt-topo .botao')].find((b) => b.innerText.trim() === 'Terminar')?.click()");
    ok(await c.esperar("document.querySelectorAll('.sheet .seg.fin-seg').length >= 3", 4000), "o Terminar não usa o segmentado");
    ok(await c.ev("document.querySelectorAll('.sheet .seg.pump button').length >= 5"), "o pump não tem os 5 níveis");
    await c.ev("document.querySelector('.sheet .seg.pump button:nth-child(4)').click()");
    ok(await c.esperar("document.querySelector('.sheet .seg.pump button:nth-child(4)').getAttribute('aria-pressed') === 'true'", 3000), "o nível do pump não marcou");
    await c.ev("[...document.querySelectorAll('.sheet .seg.n3 button')].find((b) => b.innerText === 'pesado').click()");
    await c.clicar("Salvar e encerrar", ".sheet");
    ok(await c.esperar("!document.querySelector('.sheet.open')", 6000), "a folha não fechou ao salvar");
    await abrirNoCenario(c, "treino");
    ok(await c.esperar("!!document.querySelector('[aria-label=\"Mais opções do treino\"]')", 8000), "sem o ⋯ do treino encerrado");
    await c.clicar("Mais opções do treino");
    await c.clicar("Corrigir séries", ".sheet");
    ok(await c.esperar("!!document.querySelector('.sheet .corr-chips .s-chip') && !!document.querySelector('.sheet .corr-passos .campo-n')", 6000), "o Corrigir não tem chips e stepper");
    const antes = await seriesNoServidor(sid);
    igual(await c.ev("document.querySelector('.sheet .corr-passos .campo-n-v').textContent.replace('kg', '').trim()"), antes[0].split(":")[1].split("x")[0].replace(".", ","), "a carga na folha Corrigir tem de ser a exata (sem arredondar)");
    await c.ev("document.querySelector('.sheet .corr-passos .corr-campo:last-of-type button[aria-label^=Aumentar]').click()");
    await ate((v) => v.join() !== antes.join(), "o stepper do Corrigir não gravou a correção", sid);
  }, c);
}

// #425 Comida como conversa do dia: escrever → cartão → Desfazer; porção vaga → prévia → Ajustar → Registrar; editar no cartão; Apagar com 2º toque.
async function comida(c) {
  const escrever = async (texto) => {
    await c.ev(`(() => { const t = document.querySelector('.cv-campo'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(texto)}); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await c.ev("document.querySelector('.cv-composer').requestSubmit()");
  };
  const cartoes = () => c.ev("document.querySelectorAll('.cm-thread .cm-ref').length");
  await passo("pula os Primeiros passos e abre a Comida com o composer", async () => {
    await abrirNoCenario(c, "primeiros-passos/0");
    ok(await c.esperar("!!document.querySelector('#app .tp-pular[aria-label^=Pular]')", 8000), "sem o Pular por agora");
    await c.clicar("Pular por agora"); ok(await c.esperar("location.hash === '#hoje'", 8000), "não foi para o Hoje");
    // a conversa segue o ajuste "Pedir aprovação" da pessoa: aqui "Só nas dúvidas" (o claro entra com Desfazer, o vago vira prévia)
    igual(await c.ev("fetch('/api/home/preferencias', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ comidaAprovacao: 'so_duvidas' }) }).then((r) => r.status)"), 200, "ajuste de aprovação");
    await c.abrir(`${BASE}/#comida`);
    ok(await c.esperar("!!document.querySelector('.cm-conv .cv-campo')", 10000), "sem o composer da conversa");
  }, c);
  await passo("escrever o que está claro vira cartão com anel e rótulo, e o Desfazer tira", async () => {
    await escrever("3 ovos e 2 pães");
    ok(await c.esperar("document.querySelectorAll('.cm-thread .cm-ref').length === 1", 8000), "o cartão não apareceu");
    const t = await c.ev("document.querySelector('.cm-thread .cm-ref').innerText"); // a barra Por refeição também usa .cm-ref
    ok(/das kcal vêm da proteína/.test(t), `sem o rótulo da proporção: ${t.slice(0, 120)}`);
    ok(await c.ev("!!document.querySelector('.cm-ref svg.cm-anel')"), "sem o anel");
    ok(await c.esperar("!!document.querySelector('.cv-desfazer button')", 4000), "sem o Desfazer");
    await c.clicar("Desfazer", ".cv-desfazer");
    ok(await c.esperar("document.querySelectorAll('.cm-thread .cm-ref').length === 0", 6000), "o Desfazer não tirou o cartão");
  }, c);
  await passo("porção vaga vira prévia: Ajustar → Registrar", async () => {
    await escrever("um pouco de arroz com frango");
    ok(await c.esperar("!!document.querySelector('.cm-ref.pendente')", 8000), "sem a prévia");
    igual(await cartoes(), 1);
    await c.clicar("Ajustar", ".cm-ref.pendente");
    ok(await c.esperar("!!document.querySelector('.cm-editando') && !document.querySelector('.cv-composer')", 4000), "um foco por vez: o composer devia sair");
    await c.clicar("Registrar", ".cm-editando");
    ok(await c.esperar("!!document.querySelector('.cm-ref:not(.pendente):not(.cm-editando)') && !document.querySelector('.cm-ref.pendente')", 8000), "a prévia não virou registro");
  }, c);
  await passo("editar a porção dentro do cartão e apagar só no 2º toque", async () => {
    ok(await c.esperar("!!document.querySelector('.cm-ref .cm-ed') && !document.querySelector('.cm-ref .cm-ed:disabled')", 12000), "o registro não saiu do prazo do Desfazer");
    const antes = await c.ev("document.querySelector('.cm-ref .cm-itens li').innerText");
    await c.ev("document.querySelector('.cm-ref .cm-ed').click()");
    ok(await c.esperar("!!document.querySelector('.cm-editando .cm-seg')", 4000), "o editor não abriu");
    await c.ev("[...document.querySelectorAll('.cm-editando .cm-seg button')].find((b) => b.textContent === '2').click()");
    await c.clicar("Salvar", ".cm-editando");
    ok(await c.esperar("!document.querySelector('.cm-editando')", 6000), "o editor não fechou");
    const depois = await c.ev("document.querySelector('.cm-ref .cm-itens li').innerText");
    ok(depois !== antes, `o cartão não refletiu o salvo: antes "${antes}" · depois "${depois}"`);
    await c.ev("document.querySelector('.cm-ref .cm-ed').click()");
    await c.clicar("Apagar", ".cm-editando");
    igual(await cartoes(), 1, "o 1º toque não pode apagar");
    await c.clicar("Confirmar: apagar", ".cm-editando");
    ok(await c.esperar("document.querySelectorAll('.cm-thread .cm-ref').length === 0", 6000), "o 2º toque não apagou");
  }, c);
  await passo("#739 prévia, texto do composer e edição aberta voltam depois de recarregar; descartar e sair limpam", async () => {
    await c.abrir(`${BASE}/#comida`);
    ok(await c.esperar("!!document.querySelector('.cv-campo')", 8000), "sem o composer");
    await escrever("um pouco de arroz com frango");
    ok(await c.esperar("!!document.querySelector('.cm-ref.pendente')", 8000), "sem a prévia");
    await escreverEm(c, ".cv-campo", "meio abacate (fictício)");
    await esconder(c);
    await c.recarregar();
    ok(await c.esperar("document.querySelector('.cv-campo')?.value === 'meio abacate (fictício)' && !!document.querySelector('.cm-ref.pendente')", 10000), `não voltou: ${(await c.texto()).replace(/\s+/g, " ").slice(-200)}`);
    ok(await c.esperar("document.querySelector('.cm-thread').innerText.includes('Rascunho recuperado')", 4000), "sem o aviso");
    await c.clicar("Descartar texto e prévias", ".cm-thread");
    ok(await c.esperar(`!document.querySelector('.cm-ref.pendente') && document.querySelector('.cv-campo').value === '' && ${RASCUNHOS} === ''`, 5000), `descartar devia limpar: ${await c.ev(RASCUNHOS)}`);
    await escrever("3 ovos e 2 pães");
    ok(await c.esperar("!!document.querySelector('.cm-thread .cm-ed:not([disabled])')", 10000), "sem refeição registrada para editar");
    await c.ev("document.querySelector('.cm-thread .cm-ed:not([disabled])').click()");
    ok(await c.esperar("!!document.querySelector('.cm-editando textarea')", 4000), "a edição não abriu");
    await escreverEm(c, ".cm-editando textarea", "arroz, frango e salada (fictício)");
    await esconder(c);
    await c.recarregar();
    ok(await c.esperar("document.querySelector('.cm-editando textarea')?.value === 'arroz, frango e salada (fictício)'", 10000), "a edição aberta não voltou");
    ok(await c.esperar("(() => { const r = document.querySelector('.cm-editando textarea')?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight; })()", 4000), "a edição recuperada ficou fora da tela");
    igual(await c.ev("document.querySelectorAll('.cm-thread .rascunho-aviso').length"), 1, "um aviso de rascunho por vez");
    await c.clicar("Descartar edição", ".cm-editando");
    ok(await c.esperar(`!document.querySelector('.cm-editando') && ${RASCUNHOS} === ''`, 4000), "descartar a edição não limpou");
    // devolve o dia sem refeição para os passos seguintes
    await c.ev("document.querySelector('.cm-thread .cm-ed').click()");
    await c.clicar("Apagar", ".cm-editando");
    await c.clicar("Confirmar: apagar", ".cm-editando");
    ok(await c.esperar("document.querySelectorAll('.cm-thread .cm-ref').length === 0", 6000), "a refeição do passo não saiu");
  }, c);
  // #426 resumo do dia: coluna rola até o cartão, faixa compacta aparece e volta ao resumo, troca de dia (seta e arrastar), abas
  await passo("resumo: a coluna da refeição rola até o cartão e a faixa compacta aparece e volta", async () => {
    await escrever("3 ovos e 2 pães");
    ok(await c.esperar("document.querySelectorAll('.cm-thread .cm-ref').length === 1", 8000), "o cartão não apareceu");
    ok(await c.ev("!!document.querySelector('.cm-resumo .gr-p-anel svg') && document.querySelectorAll('.cm-resumo .cm-col').length === 5"), "o resumo não tem o anel e as 5 colunas");
    await c.ev("document.querySelector('.cm-resumo .gr-p-anel').click()");
    ok(await c.esperar("/da meta/.test(document.querySelector('.cm-resumo .gr-tip, .cm-resumo [role=status]')?.innerText ?? '')", 3000), "tocar o anel devia abrir o balão com o percentual da meta");
    ok(await c.ev("[...document.querySelectorAll('.cm-resumo .cm-col')].every((b) => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44)"), "coluna com alvo menor que 44 px");
    const meal = await c.ev("document.querySelector('.cm-thread .cm-ref').dataset.meal");
    await new Promise((r) => setTimeout(r, 1200)); // o registro agenda a própria rolagem ao fim da conversa: espera ela passar
    // empurra a conversa para longe: o cartão começa FORA da tela, e só o toque na coluna pode trazê-lo
    await c.ev("document.querySelector('.cm-thread').style.marginTop = '1600px'; document.querySelector('.cm-fim-tela').style.height = '2400px'; window.scrollTo(0, 0)");
    const topoCartao = () => c.ev(`document.querySelector('.cm-thread [data-meal="${meal}"]').getBoundingClientRect().top`);
    ok((await topoCartao()) > (await c.ev("innerHeight")), `o cartão devia começar fora da tela (top ${await topoCartao()}, innerHeight ${await c.ev("innerHeight")}, scrollY ${await c.ev("scrollY")})`);
    await c.ev(`document.querySelector('.cm-resumo .cm-col:not(.vazio)').click()`);
    ok(await c.esperar(`(() => { const r = document.querySelector('.cm-thread [data-meal="${meal}"]').getBoundingClientRect(); return scrollY > 600 && r.top >= 0 && r.bottom <= innerHeight + 4; })()`, 5000), "a coluna não rolou até o cartão");
    await c.ev("window.scrollTo(0, 1800)");
    ok(await c.esperar("!!document.querySelector('.cm-fixo')", 4000), "a faixa compacta não apareceu com o resumo fora da tela");
    ok(/\d+\/\d+ g/.test(await c.ev("document.querySelector('.cm-fixo').innerText")), "a faixa não mostra proteína/meta");
    await c.ev("document.querySelector('.cm-fixo').click()");
    ok(await c.esperar("!document.querySelector('.cm-fixo')", 4000), "a faixa não sumiu ao voltar ao resumo");
    await c.ev("document.querySelector('.cm-fim-tela').style.height = ''; document.querySelector('.cm-thread').style.marginTop = ''");
    // 5 colunas de até 110 px de altura (D-03 §2.2); a altura da coluna é a parte da meta do dia (D-03 §2.4)
    ok(await c.ev("[...document.querySelectorAll('.cm-resumo .cm-col')].every((b) => b.getBoundingClientRect().height <= 110)"), "colunas acima de 110 px");
    ok(await c.ev("(() => { const i = document.querySelector('.cm-resumo .cm-col:not(.vazio) .cm-col-tri i'); return !!i && parseFloat(i.style.height) < 100; })()"), "a coluna devia ser a parte da meta do dia, não relativa à maior refeição");
  }, c);
  await passo("trocar de dia: seta e arrastar trocam seco (sem animação dupla); hoje não tem próximo", async () => {
    const rotulo = () => c.ev("document.querySelector('.cm-sel-dia b').textContent");
    igual(await rotulo(), "Hoje");
    ok(await c.ev("document.querySelector('[aria-label=\"Próximo dia\"]').disabled"), "Próximo dia devia estar travado em hoje");
    // o anel já terminou de encher; a troca de dia não pode refazê-lo nem deixar o balão dele aberto com o número do dia anterior (troca por teclado também)
    ok(await c.esperar("!document.getAnimations().some((x) => x.animationName === 'grAnel' && x.playState === 'running')", 6000), "o anel não terminou de encher na abertura");
    await c.ev("window.__anel = document.querySelector('.cm-resumo .gr-anel'); document.querySelector('.cm-resumo .gr-p-anel').click()");
    ok(await c.esperar("!document.querySelector('.cm-resumo .gr-tip').hidden", 3000), "o balão do anel não abriu");
    await c.ev("document.querySelector('[aria-label=\"Dia anterior\"]').click()");
    ok(await c.esperar("document.querySelector('.cm-sel-dia b').textContent === 'Ontem'", 4000), "a seta não foi para ontem");
    ok(await c.esperar("document.querySelector('.cm-resumo .gr-tip').hidden", 3000), "o balão do anel devia fechar ao trocar de dia");
    ok(await c.ev("document.querySelector('.cm-resumo .gr-anel') === window.__anel && !document.getAnimations().some((x) => x.animationName === 'grAnel' && x.playState === 'running')"), "o anel remontou ou encheu de novo na troca de dia");
    ok(await c.ev("!document.querySelector('[data-desliza]') && !document.getAnimations().some((x) => /desliza|cm-entra/.test(x.animationName || ''))"), "a troca de dia devia ser seca (sem deslize nem re-entrada dos itens)");
    await c.ev("document.querySelector('[aria-label=\"Próximo dia\"]').click()");
    ok(await c.esperar("document.querySelector('.cm-sel-dia b').textContent === 'Hoje'", 4000), "a seta não voltou para hoje");
    // arrastar para a direita volta um dia (gesto de toque na conversa)
    await c.ev(`(() => { const t = document.querySelector('.cm-thread'), p = (tipo, x) => t.dispatchEvent(new PointerEvent(tipo, { pointerType: 'touch', pointerId: 7, clientX: x, clientY: 300, bubbles: true }));
      p('pointerdown', 80); p('pointerup', 260); })()`);
    ok(await c.esperar("document.querySelector('.cm-sel-dia b').textContent === 'Ontem'", 4000), "arrastar para a direita não voltou um dia");
    // um toque curto ou o mouse não trocam o dia
    await c.ev(`(() => { const t = document.querySelector('.cm-thread'), p = (tipo, x, ptr) => t.dispatchEvent(new PointerEvent(tipo, { pointerType: ptr, pointerId: 8, clientX: x, clientY: 300, bubbles: true }));
      p('pointerdown', 300, 'mouse'); p('pointerup', 50, 'mouse'); p('pointerdown', 200, 'touch'); p('pointerup', 230, 'touch'); })()`);
    igual(await rotulo(), "Ontem", "o gesto de mouse ou curto trocou o dia");
  }, c);
  await passo("trocar de aba não perde a conversa; Semana tem balão e tabela; Alimentos em coluna só", async () => {
    await escrever("um pouco de arroz com frango");
    ok(await c.esperar("!!document.querySelector('.cm-ref.pendente')", 8000), "sem a prévia");
    await vista(c, ".cm-abas", "Semana");
    ok(await c.esperar("!!document.querySelector('.cm-sem .gr-card') && document.querySelectorAll('.cm-sem .gr-card svg.gr-svg').length >= 1", 8000), "a aba Semana não mostrou os gráficos de colunas");
    ok(await c.ev("!!document.querySelector('.cm-sem [aria-label^=\"Ver \"][aria-label$=\"como tabela\"]')"), "sem o controle de tabela");
    await c.ev("document.querySelector('.cm-sem [aria-label^=\"Ver \"][aria-label$=\"como tabela\"]').click()");
    ok(await c.esperar("!!document.querySelector('.cm-sem table.gr-tab')", 4000), "a tabela não apareceu");
    await vista(c, ".cm-abas", "Alimentos");
    ok(await c.esperar("document.querySelectorAll('.cm-ali .linha').length >= 10", 6000), "a aba Alimentos não listou a base");
    ok(await c.ev("document.querySelectorAll('.cm-ali > .cartao').length >= 1 && new Set([...document.querySelectorAll('.cm-ali > .cartao')].map((e) => Math.round(e.getBoundingClientRect().left))).size === 1"), "Alimentos devia ser uma coluna só");
    await vista(c, ".cm-abas", "Dia");
    ok(await c.esperar("!!document.querySelector('.cm-dia-grade .cm-ref.pendente')", 4000), "a prévia sumiu na troca de aba");
    await c.clicar("Registrar", ".cm-ref.pendente");
    ok(await c.esperar("!document.querySelector('.cm-ref.pendente')", 8000), "a prévia não virou registro");
  }, c);
  await passo("#572 código de barras: sem câmera fica a digitação; número inválido avisa; sem a busca, os valores do rótulo viram prévia e só o Adicionar dela grava", async () => {
    await c.abrir(`${BASE}/#comida`);
    ok(await c.esperar("!!document.querySelector('.cm-conv .cv-campo')", 10000), "sem o composer");
    const registrados = () => c.ev("document.querySelectorAll('.cm-thread .cm-ref:not(.pendente)').length");
    const antes = await registrados();
    await c.ev("document.querySelector('.cv-mais button').click()");
    ok(await c.esperar("!!document.querySelector('.menu [role=menuitem]')", 4000), "o + não abriu");
    await c.clicar("Ler código de barras", ".menu");
    ok(await c.esperar("!!document.querySelector('.sheet.open #lc-num')", 8000), "a folha do leitor não abriu com o campo do número");
    ok(await c.esperar("!!document.querySelector('.sheet .lc-aviso')", 8000), "Chrome sem câmera: a folha devia dizer para digitar o número");
    const preencher = (sel, v) => c.ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(t, ${JSON.stringify(v)}); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await preencher("#lc-num", "7891234567890"); await c.ev("document.querySelector('.lc-digitar').requestSubmit()");
    ok(await c.esperar("!!document.querySelector('#lc-num-erro')", 3000), "dígito verificador errado sem aviso");
    await preencher("#lc-num", "7891234567895"); await c.ev("document.querySelector('.lc-digitar').requestSubmit()");
    // cenário local: o item do Open Food Facts não está em vigor, então a busca não sai e a tela leva a digitar os valores
    ok(await c.esperar("!!document.querySelector('.sheet .lc-sem')", 8000), "sem a busca, devia oferecer digitar os valores");
    await c.clicar("Digitar os valores", ".sheet");
    ok(await c.esperar("!!document.querySelector('#lc-nome')", 3000), "sem o cartão dos valores do rótulo");
    await preencher("#lc-nome", "Iogurte fictício, 1 pote"); await preencher("#lc-kcal", "120"); await preencher("#lc-prot", "10,5");
    await c.clicar("Adicionar", ".sheet");
    ok(await c.esperar("!document.querySelector('.sheet.open') && !!document.querySelector('.cm-ref.pendente')", 6000), "o produto devia virar prévia");
    igual(await registrados(), antes, "nada gravado antes do Adicionar da prévia");
    await c.clicar("Adicionar", ".cm-ref.pendente");
    ok(await c.esperar(`!document.querySelector('.cm-ref.pendente') && document.querySelectorAll('.cm-thread .cm-ref:not(.pendente)').length === ${antes + 1}`, 8000), "a prévia não virou registro");
  }, c);
  await passo("seta atualiza a URL sem rolar nem mostrar o Voltar; link com data abre o dia e o resumo; datas ruins caem em hoje", async () => {
    const dia = (n) => c.ev(`(() => { const d = new Date(Date.now() - 864e5 * ${n}); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d); })()`);
    const hoje = await dia(0), ontemIso = await dia(1);
    await c.abrir(`${BASE}/#comida`);
    ok(await c.esperar("document.querySelector('.cm-sel-dia b')?.textContent === 'Hoje'", 8000), "não abriu em hoje");
    await c.ev("document.querySelector('[aria-label=\"Dia anterior\"]').click()");
    ok(await c.esperar(`location.hash === '#comida/${ontemIso}'`, 3000), `a URL devia acompanhar o dia: ${await c.ev("location.hash")}`);
    ok(await c.ev("!document.querySelector('.voltar, [aria-label=\"Voltar\"]')"), "o Voltar apareceu na troca de dia");
    await c.ev("document.querySelector('[aria-label=\"Próximo dia\"]').click()");
    ok(await c.esperar("location.hash === '#comida'", 3000), `em hoje a URL devia ser #comida (${hoje})`);
    const ontem = await c.ev("(() => { const d = new Date(Date.now() - 864e5 * 2); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d); })()");
    await c.abrir(`${BASE}/#comida/${ontem}`);
    ok(await c.esperar("!!document.querySelector('.cm-sel-dia b') && document.querySelector('.cm-sel-dia b').textContent !== 'Hoje' && document.querySelector('.cm-sel-dia b').textContent !== 'Ontem' && !!document.querySelector('.cm-resumo svg')", 8000), "o link com data não abriu o dia com o resumo");
    for (const ruim of ["2099-01-01", "2026-13-01", "ontem"]) {
      await c.abrir(`${BASE}/#comida/${ruim}`);
      ok(await c.esperar("!!document.querySelector('.cm-sel-dia b') && document.querySelector('.cm-sel-dia b').textContent === 'Hoje' && !!document.querySelector('.cm-resumo svg')", 8000), `data ${ruim} devia cair em hoje com o resumo`);
    }
  }, c);
}

// #181 uma tentativa = cenário novo + Chrome novo (aquecido). No CI, UMA repetição por roteiro com o motivo na annotation do run.
async function tentativa() {
  n = 0;
  const parar = await subir();
  let chrome;
  try {
    chrome = await abrirChrome({ usuario: CENARIOS[CENARIO].slug });
    await chrome.aquecer(BASE);
    await ROTEIROS[nome](chrome);
  } finally { await chrome?.fechar(); await parar(); }
}
let falhou = false;
try { await umaVezMais(tentativa, { ativo: emCI(), nome }); }
catch (e) { falhou = true; if (!e?.impresso) console.log(`✖ ${e?.message ?? e}`); } // falha fora dos passos (subida do cenário, Chrome)
console.log(falhou ? `\n✖ ${nome}: falhou no passo ${n}` : `\n✔ ${nome}: ${n} passos ok`);
process.exit(falhou ? 1 : 0);

// #423 Mapa de dores (390 px): marcar ombro direito forte na folha grande, salvar (a linha aparece e o servidor grava), buscar "batata"
// → Panturrilha, e o Esc fecha a folha devolvendo o foco ao "Ver detalhes". Dado fictício de um cenário vazio.
async function dores(c) {
  await passo("pula os Primeiros passos e abre Corpo → Dores (vazio ensina, com 'Marcar dor')", async () => {
    await abrirNoCenario(c, "primeiros-passos/0");
    ok(await c.esperar("!!document.querySelector('#app .tp-pular[aria-label^=Pular]')", 8000), "sem o 'Pular por agora'");
    await c.clicar("Pular por agora"); ok(await c.esperar("location.hash === '#hoje'", 8000), "não foi para o Hoje");
    await c.abrir(`${BASE}/#corpo`);
    ok(await c.esperar("!!document.querySelector('.dor-res') && (document.querySelector('#app')?.innerText ?? '').includes('Nenhuma dor marcada')", 10000), "sem o cartão vazio");
  }, c);
  await passo("Marcar dor → busca 'ombro' → Dir. → forte → Salvar e ajustar o treino", async () => {
    await c.clicar("Marcar dor");
    ok(await c.esperar("!!document.querySelector('.sheet.open .dsh')", 5000), "a folha grande não abriu");
    await digitarLetraALetra(c, ".sheet .dbusca input", "ombro");
    await c.clicar("Ombro, lado direito", ".sheet");
    ok(await c.esperar("(document.querySelector('.sheet .dor-p')?.innerText ?? '').includes('Isto não é diagnóstico')", 5000), "painel sem o aviso de profissional");
    await c.clicar("forte", ".sheet"); await c.clicar("Salvar e ajustar o treino", ".sheet");
    ok(await c.esperar("!document.querySelector('.sheet.open') && !!document.querySelector('.dor-row[data-dk=\"ombro_d\"]')", 6000), "a linha do ombro direito não apareceu");
    ok((await c.ev("document.querySelector('.dor-row[data-dk=\"ombro_d\"]').innerText")).includes("forte"), "a linha não diz 'forte'");
    const hoje = await c.ev(HOJE_JS);
    ok(await c.esperar(`fetch('/api/state?date=${hoje}').then((r) => r.json()).then((j) => (j.week?.pains ?? []).some((p) => p.region === 'ombro_d' && p.intensity === 3))`, 6000), "o servidor não gravou ombro_d forte");
  }, c);
  await passo("Ver detalhes → busca 'batata' acha Panturrilha; Esc fecha e o foco volta ao 'Ver detalhes'", async () => {
    await c.ev("document.querySelector('.dor-abrir').focus()"); await c.clicar("Ver detalhes");
    ok(await c.esperar("!!document.querySelector('.sheet.open .dsh')", 5000), "a folha não abriu");
    await digitarLetraALetra(c, ".sheet .dbusca input", "batata");
    ok(await c.esperar("(document.querySelector('.sheet .dsh-res')?.innerText ?? '').includes('Panturrilha')", 4000), "a busca não achou Panturrilha");
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    ok(await c.esperar("!document.querySelector('.sheet.open') && document.activeElement?.classList.contains('dor-abrir')", 4000), `foco depois do Esc: ${await c.ev("document.activeElement?.outerHTML.slice(0, 80)")}`);
    igual(c.consola.filter((x) => x.nivel !== "warning"), [], "console com erro");
  }, c);
}

// ---------- #432 Conta: tema (toca e vale), exportação (o arquivo da conta baixa) e Esc fecha a folha do menu ----------
async function conta(c) {
  await passo("pula os Primeiros passos e abre Conta → Aparência", async () => {
    await abrirNoCenario(c, "primeiros-passos/0");
    ok(await c.esperar("!!document.querySelector('#app .tp-pular[aria-label^=Pular]')", 8000), `tela: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 120)}`);
    await c.clicar("Pular por agora"); ok(await c.esperar("location.hash === '#hoje'", 8000), "não foi para o Hoje");
    await c.abrir(`${BASE}/#conta/aparencia`);
    ok(await c.esperar("document.querySelectorAll('.tm-op').length > 1", 10000), `Aparência não abriu: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 120)}`);
  }, c);
  await passo("tocar outro tema repinta o app na hora (data-tema muda)", async () => {
    const antes = await c.ev("document.documentElement.getAttribute('data-tema')");
    await c.ev("[...document.querySelectorAll('.tm-op')].find((b) => b.getAttribute('aria-pressed') === 'false').click()");
    ok(await c.esperar(`document.documentElement.getAttribute('data-tema') !== ${JSON.stringify(antes)}`, 5000), "o tema não mudou");
  }, c);
  await passo("Seus dados: o export baixa o arquivo (200, JSON); O que o app guarda e Quem recebe abrem, com voltar", async () => {
    await c.abrir(`${BASE}/#conta/dados`);
    ok(await c.esperar("!!document.querySelector('a[download][href^=\"/api/account/export\"]')", 10000), "sem o link de exportar");
    igual(await c.ev("fetch(document.querySelector('a[download]').getAttribute('href')).then((r) => r.status + ' ' + r.headers.get('content-type').split(';')[0])"), "200 application/json", "o export não veio como JSON");
    await c.clicar("O que o app guarda de mim");
    ok(await c.esperar("location.hash === '#conta/dados/guarda' && document.body.innerText.includes('Exames')", 10000), "a lista por categoria não abriu");
    await c.ev("location.hash = '#conta/dados/recebe'");
    ok(await c.esperar("document.body.innerText.includes('Cloudflare') && document.body.innerText.includes('Só quando você usa')", 10000), "sem 'Quem recebe'");
    await c.ev("document.querySelector('.voltar').click()");
    ok(await c.esperar("location.hash === '#conta/dados'", 4000), `o voltar levou a ${await c.hash()}`);
  }, c);
  await passo("#619 apagar só os exames: consequência antes, palavra digitada, o treino fica e o pedido sai comprovado", async () => {
    const hoje = await c.ev(HOJE_JS);
    igual(await c.ev(`Promise.all([fetch('/api/exames', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label: 'Exame fictício', text: 'Glicose 92 mg/dL' }) }),
      fetch('/api/cardio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ date: '${hoje}', type: 'Running_Treadmill', minutes: 20, intensity: 'zona2' }) })]).then((r) => r.map((x) => x.status))`), [201, 201], "não semeou");
    await c.abrir(`${BASE}/#conta/dados/guarda/exames`);
    ok(await c.esperar("document.body.innerText.includes('Hoje: 1 registro')", 10000), `sem a contagem: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 200)}`);
    const t = await c.texto();
    ok(t.includes("O que sai") && t.includes("Não tem volta") && t.includes("Exportar meus dados"), "consequência incompleta antes de confirmar");
    await escrever(c, "#ap-cat-palavra", "apagar");
    await c.clicar("Apagar Exames");
    ok(await c.esperar("location.hash === '#conta/dados/pedidos' && /comprovad|apagado e conferido/i.test(document.querySelector('#app')?.innerText ?? '')", 15000), `pedido: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 220)}`);
    const d = await c.ev("fetch('/api/titular/dados').then((r) => r.json()).then((j) => j.categorias)");
    igual(d.exames.registros, 0, "sobrou exame");
    ok(d.treinos.registros >= 1, "o cardio foi junto");
  }, c);
  const sem423 = () => { for (let i = c.consola.length - 1; i >= 0; i--) if (c.consola[i].nivel === "http" && c.consola[i].texto.startsWith("423 ")) c.consola.splice(i, 1); };
  await passo("#619 apagar a conta: aviso dos 7 dias, palavra digitada e comprovante com código, data e como desfazer", async () => {
    await c.abrir(`${BASE}/#conta/dados`);
    ok(await c.esperar("!!document.querySelector('#ct-ap-conta')", 10000), "sem o cartão de apagar");
    await c.clicar("Apagar minha conta");
    ok(await c.esperar("document.body.innerText.includes('7 dias') && !!document.querySelector('#ap-conta-palavra')", 3000), "sem o aviso");
    await escrever(c, "#ap-conta-palavra", "apagar");
    await c.clicar("Confirmar e apagar a conta");
    ok(await c.esperar("!!document.querySelector('.ti-comprovante .ti-codigo code')", 10000), `sem o comprovante: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 220)}`);
    const cp = await c.ev("document.querySelector('.ti-comprovante').innerText");
    const codigo = await c.ev("document.querySelector('.ti-codigo code').textContent");
    ok(codigo.replace(/\W/g, "").length === 32 && /apagada em \d{2}\/\d{2} às \d{2}:\d{2}/.test(cp) && cp.includes("Como desfazer"), `comprovante incompleto: ${cp.replace(/\s+/g, " ").slice(0, 300)}`);
    sem423();
    await c.clicar("Ir para o login", ".ti-comprovante");
    ok(await c.esperar("!document.querySelector('.ti-comprovante')", 8000), "não saiu do comprovante");
    await sleep(800); sem423();
  }, c);
  await passo("#619 desfazer: a conta em exclusão não se oferece para apagar de novo; Meus pedidos desfaz e a conta volta", async () => {
    await c.abrir(`${BASE}/#conta/dados`); await c.recarregar();
    ok(await c.esperar("/Ver pedido \\/ Desfazer|Desfazer a exclusão/.test(document.body.innerText)", 12000), `Seus dados: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 220)}`);
    ok(!(await c.ev("[...document.querySelectorAll('#app button')].some((b) => b.textContent.trim() === 'Apagar minha conta')")), "apagar se oferece de novo");
    if ((await c.texto()).includes("Ver pedido / Desfazer")) await c.clicar("Ver pedido / Desfazer");
    // #620 qualquer rota cai no aviso da conta parada
    ok(await c.esperar("[...document.querySelectorAll('#app button')].some((b) => /^\\s*Desfazer/.test(b.textContent))", 12000), `pedidos: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 220)}`);
    await c.clicar("Desfazer");
    ok(await c.esperar("/Pedido desfeito|Exclusão desfeita/.test(document.body.innerText)", 10000), `desfazer: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 220)}`);
    ok(!(await c.ev("fetch('/api/account').then((r) => r.json()).then((j) => !!j.carenciaAte)")), "a conta segue em exclusão");
    sem423();
    // a conta parada devolve a pessoa à tela em que ela estava (Seus dados), com a conta em uso de novo
    await c.clicar("Continuar");
    ok(await c.esperar("location.hash === '#conta/dados' && [...document.querySelectorAll('#app button')].some((b) => b.textContent.trim() === 'Apagar minha conta')", 10000), `não voltou a Seus dados: ${await c.hash()} ${(await c.texto()).replace(/\s+/g, " ").slice(0, 200)}`);
    sem423();
  }, c);
  await passo("#378 Privacidade lista os consentimentos; com os textos em rascunho, Medição diz que não está ligada e nada é enviado", async () => {
    // grava todo pedido de medição que a página fizer, desde o carregamento
    await c.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__uso = []; const f = window.fetch.bind(window); window.fetch = (u, i) => { if (String(u) === '/api/uso') window.__uso.push(i && i.body); return f(u, i); };" });
    await c.abrir(`${BASE}/#conta/privacidade`); await c.recarregar();
    ok(await c.esperar("/Aceito em .+ · versão \\d{2}\\/\\d{2}\\/\\d{4}/.test(document.body.innerText)", 10000), `sem a lista: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 160)}`);
    for (const rota of ["#treino", "#chat", "#conta/medicao"]) { await c.ev(`location.hash = '${rota}'`); await sleep(600); }
    ok(await c.esperar("document.body.innerText.includes('ainda não está ligada')", 10000), "a tela de medição não diz que está desligada");
    ok(!(await c.ev("!!document.querySelector('.view [role=switch]')")), "interruptor com a medição travada");
    await c.ev("dispatchEvent(new Event('pagehide'))"); await sleep(1500);
    igual(await c.ev("window.__uso.length"), 0, "POST /api/uso com os textos em rascunho");
  }, c);
  await passo("o menu da conta abre numa folha e Esc fecha", async () => {
    await c.abrir(`${BASE}/#hoje`);
    ok(await c.esperar("!!document.querySelector('.avatar-btn')", 10000), "sem o avatar");
    await c.ev("document.querySelector('.avatar-btn').click()");
    ok(await c.esperar("!!document.querySelector('.sheet.open')", 4000), "a folha não abriu");
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    ok(await c.esperar("!document.querySelector('.sheet.open')", 4000), "Esc não fechou a folha");
  }, c);
  await carenciaNaConta(c); // #620 #621
}

// ---------- #620/#621 conta parada: o app cai no aviso, desfazer devolve; o contato abre e a pessoa desfaz; #pedido sem login ----------
async function carenciaNaConta(c) {
  const como = async (slug) => { await c.send("Network.setExtraHTTPHeaders", { headers: { "x-dev-user": slug } }); await c.ev("localStorage.clear()"); };
  const pedir = (m, p, b) => c.ev(`fetch(${JSON.stringify(p)}, { method: ${JSON.stringify(m)}, headers: { 'Content-Type': 'application/json' }${b ? `, body: ${JSON.stringify(JSON.stringify(b))}` : ""} }).then(async (r) => ({ status: r.status, ...(await r.json()) }))`);
  const corpo = async () => (await c.texto()).replace(/\s+/g, " ").slice(0, 200);
  // a conta nasce num pedido só, antes de a página usar o cabeçalho: dois pedidos juntos disputariam a criação
  const nova = async (slug) => { await fetch(`${BASE}/api/account`, { headers: { "x-dev-user": slug } }); await como(slug); const r = await pedir("PATCH", "/api/account", { onboarding: "concluido" }); igual(r.status, 200, `conta ${slug}`); return (await pedir("GET", "/api/account")).account.id; };
  const abrirHoje = async () => { await c.abrir(`${BASE}/#hoje`); await c.recarregar(); };
  // o 423 da conta parada (o 401 sem sessão e o 403 do treino na conta de administração) é esperado, e o 400 do e-mail trocado de propósito também: o navegador registra a resposta como erro de rede, e só ela sai da lista
  const semEsperados = () => { for (let i = c.consola.length; i--;) if (/^4(01|03|23) \/|status of 4(01|03|23)|^400 \/api\/account\/people\/[^/]+\/pedido\/conferir$/.test(c.consola[i].texto)) c.consola.splice(i, 1); };
  let codigo = "", ana = "";
  await passo("#620 em carência: qualquer rota cai no aviso com a data, exportar e sair; desfazer devolve o app", async () => {
    ana = await nova("cenario-vazio-ana");
    const p = (await pedir("POST", "/api/titular/pedidos", { tipo: "eliminar_conta" })).pedido;
    const conf = await pedir("POST", `/api/titular/pedidos/${p.id}/confirmar`, { palavra: "apagar" });
    igual(conf.status, 200, "confirmar"); codigo = conf.pedido.codigo; ok(/^[0-9a-f]{32}$/.test(codigo), "sem o código do pedido");
    await abrirHoje();
    ok(await c.esperar("document.body.innerText.includes('Sua conta será apagada em')", 10000), `sem o aviso: ${await corpo()}`);
    ok(/^#entrar\?modo=carencia/.test(await c.hash()), await c.hash());
    ok(await c.ev("!!document.querySelector('a[download][href^=\"/api/account/export\"]')"), "sem o exportar");
    // a consulta abre por cima da carência (a tela muda, não só a URL) e voltar volta para o aviso
    await c.clicar("Consultar um pedido");
    ok(await c.esperar("location.hash === '#pedido' && !!document.querySelector('#pd-cod')", 5000), `a consulta não abriu: ${await corpo()}`);
    ok(!(await corpo()).includes("Sua conta será apagada"), "o aviso ficou por baixo da consulta");
    await c.ev("history.back()");
    ok(await c.esperar("document.body.innerText.includes('Sua conta será apagada em')", 8000), `voltar não devolveu o aviso: ${await corpo()}`);
    await c.clicar("Desfazer a exclusão");
    ok(await c.esperar("document.body.innerText.includes('Exclusão desfeita')", 8000), `não desfez: ${await corpo()}`);
    await c.clicar("Continuar");
    ok(await c.esperar("location.hash === '#hoje' && !!document.querySelector('.avatar-btn')", 10000), `o app não voltou: ${await corpo()}`);
    semEsperados();
  }, c);
  await passo("#620 #pedido: consulta pelo código sem entrar; o código não fica na URL nem no aparelho", async () => {
    // sem conta nenhuma: um usuário de dev inválido é "sem sessão" (401)
    await c.abrir("about:blank"); await c.send("Network.setExtraHTTPHeaders", { headers: { "x-dev-user": "SEM SESSAO" } });
    await c.abrir(`${BASE}/#pedido/${codigo}`);
    ok(await c.esperar("location.hash === '#pedido' && !!document.querySelector('#pd-cod')", 10000), `não abriu: ${await corpo()}`);
    igual(await c.ev("document.querySelector('#pd-cod').value"), "", "o código da URL não é usado");
    const consultar = async (v) => { await escrever(c, "#pd-cod", v); ok(await c.esperar("!document.querySelector('form [type=submit]').disabled", 3000), "Consultar parado"); await c.clicar("Consultar"); };
    await consultar(codigo);
    ok(await c.ev("(() => { const i = document.querySelector('#pd-cod'); return i.scrollWidth <= i.clientWidth; })()"), "o código não cabe inteiro no campo");
    ok(await c.esperar("/Cancelado em \\d{2}\\/\\d{2}\\/\\d{4}/.test(document.body.innerText)", 8000), `sem o estado: ${await corpo()}`);
    ok(!(await c.ev(`(location.href + document.title + JSON.stringify(localStorage) + JSON.stringify(sessionStorage)).includes(${JSON.stringify(codigo)})`)), "o código ficou no aparelho");
    await consultar("0".repeat(32));
    ok(await c.esperar("document.body.innerText.includes('Não achamos este pedido')", 8000), "inexistente sem a frase");
    semEsperados();
  }, c);
  await passo("#621 a administração abre o pedido do contato vendo a consequência antes; a pessoa vê e desfaz", async () => {
    await nova("cenario-vazio-adm");
    const arq = join(tmpdir(), `ciclo-e2e-620-${process.pid}.sql`);
    writeFileSync(arq, "UPDATE user SET role = 'owner', name = 'Administração' WHERE email = 'cenario-vazio-adm@dev.localhost';\nUPDATE user SET name = 'Ana Fictícia' WHERE email = 'cenario-vazio-ana@dev.localhost';\n", { mode: 0o600 });
    try { execFileSync("npx", comandos(CENARIO, { porta: PORTA, ctrl: CTRL }).sql(arq), { cwd: join(ROOT, "apps/worker"), stdio: ["ignore", "ignore", "inherit"] }); } finally { rmSync(arq, { force: true }); }
    await c.abrir(`${BASE}/#conta/pessoas`); await c.recarregar();
    ok(await c.esperar("document.body.innerText.includes('Pedido pelo contato')", 10000), `Pessoas não abriu: ${await corpo()}`);
    await c.clicar("Abrir um pedido"); ok(await c.esperar("!!document.querySelector('#pc-conta')", 5000), "o formulário não abriu");
    const escolher = (id, v) => c.ev(`(() => { const s = document.querySelector('${id}'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    ok(await c.esperar("document.activeElement?.id === 'pc-conta'", 3000), "o foco não foi ao primeiro campo");
    await escolher("#pc-conta", ana); ok(await c.esperar("!!document.querySelector('#pc-email')", 5000), `sem o e-mail: ${await corpo()}`);
    ok(await c.ev("!document.querySelector('#pc-acao')"), "o pedido apareceu antes de conferir a conta");
    await escrever(c, "#pc-email", "outra@dev.localhost"); await sleep(100); await c.clicar("Conferir a conta");
    ok(await c.esperar("document.body.innerText.includes('não confere com o cadastro')", 8000), `e-mail trocado passou: ${await corpo()}`);
    ok(await c.ev("!document.querySelector('#pc-acao')"), "o e-mail trocado mostrou o que há na conta");
    await escrever(c, "#pc-email", "cenario-vazio-ana@dev.localhost"); await sleep(100); await c.clicar("Conferir a conta");
    ok(await c.esperar("document.activeElement?.id === 'pc-acao'", 5000), `a conta não foi conferida: ${await corpo()}`);
    await escolher("#pc-acao", "eliminar_conta"); await sleep(100);
    await c.clicar("Ver o que vai acontecer");
    ok(await c.esperar("document.body.innerText.includes('só o e-mail não basta')", 3000), "andou sem a prova");
    await escolher("#pc-prova", "segundo_canal"); await sleep(100); await c.clicar("Ver o que vai acontecer");
    ok(await c.esperar("document.body.innerText.includes('Os aparelhos de Ana Fictícia saem agora')", 3000), `sem a consequência: ${await corpo()}`);
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    ok(await c.esperar("!document.querySelector('.pc-confirma') && document.activeElement?.id === 'pc-ver'", 3000), "Esc não fechou só a confirmação");
    ok(/^#conta\/pessoas/.test(await c.hash()), "Esc saiu da tela");
    await c.clicar("Ver o que vai acontecer"); ok(await c.esperar("!!document.querySelector('.pc-confirma')", 3000), "sem a confirmação");
    await c.clicar("Marcar para apagar");
    ok(await c.esperar("/Código do pedido: [0-9a-f]{32}/.test(document.querySelector('.pc-texto')?.innerText ?? '')", 8000), `sem a resposta pronta: ${await corpo()}`);
    await c.recarregar(); ok(await c.esperar("document.body.innerText.includes('Falta responder 1 pedido do contato')", 10000), `sem o destaque: ${await corpo()}`);
    // sem a resposta marcada a pessoa vê o pedido, sem data
    await como("cenario-vazio-ana"); await abrirHoje();
    ok(await c.esperar("document.body.innerText.includes('Ainda não há data')", 10000), `a pessoa viu data antes da resposta: ${await corpo()}`);
    await como("cenario-vazio-adm"); await c.abrir("about:blank"); await c.abrir(`${BASE}/#conta/pessoas`);
    ok(await c.esperar("document.body.innerText.includes('Falta responder 1 pedido do contato')", 10000), `sem o destaque: ${await corpo()}`);
    await c.clicar("Ver a resposta pronta"); ok(await c.esperar("!!document.querySelector('.pc-responder')", 5000), "a resposta não abriu");
    await c.clicar("Já respondi"); ok(await c.esperar("!document.body.innerText.includes('Falta responder')", 8000), "marcar não tirou o destaque");
    await como("cenario-vazio-ana"); await abrirHoje();
    ok(await c.esperar("document.body.innerText.includes('chegou pelo nosso contato') && document.body.innerText.includes('Sua conta será apagada em')", 10000), `a pessoa não viu: ${await corpo()}`);
    await c.clicar("Desfazer a exclusão");
    ok(await c.esperar("document.body.innerText.includes('Exclusão desfeita')", 8000), `não desfez: ${await corpo()}`);
    semEsperados();
  }, c);
}

// ---------- #524 transição "crescer do elemento": abrir e voltar 3 vezes, de origens diferentes, anima todas as vezes ----------
// O bug: o `.finished.then(limpar)` ficou num comentário; o view-transition-name ficava preso na origem e a transição seguinte, de
// outra origem, abortava ("Snapshot capture failed"). Aqui: menu da conta (avatar) e a caixa de métrica da Hoje, alternando.
// O headless não tem foco de janela (podeCrescer exige document.hasFocus()): Emulation.setFocusEmulationEnabled liga o foco.
async function transicao(c) {
  const ESC = async () => {
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  };
  const PRESO = "[...document.querySelectorAll('[style*=\"view-transition-name\"]')].filter((e) => e.style.viewTransitionName).length === 0 && !/\\bvt-/.test(document.documentElement.className)";
  await passo("abre a Hoje com foco emulado e conta as transições (ready resolvido = animou)", async () => {
    await abrirNoCenario(c, "hoje");
    ok(await c.esperar("!!document.querySelector('.avatar-btn') && !!document.querySelector('.met')", 12000), `Hoje sem avatar ou caixa: ${(await c.texto()).replace(/\s+/g, " ").slice(0, 120)}`);
    await c.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    ok(await c.esperar("document.hasFocus() && typeof document.startViewTransition === 'function'", 3000), "sem foco emulado ou sem View Transition");
    // aquece: a 1ª abertura pode sair antes de o movimento e o menu baixarem (sobe direto, por desenho); não conta
    await c.ev("document.querySelector('.avatar-btn').click()"); ok(await c.esperar("!!document.querySelector('.sheet.open')", 5000), "o menu não abriu");
    await ESC(); ok(await c.esperar("!document.querySelector('.sheet.open')", 5000), "Esc não fechou"); await sleep(1200);
    await c.ev("(() => { window.__vt = []; const o = document.startViewTransition.bind(document); document.startViewTransition = (f) => { const t = o(f); const r = { ok: null, cls: document.documentElement.className }; window.__vt.push(r); t.ready.then(() => { r.ok = true; }, (e) => { r.ok = String(e?.message ?? e); }); return t; }; })()");
  }, c);
  const ORIGENS = [["menu da conta", ".avatar-btn"], ["caixa de métrica", ".met"], ["menu da conta", ".avatar-btn"]];
  for (const [i, [nomeOrigem, sel]] of ORIGENS.entries()) {
    await passo(`ciclo ${i + 1}: abre pela ${nomeOrigem}, fecha, e nada fica preso`, async () => {
      const antes = await c.ev("window.__vt.length");
      await c.ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); window.__orig = b; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); })()`);
      ok(await c.esperar("!!document.querySelector('.sheet.open')", 5000), `a folha não abriu pela ${nomeOrigem}`);
      ok(await c.esperar(PRESO, 3000), `nome de transição preso depois de abrir: ${await c.ev("document.documentElement.className")}`);
      await sleep(300); // deixa a abertura assentar antes de fechar (como um toque de verdade)
      igual(await c.ev("(() => { const b = document.querySelector('.sheet.open [aria-label=Fechar]'); if (!b) return 'sem Fechar'; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); return 'ok'; })()"), "ok", "o Fechar da folha");
      ok(await c.esperar("!document.querySelector('.sheet.open')", 5000), "o Fechar não fechou a folha");
      ok(await c.esperar(PRESO, 3000), `nome de transição preso depois de fechar (${await c.ev("[...document.querySelectorAll('[style*=\"view-transition-name\"]')].map((e) => e.className).join(',')")})`);
      ok(await c.esperar(`window.__vt.length >= ${antes + 2} && window.__vt.slice(${antes}).every((r) => r.ok !== null)`, 4000), `a transição não rodou (${await c.ev("JSON.stringify({ vt: window.__vt, foco: document.hasFocus(), w: innerWidth, ativo: document.activeElement?.className, conectada: window.__orig?.isConnected, rect: JSON.stringify(window.__orig?.getBoundingClientRect()), graf: document.documentElement.dataset.graf, reduz: matchMedia('(prefers-reduced-motion: reduce)').matches })")})`);
      const falhas = await c.ev(`window.__vt.slice(${antes}).filter((r) => r.ok !== true).map((r) => r.ok)`);
      igual(falhas, [], `transição abortada no ciclo ${i + 1}`);
    }, c);
  }
  await passo("Esc durante a abertura do menu e o fechamento logo em seguida: a limpeza da 1ª não apaga a 2ª e nada fica preso", async () => {
    await c.ev("window.__vt = []");
    await c.ev("(() => { const b = document.querySelector('.avatar-btn'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); })()");
    ok(await c.esperar("!!document.querySelector('.sheet.open')", 5000), "o menu não abriu");
    // Esc no meio da abertura; 2 quadros depois o fechamento ainda tem que estar marcado (antes, a limpeza da abertura apagava na hora)
    const meio = await c.ev("new Promise((ok) => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); requestAnimationFrame(() => requestAnimationFrame(() => ok({ cls: document.documentElement.className, nome: document.querySelector('.sheet')?.style.viewTransitionName ?? '' }))); })");
    ok(/vt-folha-sai/.test(meio.cls), `o fechamento perdeu as classes logo depois do Esc no meio: ${JSON.stringify(meio)}`);
    ok(await c.esperar("!document.querySelector('.sheet.open')", 5000), "Esc não fechou durante a abertura");
    ok(await c.esperar(PRESO, 3000), `nome de transição preso depois do Esc no meio: ${await c.ev("document.documentElement.className")}`);
    await sleep(300);
    await c.ev("(() => { const b = document.querySelector('.avatar-btn'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); })()");
    ok(await c.esperar("!!document.querySelector('.sheet.open')", 5000), "o menu não reabriu");
    ok(await c.esperar(PRESO, 3000), "nome preso na reabertura");
    ok(await c.esperar("window.__vt.length > 0 && window.__vt.at(-1).ok !== null", 3000), "a reabertura não teve transição");
    igual(await c.ev("window.__vt.at(-1).ok"), true, "a reabertura depois do Esc no meio abortou");
    await ESC(); ok(await c.esperar("!document.querySelector('.sheet.open')", 5000), "Esc não fechou");
    ok(await c.esperar(PRESO, 3000), "nome preso no fim");
  }, c);
  await voltarSuave(c); // #523
  await semBarraFantasma(c); // #521
}
// #523 abrir uma tela e voltar: a volta é o espelho da ida (entra da esquerda, só no eixo horizontal, em --dur-sai), também em subrotas e
// no voltar do histórico; com reduzir movimento, troca seca. Roda nos roteiros `transicao` e `navegacao`.
async function voltarSuave(c) {
  await c.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  // amostra o .view a cada quadro por 450 ms: direção, nome da animação, deslocamento x/y e o instante do 1º quadro com x ≠ 0
  const amostra = (clique) => `new Promise((ok) => { const t0 = performance.now(), q = []; const f = () => { const v = document.querySelector('.view'); const m = new DOMMatrix(getComputedStyle(v).transform); q.push({ t: performance.now() - t0, dir: v.dataset.dir, anim: getComputedStyle(v).animationName, x: m.m41, y: m.m42 }); if (performance.now() - t0 < 450) requestAnimationFrame(f); else ok(q); }; ${clique}; requestAnimationFrame(f); })`;
  const lado = (q, sinal) => q.some((f) => f.t < 400 && f.x * sinal > 0.5);
  const semY = (q) => q.every((f) => Math.abs(f.y) < 1);
  const um = async (nome, de, clique, para, dir, sinal) => {
    await c.abrir(`${BASE}/${de}`);
    ok(await c.esperar(`location.hash === '${de}' && !!document.querySelector('.view')`, 8000), `${nome}: ${de} não abriu`);
    await sleep(500);
    const q = await c.ev(amostra(clique));
    ok(await c.esperar(`location.hash === '${para}'`, 4000), `${nome}: foi para ${await c.hash()}, não para ${para}`);
    ok(q.some((f) => f.dir === dir), `${nome}: a direção não foi "${dir}": ${JSON.stringify(q[0])}`);
    ok(lado(q, sinal), `${nome}: sem deslocamento lateral ${sinal > 0 ? "da direita" : "da esquerda"} nos primeiros 400 ms`);
    ok(q.every((f) => f.x * sinal >= -0.01) && semY(q), `${nome}: saiu do eixo (lado errado ou y): ${JSON.stringify(q.find((f) => f.x * sinal < -0.01 || Math.abs(f.y) >= 1))}`);
    igual(await c.ev("getComputedStyle(document.querySelector('.view')).transform"), "none", `${nome}: a tela não assentou`);
  };
  await passo("Perfil, subrotas e histórico: a ida entra da direita e a volta é o espelho (esquerda), sem eixo vertical", async () => {
    await abrirNoCenario(c, "mais");
    const ir = (h) => `location.hash = '${h}'`, voltar = "document.querySelector('.voltar').click()";
    await um("Mais → Perfil", "#mais", ir("#perfil"), "#perfil", "ida", 1);
    await um("Perfil → voltar", "#perfil", voltar, "#mais", "volta", -1);
    await um("Conta → Conta/perfil (subrota)", "#conta", ir("#conta/perfil"), "#conta/perfil", "ida", 1);
    await um("Conta/perfil → voltar (subrota)", "#conta/perfil", voltar, "#conta", "volta", -1);
    await um("Treino/exercicios → detalhe", "#treino/exercicios", "location.hash = '#treino/exercicio/Face_Pull'", "#treino/exercicio/Face_Pull", "ida", 1);
    await um("detalhe → voltar", "#treino/exercicio/Face_Pull", voltar, "#treino/exercicios", "volta", -1);
    // histórico: abas irmãs (mesma profundidade) abertas em sequência e desfeitas pelo botão Voltar do navegador
    await c.abrir(`${BASE}/#treino`); ok(await c.esperar("location.hash === '#treino'", 6000), "Treino não abriu");
    await c.ev("location.hash = '#diario'"); ok(await c.esperar("location.hash === '#diario'", 4000), "Diário não abriu");
    await sleep(500);
    const h = await c.ev(amostra("history.back()"));
    ok(await c.esperar("location.hash === '#treino'", 4000), "o history.back não voltou ao Treino");
    ok(h.some((f) => f.dir === "volta") && lado(h, -1) && semY(h), `voltar pelo histórico não foi "volta" lateral: ${JSON.stringify(h[0])}`);
  }, c);
  await passo("avatar → Perfil → voltar → voltar: nenhuma tela nem grupo de transição desce mais de 16 px", async () => {
    await abrirNoCenario(c, "hoje");
    ok(await c.esperar("!!document.querySelector('.avatar-btn') && document.hasFocus() && typeof document.startViewTransition === 'function'", 12000), "Hoje sem avatar, sem foco ou sem View Transition");
    await c.ev("(() => { window.__vtn = 0; const o = document.startViewTransition.bind(document); document.startViewTransition = (f) => { window.__vtn++; return o(f); }; })()");
    // topo da tela e grupos ::view-transition-group a cada quadro; devolve o maior deslocamento vertical visto
    const medir = (clique) => `new Promise((ok) => { const t0 = performance.now(), R = document.documentElement; let min = 1e9, max = -1e9, grupo = 0; const f = () => { const v = document.querySelector('.view'); if (v) { const t = v.getBoundingClientRect().top; min = Math.min(min, t); max = Math.max(max, t); } for (const n of ['folha', 'met']) { const g = getComputedStyle(R, '::view-transition-group(' + n + ')'); if (g.width && g.width !== 'auto') grupo++; } if (performance.now() - t0 < 700) requestAnimationFrame(f); else ok({ desloc: max - min, grupo }); }; ${clique}; requestAnimationFrame(f); })`;
    await c.ev("(() => { const b = document.querySelector('.avatar-btn'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); })()");
    ok(await c.esperar("!![...document.querySelectorAll('.sheet.open a')].find((e) => e.textContent.includes('Perfil'))", 5000), "o menu do avatar não abriu");
    await sleep(1600); // a abertura (mola de 800 ms) já assentou
    const antes = await c.ev("window.__vtn");
    // (a 1ª abertura pode sair direto, antes de o movimento baixar; o fechamento já tem que tentar)
    const ida = await c.ev(medir("[...document.querySelectorAll('.sheet.open a')].find((e) => e.textContent.includes('Perfil')).click()"));
    ok(await c.esperar("location.hash === '#conta/perfil'", 4000), "não abriu o Perfil");
    ok(await c.ev("window.__vtn") > antes, "o fechamento do menu não tentou View Transition (o zero de grupos não prova nada)");
    ok(ida.desloc <= 16, `a tela se moveu ${ida.desloc} px na ida`);
    igual(ida.grupo, 0, "a folha animou para uma origem que saiu da tela (cai para lugar nenhum)");
    for (const alvo of ["#conta", "#mais", "#hoje"]) {
      await sleep(500);
      const v = await c.ev(medir("document.querySelector('.voltar').click()"));
      ok(await c.esperar(`location.hash === '${alvo}'`, 4000), `o voltar não levou a ${alvo}`);
      ok(v.desloc <= 16, `na volta para ${alvo} a tela se moveu ${v.desloc} px na vertical`);
    }
  }, c);
  await passo("reduzir movimento: a troca de tela é seca", async () => {
    await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await c.ev("location.hash = '#perfil'");
    ok(await c.esperar("location.hash === '#perfil' && !!document.querySelector('.view')", 4000), "Perfil não abriu");
    igual(await c.ev("getComputedStyle(document.querySelector('.view')).animationName"), "none", "a tela animou com reduzir movimento");
    await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  }, c);
  await passo("nível Econômico: a troca é só um esmaecer curto, sem deslocamento", async () => {
    await c.ev("document.documentElement.setAttribute('data-graf', 'eco')");
    const q = await c.ev(amostra("location.hash = '#mais'"));
    ok(await c.esperar("location.hash === '#mais'", 4000), "Mais não abriu");
    ok(q.every((f) => f.x === 0 && f.y === 0), `o Econômico deslocou a tela: ${JSON.stringify(q.find((f) => f.x || f.y))}`);
    await c.ev("document.documentElement.removeAttribute('data-graf')");
  }, c);
}
// #521 a barra vazia abaixo da pílula no PWA: a folha fechada (vazia, ~38 px) ficava a 8 px + safe-area do fundo e não saía inteira da
// tela. Com safe-area de 34 px emulada (iPhone), abrir e fechar o login 5 vezes: uma barra fixa só e nenhuma folha fechada dentro da tela.
async function semBarraFantasma(c) {
  await passo("safe-area de 34 px: abre e fecha o login 5 vezes (pelo link e pelo voltar) sem barra extra abaixo da pílula", async () => {
    const r = await c.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 47, bottom: 34, left: 0, right: 0 } });
    ok(!r?.error, `o Chrome não emulou a safe-area: ${JSON.stringify(r?.error ?? r)}`);
    const medir = "(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;bottom:0;height:env(safe-area-inset-bottom)'; document.body.append(d); const h = d.getBoundingClientRect().height; d.remove(); return h; })()";
    igual(await c.ev(medir), 34, "env(safe-area-inset-bottom) emulado");
    for (let i = 0; i < 5; i++) {
      await c.abrir(`${BASE}/#entrar`);
      ok(await c.esperar("location.hash === '#entrar'", 5000), "o login não abriu");
      if (i % 2) await c.ev("history.back()"); else await c.abrir(`${BASE}/#hoje`);
      ok(await c.esperar("location.hash === '#hoje' && !!document.querySelector('nav.bottom')", 10000), `não voltou ao app (${await c.hash()})`);
      if (i === 2) { // e uma folha aberta e fechada no meio
        await c.ev("document.querySelector('.avatar-btn')?.click()"); ok(await c.esperar("!!document.querySelector('.sheet.open')", 4000), "a folha não abriu");
        await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
        ok(await c.esperar("!document.querySelector('.sheet.open')", 4000), "Esc não fechou a folha");
      }
      await sleep(400); // a folha desce em 170 ms
      igual(await c.ev("[...document.querySelectorAll('nav.bottom')].filter((n) => getComputedStyle(n).position === 'fixed' && getComputedStyle(n).display !== 'none').length"), 1, `barras fixas no rodapé (volta ${i + 1})`);
      igual(await c.ev("[...document.querySelectorAll('.sheet:not(.open)')].filter((s) => s.getBoundingClientRect().top < innerHeight).map((s) => Math.round(innerHeight - s.getBoundingClientRect().top))"), [], `folha fechada aparecendo no rodapé (px dentro da tela, volta ${i + 1})`);
      ok(await c.ev("[...document.querySelectorAll('nav.bottom .pil-nm')].every((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden')"), "rótulo de aba escondido");
    }
  }, c);
}
