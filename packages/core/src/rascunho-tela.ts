// #739 Rascunho de tela: o que a pessoa escreveu e ainda não salvou. Puro: validade e reconciliação com o que está salvo.

/** Depois disto, contado da última mexida, o rascunho não volta. */
export const RASCUNHO_VALIDADE_MS = 48 * 3_600_000;
export const rascunhoVencido = (em: number, agora: number): boolean => !(agora - em < RASCUNHO_VALIDADE_MS);

/** Campo mexido: `de` é o resumo do salvo quando a pessoa começou a mexer, `v` o que ela pôs, `r` se já havia registro salvo. */
export type CamposRascunho = Record<string, { de: string; v: unknown; r?: true }>;

/** Texto estável de um valor: chaves em ordem; null e ausente são a mesma coisa. */
function estavel(x: unknown): string {
  if (x == null) return "null";
  if (Array.isArray(x)) return `[${x.map(estavel).join(",")}]`;
  if (typeof x !== "object") return JSON.stringify(x);
  const o = x as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] != null).sort().map((k) => `${JSON.stringify(k)}:${estavel(o[k])}`).join(",")}}`;
}
/** Resumo curto (cyrb53) do texto estável: compara sem guardar no aparelho o valor salvo legível. */
export function assinatura(x: unknown): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of estavel(x)) { const c = ch.codePointAt(0)!; a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const igual = (a: unknown, b: unknown) => assinatura(a) === assinatura(b);

/** Soma a mudança da pessoa ao rascunho; campo que voltou a ser igual ao salvo sai dele. `salvo._registro` diz se já existe registro. */
export function anotarCampos(campos: CamposRascunho, salvo: object, mudanca: object): CamposRascunho {
  const out: CamposRascunho = { ...campos }, s = salvo as Record<string, unknown>;
  for (const [k, v] of Object.entries(mudanca)) {
    if (igual(v, s[k])) delete out[k];
    else out[k] = { de: out[k]?.de ?? assinatura(s[k]), v, ...((out[k] ? out[k].r : s._registro) ? { r: true as const } : {}) };
  }
  return out;
}

/** O que ainda vale do rascunho: só o campo cujo salvo continua o de onde a pessoa partiu. Apagado ou mudado em outro lugar, o salvo manda
 *  (e o que foi começado sobre um registro que sumiu não o recria). */
export function camposValidos(campos: CamposRascunho, salvo: object): CamposRascunho {
  const s = salvo as Record<string, unknown>;
  return Object.fromEntries(Object.entries(campos).filter(([k, c]) => (!c.r || !!s._registro) && assinatura(s[k]) === c.de && !igual(s[k], c.v)));
}

export const valoresDoRascunho = (campos: CamposRascunho): Record<string, unknown> => Object.fromEntries(Object.entries(campos).map(([k, c]) => [k, c.v]));
