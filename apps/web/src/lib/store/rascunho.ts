// ---------- #71 rascunho dos Primeiros passos (no aparelho, por conta) ----------
// Sai de lib/store/index.ts porque só telas e folhas sob demanda o usam: nada disto entra no JS inicial.
import { S, perfilSync } from "./index.ts";
import { lsGet, lsSet } from "../util.ts";

const RK = "ciclo:pp-rascunho";
const contaId = (a: any) => a?.id as string | undefined;
/** #630 `de` de cada campo que já estava no rascunho fica o de quando ele entrou (o valor de onde a pessoa partiu). `em`: quando cada
 *  valor foi respondido; o app pode morrer com a escrita já gravada, e o reenvio precisa dizer há quanto tempo ela é. */
function guardarRascunho(data: Record<string, unknown>) {
  const conta = S.account?.id;
  if (!conta) return;
  const salvo = lsGet<any>(RK, null), r = salvo?.conta === conta ? salvo : null, de: any = { ...perfilSync.de }, em: any = {};
  for (const k in r?.de) if (k in r.data) de[k] = r.de[k];
  for (const k in data) em[k] = (r && r.data[k] === data[k] && r.em?.[k]) || Date.now();
  lsSet(RK, { de, data, conta, em });
}
/** Respostas ainda não confirmadas pelo servidor. Só vale para a mesma conta (aparelho compartilhado não mistura). */
export const rascunhoPP = {
  ler: (conta: unknown = S.account): Record<string, unknown> => { const r = lsGet<{ conta?: string; data?: Record<string, unknown> } | null>(RK, null); return r?.conta && r.conta === contaId(conta) && r.data ? r.data : {}; },
  gravar: (patch: Record<string, unknown>) => guardarRascunho(mesclarRascunho(rascunhoPP.ler(), patch)),
  remover: (campo: string) => {
    const dados = rascunhoPP.ler();
    if (Object.hasOwn(dados, campo)) { delete dados[campo]; guardarRascunho(dados); }
  },
  limpar: () => lsSet(RK, null),
  /** #630 há quantos ms o mais antigo destes campos espera (undefined: nada espera). */
  espera: (campos: string[]) => {
    const em = lsGet<any>(RK, null)?.em;
    return Math.max(0, ...campos.map((k) => (em?.[k] ? Date.now() - em[k] : 0))) || undefined;
  },
};

/** Um passo por cima do outro (objetos de 1 nível mesclam; o resto troca), como o PATCH do servidor. */
export function mesclarRascunho(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const cur = out[k];
    // #185 O PATCH de cada passo de IA traz a escolha inteira, inclusive quando sai de "testar grátis".
    out[k] = k !== "ia" && v && typeof v === "object" && !Array.isArray(v) && cur && typeof cur === "object" && !Array.isArray(cur) ? { ...cur, ...v } : v;
  }
  return out;
}
