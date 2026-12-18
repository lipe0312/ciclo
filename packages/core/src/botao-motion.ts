// #517 Passos 2 e 6 do vídeo de motion (docs/design/decisao-motion-video-feedback.md) como regras puras; o Botao (apps/web/src/lib/ui)
// só lê daqui. Segurar para confirmar é um atalho por cima dos 2 toques do perigo (#432): o toque comum continua sendo a alternativa.
import type { Movimento } from "./dicas.ts";

/** Segurar para confirmar: 800 ms segurando confirma; soltar antes de 250 ms é um toque comum (vai para a alternativa, os 2 toques);
 *  entre os dois, o preenchimento volta e nada acontece. O tempo é de segurança (como a janela de 3 s dos 2 toques), não de animação:
 *  o Econômico mantém. */
export const SEGURAR = { ms: 800, toqueMs: 250 } as const;

/** O que fazer ao soltar depois de `decorrido` ms: "toque" (segue o clique), "volta" (cancela e engole o clique) ou "confirma". */
export function soltouSegurar(decorrido: number): "toque" | "volta" | "confirma" {
  if (!Number.isFinite(decorrido) || decorrido < SEGURAR.toqueMs) return "toque";
  return decorrido >= SEGURAR.ms ? "confirma" : "volta";
}

/** Com "reduzir movimento" o gesto desliga (sem preenchimento não há como saber quanto falta): fica só o toque, troca seca. */
export const podeSegurar = (m: Movimento): boolean => !m.reduzir;

/** Botão que vira progresso: o "Pronto" fica 1,2 s e o botão volta a ser botão. Quando a tela segue adiante depois (o PDF abre a
 *  prévia), o "Pronto" fica 600 ms: dá para ler sem segurar a pessoa (o resultado continua abaixo de 1 s depois da leitura). */
export const PROGRESSO = { prontoMs: 1200, seguirMs: 600 } as const;

/** Fração real de `feito` em `total`, entre 0 e 1. Sem total conhecido (0, negativo, NaN, infinito) é null: indeterminado, nunca um
 *  número inventado (quem chama mostra o pulso de carregando). */
export function fracaoHonesta(feito: number, total: number | null | undefined): number | null {
  if (typeof total !== "number" || !Number.isFinite(total) || total <= 0 || !Number.isFinite(feito)) return null;
  return Math.min(1, Math.max(0, feito / total));
}
