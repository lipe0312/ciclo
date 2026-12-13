// #397 Preferência de aparência por conta (D-01 §3.1 "Personalize o seu tema" e §6: Temas, Vidro, Gráficos). Os 4 campos do
// seletor de Conta e os valores aceitos; o tema vem de TEMA_IDS (temas.ts). A razão do "Automático" é só texto na tela, não
// é gravada (§3.4h). A lateral recolhida fica no aparelho (D-02 §12.2) e "Vibrar ao confirmar" não é campo (D-02 §13).
// TS puro, sem dependência.

import { TEMA_IDS, TEMA_PADRAO } from "./temas.ts";
import type { TemaId } from "./temas.ts";

export const CAMPOS_APARENCIA = ["tema", "modo", "vidro", "graf"] as const;
/** Aparência: seguir o sistema, claro ou escuro. */
export const MODOS_APARENCIA = ["sistema", "claro", "escuro"] as const;
/** Vidro: padrão (translúcido) ou sólido. */
export const VIDROS = ["padrao", "solido"] as const;
/** Gráficos: automático pelo aparelho, alto ou econômico. */
export const GRAFICOS = ["auto", "alto", "eco"] as const;

export type ModoAparencia = (typeof MODOS_APARENCIA)[number];
export type Vidro = (typeof VIDROS)[number];
export type Graficos = (typeof GRAFICOS)[number];
export interface PreferenciaAparencia { tema: TemaId; modo: ModoAparencia; vidro: Vidro; graf: Graficos }

/** Conta sem escolha: Reishi escuro (decisão do dono, 12/12), vidro padrão, gráficos automático. */
export const APARENCIA_PADRAO: Readonly<PreferenciaAparencia> = Object.freeze({ tema: TEMA_PADRAO, modo: "escuro", vidro: "padrao", graf: "auto" });

const em = <T extends string>(v: unknown, lista: readonly T[], padrao: T): T =>
  typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : padrao;

/** Linha do banco (ou nada) → preferência completa. Coluna vazia ou valor que saiu da lista volta ao padrão. */
export function aparenciaDaLinha(r: Partial<Record<(typeof CAMPOS_APARENCIA)[number], unknown>> | null | undefined): PreferenciaAparencia {
  return {
    tema: em(r?.tema, TEMA_IDS, APARENCIA_PADRAO.tema),
    modo: em(r?.modo, MODOS_APARENCIA, APARENCIA_PADRAO.modo),
    vidro: em(r?.vidro, VIDROS, APARENCIA_PADRAO.vidro),
    graf: em(r?.graf, GRAFICOS, APARENCIA_PADRAO.graf),
  };
}

/** Chaves próprias do corpo que não são um dos 4 campos (inclusive `__proto__` vindo do JSON). Vazio = só campos conhecidos. */
export function camposForaDaAparencia(b: object): string[] {
  return Object.keys(b).filter((k) => !(CAMPOS_APARENCIA as readonly string[]).includes(k));
}
