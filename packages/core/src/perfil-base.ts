// #643 O perfil que o app usa ao abrir: padrões, "treino desatualizado", o que falta para gerar e o perfil para calcular.
// Sem a validação (perfil.ts, que reexporta tudo daqui): ela só pesa nas telas que salvam. Sem import de valor, de propósito.
import type { MuscleId, SubMuscleId } from "./catalog.ts";
import type { Remembered } from "./loads.ts";
import type { TreinoAtual } from "./treino-atual.ts";
import type { PerfilIa } from "./ia.ts";
import type { GuiasIa } from "./ia-progresso.ts";
import type { PrefsPedidoIa } from "./ia-pedidos.ts";
import type { DivisaoEscolha } from "./divisao.ts";
import type { AvisoSaude } from "./saude-avisos.ts";

export const GOAL_IDS = ["bracos_ombros", "massa_geral", "definir", "recompor", "forca", "constancia", "shape_v", "perder_barriga", "saude", "retorno"] as const;
export const DIET_MODES = ["zero", "leve", "detalhado"] as const;

export const DEFAULT_PROFILE = {
  sex: "m", age: 24, heightCm: 175, weightKg: 72, bodyType: "magro", fatWhere: ["barriga"] as string[], level: 1 as 0 | 1 | 2 | 3,
  goal: { id: "bracos_ombros", statement: "Braços e ombros maiores mantendo a cintura", horizonWeeks: 12, metrics: { bracoCm: 1.5, cinturaCm: 0, pesoKg: 1.5, aderenciaPct: 80 } } as {
    id: string; statement: string; horizonWeeks: number; metrics: { bracoCm: number; cinturaCm: number; pesoKg: number; aderenciaPct: number };
    /** dia em que o objetivo foi escolhido (AAAA-MM-DD); o "voltar a treinar" reduz o volume nas 2 primeiras semanas a partir dele */
    since?: string;
  },
  priorities: ["ombro", "biceps", "triceps"] as MuscleId[], remembered: [] as Remembered[], calibrate: true,
  daysUsual: ["seg", "ter", "qui", "sex"] as string[], daysTarget: 4, minutes: 60, weekStart: "seg", flexWeek: true, hour: "noite",
  prefs: {} as Record<string, any>, pinned: {} as Record<string, string>, avoid: [] as string[], dynamics: "tradicional", crowdedStrategy: "halteres",
  mobility: { squat: true, overhead: true },
  dayGym: { seg: "acad1", ter: "acad1", qua: "acad2", qui: "acad1", sex: "acad2", sab: "casa", dom: "casa" } as Record<string, string>,
  diet: { mode: "leve", typical: "", restrictions: [] as string[], supplements: ["whey"] as string[], kcal: 2650, protein: 139, pace: "moderado" as "lento" | "moderado" | "rapido", waterMl: 2500 },
  autonomy: "carga_sozinho", tone: "direto", reviewTime: "dom20",
  tiers: { Hoje: "haiku", Treino: "sonnet", Corpo: "opus", Comida: "haiku", Plano: "opus" } as Record<string, string>,
  /** prioridades por subdivisão (mapa de músculos), em ordem; `priorities` sai daqui */
  subPriorities: ["ombro_lat", "biceps", "triceps_longa"] as SubMuscleId[],
  /** quem preencheu: o app mostra "preenchido pelo Claude — confira" até o usuário confirmar */
  /** onde treina (multi): só a resposta leve do quiz; os aparelhos ficam em Academias */
  places: ["academia"] as ("academia" | "casa")[],
  /** `assistentes`: telas cujo mini-assistente de 1ª vez já foi visto (ou dispensado com "Fazer manual") */
  meta: { filledBy: "app" as "app" | "claude", confirmed: true } as { filledBy: "app" | "claude"; confirmed: boolean; checkup?: "feito" | "pulado"; assistentes?: Record<string, boolean>; avisos?: { semAcademia?: string } },
};
/** `treinoAtual` (#74) é opcional e não tem padrão: sem cadastro, o gerador funciona igual. */
export type ProfileData = typeof DEFAULT_PROFILE & { treinoAtual?: TreinoAtual; divisaoEscolha?: DivisaoEscolha; /** #133 Sua IA */ ia?: PerfilIa;
  /** #140 Sua IA → Avançado: modelo e esforço por tipo de pedido (opcional; vazio = o padrão de cada chave) */ iaPedidos?: PrefsPedidoIa;
  /** #185 Checklist dos guias de configuração */ iaGuia?: GuiasIa;
  /** #139 o que a pessoa tem sem academia (IDs do catálogo); [] = só peso corporal. Só vale com 0 academias. */ equipamentos?: string[];
  /** #653 o que mais atrapalha o treino (opcional) */ barreira?: Barreira | null;
  /** #653 o que mais cuidar além do treino (opcional); [] = só o treino */ acompanhar?: Acompanhar[] | null;
  /** #105 sinais de saúde (opcional): só avisos que encaminham a um profissional; dado de saúde, nunca em log */ saude?: AvisoSaude[];
  /** #573 meta personalizada opcional de carboidrato e gordura (g/dia; ausente ou 0 = desligada) */ diet: { carbMeta?: number; gordMeta?: number } };

/** Idade mínima para usar o Ciclo (#204): a mesma da caixa "Tenho 18 anos ou mais" do cadastro e do nascimento.
 * Vale também para a `age` do perfil de treino (#316), que pode ser gravada sem nascimento. */
export const IDADE_MINIMA = 18;

// ---------- treino desatualizado ----------
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** O que, no perfil, muda o treino gerado. Tom do Claude, comida, corpo e metas não entram. */
const PLAN_FIELDS = ["level", "priorities", "subPriorities", "minutes", "daysTarget", "daysUsual", "flexWeek", "weekStart", "prefs", "pinned", "avoid", "dynamics", "crowdedStrategy", "mobility", "dayGym", "remembered", "treinoAtual"] as const;
const stable = (v: unknown): string => Array.isArray(v) ? `[${v.map(stable).join(",")}]`
  : isObj(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}` : JSON.stringify(v) ?? "null";
export function planFingerprint(p: Partial<ProfileData> | Record<string, any>): string {
  const full: Record<string, any> = { ...DEFAULT_PROFILE, ...(p as object) };
  return stable(Object.fromEntries(PLAN_FIELDS.map((k) => [k, full[k]])));
}
/** O treino foi gerado quando o perfil tinha a impressão `fp` (ver planFingerprint); `now` é o perfil de hoje. */
export const isFingerprintStale = (fp: string | null | undefined, now: Partial<ProfileData> | Record<string, any>): boolean => !!fp && fp !== planFingerprint(now);

/**
 * O que fazer com o treino do dia quando o perfil muda: congelar (ficou diferente da base, vira "desatualizado"),
 * descongelar (o usuário voltou ao perfil de antes e o congelamento foi só por causa do perfil) ou nada.
 */
export function planFreezeAction(fp: string | null | undefined, now: Partial<ProfileData> | Record<string, any>, st: { frozen: boolean; frozenByProfile: boolean }): "freeze" | "unfreeze" | "none" {
  if (!fp) return "none";
  const differs = fp !== planFingerprint(now);
  if (differs && !st.frozen) return "freeze";
  if (!differs && st.frozen && st.frozenByProfile) return "unfreeze";
  return "none";
}

// ---------- #71 rascunho da conta nova e Primeiros passos ----------
/** Respostas de pessoa que não têm padrão: `null` até a pessoa responder (nada aparece marcado). */
export const CAMPOS_PESSOA = ["sex", "age", "heightCm", "weightKg", "bodyType", "level", "minutes", "daysTarget", "hour", "dynamics", "crowdedStrategy"] as const;
type CampoPessoa = (typeof CAMPOS_PESSOA)[number];
type Dieta = ProfileData["diet"];
/** O que o servidor guarda de uma conta que ainda está respondendo: só o que a pessoa respondeu. */
export type PerfilRascunho = Partial<ProfileData>;
/** O perfil como o app usa: o formato completo, mas resposta não dada é `null`/`""`/lista vazia (nunca um padrão de outra pessoa). */
export type PerfilApp = Omit<ProfileData, CampoPessoa | "diet" | "mobility" | "level" | "sex"> & { [K in CampoPessoa]: ProfileData[K] | null } & {
  sex: "m" | "f" | "n" | string | null; level: 0 | 1 | 2 | 3 | null;
  diet: Omit<Dieta, "kcal" | "protein" | "pace" | "waterMl"> & { kcal: number | null; protein: number | null; pace: Dieta["pace"] | null; waterMl: number | null };
  mobility: Partial<ProfileData["mobility"]>;
};

/** Ponto de partida do app numa conta sem respostas. Só padrões técnicos (semana, Chat); nada de sexo, idade, peso, dieta, gordura, horário ou nível. */
export function perfilVazio(): PerfilApp {
  return {
    sex: null, age: null, heightCm: null, weightKg: null, bodyType: null, fatWhere: [], level: null,
    goal: { id: "", statement: "", horizonWeeks: 12, metrics: { bracoCm: 0, cinturaCm: 0, pesoKg: 0, aderenciaPct: 80 } },
    priorities: [], remembered: [], calibrate: true,
    daysUsual: [], daysTarget: null, minutes: null, weekStart: "seg", flexWeek: true, hour: null,
    prefs: {}, pinned: {}, avoid: [], dynamics: null, crowdedStrategy: null, mobility: {}, dayGym: {},
    diet: { mode: "", typical: "", restrictions: [], supplements: [], kcal: null, protein: null, pace: null, waterMl: null },
    autonomy: DEFAULT_PROFILE.autonomy, tone: DEFAULT_PROFILE.tone, reviewTime: DEFAULT_PROFILE.reviewTime, tiers: { ...DEFAULT_PROFILE.tiers },
    subPriorities: [], places: [], meta: { filledBy: "app", confirmed: true },
  };
}

/** #653 Listas fechadas das duas perguntas gerais dos Primeiros passos (id gravado → rótulo na tela). */
export const BARREIRAS = { tempo: "Falta de tempo", constancia: "Manter a constância", nao_sei: "Não saber o que fazer", enjoo: "Enjoar do treino", nada: "Nada, estou bem" } as const;
export type Barreira = keyof typeof BARREIRAS;
export const ACOMPANHAR = { comida: "Comida", sono: "Sono", agua: "Água", medidas: "Medidas do corpo" } as const;
export type Acompanhar = keyof typeof ACOMPANHAR;

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** As duas respostas como a IA da pessoa lê (só rótulos da lista fechada; sem resposta, o campo não existe). */
export function respostasGerais(perfil: unknown): { atrapalha?: string; cuidar?: string[] } {
  const p = (perfil ?? {}) as Record<string, unknown>, b = p.barreira, a = p.acompanhar;
  return {
    ...(typeof b === "string" && Object.hasOwn(BARREIRAS, b) && { atrapalha: minuscula(BARREIRAS[b as Barreira]) }),
    ...(Array.isArray(a) && a.every((x) => typeof x === "string" && Object.hasOwn(ACOMPANHAR, x)) && { cuidar: a.map((x) => minuscula(ACOMPANHAR[x as Acompanhar])) }),
  };
}

/** Os passos dos Primeiros passos, na ordem da tela. */
// #133 + "ia" (Qual IA você usa?) e "iaacesso" (Como você usa?) no fim, antes do resumo
// #480 + "casa" (O que você tem em casa) no FIM: o número de cada id antigo na rota não muda; a ordem de verdade é a do `caminhoPP` (caminho-pp.ts).
export const PASSOS_PP = ["objetivo", "musculos", "experiencia", "rotina", "onde", "dores", "corpo", "comovoce", "comida", "ia", "iaacesso", "resumo", "casa", "barreira", "acompanhar"] as const;
export type PassoPP = (typeof PASSOS_PP)[number];
export interface Falta { passo: PassoPP | null; rotulo: string }
/** O mínimo para gerar a semana: objetivo, experiência, dias, duração e onde treina. Corpo, comida e músculos não travam. */
export function faltaParaGerar(perfil: Partial<PerfilApp> | Record<string, any>): Falta[] {
  const p = (perfil ?? {}) as Record<string, any>, out: Falta[] = [];
  if (!(GOAL_IDS as readonly string[]).includes(p.goal?.id)) out.push({ passo: "objetivo", rotulo: "Objetivo" });
  if (![0, 1, 2, 3].includes(p.level)) out.push({ passo: "experiencia", rotulo: "Há quanto tempo você treina" });
  if (!(Array.isArray(p.daysUsual) && p.daysUsual.length)) out.push({ passo: "rotina", rotulo: "Dias em que você treina" });
  if (!(typeof p.minutes === "number" && p.minutes > 0)) out.push({ passo: "rotina", rotulo: "Duração do treino" });
  if (!(Array.isArray(p.places) && p.places.length)) out.push({ passo: "onde", rotulo: "Academia, casa ou os dois" });
  return out;
}
/**
 * Para CALCULAR (metas da comida, volume, cardio): o perfil com o que não foi respondido preenchido por um valor técnico.
 * Nunca para mostrar como resposta marcada nem para salvar; o perfil guardado continua sem esses campos.
 */
export function perfilCalculo(p: Partial<PerfilApp> | Record<string, any>): ProfileData {
  const d = DEFAULT_PROFILE, src = (p ?? {}) as Record<string, any>;
  const out = { ...d, ...src } as Record<string, any>;
  for (const k of CAMPOS_PESSOA) if (out[k] == null) out[k] = d[k];
  out.diet = { ...d.diet, ...Object.fromEntries(Object.entries(isObj(src.diet) ? src.diet : {}).filter(([, v]) => v != null && v !== "")) };
  out.mobility = { ...d.mobility, ...(isObj(src.mobility) ? src.mobility : {}) };
  for (const k of ["fatWhere", "priorities", "subPriorities", "daysUsual", "places", "remembered", "avoid"]) if (!Array.isArray(out[k])) out[k] = [];
  return out as ProfileData;
}
