// #70 Chrome headless pelo protocolo CDP (WebSocket do Node 22, sem dependência). Usado pelos roteiros e2e de cenário.
// Só abre localhost: a página recebe o usuário de dev pelo cabeçalho x-dev-user. CHROME (ou CHROME_PATH, #164 CI) = /caminho/do/chrome
// para outro Chromium; no Linux (runner ubuntu-latest do GitHub) o padrão é o google-chrome do PATH.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME || process.env.CHROME_PATH || (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");

/** Mata o Chrome e os filhos (renderer, GPU): sem isso sobravam dezenas de processos órfãos a cada roteiro. */
const matarGrupo = (ch) => { try { process.kill(-ch.pid, "SIGKILL"); } catch { ch.kill("SIGKILL"); } };

/** #177 Cabeçalhos de um pedido interceptado: os extras (service token do Access) só entram quando a origem é EXATAMENTE a do alvo. */
export function cabecalhosDoPedido(url, doPedido, { origem, cabecalhos }) {
  let o = null; try { o = new URL(url).origin; } catch { /* fica sem os extras */ }
  return Object.entries({ ...doPedido, ...(o === origem ? cabecalhos : {}) }).map(([name, value]) => ({ name, value }));
}

/** #177 O Chrome escolhe uma porta livre (--remote-debugging-port=0) e a escreve no perfil, que é novo e só dele. null = ainda não escreveu. */
export function portaDoChrome(arquivo) {
  const m = /^([1-9]\d*)\n(\/devtools\/browser\/\S+)/.exec(arquivo);
  return m && { porta: Number(m[1]), caminho: m[2] };
}
async function conectarAoMeu(prof, vivo) {
  for (let i = 0; i < 100 && vivo(); i++, await sleep(200)) {
    let meu = null; try { meu = portaDoChrome(readFileSync(join(prof, "DevToolsActivePort"), "utf8")); } catch { /* ainda abrindo */ }
    if (!meu) continue;
    try {
      const v = await (await fetch(`http://127.0.0.1:${meu.porta}/json/version`)).json();
      if (!v.webSocketDebuggerUrl?.endsWith(meu.caminho)) throw new Error(`a porta ${meu.porta} é de outro Chrome`);
      const aba = (await (await fetch(`http://127.0.0.1:${meu.porta}/json`)).json()).find((t) => t.type === "page");
      if (aba) return aba;
    } catch (e) { if (/outro Chrome/.test(e.message)) throw e; }
  }
  return null;
}

/** `janela` abre o Chrome visível (a pessoa pode responder à verificação contra robôs). `soNaOrigem` = { origem, cabecalhos }: ver acima. */
export async function abrirChrome({ usuario, largura = 390, altura = 844, janela = false, soNaOrigem } = {}) {
  const prof = mkdtempSync(join(tmpdir(), "ciclo-e2e-"));
  const chrome = spawn(CHROME, [...(janela ? [] : ["--headless=new"]), "--remote-debugging-port=0", `--user-data-dir=${prof}`, "--no-first-run", "--disable-gpu", "--disable-3d-apis", `--window-size=${largura},${altura}`, "about:blank"], { stdio: "ignore", detached: true });
  let aberto = true; chrome.on("error", () => { aberto = false; }); chrome.on("exit", () => { aberto = false; });
  const apagarPerfil = () => { try { rmSync(prof, { recursive: true, force: true, maxRetries: 3 }); } catch { /* ok */ } };
  const aoSair = () => { matarGrupo(chrome); apagarPerfil(); }; process.on("exit", aoSair); // quem abriu fecha, mesmo saindo no meio
  const largar = async () => { process.off("exit", aoSair); matarGrupo(chrome); await sleep(200); apagarPerfil(); };
  const aba = await conectarAoMeu(prof, () => aberto).catch(async (e) => { await largar(); throw e; });
  if (!aba) { await largar(); throw new Error("Chrome não abriu (defina CHROME ou CHROME_PATH=/caminho/do/chrome)"); }
  const ws = new WebSocket(aba.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let n = 0; const pend = new Map(); const consola = [];
  const txt = (a) => (a.value !== undefined ? String(a.value) : a.description ?? a.type);
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
    if (m.method === "Fetch.requestPaused") { // redirecionamento passa aqui de novo, já com a URL nova
      send("Fetch.continueRequest", { requestId: m.params.requestId, headers: cabecalhosDoPedido(m.params.request.url, m.params.request.headers, soNaOrigem) });
      return;
    }
    if (m.method === "Runtime.exceptionThrown") consola.push({ nivel: "exception", texto: m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text });
    else if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) consola.push({ nivel: m.params.type, texto: m.params.args.map(txt).join(" ") });
    else if (m.method === "Network.responseReceived" && m.params.response.status >= 400 && !/favicon/i.test(m.params.response.url)) consola.push({ nivel: "http", texto: `${m.params.response.status} ${new URL(m.params.response.url).pathname}` });
    else if (m.method === "Log.entryAdded" && m.params.entry.source === "network") { /* já contado em Network.responseReceived, com a rota */ }
    else if (m.method === "Log.entryAdded" && ["error", "warning"].includes(m.params.entry.level) && !/favicon/i.test(`${m.params.entry.url ?? ""}${m.params.entry.text}`)) consola.push({ nivel: m.params.entry.level, texto: m.params.entry.text });
  });
  const send = (method, params = {}) => new Promise((r) => { const id = ++n; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  for (const d of ["Runtime", "Log", "Page", "Network"]) await send(`${d}.enable`);
  await send("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 1, mobile: largura < 700 });
  // #629 E2E_CPU=4 deixa SÓ este Chrome 4x mais lento (como uma máquina carregada), sem gerar carga no resto
  const cpu = Number(process.env.E2E_CPU);
  if (cpu > 1) await send("Emulation.setCPUThrottlingRate", { rate: cpu });
  if (soNaOrigem) { // o service worker faria pedidos fora desta página, sem os cabeçalhos
    await send("Network.setBypassServiceWorker", { bypass: true });
    await send("Fetch.enable", { patterns: [{ urlPattern: `${soNaOrigem.origem}/*` }] });
  }
  if (usuario) await send("Network.setExtraHTTPHeaders", { headers: { "x-dev-user": usuario } });
  const ev = async (expressao) => {
    const r = await send("Runtime.evaluate", { expression: expressao, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(`erro na página: ${r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text}`);
    return r.result?.result?.value;
  };
  /** Espera `cond` (expressão JS que vira true) por até `ms`; devolve o último valor. */
  const esperar = async (cond, ms = 8000) => { const fim = Date.now() + ms; let v; while (Date.now() < fim) { try { v = await ev(cond); } catch { v = false; } if (v) return v; await sleep(150); } return v; };
  return {
    consola, ev, esperar, send,
    abrir: async (url) => { await send("Page.navigate", { url }); await sleep(300); },
    /** #181 Partida a frio do Chrome: navega a about:blank e à origem (um JSON leve) até carregar, antes do passo 1. Zera o console. */
    aquecer: async (origem) => {
      await send("Page.navigate", { url: "about:blank" }); await esperar("document.readyState === 'complete'", 5000);
      const nav = await send("Page.navigate", { url: `${origem}/api/health` });
      if (nav.result?.errorText) throw new Error(`aquecer: ${nav.result.errorText}`);
      if (!(await esperar("document.readyState === 'complete' && document.body?.innerText.includes('ok')", 15000))) throw new Error("aquecer: a origem não respondeu ao Chrome");
      await send("Page.navigate", { url: "about:blank" }); await esperar("document.readyState === 'complete'", 5000);
      consola.length = 0;
    },
    /** #629 Recarrega e só volta no documento NOVO: Page.reload responde na hora, e com o servidor lento a checagem seguinte
     *  passava no documento antigo (o toque caía nele e a recarga o desfazia). */
    recarregar: async () => {
      const antes = await ev("performance.timeOrigin");
      await send("Page.reload", {});
      if (!(await esperar(`performance.timeOrigin !== ${antes}`, 30_000))) throw new Error("a recarga não chegou em 30 s");
      await sleep(300);
    },
    /** Texto visível do app. */
    texto: () => ev("document.querySelector('#app')?.innerText ?? ''"),
    hash: () => ev("location.hash"),
    /** Clica o botão ou link pelo texto (ou aria-label) exato dentro de `raiz`. Falha se não existe ou está desabilitado. */
    clicar: async (rotulo, raiz = "#app") => {
      const r = await ev(`(() => { const L = ${JSON.stringify(rotulo)}; const els = [...document.querySelectorAll(${JSON.stringify(raiz)} + ' button, ' + ${JSON.stringify(raiz)} + ' a')];
        const el = els.find((e) => (e.getAttribute('aria-label') ?? '') === L) ?? els.find((e) => e.textContent.replace(/\\s+/g, ' ').trim() === L) ?? els.find((e) => e.textContent.replace(/\\s+/g, ' ').trim().startsWith(L));
        if (!el) return 'nao-achei'; if (el.disabled) return 'desabilitado'; el.click(); return 'ok'; })()`);
      if (r !== "ok") throw new Error(`botão "${rotulo}": ${r === "desabilitado" ? "está desabilitado" : "não encontrado"}`);
      await sleep(250);
    },
    fechar: async () => { try { ws.close(); } catch { /* já fechado */ } await largar(); },
  };
}
