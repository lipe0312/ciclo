// #173 Tela do convite e cadastro enxuto. (1) Contas do texto (contagem, data, selo, erros humanos). (2) Render de verdade (Preact +
// DOM mínimo): navegador de app mostra só o aviso e o Copiar link copia; o convite mostra o selo, a validade e o "Por que é seguro";
// o cadastro envia maior18 sem sexo nem nascimento; o passo do código do dono confere no servidor antes de avançar. Dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { assentar } from "./ate.ts";

const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#convite"); // antes de importar o app: o api/index.ts lê `location` ao carregar
const { dataBr, erroCadastro, erroCodigoRecuperacao, erroConferir, quandoVence, restante, seloPiloto } = await import("../src/screens/entrar/convite.ts");

test("restante: dias e horas, horas e minutos, minutos e vencido", () => {
  const t = Date.UTC(2026, 11, 1, 12, 0, 0), min = 60_000, h = 60 * min, d = 24 * h;
  assert.equal(restante(t + 6 * d + 3 * h + 5 * min, t), "6 dias e 3 h");
  assert.equal(restante(t + 1 * d, t), "1 dia");
  assert.equal(restante(t + 5 * h + 20 * min, t), "5 h e 20 min");
  assert.equal(restante(t + 2 * h, t), "2 h");
  assert.equal(restante(t + 12 * min, t), "12 min");
  assert.equal(restante(t + 20_000, t), "menos de 1 min");
  assert.equal(restante(t, t), "venceu");
  assert.equal(restante(t - 5, t), "venceu");
  assert.equal(restante(NaN, t), "venceu");
});

test("seloPiloto: com data traz o 'até', sem data (ou data torta) some o trecho", () => {
  assert.equal(seloPiloto("2027-01-31"), "Grátis · sem fins financeiros · demonstração · fase de testes até 31 de janeiro de 2027");
  for (const v of [null, undefined, "", "31/01/2027", "2027-13-45", 20270131]) assert.equal(seloPiloto(v), "Grátis · sem fins financeiros · demonstração · fase de testes", String(v));
  assert.equal(dataBr("2027-02-30") === null || typeof dataBr("2027-02-30") === "string", true);
});

test("#433 código de recuperação: o que falta ou sobra, em linha, antes de gastar uma tentativa", () => {
  assert.equal(erroCodigoRecuperacao("ABCD-EFGH-JK", 10, true), null);
  assert.equal(erroCodigoRecuperacao("", 10, false), "Digite um dos códigos que você guardou.");
  assert.equal(erroCodigoRecuperacao("ABCD-EFGH", 10, false), "Faltam 2 caracteres. O código tem 10.");
  assert.equal(erroCodigoRecuperacao("ABCD EFGH J", 10, false), "Falta 1 caractere. O código tem 10.");
  assert.equal(erroCodigoRecuperacao("ABCD-EFGH-JKM", 10, false), "Sobra 1 caractere. O código tem 10.");
  assert.equal(erroCodigoRecuperacao("ABCD-EFGH-JKMN", 10, false), "Sobram 2 caracteres. O código tem 10.");
  assert.match(erroCodigoRecuperacao("ABCD-EFGH-J!", 10, false)!, /só letras e números/);
});

test("quandoVence: dia e hora em pt-BR", () => assert.match(quandoVence(Date.UTC(2026, 11, 4, 15, 30)), /^\d{1,2} de dezembro às \d{2}:\d{2}$/));

test("erros com texto humano: nada de texto técnico do servidor", async () => {
  const { HttpError } = await import("../src/lib/api/index.ts");
  const e = (status: number, msg: string, code?: string) => new HttpError(msg, status, code ? { code } : null);
  assert.match(erroCadastro(e(409, "sem vagas na fase Piloto 2027", "sem_vagas")), /Acabaram as vagas/);
  assert.match(erroCadastro(e(403, "a verificação contra robôs falhou; tente de novo", "turnstile")), /robô/);
  assert.match(erroCadastro(e(429, "muitas tentativas; espere um pouco", "limite")), /Muitas tentativas/);
  assert.match(erroCadastro(e(429, "muitas tentativas no app; espere um pouco", "limite_global")), /Muitas tentativas/);
  assert.equal(erroCadastro(e(410, "Este convite não vale mais. Peça um novo.", "convite_invalido")), "Este convite não vale mais. Peça um novo.");
  assert.match(erroCadastro(e(403, "este convite é de outro e-mail", "convite_email")), /outro e-mail/);
  assert.match(erroCadastro(Object.assign(new Error("x"), { name: "NotAllowedError" })), /cancelou/);
  assert.match(erroCadastro(new Error("cancelado")), /cancelou/);
  assert.match(erroConferir(e(403, "confirme que você não é um robô", "turnstile")).texto, /robôs/);
  assert.equal(erroConferir(e(403, "confirme que você não é um robô", "turnstile")).robo, true);
  assert.match(erroConferir(e(403, "o primeiro acesso já foi feito")).texto, /já foi feito/);
  assert.match(erroConferir(e(429, "muitas tentativas", "limite")).texto, /Muitas tentativas/);
});

// ---- render de verdade ----
const CODIGO = "ABCD-EFGH-IJKL-MNOP";
const chamadas: { path: string; method?: string; body: any; headers?: Record<string, string> }[] = [];
const respostas = new Map<string, (b: any) => Response>();
(globalThis as any).fetch = async (path: string, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
  const body = init?.body ? JSON.parse(init.body) : null;
  chamadas.push({ path: String(path), method: init?.method, body, headers: init?.headers });
  const r = respostas.get(String(path));
  return r ? r(body) : Response.json({ error: "?" }, { status: 404 });
};
let UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const copiados: string[] = [];
const navegacoes: string[] = [];
Object.assign(nav.loc, { assign: (url: string) => { navegacoes.push(url); } });
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    onLine: true, serviceWorker: undefined,
    get userAgent() { return UA; },
    clipboard: { writeText: async (t: string) => { copiados.push(t); } },
    credentials: { create: async () => ({ id: "cred-ficticia", type: "public-key", response: { clientDataJSON: new ArrayBuffer(4), attestationObject: new ArrayBuffer(4), getTransports: () => ["internal"] } }) },
  },
});
(globalThis as any).PublicKeyCredential = class {};
(globalThis as any).window = globalThis; // temPasskey() procura PublicKeyCredential em `window`
const OPCOES = { challenge: "AAAA", user: { id: "AAAA", name: "x", displayName: "x" }, rp: { id: "localhost", name: "Ciclo" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }] };

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-cad-"));
  const out = join(dir, "cad.mjs");
  await build({
    stdin: { contents: `export { Cadastro } from "./src/screens/entrar/cadastro.tsx"; export { default as Entrar } from "./src/screens/entrar/index.tsx"; export { Reaceite } from "./src/screens/entrar/reaceite.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const tick = () => assentar(60);
const montados: No[] = [];
const montar = async (props: object, tela = M.Cadastro) => { const raiz = document.createElement("div") as unknown as No; montados.push(raiz); M.render(M.h(tela, props), raiz); await tick(); await tick(); return { raiz, fim: () => M.render(null, raiz) }; };
after(() => { for (const r of montados) M.render(null, r); }); // solta o setInterval da contagem do convite (senão o node não sai)
const botoes = (n: No) => n.todos().filter((e) => e.localName === "button");
const botao = (n: No, t: string) => botoes(n).find((b) => texto(b).startsWith(t)) ?? botoes(n).find((b) => b.getAttribute("aria-label") === t); // #433 Voltar e × são só ícone
// o DOM mínimo não envia o formulário ao clicar num botão submit: o Preact registra onSubmit como "Submit": o teste dispara o envio (o botão desabilitado não conta)
const enviar = (n: No, rotulo: string) => { const b = botao(n, rotulo)!; assert.ok(!b.hasAttribute("disabled"), `${rotulo} desabilitado`); b.parentNode!.todos(); let f: No | null = b; while (f && f.localName !== "form") f = f.parentNode; f!.dispatch("Submit"); };
const campos = (n: No) => n.todos().filter((e) => e.localName === "input");
const digitar = async (n: No, id: string, v: string) => { const c = campos(n).find((e) => e.getAttribute("id") === id)!; c.value = v; c.dispatch("input"); await tick(); };
const caixas = (n: No) => campos(n).filter((c) => c.getAttribute("type") === "checkbox");
/** No DOM mínimo, o Preact grava `checked` como atributo num nó novo e como propriedade num nó reaproveitado. */
const marcada = (c: No) => (c as any).checked === true || ((c as any).checked === undefined && c.getAttribute("checked") === "true");
/** #376 Hoje (itens novos desligados) o aceite tem só termos e privacidade + 18+; publicado, os 5 passos, com a saúde em tela própria. */
const { CATALOGO, ITENS_CONSENT } = await import("@ciclo/core/consentimento");
const PUBLICADO = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: ["aviso_saude", "saude_dados", "transferencia_internacional", "medicao_detalhada"].includes(i) || CATALOGO[i].vigente }])) as typeof CATALOGO;
const PASSOS_HOJE = ["Termos e privacidade", "Sua idade"];
const PASSOS_PUBLICADO = ["Termos e privacidade", "Seus dados de saúde", "Seus dados fora do Brasil", "Aviso de saúde", "Medição de uso"];
/** #433 a palavra de cada passo no topo ("Passo 1 de 3 · Termos"). */
const PALAVRA: Record<string, string> = { "Termos e privacidade": "Termos", "Sua idade": "Idade", "Seus dados de saúde": "Saúde", "Seus dados fora do Brasil": "Dados", "Aviso de saúde": "Aviso", "Medição de uso": "Medição" };
/** Em cada passo: nada marcado ao abrir; Continuar com algo faltando não avança e mostra em linha o que falta (#433: o botão não fica apagado); marcar (ou escolher) e seguir. */
async function passarAceite(raiz: No, titulos = PASSOS_HOJE, medicao: "Aceitar" | "Agora não" = "Agora não", cat = CATALOGO) {
  for (const [k, titulo] of titulos.entries()) {
    const t = texto(raiz);
    assert.ok(t.includes(titulo) && t.includes(`Passo 1 de 3 · ${PALAVRA[titulo]}`), `passo ${k + 1} ${titulo}: ${t.slice(0, 160)}`);
    assert.ok(!caixas(raiz).some(marcada), `${titulo}: caixa marcada ao abrir`);
    for (const c of caixas(raiz)) assert.equal(cat[c.getAttribute("data-item") as keyof typeof cat].vigente, true, `${titulo}: caixa de item desligado`);
    assert.ok(!/Marque para continuar|Escolha Aceitar/.test(texto(raiz)), `${titulo}: erro antes de tocar em Continuar`);
    enviar(raiz, "Continuar"); await tick();
    assert.ok(texto(raiz).includes(titulo), `${titulo}: avançou com caixa faltando`);
    assert.match(texto(raiz), titulo === "Medição de uso" ? /Escolha Aceitar ou Agora não para continuar/ : /Marque para continuar\./, `${titulo}: sem o erro em linha`);
    if (titulo !== "Medição de uso") assert.equal(caixas(raiz)[0].getAttribute("aria-invalid"), "true", `${titulo}: a caixa que falta não ficou inválida`);
    if (titulo === "Medição de uso") {
      assert.ok(botoes(raiz).filter((b) => b.getAttribute("aria-pressed") === "true").length === 0, "medição pré-escolhida");
      botao(raiz, medicao)!.click(); await tick();
    } else for (const c of caixas(raiz)) { (c as any).checked = true; c.dispatch("change"); await tick(); }
    enviar(raiz, "Continuar"); await tick();
  }
}
const preview = { reset: false, nome: "Bia", emailMascarado: "… @exemplo.com", por: "Dona Teste", expiresAt: Date.now() + 3 * 86_400_000 + 4 * 3_600_000 + 60_000, fimTestes: "2027-01-31" };

test("navegador de app (Instagram): só o aviso, sem formulário, sem chamar o servidor, e o Copiar link copia o link do convite", async () => {
  UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0.0 (iPhone14,5)";
  chamadas.length = 0; copiados.length = 0;
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, google: true, onSair() {} });
  const t = texto(raiz);
  assert.ok(t.includes("Para criar sua conta com segurança, abra este link no Safari (iPhone) ou no Chrome (Android)"), t);
  assert.ok(t.includes("toque em ••• → Abrir no navegador"), "dica do iPhone");
  assert.equal(campos(raiz).length, 0, "nenhum campo");
  assert.equal(raiz.todos().filter((e) => e.localName === "form").length, 0);
  assert.deepEqual(chamadas, [], "não gasta tentativa do convite");
  botao(raiz, "Copiar link")!.click(); await tick();
  assert.deepEqual(copiados, [`http://localhost:8791/#convite/${CODIGO}`]);
  assert.ok(texto(raiz).includes("Link copiado"));
  fim();
});

test("webview do Android: mesma tela, com a dica do Android", async () => {
  UA = "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36";
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, onSair() {} });
  assert.ok(texto(raiz).includes("Abrir no Chrome"));
  assert.ok(!texto(raiz).includes("Abrir no navegador"));
  fim();
});

test("#204 navegador de app sem sistema conhecido (so === null): só o texto geral, sem a dica do iPhone nem a do Android", async () => {
  UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Instagram 330.0.0.0.0";
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, onSair() {} });
  const t = texto(raiz);
  assert.ok(t.includes("abra este link no Safari (iPhone) ou no Chrome (Android)"), t);
  assert.ok(!t.includes("Abrir no navegador") && !t.includes("Abrir no Chrome"), "dica de um aparelho");
  assert.equal(raiz.todos().filter((e) => e.getAttribute("class") === "note").length, 0, "nenhuma nota de dica");
  fim();
});

test("#204 webview genérico do iOS (Gmail, sem Safari/): mesma tela, com a dica do iPhone", async () => {
  UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, onSair() {} });
  assert.ok(texto(raiz).includes("Você abriu o convite dentro de um app"), texto(raiz));
  assert.ok(texto(raiz).includes("Abrir no navegador"));
  assert.equal(campos(raiz).length, 0, "nenhum campo");
  fim();
});

test("sem permissão da área de transferência: mostra o link para copiar à mão (sem botão morto)", async () => {
  UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]";
  const nv = (globalThis as any).navigator, antes = nv.clipboard.writeText;
  nv.clipboard.writeText = async () => { throw new Error("negado"); };
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, onSair() {} });
  botao(raiz, "Copiar link")!.click(); await tick();
  const campo = campos(raiz)[0];
  assert.equal(campo.value, `http://localhost:8791/#convite/${CODIGO}`);
  nv.clipboard.writeText = antes; fim();
});

test("convite no Safari: selo, validade e cadastro com dica do domínio e campo de e-mail vazio", async () => {
  UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
  chamadas.length = 0;
  respostas.set("/auth/convite", () => Response.json(preview));
  respostas.set("/auth/register/options", () => Response.json({ challengeId: "c1", options: OPCOES }));
  respostas.set("/auth/register", () => Response.json({ codigos: ["AAAA-BBBB-CC", "DDDD-EEEE-FF"] }));
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, google: true, onSair() {} });
  let t = texto(raiz);
  assert.ok(t.includes("Seu treino, sua comida e seu descanso no mesmo lugar.") && t.includes("Convite para o piloto"), t.slice(0, 200));
  assert.ok(t.includes("Dona Teste convidou você, Bia."), "quem convidou");
  assert.ok(t.includes("Grátis · sem fins financeiros · demonstração · fase de testes até 31 de janeiro de 2027"), t);
  assert.ok(t.includes("O convite vale até"));
  assert.match(t, /Faltam 3 dias e 4 h/);
  assert.equal(raiz.todos().filter((e) => e.localName === "li").length, 3, "3 linhas do que o app faz");
  assert.equal(botoes(raiz).filter((b) => b.className.split(/\s+/).includes("pri")).length, 1, "um .pri só");
  assert.ok(botao(raiz, "Já tenho conta · Entrar"), "Já tenho conta");
  const seg = raiz.todos().find((e) => e.localName === "a" && texto(e) === "Por que é seguro")!;
  assert.equal(seg.getAttribute("href"), "#seguranca");
  assert.ok(!t.includes("sexo") && !t.includes("Sexo") && !/nascimento/i.test(t));

  enviar(raiz, "Aceitar o convite"); await tick();
  t = texto(raiz);
  assert.match(t, /Passo 1 de 3/);
  assert.ok(t.includes("… @exemplo.com"), "dica do domínio visível");
  assert.ok(!t.includes("bia@exemplo.com"), "endereço completo fora da prévia");
  const emails = campos(raiz).filter((c) => c.getAttribute("type") === "email");
  assert.equal(emails.length, 1);
  assert.equal(emails[0].value, "", "e-mail começa vazio");
  assert.ok(!raiz.todos().filter((e) => e.localName === "label").some((l) => /Sexo|Nascimento|CPF/i.test(texto(l))), "nenhum campo de sexo, nascimento ou CPF");
  assert.equal(caixas(raiz).length, 0, "#376 o aceite não fica mais junto dos dados da conta");
  assert.ok(!botao(raiz, "Continuar")!.hasAttribute("disabled"), "#433 Continuar não fica apagado");
  assert.ok(!/Digite o seu|Digite o e-mail que/.test(texto(raiz)), "erro antes de tocar em Continuar");
  enviar(raiz, "Continuar"); await tick(); await tick();
  t = texto(raiz);
  assert.ok(t.includes("Digite o e-mail que recebeu o convite.") && t.includes("Digite o seu sobrenome."), "#433 erro em linha em cada campo que falta");
  assert.ok(t.includes("Crie sua conta"), "avançou sem os dados");
  assert.equal(campos(raiz).find((c) => c.getAttribute("id") === "cad-email")!.getAttribute("aria-invalid"), "true");
  await digitar(raiz, "cad-sobre", "Teste");
  assert.match(texto(raiz), /Digite o e-mail que recebeu o convite/);
  assert.ok(!texto(raiz).includes("Digite o seu sobrenome."), "o erro do campo corrigido some");
  await digitar(raiz, "cad-email", "bia@exemplo.com");
  enviar(raiz, "Continuar"); await tick();

  // #376 passo da saúde: tela própria, só a caixa da saúde; voltar não perde o que já foi marcado
  await passarAceite(raiz);
  t = texto(raiz);
  assert.ok(t.includes("Como você quer entrar?"), t.slice(0, 200));
  const face = botao(raiz, "Criar conta com Face ID")!, google = botao(raiz, "Continuar com o Google")!;
  assert.ok(face && google);
  assert.ok(!face.hasAttribute("disabled") && !google.hasAttribute("disabled"));

  enviar(raiz, "Criar conta com Face ID"); await tick(); await tick();
  const opcoes = chamadas.find((c) => c.path === "/auth/register/options")!.body;
  assert.equal(opcoes.maior18, true);
  assert.equal(opcoes.convite, CODIGO);
  assert.equal(opcoes.email, "bia@exemplo.com");
  for (const k of ["sexo", "nascimento"]) assert.ok(!(k in opcoes), `${k} não vai mais no cadastro`);
  assert.ok(!("aceite" in opcoes), "#376 o corpo antigo (um clique para tudo) saiu");
  assert.deepEqual(opcoes.itens, { termos: true, privacidade: true, maior18: true }, "um item por caixa, só os em vigor (o servidor descarta o resto)");
  assert.ok(texto(raiz).includes("Guarde seus códigos de recuperação") && texto(raiz).includes("Conta criada"), "conta criada: códigos");
  for (const c of caixas(raiz)) { (c as any).checked = true; c.dispatch("change"); await tick(); }
  botao(raiz, "Continuar")!.click(); await tick();
  // #398 passo 2 de 3: Personalize o seu tema, Reishi marcado; Pular segue sem gravar
  assert.ok(texto(raiz).includes("Personalize o seu tema") && /Passo 2 de 3/.test(texto(raiz)));
  assert.ok(botao(raiz, "Pular") && botao(raiz, "Continuar com Reishi"));
  botao(raiz, "Pular")!.click(); await tick();
  assert.ok(!chamadas.some((c) => c.path === "/api/preferencias"), "Pular não grava");
  assert.ok(texto(raiz).includes("Adicione um 2º jeito de entrar"));
  assert.ok(botao(raiz, "Agora não"), "'Agora não' sempre visível");
  fim();
});

test("passkey cancelada vira texto humano e o convite vencido troca para o aviso final", async () => {
  respostas.set("/auth/convite", () => Response.json({ ...preview, expiresAt: Date.now() + 86_400_000 }));
  const nv = (globalThis as any).navigator, antes = nv.credentials.create;
  nv.credentials.create = async () => { throw Object.assign(new Error("x"), { name: "NotAllowedError" }); };
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, onSair() {} });
  enviar(raiz, "Aceitar o convite"); await tick();
  await digitar(raiz, "cad-email", "bia@exemplo.com");
  await digitar(raiz, "cad-sobre", "Teste"); enviar(raiz, "Continuar"); await tick();
  await passarAceite(raiz);
  enviar(raiz, "Criar conta com Face ID"); await tick(); await tick();
  assert.match(texto(raiz), /Você cancelou/);
  respostas.set("/auth/register/options", () => Response.json({ msg_humana: true, error: "Este convite não vale mais.", code: "convite_invalido" }, { status: 410 }));
  nv.credentials.create = antes;
  enviar(raiz, "Criar conta com Face ID"); await tick(); await tick();
  assert.match(texto(raiz), /Este convite não vale mais/);
  assert.ok(botao(raiz, "Voltar ao início"));
  fim();
});

test("criar com Google usa o endereço digitado junto com o convite", async () => {
  chamadas.length = 0; navegacoes.length = 0;
  const url = "https://accounts.google.com/o/oauth2/v2/auth?state=ficticio";
  respostas.set("/auth/convite", () => Response.json(preview));
  respostas.set("/auth/google/inicio", () => Response.json({ url }));
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, google: true, onSair() {}, catalogo: PUBLICADO });
  enviar(raiz, "Aceitar o convite"); await tick();
  await digitar(raiz, "cad-email", "bia@exemplo.com");
  await digitar(raiz, "cad-sobre", "Teste"); enviar(raiz, "Continuar"); await tick();
  await passarAceite(raiz, PASSOS_PUBLICADO, "Aceitar", PUBLICADO);
  botao(raiz, "Continuar com o Google")!.click(); await tick();
  const pedido = chamadas.find((c) => c.path === "/auth/google/inicio")!;
  assert.equal(pedido.method, "POST");
  assert.equal(pedido.body.intencao, "criar");
  assert.equal(pedido.body.email, "bia@exemplo.com");
  assert.equal(pedido.body.convite, CODIGO);
  assert.equal(pedido.body.maior18, true);
  assert.equal(pedido.body.itens.medicao_detalhada, true, "#376 Aceitar a medição vai como item opcional");
  assert.ok(!("aceite" in pedido.body));
  assert.deepEqual(navegacoes, [url]);
  fim();
});

test("login com Google pede Turnstile em 403 e reenvia o POST com o token", async () => {
  chamadas.length = 0; navegacoes.length = 0;
  const url = "https://accounts.google.com/o/oauth2/v2/auth?state=ficticio";
  let resolver: ((t: string) => void) | undefined;
  (globalThis as any).turnstile = { render: (_el: unknown, o: { callback: (t: string) => void }) => { resolver = o.callback; return "w1"; }, remove() {} };
  respostas.set("/auth/status", () => Response.json({ bootstrap: false, google: true, turnstile: "chave-ficticia" }));
  respostas.set("/auth/google/inicio", (b) => b.turnstile === "token-ficticio"
    ? Response.json({ url })
    : Response.json({ code: "turnstile" }, { status: 403 }));
  const { raiz, fim } = await montar({ route: { screen: "entrar", parts: [], query: {} } }, M.Entrar);
  botao(raiz, "Continuar com o Google")!.click(); await tick(); await tick();
  assert.match(texto(raiz), /Complete a verificação contra robôs/);
  assert.equal(raiz.porClasse("entrar-robo").length, 1);
  assert.ok(botao(raiz, "Continuar com o Google")!.hasAttribute("disabled"));
  assert.deepEqual(navegacoes, []);
  resolver!("token-ficticio"); await tick();
  botao(raiz, "Continuar com o Google")!.click(); await tick();
  assert.deepEqual(chamadas.filter((c) => c.path === "/auth/google/inicio").map(({ method, body }) => ({ method, body })), [
    { method: "POST", body: { intencao: "entrar" } },
    { method: "POST", body: { intencao: "entrar", turnstile: "token-ficticio" } },
  ]);
  assert.deepEqual(navegacoes, [url]);
  fim();
  delete (globalThis as any).turnstile;
});

test("login com Google mostra erros de limite e de rede e permite tentar de novo", async () => {
  navegacoes.length = 0;
  respostas.set("/auth/status", () => Response.json({ bootstrap: false, google: true, turnstile: null }));
  respostas.set("/auth/google/inicio", () => Response.json({ code: "limite_global" }, { status: 429 }));
  const { raiz, fim } = await montar({ route: { screen: "entrar", parts: [], query: {} } }, M.Entrar);
  botao(raiz, "Continuar com o Google")!.click(); await tick();
  assert.match(texto(raiz), /Muitas tentativas agora/);
  respostas.set("/auth/google/inicio", () => { throw new TypeError("Falha de rede"); });
  botao(raiz, "Continuar com o Google")!.click(); await tick();
  assert.match(texto(raiz), /Confira a conexão com a internet/);
  assert.deepEqual(navegacoes, []);
  assert.ok(!botao(raiz, "Continuar com o Google")!.hasAttribute("disabled"));
  fim();
});

test("login com Google: URL de origem inesperada na resposta de início não navega e a tela fica no login (#221)", async () => {
  respostas.set("/auth/status", () => Response.json({ bootstrap: false, google: true, turnstile: null }));
  const { raiz, fim } = await montar({ route: { screen: "entrar", parts: [], query: {} } }, M.Entrar);
  for (const url of ["https://accounts.google.com.exemplo.test/o/oauth2/v2/auth", "http://accounts.google.com/o/oauth2/v2/auth", "https://exemplo.test/phishing", "javascript:alert(1)", "", null, 42]) {
    navegacoes.length = 0; chamadas.length = 0;
    respostas.set("/auth/google/inicio", () => Response.json({ url }));
    botao(raiz, "Continuar com o Google")!.click(); await tick(); await tick();
    assert.equal(chamadas.filter((c) => c.path === "/auth/google/inicio").length, 1, `o mock de início precisa ser chamado 1 vez com ${JSON.stringify(url)}`);
    assert.deepEqual(navegacoes, [], `location.assign não pode ser chamado com ${JSON.stringify(url)}`);
    assert.match(texto(raiz), /Não deu para abrir o Google\. Tente de novo\./);
    assert.ok(botao(raiz, "Continuar com o Google"), "segue no login com o botão do Google");
    assert.ok(!botao(raiz, "Continuar com o Google")!.hasAttribute("disabled"), "dá para tentar de novo");
  }
  // controle: com uma URL válida o mesmo caminho navega, o que prova que o teste exercita o fluxo
  const valida = "https://accounts.google.com/o/oauth2/v2/auth?client_id=ficticio";
  navegacoes.length = 0; chamadas.length = 0;
  respostas.set("/auth/google/inicio", () => Response.json({ url: valida }));
  botao(raiz, "Continuar com o Google")!.click(); await tick(); await tick();
  assert.equal(chamadas.filter((c) => c.path === "/auth/google/inicio").length, 1);
  assert.deepEqual(navegacoes, [valida]);
  fim();
});

test("dono, passo do código: confere no servidor antes de avançar; ok:false fica no passo com a mensagem; dica de 16 caracteres", async () => {
  chamadas.length = 0;
  let ok = false;
  respostas.set("/auth/setup/conferir", () => Response.json({ ok }));
  const { raiz, fim } = await montar({ modo: "dono", siteKey: null, onSair() {} });
  assert.ok(texto(raiz).includes("O código tem pelo menos 16 caracteres"));
  await digitar(raiz, "cad-setup", "codigo-ficticio-com-16-ou-mais");
  await digitar(raiz, "cad-email", "dono@exemplo.com");
  enviar(raiz, "Continuar"); await tick(); await tick();
  assert.deepEqual(chamadas.map((c) => c.path), ["/auth/setup/conferir"]);
  assert.deepEqual(chamadas[0].body, { setup: "codigo-ficticio-com-16-ou-mais", email: "dono@exemplo.com" });
  assert.match(texto(raiz), /Código ou e-mail não conferem/);
  assert.ok(texto(raiz).includes("Código de configuração"), "não avançou");
  ok = true;
  enviar(raiz, "Continuar"); await tick(); await tick();
  assert.ok(texto(raiz).includes("Crie sua conta"), "avançou para a conta");
  assert.ok(texto(raiz).includes("dono@exemplo.com"));
  fim();
});

test("dono: limite (429) do conferir vira texto humano e o passo não avança", async () => {
  respostas.set("/auth/setup/conferir", () => Response.json({ msg_humana: true, error: "muitas tentativas; espere um pouco", code: "limite" }, { status: 429 }));
  const { raiz, fim } = await montar({ modo: "dono", siteKey: null, onSair() {} });
  await digitar(raiz, "cad-setup", "codigo-ficticio-com-16-ou-mais");
  await digitar(raiz, "cad-email", "dono@exemplo.com");
  enviar(raiz, "Continuar"); await tick(); await tick();
  assert.match(texto(raiz), /Muitas tentativas agora/);
  assert.ok(texto(raiz).includes("Código de configuração"));
  fim();
});

test("dono com Turnstile exigido no código: o token também vai na criação da conta (register/options)", async () => {
  chamadas.length = 0;
  (globalThis as any).turnstile = { render: (_el: unknown, o: { callback: (t: string) => void }) => { setTimeout(() => o.callback("token-ficticio"), 0); return "w1"; }, remove() {} };
  let exigir = true;
  respostas.set("/auth/setup/conferir", () => exigir ? Response.json({ msg_humana: true, error: "confirme que você não é um robô", code: "turnstile" }, { status: 403 }) : Response.json({ ok: true }));
  respostas.set("/auth/register/options", () => Response.json({ challengeId: "c1", options: OPCOES }));
  respostas.set("/auth/register", () => Response.json({ codigos: ["AAAA-BBBB-CC"] }));
  const { raiz, fim } = await montar({ modo: "dono", siteKey: "chave-ficticia", onSair() {} });
  await digitar(raiz, "cad-setup", "codigo-ficticio-com-16-ou-mais");
  await digitar(raiz, "cad-email", "dono@exemplo.com");
  enviar(raiz, "Continuar"); await tick(); await tick();
  assert.match(texto(raiz), /verificação contra robôs/);
  exigir = false;
  enviar(raiz, "Continuar"); await tick(); await tick();
  assert.equal(chamadas.filter((c) => c.path === "/auth/setup/conferir")[1].body.turnstile, "token-ficticio");
  assert.ok(texto(raiz).includes("Crie sua conta"), "avançou para a conta");
  await digitar(raiz, "cad-nome", "Dona"); await digitar(raiz, "cad-sobre", "Teste"); enviar(raiz, "Continuar"); await tick();
  await passarAceite(raiz);
  assert.ok(texto(raiz).includes("Como você quer entrar?"));
  enviar(raiz, "Criar conta com Face ID"); await tick(); await tick();
  const o = chamadas.find((c) => c.path === "/auth/register/options")!.body;
  assert.equal(o.turnstile, "token-ficticio", "sem o token o servidor recusa e o dono fica travado");
  assert.equal(o.setup, "codigo-ficticio-com-16-ou-mais");
  fim();
  delete (globalThis as any).turnstile;
});

test("app instalado (#320): Bem-vindo de volta traz Tenho um convite como botão secundário; o formulário recebe o foco no campo de código", async () => {
  const g = globalThis as any, antes = g.matchMedia;
  g.matchMedia = (q: string) => ({ matches: q.includes("standalone"), addEventListener() {}, removeEventListener() {} });
  respostas.set("/auth/status", () => Response.json({ bootstrap: false, google: false, turnstile: null }));
  const focados: string[] = [], focoOriginal = No.prototype.focus;
  No.prototype.focus = function (this: No) { focados.push(this.getAttribute("id") ?? ""); };
  try {
    const { raiz, fim } = await montar({ route: { screen: "entrar", parts: [], query: {} } }, M.Entrar);
    assert.match(texto(raiz), /Bem-vindo de volta/);
    const b = botao(raiz, "Tenho um convite")!;
    assert.ok(b, "sem o botão de convite no bem-vindo de volta");
    assert.ok(b.className.split(/\s+/).includes("texto"), "secundário, não o primário");
    assert.ok(!/vagas|Acesso só por convite/.test(texto(raiz)), "sem o bloco de vagas");
    b.click(); await tick();
    assert.ok(campos(raiz).some((c) => c.getAttribute("id") === "en-conv"), "o formulário do convite abriu");
    assert.ok(focados.includes("en-conv"), "o foco não foi para o campo do código");
    fim();
  } finally { No.prototype.focus = focoOriginal; g.matchMedia = antes; }
});

// ---- #376 aceite em passos e re-aceite ----
const ateOAceite = async (cat?: typeof CATALOGO) => {
  respostas.set("/auth/convite", () => Response.json(preview));
  const m = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, onSair() {}, ...(cat ? { catalogo: cat } : {}) });
  enviar(m.raiz, "Aceitar o convite"); await tick();
  await digitar(m.raiz, "cad-email", "bia@exemplo.com"); await digitar(m.raiz, "cad-sobre", "Teste");
  enviar(m.raiz, "Continuar"); await tick();
  return m;
};
const marcarTodas = async (raiz: No) => { for (const c of caixas(raiz)) { (c as any).checked = true; c.dispatch("change"); await tick(); } };

test("#376 hoje (saúde desligada): nenhuma caixa de item desligado; a frase da saúde vai na caixa dos termos, que o servidor grava", async () => {
  const { raiz, fim } = await ateOAceite();
  assert.deepEqual(caixas(raiz).map((c) => c.getAttribute("data-item")), ["termos", "privacidade"]);
  const rotulos = caixas(raiz).map((c) => texto(c.parentNode!));
  assert.equal(rotulos[0], "Li e aceito os Termos do piloto, e consinto com o uso dos meus dados de saúde para montar o meu treino");
  assert.equal(rotulos[1], "Li e aceito a Política de privacidade");
  assert.match(texto(raiz), /Sem este aceite a conta não é criada\. Para retirar este aceite, é preciso apagar a conta\./, "A-d: termos não se revogam sozinhos");
  assert.ok(!/bloqueado nesta conta/.test(texto(raiz)), "o efeito de item revogável não aparece nos Termos");
  assert.ok(!texto(raiz).includes("Seus dados fora do Brasil") && !texto(raiz).includes("Medição de uso"));
  await marcarTodas(raiz); enviar(raiz, "Continuar"); await tick();
  assert.ok(texto(raiz).includes("Sua idade"));
  assert.deepEqual(caixas(raiz).map((c) => c.getAttribute("data-item")), ["maior18"]);
  fim();
});

test("#376 publicado: a saúde ganha tela própria e sai da caixa dos termos; cada passo tem Voltar sem perder o que foi marcado", async () => {
  const { raiz, fim } = await ateOAceite(PUBLICADO);
  assert.equal(texto(caixas(raiz)[0].parentNode!), "Li e aceito os Termos do piloto", "ligada a saúde, a frase sai dos termos");
  await marcarTodas(raiz); enviar(raiz, "Continuar"); await tick();
  assert.ok(texto(raiz).includes("Seus dados de saúde") && texto(raiz).includes("Passo 1 de 3 · Saúde"));
  assert.deepEqual(caixas(raiz).map((c) => texto(c.parentNode!)), [CATALOGO.saude_dados.rotulo], "só a caixa da saúde, com o rótulo selado");
  assert.match(texto(raiz), /Sem este aceite a conta não é criada/);
  botao(raiz, "Voltar")!.click(); await tick();
  assert.ok(texto(raiz).includes("Termos e privacidade"));
  assert.ok(caixas(raiz).every(marcada), "voltar manteve o que foi marcado");
  enviar(raiz, "Continuar"); await tick();
  await marcarTodas(raiz); enviar(raiz, "Continuar"); await tick();
  const t = texto(raiz);
  assert.ok(t.includes("Cloudflare") && t.includes("Estados Unidos"), "transferência nomeia quem recebe e o país");
  assert.ok(/riscos/i.test(t), "riscos em linguagem simples");
  assert.deepEqual(caixas(raiz).map((c) => texto(c.parentNode!)), [CATALOGO.transferencia_internacional.rotulo]);
  fim();
});

test("#376 o × do cadastro pede confirmação antes de sair (o progresso se perde)", async () => {
  respostas.set("/auth/convite", () => Response.json(preview));
  let saiu = 0;
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, onSair() { saiu++; } });
  assert.ok(!botoes(raiz).some((b) => b.getAttribute("aria-label") === "Sair do cadastro"), "#433 o convite sai por 'Já tenho conta · Entrar', sem ×");
  enviar(raiz, "Aceitar o convite"); await tick();
  const x = botoes(raiz).find((b) => b.getAttribute("aria-label") === "Sair do cadastro")!;
  assert.ok(x, "sem o ×");
  x.click(); await tick();
  assert.match(texto(raiz), /O que você preencheu e marcou se perde/);
  assert.equal(saiu, 0, "o × sozinho não sai");
  botao(raiz, "Continuar o cadastro")!.click(); await tick();
  assert.ok(!/se perde/.test(texto(raiz)));
  x.click(); await tick();
  botao(raiz, "Sair e perder o progresso")!.click(); await tick();
  assert.equal(saiu, 1);
  fim();
});

const CONSENTS = (pend: string[]) => Response.json({ pendentes: pend, aceitePendente: pend.length > 0, itens: [
  { item: "termos", estado: "aceito", versaoVigente: "2026-12-12", mudou: ["Linha fictícia do que mudou 1.", "Linha fictícia do que mudou 1."] },
  { item: "privacidade", estado: "aceito", versaoVigente: "2026-12-12", mudou: [] },
  { item: "saude_dados", estado: "revogado", versaoVigente: "2026-12-12", mudou: [], caixa: "Caixa fictícia que veio do servidor" },
  { item: "transferencia_internacional", estado: "nunca", versaoVigente: "2026-12-12", mudou: [], operadores: [{ nome: "Operadora Fictícia", pais: "País Fictício", para: "teste" }] },
] });
const CONTA = (id: string) => () => Response.json({ account: { id, role: "user" } });

test("#376 re-aceite: o que mudou por item, link para cada texto, uma caixa por pendente; vão só os pendentes, com a versão exibida e a conta da tela", async () => {
  chamadas.length = 0;
  let pend = ["termos", "saude_dados"];
  respostas.set("/api/account", CONTA("u-ficticia-1"));
  respostas.set("/api/account/consents", () => CONSENTS(pend));
  respostas.set("/api/account/consent", () => { pend = []; return Response.json({ ok: true, pendentes: [] }); });
  const recargas: string[] = []; const reload = nav.loc.reload; nav.loc.reload = () => { recargas.push(nav.loc.hash); };
  const { raiz, fim } = await montar({ volta: "#comida" }, M.Reaceite);
  const t = texto(raiz);
  assert.equal((t.match(/Linha fictícia do que mudou 1\./g) ?? []).length, 2, "linhas iguais não somem (key pelo índice)");
  assert.ok(t.includes("Você retirou este consentimento"), "por que a saúde voltou a ser pedida");
  assert.ok(t.includes("Termos do piloto"), "o título usa o nome do catálogo");
  assert.ok(!t.includes("Seus dados de saúde") || t.includes("Peso, medidas"));
  const links = raiz.todos().filter((e) => e.localName === "a" && texto(e) === "Ler o texto completo").map((a) => a.getAttribute("href"));
  assert.deepEqual(links, ["#termos", "#privacidade?secao=dados"], "todo pendente tem link para o texto");
  assert.equal(caixas(raiz).length, 2);
  assert.equal(texto(caixas(raiz)[1].parentNode!), "Caixa fictícia que veio do servidor", "vale o texto da caixa que veio da API, não o do pacote");
  assert.ok(!caixas(raiz).some(marcada), "nada pré-marcado");
  assert.ok(botao(raiz, "Aceitar e continuar")!.hasAttribute("disabled"));
  const exportar = raiz.todos().find((e) => e.localName === "a" && texto(e) === "Exportar meus dados");
  assert.ok(exportar && botao(raiz, "Apagar minha conta"), "dá para exportar e apagar sem aceitar");
  assert.equal(exportar!.getAttribute("href"), "/api/account/export?conta=u-ficticia-1", "o export vai amarrado à conta que abriu a tela");
  assert.match(texto(raiz), /o app fica bloqueado nesta conta/);
  (caixas(raiz)[0] as any).checked = true; caixas(raiz)[0].dispatch("change"); await tick();
  assert.ok(botao(raiz, "Aceitar e continuar")!.hasAttribute("disabled"), "uma caixa não aceita a outra");
  assert.match(texto(raiz), /Falta: marcar 1 item/);
  (caixas(raiz)[1] as any).checked = true; caixas(raiz)[1].dispatch("change"); await tick();
  enviar(raiz, "Aceitar e continuar"); await tick(); await tick();
  const post = chamadas.find((c) => c.path === "/api/account/consent")!;
  assert.equal(post.method, "POST");
  assert.deepEqual(post.body, { itens: { termos: true, saude_dados: true }, versoes: { termos: "2026-12-12", saude_dados: "2026-12-12" }, controle: "reaceite" });
  assert.equal(post.headers?.["X-Ciclo-Conta"], "u-ficticia-1", "a conta que abriu a tela");
  assert.deepEqual(recargas, ["#comida"], "volta para a rota de origem");
  nav.loc.reload = reload; fim();
});

test("#376 re-aceite: versão mudou (409) relê e pede de novo; outra conta no cookie (409 conta_mudou) avisa e não reenvia; sem resposta não afirma nada", async () => {
  chamadas.length = 0;
  respostas.set("/api/account", CONTA("u-ficticia-1"));
  respostas.set("/api/account/consents", () => CONSENTS(["termos"]));
  respostas.set("/api/account/consent", () => Response.json({ error: "x", code: "versao_mudou", mudaram: ["termos"] }, { status: 409 }));
  const { raiz, fim } = await montar({ volta: "#hoje" }, M.Reaceite);
  const marcar1 = async () => { (caixas(raiz)[0] as any).checked = true; caixas(raiz)[0].dispatch("change"); await tick(); };
  await marcar1(); enviar(raiz, "Aceitar e continuar"); await tick(); await tick();
  assert.match(texto(raiz), /O texto mudou enquanto você lia/);
  assert.ok(!caixas(raiz).some(marcada), "pede de novo: caixa desmarcada");
  assert.equal(chamadas.filter((c) => c.path === "/api/account/consents").length, 2, "releu");
  respostas.set("/api/account/consent", () => { throw new TypeError("rede caiu"); });
  await marcar1(); enviar(raiz, "Aceitar e continuar"); await tick(); await tick();
  assert.match(texto(raiz), /Não deu para confirmar se o aceite foi gravado/);
  assert.ok(!/nada foi gravado/.test(texto(raiz)));
  respostas.set("/api/account/consent", () => Response.json({ error: "x", code: "conta_mudou" }, { status: 409 }));
  await marcar1(); enviar(raiz, "Aceitar e continuar"); await tick(); await tick();
  assert.match(texto(raiz), /Outra aba entrou em outra conta/);
  const n = chamadas.filter((c) => c.path === "/api/account/consent").length;
  assert.ok(!botao(raiz, "Aceitar e continuar"), "não dá para reenviar por esta tela");
  assert.equal(chamadas.filter((c) => c.path === "/api/account/consent").length, n);
  fim();
});

test("#376 re-aceite: erro ao abrir = Tentar de novo; pendente desconhecido = Atualize o app (com exportar e apagar); sem pendente = Tudo em dia", async () => {
  respostas.set("/api/account", CONTA("u-ficticia-1"));
  respostas.set("/api/account/consents", () => Response.json({ error: "x" }, { status: 500 }));
  const a = await montar({ volta: "#hoje" }, M.Reaceite);
  assert.match(texto(a.raiz), /Não deu para abrir o que mudou/);
  respostas.set("/api/account/consents", () => Response.json({ pendentes: ["item_do_futuro"], itens: [] }));
  botao(a.raiz, "Tentar de novo")!.click(); await tick(); await tick();
  assert.match(texto(a.raiz), /Atualize o app/);
  assert.ok(!/Tudo em dia/.test(texto(a.raiz)));
  assert.ok(botao(a.raiz, "Recarregar o app") && botao(a.raiz, "Apagar minha conta"));
  a.fim();
  respostas.set("/api/account/consents", () => Response.json({ pendentes: [], itens: [] }));
  const b = await montar({ volta: "#hoje" }, M.Reaceite);
  assert.match(texto(b.raiz), /Tudo em dia/);
  b.fim();
});

test("#376 re-aceite: operadores e país vêm da API (versão pendente no servidor); o aviso de saúde abre a seção do texto certo", async () => {
  respostas.set("/api/account", CONTA("u-ficticia-1"));
  respostas.set("/api/account/consents", () => CONSENTS(["transferencia_internacional", "aviso_saude"]));
  const { raiz, fim } = await montar({ volta: "#hoje" }, M.Reaceite);
  const t = texto(raiz);
  assert.ok(t.includes("Operadora Fictícia: País Fictício. Para teste."), t.slice(0, 300));
  assert.ok(!t.includes("Cloudflare"), "o operador do pacote local não aparece quando a API mandou outro");
  const links = raiz.todos().filter((e) => e.localName === "a" && texto(e) === "Ler o texto completo").map((a) => a.getAttribute("href"));
  assert.deepEqual(links, ["#termos?secao=saude", "#privacidade?secao=operadores"], "na ordem do catálogo");
  fim();
});

test("#376/#433 códigos de recuperação: o × só leva ao app depois de marcar 'Já guardei os códigos' (a conta já existe, nada é apagado)", async () => {
  chamadas.length = 0;
  respostas.set("/auth/convite", () => Response.json(preview));
  respostas.set("/auth/register/options", () => Response.json({ challengeId: "c1", options: OPCOES }));
  respostas.set("/auth/register", () => Response.json({ codigos: ["AAAA-BBBB-CC", "DDDD-EEEE-FF"] }));
  const recargas: string[] = []; const reload = nav.loc.reload; nav.loc.reload = () => { recargas.push(nav.loc.hash); };
  let saiu = 0;
  const { raiz, fim } = await montar({ modo: "convite", codigo: CODIGO, siteKey: null, onSair() { saiu++; } });
  enviar(raiz, "Aceitar o convite"); await tick();
  await digitar(raiz, "cad-email", "bia@exemplo.com"); await digitar(raiz, "cad-sobre", "Teste"); enviar(raiz, "Continuar"); await tick();
  await passarAceite(raiz);
  enviar(raiz, "Criar conta com Face ID"); await tick(); await tick();
  assert.ok(texto(raiz).includes("Guarde seus códigos de recuperação"));
  const blocos = raiz.todos().filter((e) => e.getAttribute("class") === "en-cod").map((e) => e.getAttribute("aria-label"));
  assert.deepEqual(blocos, ["AAAA-BBBB-CC", "DDDD-EEEE-FF"], "os códigos em blocos, com o código inteiro para o leitor de tela");
  assert.ok(!botoes(raiz).some((b) => b.getAttribute("aria-label") === "Sair do cadastro"), "o × de sair do cadastro não existe depois da conta criada");
  const x = () => botoes(raiz).find((b) => (b.getAttribute("aria-label") ?? "").startsWith("Fechar e abrir o app"))!;
  assert.ok(x(), "sem o × nos códigos");
  x().click(); await tick();
  assert.deepEqual(recargas, [], "fechou sem marcar");
  assert.match(texto(raiz), /Marque para continuar/, "tocar antes de marcar explica o que falta");
  botao(raiz, "Continuar")!.click(); await tick();
  assert.ok(texto(raiz).includes("Guarde seus códigos de recuperação"), "Continuar também espera a caixa");
  const c = caixas(raiz).find((e) => texto(e.parentNode!) === "Já guardei os códigos")!;
  assert.ok(!marcada(c), "nada pré-marcado");
  (c as any).checked = true; c.dispatch("change"); await tick();
  x().click(); await tick();
  assert.deepEqual(recargas, ["#hoje"], "leva ao app");
  assert.equal(saiu, 0, "não volta ao início nem apaga nada");
  assert.ok(!chamadas.some((x) => x.method === "DELETE"), "nada apagado");
  nav.loc.reload = reload; fim();
});
