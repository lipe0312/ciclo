// #452 lib/aviso: a fachada única dos 5 estados de erro, aviso, carregando e vazio. Tela nenhuma monta o seu: importa daqui.
//   carregando  → Esqueleto            vazio  → Estado tipo="vazio" (Dica + 1 ação)      erro recuperável → Estado tipo="erro" ("Tentar de novo")
//   sem rede    → showFaixa/hideFaixa (faixa de vidro no topo; some ao voltar)           sucesso/desfazer → toast(texto, { acao })
// Texto de erro: o mapa de ./mapa.ts já vem pronto em `e.message` (HttpError e falta de rede); `textoDoErro(e, "fallback")` para o resto.
export { Estado } from "./estado.tsx";
export { ComEsqueleto, Esqueleto, Revela, type FormaEsqueleto } from "./esqueleto.tsx";
export type { AcaoEstado, TipoEstado } from "./estado.tsx";
export { Toast, toast } from "./toast.tsx";
export type { AcaoToast, OpcoesToast } from "./toast.tsx";
export { Faixa as FaixaAviso } from "./faixa-aviso.tsx";
export { Faixa, showFaixa, hideFaixa, setFaixaRerender } from "../faixa/index.tsx";
export { erroHumano, textoDoErro, SEM_REDE } from "./texto.ts";
export { logDev } from "./log.ts";

import { toast } from "./toast.tsx";
/** Sucesso que dá para desfazer por 5 s (decisao-comida.md §2.6): em vez de perguntar "tem certeza?", grava e oferece "Desfazer". */
export const comDesfazer = (texto: string, desfazer: () => void) => toast(texto, { acao: { rotulo: "Desfazer", fn: desfazer } });
/** Erro em toast (role=alert): a frase vem de `textoDoErro(e, "…")`. */
export const avisarErro = (texto: string, acao?: { rotulo: string; fn: () => void }) => toast(texto, { tom: "erro", acao });
