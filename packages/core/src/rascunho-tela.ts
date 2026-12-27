// #739 Rascunho de tela: o que a pessoa escreveu e ainda não salvou. Puro: validade e reconciliação com o que está salvo.

/** Depois disto, contado da última mexida, o rascunho não volta. */
export const RASCUNHO_VALIDADE_MS = 48 * 3_600_000;
export const rascunhoVencido = (em: number, agora: number): boolean => !(agora - em < RASCUNHO_VALIDADE_MS);

/** Campo mexido: `de` é o salvo quando a pessoa começou a mexer, `v` é o que ela pôs. */
export type CamposRascunho = Record<string, { de: unknown; v: unknown }>;

/** Texto estável de um valor: chaves em ordem; null e ausente são a mesma coisa. */
export function assinatura(x: unknown): string {
  if (x == null) return "null";
  if (Array.isArray(x)) return `[${x.map(assinatura).join(",")}]`;
  if (typeof x !== "object") return JSON.stringify(x);
  const o = x as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] != null).sort().map((k) => `${JSON.stringify(k)}:${assinatura(o[k])}`).join(",")}}`;
}
const igual = (a: unknown, b: unknown) => assinatura(a) === assinatura(b);

/** Soma a mudança da pessoa ao rascunho; campo que voltou a ser igual ao salvo sai dele. */
export function anotarCampos(campos: CamposRascunho, salvo: object, mudanca: object): CamposRascunho {
  const out: CamposRascunho = { ...campos }, s = salvo as Record<string, unknown>;
  for (const [k, v] of Object.entries(mudanca)) {
    if (igual(v, s[k])) delete out[k];
    else out[k] = { de: out[k] ? out[k].de : s[k] ?? null, v };
  }
  return out;
}

/** O que ainda vale do rascunho: só o campo cujo salvo continua o de onde a pessoa partiu. Apagado ou mudado em outro lugar, o salvo manda. */
export function camposValidos(campos: CamposRascunho, salvo: object): CamposRascunho {
  const s = salvo as Record<string, unknown>;
  return Object.fromEntries(Object.entries(campos).filter(([k, c]) => igual(s[k], c.de) && !igual(s[k], c.v)));
}

export const valoresDoRascunho = (campos: CamposRascunho): Record<string, unknown> => Object.fromEntries(Object.entries(campos).map(([k, c]) => [k, c.v]));
