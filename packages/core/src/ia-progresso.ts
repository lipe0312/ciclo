import type { GuiaId } from "./ia.ts";

// Só metadados para validar o perfil. O texto dos passos fica no chunk dos guias.
export const PASSOS_POR_GUIA = {
  claude_conector: 4, chatgpt_conector: 3, chave_anthropic: 2, chave_openai: 2, gemini_chave_gratis: 3,
  chave_gemini: 2, chave_deepseek: 2, openrouter_gratis: 3, chave_openrouter: 2, generico: 3, alternativa: 3,
} as const satisfies Record<GuiaId, number>;

export interface ProgressoGuia { passos: number[]; feitoEm?: string }
export type GuiasIa = Partial<Record<GuiaId, ProgressoGuia>>;

export function marcarPassoGuia(id: GuiaId, atual: ProgressoGuia | undefined, passo: number | "todos", dia: string): ProgressoGuia {
  const total = PASSOS_POR_GUIA[id];
  const marcados = atual?.passos ?? [];
  const passos = Array.from({ length: total }, (_, i) => i).filter((i) => passo === "todos" || marcados.includes(i) !== (i === passo));
  return passos.length === total ? { passos, feitoEm: atual?.feitoEm ?? dia } : { passos };
}
