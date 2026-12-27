// #744 Relato de erro do app (ADR-0027): o que pode sair do aparelho e o que nunca vira relato. Regras puras: o app usa para
// montar e filtrar, o Worker para validar. Só quatro campos, todos de lista fechada; fora disso vira "outro" (versão: "outra").
// Nunca entram: mensagem, stack, ids, e-mail, URL, parâmetro da rota ou texto da pessoa.
import { CHAVES_SAUDE_USO } from "./uso.ts";

export const CLASSES_ERRO = ["Error", "TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError", "EvalError", "AggregateError",
  "DataError", "DataCloneError", "InvalidStateError", "NotFoundError", "NotSupportedError", "QuotaExceededError", "SecurityError", "TimeoutError"] as const;
/** Só nomes de tela. As de saúde (as mesmas que a medição de uso não conta) nunca são nomeadas, mesmo que alguém as some aqui. */
export const TELAS_ERRO: readonly string[] = ["hoje", "treino", "chat", "academias", "perfil", "conta", "vida", "semana", "primeiros-passos",
  "mais", "evolucao", "catalogo", "entrar", "convite", "personalizar", "termos", "privacidade", "seguranca", "autorizar"].filter((t) => !CHAVES_SAUDE_USO.includes(t));
export const PLATAFORMAS_ERRO = ["web", "casca"] as const;
/** Teto do corpo do POST /api/erro-app. */
export const RELATO_MAX_BYTES = 1024;
/** Teto de relatos por sessão (aba) do app. */
export const RELATOS_POR_SESSAO = 5;

export interface RelatoErro { classe: string; tela: string; versao: string; plataforma: string }

const CAMPOS = ["classe", "tela", "versao", "plataforma"] as const;
const naLista = (lista: readonly string[], v: string) => (lista.includes(v) ? v : "outro");

export const classeDoErro = (e: unknown): string => (e instanceof Error ? naLista(CLASSES_ERRO, e.name) : "outro");

/** Só o nome da rota ("#treino/x?y" → "treino"); o resto do hash nunca sai. */
export function telaDoHash(hash: string): string {
  const t = hash.replace(/^#\/?/, "").split(/[/?]/)[0] || "hoje";
  return t === "claude" ? "chat" : naLista(TELAS_ERRO, t);
}

// chunk que sumiu num deploy (lib/tela-lenta/recarga.ts já trata) e pedido que não saiu (sem rede)
const JA_TRATADO = /dynamically imported module|importing a module script failed|unable to preload|failed to load module script/i;
const SEM_REDE = /^(failed to fetch|load failed|networkerror when attempting|the network connection was lost)/i;

/** Não é defeito do app: sem rede, erro que a tela já mostrou (HttpError ou frase para a pessoa), cancelamento ou chunk que sumiu. */
export function ignorarErro(e: unknown, online: boolean): boolean {
  if (!online || e == null) return true;
  const x = e as { name?: unknown; message?: unknown; status?: unknown; humano?: unknown };
  if (typeof x.status === "number" || x.humano === true) return true;
  if (x.name === "AbortError" || x.name === "NotAllowedError") return true;
  const m = typeof x.message === "string" ? x.message : "";
  return JA_TRATADO.test(m) || (x.name === "TypeError" && SEM_REDE.test(m));
}

/** Cabe mais um relato nesta sessão, e este ainda não foi? */
export const podeRelatar = (vistos: readonly string[], chave: string, teto = RELATOS_POR_SESSAO): boolean => vistos.length < teto && !vistos.includes(chave);

/** Validação estrita do corpo: exatamente os 4 campos, todos texto. Campo a mais ou a menos = null; valor fora da lista = "outro".
 *  `versoes` = as que o servidor conhece (o que ele publica): texto livre no formato de um hash não passa, vira "outra". */
export function lerRelatoErro(corpo: unknown, versoes: readonly string[]): RelatoErro | null {
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) return null;
  const o = corpo as Record<string, unknown>;
  if (Object.keys(o).length !== CAMPOS.length || !CAMPOS.every((k) => Object.hasOwn(o, k) && typeof o[k] === "string")) return null;
  const { classe, tela, versao, plataforma } = o as unknown as RelatoErro;
  return { classe: naLista(CLASSES_ERRO, classe), tela: naLista(TELAS_ERRO, tela), versao: versoes.includes(versao) ? versao : "outra", plataforma: naLista(PLATAFORMAS_ERRO, plataforma) };
}
