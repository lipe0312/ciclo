// #452 Mapa único de erro: status HTTP e código do Worker → frase curta em pt-BR, sem jargão, sem stack, sem id interno e sem
// dado pessoal. É o único lugar que decide o que a pessoa lê quando um pedido falha; as telas só mostram `e.message`.
// O Worker manda `{ error, code?, msg_humana?, ref? }`: `error` só vale em 4xx marcado `msg_humana`; em 5xx nunca vale (pode vir de exceção).
// 401 → entrar de novo · 403 → explica · 409/412 → recarregar (o toast oferece o botão) · 429 → esperar · 5xx e rede → tentar de novo.
const S400 = "Algo nesse pedido não está certo. Confira os dados e tente de novo.";
const S409 = "Isso mudou em outro lugar. Recarregue a tela e tente de novo.";
const S502 = "O servidor não respondeu agora. Tente de novo em instantes.";
const TEXTO: Record<number, string> = {
  400: S400, 401: "Sua sessão acabou. Entre de novo para continuar.", 403: "Esta conta não pode fazer isso.",
  404: "Não achei isso. Pode ter sido apagado: volte e tente de novo.", 405: "Esse pedido não é aceito. Recarregue o app e tente de novo.",
  408: "A conexão demorou demais. Tente de novo.", 409: S409, 410: "Isso não está mais disponível. Volte e comece de novo.", 412: S409,
  413: "O arquivo ou o texto é grande demais. Reduza e tente de novo.", 415: "Esse tipo de arquivo não é aceito. Use outro e tente de novo.",
  422: S400, 423: "Está bloqueado por enquanto. Espere um pouco e tente de novo.",
  429: "Muitas tentativas seguidas. Espere um instante e tente de novo.",
  500: "Algo deu errado do nosso lado. Tente de novo.", 501: "Isso ainda não está disponível.", 502: S502, 503: S502, 504: S502,
};
export const STATUS_CONHECIDOS = Object.keys(TEXTO).map(Number);

/** Códigos do Worker cuja frase do servidor não serve (curta, técnica ou de outro contexto). */
const CODIGO: Record<string, string> = {
  entrar: TEXTO[401], faceid: "Confirme que é você com o Face ID para continuar.",
  aceite: "Aceite os termos e a privacidade atualizados para continuar.", conta_mudou: "A conta mudou em outra aba. O app vai recarregar.",
};

/** Frase para um status (conhecido ou não: 4xx cai no 400, o resto no 500). */
export const textoDoStatus = (status: number): string => TEXTO[status] ?? (status >= 500 ? TEXTO[500] : S400);

/** Id de correlação do Worker (6 letras e números sem confusão): só esse formato entra no texto. */
export const refDe = (data: unknown): string | null => {
  const r = (data as { ref?: unknown } | null)?.ref;
  return typeof r === "string" && /^[A-HJ-NP-Z2-9]{4,10}$/.test(r) ? r : null;
};

/** A frase que a pessoa lê para um pedido que voltou com erro. 5xx: só o mapa, com o "código" para achar no log do Worker.
 *  4xx: o `code` ou o status decidem; o texto do servidor só vale se o Worker o marcou como escrito para a pessoa (`msg_humana`). */
export function mensagem(status: number, data: unknown): string {
  const d = data as { error?: unknown; code?: unknown; msg_humana?: unknown } | null;
  if (status >= 500) { const ref = refDe(data); return textoDoStatus(status) + (ref ? ` (código ${ref})` : ""); }
  const porCodigo = typeof d?.code === "string" ? CODIGO[d.code] : undefined;
  if (porCodigo) return porCodigo;
  const e = d?.error;
  return d?.msg_humana === true && typeof e === "string" && e.length >= 3 && e.length <= 200 ? e.charAt(0).toUpperCase() + e.slice(1) : textoDoStatus(status);
}

/** Já veio um 423 de conta em exclusão: quem carregar depois do aviso (lib/ambiente.ts) confere aqui. */
export let emCarencia = false;
/** O que o `api()` chama num pedido que voltou com erro: a frase de `mensagem` e, na conta marcada para ser apagada (#619), a faixa
 *  fixa com Desfazer (quem desenha é lib/ambiente.ts, fora do JS inicial). */
export function falha(status: number, data: unknown): string {
  if (status === 423 && (data as { code?: unknown } | null)?.code === "conta_em_carencia") { emCarencia = true; dispatchEvent?.(new Event("carencia")); }
  return mensagem(status, data);
}

/** O id de correlação ("código ABC123") que o Worker mandou num erro 5xx, ou "" (formato validado: nunca texto livre do servidor). */
export const refDoErro = (e: unknown): string => {
  const r = (e as { data?: { ref?: unknown } } | null)?.data?.ref;
  return typeof r === "string" && /^[A-HJ-NP-Z2-9]{4,10}$/.test(r) ? r : "";
};
