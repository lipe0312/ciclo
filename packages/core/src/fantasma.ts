// #420 Fantasma do modo treino (D-02 §2.6): o que os campos de carga e reps mostram, em tom secundário, até a pessoa mexer.
// A série N começa com a carga e as reps da série N do último treino (no recorte da academia: o mesmo de `escolherHistorico`);
// a carga que a pessoa mexeu numa série segue nas séries seguintes que ela ainda não mexeu. "Feito" registra o fantasma.
import type { HistoricoEscolhido } from "./historico-local.ts";
import type { SetLog } from "./loads.ts";

/** O que a pessoa já pôs de próprio numa série (ausente/null = não mexeu). Zero digitado conta como valor dela. */
export interface SerieMexida { kg?: number | null; reps?: number | null }
export interface Fantasma { kg: number; reps: number; kgFantasma: boolean; repsFantasma: boolean }

const pos = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** `ultimo`: as séries do último treino que valem aqui (null = 1ª vez). `n`: índice da série, de 0. `mexidas[k]`: o que a pessoa
 *  mexeu na série k hoje. Null quando não há o que mostrar (1ª vez, série além das do último treino, série por tempo). */
export function fantasmaSerie(ultimo: readonly SetLog[] | null | undefined, n: number, mexidas: readonly SerieMexida[]): Fantasma | null {
  const base = ultimo?.[n];
  if (!base || !(base.reps > 0)) return null; // série por tempo ou sem reps: não há kg × reps para repetir
  const meu = mexidas[n];
  let kg = base.kg;
  for (let k = n - 1; k >= 0; k--) if (pos(mexidas[k]?.kg)) { kg = mexidas[k]!.kg as number; break; } // carga nova segue nas não mexidas
  const kgMeu = pos(meu?.kg), repsMeu = pos(meu?.reps);
  return { kg: kgMeu ? (meu!.kg as number) : kg, reps: repsMeu ? (meu!.reps as number) : base.reps, kgFantasma: !kgMeu, repsFantasma: !repsMeu };
}

/** O mesmo, a partir do histórico já escolhido por academia: só `ultima` (aqui) vale; a sessão de OUTRA academia nunca preenche
 *  (só avisa, AVISO_OUTRA_ACADEMIA). */
export const fantasmaDoHistorico = (h: HistoricoEscolhido<readonly SetLog[]>, n: number, mexidas: readonly SerieMexida[]): Fantasma | null =>
  fantasmaSerie(h.ultima?.sets, n, mexidas);
