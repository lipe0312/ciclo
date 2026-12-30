// #744 O relato (ADR-0027): classe, tela, versão e plataforma. Nunca mensagem, stack, URL, parâmetro ou texto da pessoa. Sai por
// fetch direto (não o api()): 401 ou aceite pendente não mexem na tela, e o que falha é descartado, nunca vai para a fila offline.
import { classeDoErro, ignorarErro, podeRelatar, telaDoHash } from "@ciclo/core/erro-app";
import type { RelatoErro } from "@ciclo/core/erro-app";
import { telaDesenhada } from "./captura.ts";
import { detalheDoErro } from "./detalhe.ts";

// como no lib/api, que não entra aqui: importá-lo liga a fila offline, e o /autorizar não é lugar de enviar fila
const SERVER = location.protocol.startsWith("http") && !/[?&]demo\b/.test(location.search);
/** Rota pública sem conta neste aparelho = sem sessão: nem manda (o servidor recusaria). Com conta, relata em qualquer rota. */
const semSessao = (hash: string) => {
  if (!/^#(entrar|convite|privacidade|termos|seguranca|pedido)\b/.test(hash)) return false;
  try { return localStorage.getItem("ciclo:v1:conta") === null; } catch { return true; }
};

const CHAVE = "ciclo:v1:erros-relatados"; // sessionStorage: o teto vale também depois de recarregar a aba
let vistos: string[] = (() => {
  try { const v: unknown = JSON.parse(sessionStorage.getItem(CHAVE) ?? "[]"); return Array.isArray(v) ? (v as string[]) : []; } catch { return []; }
})();
const guardar = () => { try { sessionStorage.setItem(CHAVE, JSON.stringify(vistos)); } catch { /* fica só na memória */ } };
/** Só para teste. */
export function zerarRelatos() { vistos = []; guardar(); }

/** O hash do arquivo de entrada do bundle diz a versão que ESTE aparelho roda (um PWA aberto há dias pode estar atrás do servidor). */
const versao = () => document.querySelector?.('script[type="module"][src^="/assets/"]')?.getAttribute("src")?.match(/-([\w-]{8})\.js$/)?.[1] ?? "dev";
/** A casca nativa marca `globalThis.cicloCasca` antes do bundle. */
const plataforma = () => ((globalThis as { cicloCasca?: boolean }).cicloCasca ? "casca" : "web");

export function relatar(e: unknown, tela: string = telaDesenhada(), hash: string = location.hash): void {
  try {
    if (!SERVER || semSessao(hash) || ignorarErro(e, navigator.onLine !== false)) return;
    const relato: RelatoErro = { classe: classeDoErro(e), tela: telaDoHash(tela), versao: versao(), plataforma: plataforma() };
    const chave = `${relato.classe}|${relato.tela}|${detalheDoErro(e)}`;
    if (!podeRelatar(vistos, chave)) return;
    vistos.push(chave); guardar();
    void fetch("/api/erro-app", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(relato) }).catch(() => {});
  } catch { /* relatar nunca derruba o app */ }
}
