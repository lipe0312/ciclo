// #400 Níveis gráficos (D-01 §3.4h, §4.6): Alto (iPhone) e Econômico (Android ou aparelho fraco). A decisão em 4 passos e a
// regra "escolha manual vence a automática". O app só lê o resultado em `data-graf="alto|eco"` no <html> ("auto" nunca vai
// para o DOM, é resolvido antes). TS puro, sem dependência: quem lê navigator e mede o requestAnimationFrame é o front.

export type NivelGrafico = "alto" | "eco";
export type EscolhaGraficos = "auto" | NivelGrafico;
export type PlataformaGrafica = "android" | "iphone" | "ipad" | "outro";

/** Passo 4: abaixo disto o automático cai para Econômico. 28 e não 30: o modo de pouca energia do iPhone limita a 30 e não deve disparar. */
export const FPS_MINIMO = 28;
/** Passo 4: duração do teste de requestAnimationFrame depois de abrir o app. */
export const JANELA_FPS_MS = 2000;
/** Passo 2: até este número de núcleos (hardwareConcurrency) ou de GB (deviceMemory) o aparelho é fraco. */
export const LIMITE_FRACO = 2;

/** Android, iPhone, iPad (o iPadOS 13+ se apresenta como Macintosh, mas tem toque) ou o resto. */
export function plataformaDoUA(ua: string, maxToque: number): PlataformaGrafica {
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipod/i.test(ua)) return "iphone";
  if (/ipad/i.test(ua) || (/macintosh/i.test(ua) && maxToque > 1)) return "ipad";
  return "outro";
}

export interface SinaisAparelho { plataforma: PlataformaGrafica; nucleos: number | undefined; memoria: number | undefined }

const fraco = (s: SinaisAparelho) =>
  (typeof s.nucleos === "number" && s.nucleos > 0 && s.nucleos <= LIMITE_FRACO) || (typeof s.memoria === "number" && s.memoria > 0 && s.memoria <= LIMITE_FRACO);

/** Passos 1 a 3: Android = Econômico; poucos núcleos ou pouca memória = Econômico; o resto (iPhone, iPad, computador) = Alto. Sinal ausente não rebaixa. */
export function nivelDoAparelho(s: SinaisAparelho): NivelGrafico {
  if (s.plataforma === "android" || fraco(s)) return "eco";
  return "alto";
}

/** Passo 4 + escolha manual. A escolha "alto" ou "eco" vence sempre; no automático o fps medido só rebaixa (nunca sobe de Econômico). */
export function nivelFinal(a: { escolha: EscolhaGraficos; aparelho: NivelGrafico; fps: number | undefined }): NivelGrafico {
  if (a.escolha !== "auto") return a.escolha;
  if (a.aparelho === "eco") return "eco";
  return a.fps !== undefined && a.fps < FPS_MINIMO ? "eco" : "alto";
}

/** A Onda (WebGL2) só existe no Alto e sem "reduzir movimento". No Econômico quem monta a Onda nem baixa o onda.js (D-01 §3.4h). */
export const ondaPermitida = (nivel: NivelGrafico, reduzirMovimento: boolean): boolean => nivel === "alto" && !reduzirMovimento;

/** Média de quadros por segundo a partir dos carimbos (ms) do requestAnimationFrame; sem 2 quadros ou sem tempo decorrido, não mede. */
export function fpsDosQuadros(carimbos: readonly number[]): number | undefined {
  if (carimbos.length < 2) return undefined;
  const ms = carimbos[carimbos.length - 1] - carimbos[0];
  return ms > 0 ? ((carimbos.length - 1) * 1000) / ms : undefined;
}

const NOME: Record<NivelGrafico, string> = { alto: "Alto", eco: "Econômico" };
const PLATAFORMA: Record<PlataformaGrafica, string> = { android: " (Android)", iphone: " (iPhone)", ipad: " (iPad)", outro: "" };

/** A razão escrita embaixo do seletor: "Automático: Alto (iPhone)"; na escolha manual diz que foi a pessoa e o que o automático faria. */
export function razaoDoAutomatico(a: SinaisAparelho & { escolha: EscolhaGraficos; fps: number | undefined }): string {
  const aparelho = nivelDoAparelho(a);
  const fps = a.fps !== undefined && a.fps < FPS_MINIMO;
  const auto = (): string => {
    if (a.plataforma === "android") return "Econômico (Android)";
    if (fraco(a)) return "Econômico (aparelho com pouca memória ou poucos núcleos)";
    if (aparelho === "alto" && fps) return `Econômico (a animação rodou abaixo de ${FPS_MINIMO} quadros por segundo)`;
    return `${NOME[aparelho]}${PLATAFORMA[a.plataforma]}`;
  };
  return a.escolha === "auto" ? `Automático: ${auto()}` : `Você escolheu ${NOME[a.escolha]}. O automático seria ${auto()}.`;
}
