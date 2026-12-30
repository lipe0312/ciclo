// #185 O app e o PUT usam os mesmos opcionais, inclusive quando a tela que salva desconhece um deles.
import type { DEFAULT_PROFILE, ProfileData } from "./perfil.ts";

type Opcional = Exclude<keyof ProfileData, keyof typeof DEFAULT_PROFILE>;
type Forma<T> = T extends readonly unknown[] ? "lista" : T extends object ? "objeto" : T extends string ? "texto" : never;
type Formas = { [K in Opcional]: Forma<NonNullable<ProfileData[K]>> };

export const OPCIONAIS_PERFIL = {
  treinoAtual: "objeto",
  divisaoEscolha: "objeto",
  ia: "objeto",
  iaPedidos: "objeto",
  iaGuia: "objeto",
  saude: "lista",
  equipamentos: "lista",
  barreira: "texto",
  acompanhar: "lista",
} as const satisfies Formas;

/** Um PUT só substitui os opcionais que trouxe. Nos campos de treino, um nulo legado ainda significa ausente. */
export function manterOpcionais<T extends Record<string, unknown>>(salvo: Record<string, unknown> | null | undefined, novo: T): T {
  let out = novo;
  for (const k of Object.keys(OPCIONAIS_PERFIL)) {
    const treinoNulo = (k === "treinoAtual" || k === "divisaoEscolha") && novo[k] == null;
    if (Object.hasOwn(novo, k) && !treinoNulo) continue;
    if (salvo && Object.hasOwn(salvo, k) && salvo[k] != null) out = { ...out, [k]: salvo[k] };
  }
  return out;
}
