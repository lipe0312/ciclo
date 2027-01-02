// #177 O que o ataque criou: cada conta entra na lista ANTES de o cadastro ser enviado, e a limpeza diz o que conferiu, não o que espera.
import { Conta, sleep } from "./cliente.mjs";

/** Trava de parada (Ctrl+C): depois de fechada, nenhum pedido novo do ataque sai (fica parado para sempre) e a limpeza trabalha sozinha. */
export function novaTrava() {
  let fechada = false, noAr = 0;
  const parado = () => new Promise(() => {});
  const fn = (f) => async (...a) => {
    if (fechada) await parado();
    noAr++; try { return await f(...a); } finally { noAr--; }
  };
  return { fn, fechar: () => { fechada = true; },
    /** Cada método assíncrono de `o` passa pela trava; o `esperar` fica de fora da conta do que está no ar (pode levar minutos). */
    objeto: (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v !== "function" ? v : k === "esperar" ? async (...a) => { const r = fechada ? undefined : await v(...a); return fechada ? parado() : r; } : fn(v)])),
    /** Espera os pedidos que já tinham saído (a resposta pode ser um cookie novo). */
    quieta: async (ms = 10_000) => { const fim = Date.now() + ms; while (noAr && Date.now() < fim) await sleep(50); await sleep(50); } };
}

/** Revoga as chaves e conexões do MCP e lê a lista de novo. Devolve quantas continuam valendo (null = não deu para conferir). */
async function revogarChaves(conta) {
  const listar = async () => { const r = await conta.api("GET", "/api/account/tokens"); return r.status === 200 ? (r.data?.tokens ?? []).filter((t) => !t.revokedAt) : null; };
  for (const t of (await listar()) ?? []) await conta.api("DELETE", `/api/account/tokens/${t.id}`);
  return (await listar())?.length ?? null;
}
const sobreChaves = (vivas) => (vivas === 0 ? "as chaves do MCP foram revogadas (lista conferida)" : vivas === null ? "NÃO deu para conferir as chaves do MCP" : `${vivas} chave(s) ou conexão(ões) do MCP continua(m) valendo`);

/** Apaga pelo caminho normal do app (Conta → Apagar minha conta): Face ID agora e a palavra. */
async function apagarConta(conta) {
  const vivas = await revogarChaves(conta), semConexaoViva = vivas === 0;
  if (Date.now() - conta.faceIdEm > 45_000) await conta.faceId();
  const r = await conta.api("DELETE", "/api/account", { confirm: "APAGAR" });
  if (r.status === 200) {
    const depois = await conta.api("GET", "/api/state");
    return depois.status === 401 ? { sobrou: !semConexaoViva, semConexaoViva, txt: `exclusão confirmada; a sessão caiu e ${sobreChaves(vivas)}. Os dados somem sozinhos em 7 dias (carência do app)` }
      : { sobrou: true, semConexaoViva, txt: `ATENÇÃO, exclusão confirmada mas a sessão ainda responde ${depois.status}; ${sobreChaves(vivas)}` };
  }
  if (r.status === 503) return { sobrou: true, semConexaoViva, txt: `SOBROU. O executor de exclusão está desligado neste ambiente (503) e nada foi apagado; ${sobreChaves(vivas)}. Depois de ligar o executor, a administração abre o pedido de exclusão dela em Pessoas (pedido que chegou pelo contato)` };
  return { sobrou: true, semConexaoViva, txt: `SOBROU, a exclusão respondeu ${r.status} ${r.data?.error ?? ""}; ${sobreChaves(vivas)}` };
}

/** `lista`: { nome, estado: "não criada" | "pode existir" | "criada", enviadoEm, conta }. A que pode existir é apagada se o cookie da sessão
 *  nova chegar ao navegador; se não chegar, sai no relato como PODE EXISTIR. `antesDeApagar` roda uma vez, com os cadastros já resolvidos.
 *  `semConexaoViva` só é true com a lista de chaves de TODAS conferida. */
export async function limparContas(lista, { esperaCookie = 20_000, dormir = sleep, antesDeApagar = async () => {} } = {}) {
  const linhas = [], apagar = []; let sobrou = false, conferidas = 0;
  const falhou = (r, e) => { sobrou = true; linhas.push(`${r.nome}: SOBROU, a limpeza falhou (${e.message})`); };
  for (const r of lista) {
    if (r.estado === "não criada") { linhas.push(`${r.nome}: não foi criada (o cadastro não chegou a ser enviado); o convite dela segue sem uso`); continue; }
    try {
      if (r.estado === "pode existir") {
        const fim = Date.now() + esperaCookie; let k;
        do { k = await r.conta.cookieDoChrome(); if (!k) await dormir(500); } while (!k && Date.now() < fim);
        if (!k) { sobrou = true; linhas.push(`${r.nome}: PODE EXISTIR. O cadastro foi enviado e o navegador não recebeu a sessão. Confira em Conta → Pessoas (conta de administração) e, se estiver lá, apague por lá`); continue; }
        r.conta.trocarSessao(k.value); r.conta.faceIdEm = r.enviadoEm;
      }
      apagar.push(r);
    } catch (e) { falhou(r, e); }
  }
  if (apagar.length) await antesDeApagar();
  for (const r of apagar) {
    try {
      const f = await apagarConta(r.conta);
      if (f.semConexaoViva) conferidas++;
      sobrou ||= f.sobrou; linhas.push(`${r.nome}: ${f.txt}`);
    } catch (e) { falhou(r, e); }
  }
  return { linhas, sobrou, semConexaoViva: conferidas === lista.filter((r) => r.estado !== "não criada").length };
}

/** A mesma pessoa fora da trava, com a sessão que ela tem agora (os itens trocam o cookie dela). */
export const foraDaTrava = (r, { c, req }) => Object.assign(new Conta({ nome: r.nome, c, req, ritmo: r.conta.ritmo, url: r.conta.url }), { cookie: r.conta.cookie, id: r.conta.id, faceIdEm: r.conta.faceIdEm });
