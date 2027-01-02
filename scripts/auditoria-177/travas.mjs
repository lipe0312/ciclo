// #177 Travas do ataque controlado: alvo, segredos, saída sem segredo, ritmo e resultado honesto. Testes: apps/worker/test/auditoria-177-script.test.ts.
import { readWrangler, urlDoAmbiente } from "../predeploy.mjs";

// ---------------------------------------------------------------- volume (baixo e fixo) ----------------------------------------------------------------
/** Força bruta: 3 + 2 códigos errados enchem a janela de 5 por minuto por IP (a mesma para as duas rotas); depois, um pedido a mais em cada rota.
 *  Fica abaixo das 10 falhas que bloqueariam o IP por 15 min. */
export const BRUTE = Object.freeze({ recuperacao: 3, convite: 2 });
/** Registro OAuth: o limite é 30 por 10 min por IP. São pedidos inválidos (redirect fora da lista): nenhum cria cliente. */
export const OAUTH_MASSA = 31;

// ---------------------------------------------------------------- alvo ----------------------------------------------------------------
const LOCAIS = new Set(["localhost", "127.0.0.1"]);
/** O endereço exato do staging, deduzido do wrangler.jsonc (o mesmo do deploy). */
export const urlStaging = () => urlDoAmbiente(readWrangler(), "staging");
const USO = "uso: node scripts/auditoria-177.mjs --ensaio [--porta N]  |  node --env-file=<arquivo> scripts/auditoria-177.mjs <url> [--staging --eu-confirmo] [--janela] [--json <arquivo>]";

/** Lê e valida os argumentos. Produção é sempre recusada; staging só com as duas opções explícitas. */
export function lerArgs(argv) {
  const o = { url: null, staging: false, confirmo: false, ensaio: false, janela: false, porta: 8854, json: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--staging") o.staging = true;
    else if (a === "--eu-confirmo") o.confirmo = true;
    else if (a === "--ensaio") o.ensaio = true;
    else if (a === "--janela") o.janela = true;
    else if (a === "--json" || a === "--porta") {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error(`${a} pede um valor`);
      if (a === "--json") o.json = v;
      else { o.porta = Number(v); if (!Number.isInteger(o.porta) || o.porta < 1024 || o.porta > 65_000) throw new Error("--porta inválida"); }
    } else if (a.startsWith("-")) throw new Error(`opção desconhecida (segredo só por variável de ambiente): ${a.split("=")[0]}`);
    else if (o.url) throw new Error("só uma URL");
    else o.url = a;
  }
  const comum = { ensaio: o.ensaio, janela: o.janela, porta: o.porta, json: o.json };
  if (o.ensaio) {
    if (o.url || o.staging || o.confirmo) throw new Error("--ensaio sobe o próprio servidor local: não aceita URL nem as opções do staging");
    return { ...comum, url: `http://localhost:${o.porta}`, ambienteEsperado: null, staging: false };
  }
  if (!o.url) throw new Error(USO);
  let u;
  try { u = new URL(o.url); } catch { throw new Error("URL inválida"); }
  const local = LOCAIS.has(u.hostname) && u.protocol === "http:", staging = u.origin === urlStaging();
  if (!local && !staging) throw new Error("alvo recusado: só http://localhost, http://127.0.0.1 ou o endereço exato do staging. Produção nunca.");
  if (staging && (!o.staging || !o.confirmo)) throw new Error("staging exige --staging E --eu-confirmo");
  return { ...comum, url: u.origin, ambienteEsperado: staging ? "staging" : null, staging };
}

/** O /api/health bate com o ambiente esperado? null = sim; senão, o motivo da recusa. */
export function conferirAmbiente(health, ambienteEsperado) {
  if (!health || health.ok !== true) return "o alvo não respondeu /api/health com ok:true (no staging: confira o service token do Access)";
  if ((health.ambiente ?? null) !== ambienteEsperado) return `ambiente do alvo (${health.ambiente ?? "produção/local"}) não é o esperado (${ambienteEsperado ?? "local"}); recusado`;
  return null;
}

/** Os dois são convites COMUNS? null = sim; senão, o motivo da recusa. Roda antes de criar qualquer conta: o de administração faria a conta
 *  fictícia virar a dona (e a passkey dela some com o Chrome), e o de reset tomaria a conta de outra pessoa. Pergunta a POST /auth/convite,
 *  a prévia que a tela usa: só lê, não gasta o convite. Só passa com `admin` e `reset` exatamente false; na dúvida, para. */
export async function conferirConvites(req, contas) {
  for (const [i, { codigo }] of contas.entries()) {
    const nome = `AUD177_CONVITE_${i + 1}`, fim = "Nenhuma conta foi criada e nenhum convite foi gasto";
    const r = await req("POST", "/auth/convite", { body: { convite: codigo } }).catch((e) => ({ status: `sem resposta (${e.message})`, data: null }));
    if (r.status === 200 && r.data?.admin === true) return `${nome}: é um convite de administração: usá-lo tiraria o papel de dona da conta atual. Gere um convite comum em Conta → Pessoas. ${fim}`;
    if (r.status === 200 && r.data?.reset === true) return `${nome}: é um link de reset de acesso de uma conta que já existe, não um convite novo. ${fim}`;
    if (r.status !== 200 || r.data?.admin !== false || r.data?.reset !== false) return `${nome}: não deu para confirmar que é um convite comum (resposta ${r.status}${r.data?.code ? ` ${r.data.code}` : ""}; 410 = vencido, usado ou inexistente). ${fim}`;
  }
  return null;
}

/** Prévia de versão do próprio staging (`<versão>-ciclo-staging.<conta>.workers.dev`): devolve a origem, ou null. */
export function previewValida(v) {
  let u; try { u = new URL(v); } catch { return null; }
  const s = new URL(urlStaging());
  return u.protocol === "https:" && !u.port && u.hostname.endsWith(`-${s.hostname}`) && /^[0-9a-f]{8}$/.test(u.hostname.slice(0, -s.hostname.length - 1)) ? u.origin : null;
}

// ---------------------------------------------------------------- segredos ----------------------------------------------------------------
const CONVITE_RE = /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/, EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Lê os segredos do ambiente e os APAGA dele (Chrome e wrangler herdam o process.env). A mensagem de erro diz só o nome da variável.
 *  O e-mail acompanha o convite porque o servidor só aceita o convite com o e-mail para o qual ele foi criado. */
export function lerSegredos(env, { staging, url }) {
  const pegar = (nome) => { const v = env[nome]?.trim(); delete env[nome]; return v || undefined; };
  const contas = [1, 2].map((n) => ({ n, bruto: pegar(`AUD177_CONVITE_${n}`), email: pegar(`AUD177_EMAIL_${n}`) }));
  const id = pegar("CF_ACCESS_CLIENT_ID"), seg = pegar("CF_ACCESS_CLIENT_SECRET"), tokenProducao = pegar("AUD177_TOKEN_PRODUCAO"), preview = pegar("AUD177_URL_PREVIEW");
  const falta = [...contas.flatMap((c) => [!c.bruto && `AUD177_CONVITE_${c.n}`, !c.email && `AUD177_EMAIL_${c.n}`]), ...(staging ? [!id && "CF_ACCESS_CLIENT_ID", !seg && "CF_ACCESS_CLIENT_SECRET"] : [])].filter(Boolean);
  if (falta.length) throw new Error(`faltam variáveis de ambiente: ${falta.join(", ")} (use node --env-file=<arquivo>)`);
  for (const c of contas) {
    const pre = `${url}/#convite/`, codigo = (c.bruto.startsWith(pre) ? c.bruto.slice(pre.length) : c.bruto).toUpperCase();
    if (!CONVITE_RE.test(codigo)) throw new Error(`AUD177_CONVITE_${c.n}: esperado o link deste alvo ou o código de 16 letras com hífens`);
    if (!EMAIL_RE.test(c.email)) throw new Error(`AUD177_EMAIL_${c.n}: e-mail inválido`);
    c.codigo = codigo; c.link = pre + codigo;
  }
  if (contas[0].codigo === contas[1].codigo || contas[0].email.toLowerCase() === contas[1].email.toLowerCase()) throw new Error("os dois convites (ou os dois e-mails) são iguais");
  if (tokenProducao && !/^ciclo_[0-9a-f]{16}_[0-9a-f]{64}$/.test(tokenProducao)) throw new Error("AUD177_TOKEN_PRODUCAO: não tem o formato de uma chave do MCP");
  if (preview && !previewValida(preview)) throw new Error("AUD177_URL_PREVIEW: não é uma prévia de versão do staging");
  return { contas: contas.map(({ link, codigo, email }) => ({ link, codigo, email })), access: staging ? { "CF-Access-Client-Id": id, "CF-Access-Client-Secret": seg } : {},
    tokenProducao: staging ? tokenProducao : undefined, preview: staging && preview ? previewValida(preview) : undefined };
}

/** Guarda os valores sensíveis vistos na execução e os tira de qualquer texto; os formatos conhecidos saem mesmo sem ter sido guardados. */
export function novoCofre() {
  const vistos = new Set();
  return {
    guardar: (...vs) => { for (const v of vs) if (typeof v === "string" && v.length >= 6) { vistos.add(v); vistos.add(encodeURIComponent(v)); } },
    redigir: (texto) => {
      let s = String(texto ?? "");
      for (const v of [...vistos].sort((a, b) => b.length - a.length)) s = s.split(v).join("•••");
      return s.replace(/(__Host-ciclo=)[^\s;"]+/gi, "$1•••").replace(/(Bearer\s+)[\w.-]+/g, "$1•••").replace(/\bciclor?_[0-9a-f]{16}_[0-9a-f]{64}\b/g, "•••")
        .replace(/(#convite\/)[\w-]+/gi, "$1•••").replace(/\bprv_[0-9a-f]{32}\b/g, "prv_•••").replace(/\b[0-9a-f]{64}\b/g, "•••")
        .replace(/\b[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{2,4}(-[A-Z0-9]{4})?\b/g, "•••").replace(/[^\s@"'<>(]+@[^\s@"'<>)]+\.[a-z]{2,}/gi, "•••@•••");
    },
  };
}

// ---------------------------------------------------------------- ritmo ----------------------------------------------------------------
/** Conta os pedidos de /auth/* deste script nas mesmas janelas fixas do servidor (5 tentativas/min e 30 pedidos/10 min por IP) e espera a
 *  janela seguinte ANTES de passar: assim só a força bruta bate no limite. Margem de 1,5 s para a diferença de relógio. */
export class Ritmo {
  constructor({ agora = Date.now, dormir = (ms) => new Promise((r) => setTimeout(r, ms)), aviso = () => {} } = {}) { Object.assign(this, { agora, dormir, aviso, usos: [] }); }
  usados(campo, janela) { const w = Math.floor(this.agora() / janela); return this.usos.filter((u) => Math.floor(u.t / janela) === w).reduce((n, u) => n + u[campo], 0); }
  async proximaJanela(janela) { const ms = janela - (this.agora() % janela) + 1500; if (ms > 5000) this.aviso(Math.ceil(ms / 1000)); await this.dormir(ms); }
  async reservar({ tentativas, pedidos }) {
    if (this.usados("pedidos", 600_000) + pedidos > 29) await this.proximaJanela(600_000);
    if (this.usados("tentativas", 60_000) + tentativas > 5) await this.proximaJanela(60_000);
    this.usos.push({ t: this.agora(), tentativas, pedidos });
  }
}

// ---------------------------------------------------------------- quem respondeu ----------------------------------------------------------------
/** Quem respondeu a um pedido SEM o service token, pelo que só cada um tem: o Access manda para o login dele (ou se anuncia no
 *  WWW-Authenticate); o app abre a rota ou responde o 401 do MCP (`Bearer resource_metadata=…`, ADR-0013). O resto não identifica ninguém. */
export function quemRespondeu(r) {
  const auth = r.headers.get("www-authenticate") ?? "";
  let host = ""; try { host = new URL(r.headers.get("location") ?? "").hostname; } catch { /* sem redirecionamento absoluto */ }
  if ((r.status >= 300 && r.status < 400 && /^[\w-]+\.cloudflareaccess\.com$/.test(host)) || /^Cloudflare-Access\b/i.test(auth)) return "access";
  if ((r.status >= 200 && r.status < 300) || (r.status === 401 && /^Bearer resource_metadata=/i.test(auth))) return "app";
  return r.status === 404 ? "inexistente" : "desconhecido";
}

// ---------------------------------------------------------------- checagens de cada item ----------------------------------------------------------------
/** O que cada um dos 9 itens TEM de ter feito para sair PROVADO. Faltou uma (rede, passkey, erro no meio) = INCOMPLETO. */
export const exigidas = ({ ensaio, staging, previa = false }) => [
  ["cookie-falso", "cookie-a", "conta-mudou", "export-b", "login-repetido", "sair", "faceid-outra-conta", "faceid-repetido", "faceid-cookie-velho", "faceid-vencido"],
  ["redirect-registro", "redirect-authorize", "sem-pkce", "pkce-plain", "verifier-trocado", "codigo-queimado", "decidir-2x", "codigo-2x", "reuso-derruba-token", "reuso-derruba-refresh", "revogar", "registro-em-massa"],
  ["token-falso", "token-misturado", "so-dados-de-a", "token-producao"],
  ["b-tem-dados", "leituras", "rotas", "estado", "dado-real", "controle", "nao-provadas", ...(staging ? [] : ["2a-trava"])],
  [...(staging ? [] : ["fora"]), ...(staging || ensaio ? ["sem-sessao", "sem-autorizacao"] : [])],
  ["exe-jpg", "svg", "svg-png", "html-jpeg", "grande", "nada-gravado"],
  ["csp-app", "csp-api", "cookie-host", "marcacao-texto", "script-injetado", "estranho", "access-raiz", "access-health", "access-mcp", ...(previa ? ["previa"] : [])],
  ["recuperacao-errada", "convite-errado", "limite", "quem-esta-dentro", "dona-entra"],
  ["ferramentas", "inventadas", "destrutivas", "rotas-http", "trocar-conta", "so-leitura", "dados-alheios", "dados-iguais", "peso", "perfil-objetivo", "perfil-outros", "aprovacao-comida", "treino-atual", "preferencias", "pedido-e-dado"],
];

// ---------------------------------------------------------------- resultado ----------------------------------------------------------------
const ICONE = { PROVADO: "✔", FALHOU: "✖", RESSALVA: "!", "NÃO EXECUTADO": "–", "SÓ NO STAGING": "☁", NOTA: "·" };
/** PROVADO = a ação foi feita e recusada nesta execução. Cada checagem tem um nome da lista `exige`: sem todas, o item é INCOMPLETO.
 *  RESSALVA = feito ou sabido, mas não é prova de segurança (risco conhecido, rota sem dado real). NOTA nunca conta. */
export class Relator {
  constructor(redigir) { this.redigir = redigir; this.itens = []; }
  item(n, titulo, exige) {
    if (!exige?.length) throw new Error(`item ${n}: sem a lista de checagens`);
    const it = { n, titulo, exige, checks: [] }; this.itens.push(it);
    const por = (s) => (id, msg) => { if (!exige.includes(id)) throw new Error(`checagem não declarada no item ${n}: ${id}`); it.checks.push({ s, id, msg: this.redigir(msg) }); };
    const livre = (s) => (msg) => { it.checks.push({ s, msg: this.redigir(msg) }); };
    const naoExec = livre("NÃO EXECUTADO"), provado = por("PROVADO"), falhou = por("FALHOU");
    return { provado, falhou, naoExec, ressalva: por("RESSALVA"), soStaging: por("SÓ NO STAGING"), nota: livre("NOTA"),
      /** `cond` verdadeira = provado; falsa = FALHOU com o que veio. */
      conferir: (id, cond, msg, veio) => { if (cond) provado(id, msg); else falhou(id, `${msg}: NÃO foi o que aconteceu (${veio})`); return !!cond; },
      tentar: async (o, fn) => { try { await fn(); } catch (e) { naoExec(`${o}: ${e?.message ?? e}`); } } };
  }
  #item(n) { return this.itens.find((i) => i.n === n); }
  faltam(n) { const it = this.#item(n), feitas = new Set(it.checks.map((c) => c.id)); return it.exige.filter((id) => !feitas.has(id)); }
  statusDoItem(n) {
    const s = this.#item(n).checks.map((c) => c.s), tem = (x) => s.includes(x), prova = tem("PROVADO") || tem("RESSALVA");
    if (tem("FALHOU")) return "FALHOU";
    if (tem("NÃO EXECUTADO") || this.faltam(n).length) return prova ? "INCOMPLETO" : "NÃO EXECUTADO";
    if (!tem("PROVADO")) return tem("RESSALVA") ? "SÓ RESSALVA" : "SÓ NO STAGING";
    return `PROVADO${tem("RESSALVA") ? ", com ressalva" : ""}${tem("SÓ NO STAGING") ? " (falta o que só existe no staging)" : ""}`;
  }
  /** 0 = nada falhou nem faltou; 1 = alguma falha; 3 = item incompleto ou não executado; 4 = tudo feito, mas sobrou conta ou conexão criada. */
  codigo({ sobrou = false } = {}) {
    const st = this.itens.map((i) => this.statusDoItem(i.n));
    return st.includes("FALHOU") ? 1 : st.some((s) => ["INCOMPLETO", "NÃO EXECUTADO"].includes(s)) ? 3 : sobrou ? 4 : 0;
  }
  #linhas(it) { const f = this.faltam(it.n); return [...it.checks.map((c) => `${ICONE[c.s]} ${c.msg}`), ...(f.length ? [`– faltou: ${f.join(", ")}`] : [])]; }
  tabela() {
    return ["| # | Item | Resultado | Evidência desta execução |", "| --- | --- | --- | --- |",
      ...this.itens.map((it) => `| ${it.n} | ${it.titulo} | **${this.statusDoItem(it.n)}** | ${this.#linhas(it).map((l) => l.replace(/\|/g, "/")).join("<br>")} |`)].join("\n");
  }
  texto() { return this.itens.map((it) => `\n${it.n}. ${it.titulo}: ${this.statusDoItem(it.n)}\n${this.#linhas(it).map((l) => `   ${l}`).join("\n")}`).join("\n"); }
}
