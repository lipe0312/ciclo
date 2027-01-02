// #169 Espelho sanitizado da conta do dono (D17, docs/15 8.3): do export da conta (GET /api/account/export) sai só a
// estrutura e os números, para ensaiar no staging com cara de uso real. Regra por ALLOWLIST: cada tabela e cada campo
// (inclusive dentro dos JSON de plano, semana, itens de comida e cardio) tem regra; o que não tem é descartado e só CONTADO
// (nunca o nome nem o valor). Coluna nova no futuro não vaza por padrão. O script (scripts/espelho.mjs), o navegador e a rota
// do staging (POST /api/dev/espelho) rodam esta mesma função: o servidor não confia em quem enviou. TS puro, sem dependências.
//
// Mantém: treinos, sessões, séries, cargas, repetições, semanas, plano, IDs do catálogo, aparelhos, presença e os números do
// check-in. Isso inclui, de propósito, estes números de corpo/saúde: o peso do check-in (checkin.weight_kg), as metas do
// objetivo em cm e kg (profile.goal.metrics), as cargas lembradas (profile.remembered[].kg) e o motivo do pulo, que é um
// enum (exercise_skip.reason: ocupado|dor|sem_tempo|nao_quis|outro). Descartá-los é decisão do dono (docs/11).
// #215 (o dono aceitou levar os próprios números, desde que nada identifique): o diário da noite (treinou, água, álcool sim/não,
// fumo, cafeína, humor, dormiu bem, cardio), as medidas (braço, cintura, ombro com data), a comida (data, refeição, kcal,
// proteína, gramas, ID do alimento do catálogo, ml e teor da bebida), as metas de kcal, os modelos de refeição (só números) e a
// dor (região do catálogo, intensidade, datas).
// #270 Alimento personalizado (food_item): vão kcal, proteína, carbo e gordura por 100 g, a porção em gramas, a origem e o uso; o nome
// vira o do catálogo (pela chave) e o nome digitado de cada unidade só fica se for da lista fechada. A quantidade escrita do item da
// refeição ("2 unidades") vira só número + unidade da lista fechada (espelho-qtd.ts); o texto escrito nunca sai.
// Limite: o item da refeição guarda só kcal e proteína (food_log não tem carbo nem gordura); o app mostra carbo e gordura só da base de
// alimentos (food_item em vigor), a mesma regra na produção e no staging, então levar o food_item basta para os números baterem.
// Troca: nome/sobrenome → "Dono Espelho", e-mail → espelho@exemplo.invalid, academia → "Academia N" (id g1, g2…), nome de
// comida digitado ou falado → "Alimento N" (o mesmo nome dá o mesmo N no mesmo espelho; item com ID do catálogo leva o nome do
// catálogo), modelo de refeição → "Modelo N", e todo ID de produção (sessão, cardio, comida, meta, modelo, dor) → prefixo +
// número (s1, f12…); o servidor ainda deriva o ID gravado a partir da conta de destino, então duas contas não colidem.
// Remove: todo texto livre (notas, motivos escritos, o texto original e o "antes" da comida, o texto da quantidade (fica só número + unidade), o contexto e
// o tipo da dor, o motivo da meta, caixa, conversas, memória, "por quê"), exames, mídia, coordenadas e endereço, o corpo e a
// identidade do cadastro (sexo, idade, altura, peso do perfil, nascimento), profile_history, chaves, sessões, push e tokens.
import { CARDIO_BY_ID, EQUIPMENT_BY_ID, EXERCISE_BY_ID, MUSCLE_IDS, REGION_BY_ID, SUB_MUSCLE_IDS } from "./catalog.ts";
import { BUSY_SLOTS, MAX_PLACES } from "./lugares.ts";
import { DOWS } from "./semana.ts";
import { GOAL_IDS, HOURS, PLACES } from "./perfil.ts";
import { ALIMENTOS_COMUNS, ALIMENTO_BY_KEY } from "./alimentos.ts";
import { quantidadeEspelho, unidadesQtd } from "./espelho-qtd.ts";
import { MEALS, TEXTO_NAO_LEMBRO } from "./comida.ts";

export const ESPELHO_FORMATO = "ciclo-espelho-2";
/** O que o import aceita: o export da conta e os espelhos 1 (#169) e 2 (#215). Qualquer outro é recusado. */
export const ESPELHO_FORMATOS_ACEITOS = ["ciclo-export-1", "ciclo-espelho-1", ESPELHO_FORMATO] as const;
export const ESPELHO_IDENTIDADE = { name: "Dono", sobrenome: "Espelho", email: "espelho@exemplo.invalid" } as const;
/** Tabelas que o espelho leva (ordem de inserção: mães antes das filhas). */
export const ESPELHO_TABELAS = ["profile", "gym", "gym_weekday", "day_plan", "session", "set_log", "exercise_skip", "attendance", "checkin", "week_plan", "day_override", "cardio_log",
  "checkout", "measurement", "food_log", "food_item", "diet_target_history", "meal_template", "pain"] as const;
export type TabelaEspelho = (typeof ESPELHO_TABELAS)[number];
/** Tabelas do export que o espelho NUNCA leva (texto livre, exames, mídia, identidade, credenciais). Fora desta lista e
 *  de ESPELHO_TABELAS, a tabela é desconhecida: sai do mesmo jeito, mas conta no aviso. */
export const ESPELHO_TABELAS_FORA = ["profile_history", "inbox", "plan_edit", "media", "mcp_token", "health_exam", "reminder_state", "claude_memory", "claude_heartbeat", "passkeys", "sessions", "recovery_codes", "invites", "consent", "ui_pref", "mcp_previa", "porcao_pessoal", "porcao_sombra", "porcao_cache", "exercicio_personalizado", "chave_ia", "chave_ia_uso", "chave_ia_evento", "chave_ia_chamada", "conversa", "conversa_msg", "chat_proposta", "rotina_chat", "food_nao_comi", "user_google", "admin_log", "conta_evento", "categoria_corte", "espelho_token", "espelho_uso", "espelho_conta"] as const;
/** Teto do corpo de cada POST do espelho e o tamanho de cada lote (folga de 64 KB) quando o espelho passa dele (#215). */
export const ESPELHO_MAX_BYTES = 2 * 1024 * 1024, ESPELHO_MAX_BYTES_LOTE = ESPELHO_MAX_BYTES - 64 * 1024;
/** Máximo de linhas por tabela (o corpo da rota é limitado a 2 MB). */
export const ESPELHO_MAX_LINHAS = 20_000;

type Linha = Record<string, unknown>;
type Tabelas = { [K in Exclude<TabelaEspelho, "profile">]: Linha[] };
export interface Espelho extends Tabelas {
  formato: typeof ESPELHO_FORMATO;
  /** Cabeçalho (#215): quando o espelho foi feito, com que versão do app e quantas linhas por tabela. Só isso, nunca conteúdo. */
  gerado_em: string; versao_app: string; contagens: Record<TabelaEspelho, number>;
  user: typeof ESPELHO_IDENTIDADE;
  profile: { data: Linha; updated_at: number } | null;
}
/** Só números: quantas linhas ficaram por tabela e quanto saiu (linhas inválidas, campos fora da allowlist, desconhecidos, tabelas). */
export interface RelatorioEspelho {
  linhas: Record<TabelaEspelho, number>;
  descartados: { linhas: number; campos: number; desconhecidos: number; tabelas: number };
}
export type ResultadoEspelho = { ok: true; espelho: Espelho; relatorio: RelatorioEspelho } | { ok: false; erro: string };
/** `agora` e `versaoApp` só entram quando a entrada não traz um cabeçalho válido do espelho 2 (refazer preserva o original). */
export interface OpcoesEspelho {
  agora?: number; versaoApp?: string;
  /** Lote 2 em diante (o espelho grande vai em lotes): academias e sessões que a conta já recebeu nos lotes anteriores. Com isto,
   *  as referências a elas valem e o lote não pode trazer perfil nem academias (só o 1º traz). */
  continuacao?: { gyms: readonly string[]; sessoes: readonly string[] };
  /** #216 Teto de linhas por tabela (padrão ESPELHO_MAX_LINHAS, o do arquivo manual). A cópia semanal usa um maior. */
  maxLinhas?: number;
}

// ---------- regras (undefined = inválido ou fora; o chamador conta) ----------
interface Ctx { campos: number; desconhecidos: number; linhas: number; gyms: Map<string, string>; alimentos: Map<string, string>; maxLinhas?: number }
type Regra = (v: unknown, c: Ctx) => unknown;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

const int = (min: number, max: number): Regra => (v) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined);
const num = (min: number, max: number): Regra => (v) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined);
const bool: Regra = (v) => (typeof v === "boolean" ? v : undefined);
const um = (opts: readonly (string | number)[]): Regra => (v) => (opts.includes(v as never) ? v : undefined);
const de = (tab: object): Regra => (v) => (typeof v === "string" && own(tab, v) ? v : undefined);
const nul = (r: Regra): Regra => (v, c) => (v === null ? null : r(v, c));
const DIA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const dia: Regra = (v) => (typeof v === "string" && DIA_RE.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
const ms = int(0, 4_102_444_800_000); // até 2100
const exId = de(EXERCISE_BY_ID), eqId = de(EQUIPMENT_BY_ID), musc = um(MUSCLE_IDS), dow = um(DOWS);
const N_MUSC = MUSCLE_IDS.length; // listas e mapas por músculo
/** Academia pelo id NOVO (g1, g2…); desconhecida (apagada, de outra conta, texto) vira null. */
const gymRef: Regra = (v, c) => (typeof v === "string" ? c.gyms.get(v) ?? null : v === null ? null : undefined);
const json = (r: Regra): Regra => (v, c) => {
  if (typeof v !== "string") return r(v, c);
  try { return r(JSON.parse(v), c); } catch { return undefined; }
};
/** Lista: item inválido sai (conta); de primitivos, sem repetir. */
const lista = (r: Regra, max: number): Regra => (v, c) => {
  if (!Array.isArray(v)) return undefined;
  const out: unknown[] = [];
  for (const x of v.slice(0, max)) {
    const y = r(x, c);
    if (y === undefined) c.campos++;
    else if (typeof y === "object" || !out.includes(y)) out.push(y);
  }
  c.campos += Math.max(0, v.length - max);
  return out;
};
/** Mapa: chave e valor pelas regras; par inválido (ou valor null) sai. As chaves são dado, então contam como campo, nunca como desconhecido. */
const mapa = (k: Regra, val: Regra, max: number): Regra => (v, c) => {
  if (!isObj(v)) return undefined;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(v).slice(0, max)) {
    const kk = k(key, c), vv = kk === undefined ? undefined : val(v[key], c);
    if (kk === undefined || vv === undefined || vv === null) c.campos++; else out[kk as string] = vv;
  }
  return out;
};
interface Forma { fora?: readonly string[]; req?: readonly string[]; nulos?: readonly string[]; depois?: (o: Linha, c: Ctx) => Linha | null | undefined }
/** Objeto pela allowlist: campo com regra passa; `fora` sai (conhecido); qualquer outro sai e conta como desconhecido.
 *  `req` faltando = objeto inválido; `nulos` faltando ou inválidos = null (coluna que aceita vazio). */
const obj = (campos: Record<string, Regra>, f: Forma = {}): Regra => (v, c) => {
  if (!isObj(v)) return undefined;
  const out: Linha = {};
  for (const k of Object.keys(v)) {
    if (own(campos, k)) {
      const r = campos[k](v[k], c);
      if (r === undefined) { if (v[k] !== null) c.campos++; } else out[k] = r;
    } else if (f.fora?.includes(k)) c.campos++;
    else c.desconhecidos++;
  }
  for (const k of f.req ?? []) if (out[k] === undefined || out[k] === null) return undefined;
  for (const k of f.nulos ?? []) if (out[k] === undefined) out[k] = null;
  return f.depois ? f.depois(out, c) : out;
};

// ---------- #215 comida e diário ----------
const b01 = um([0, 1]);
/** IDs que o app gera: UUID, "recap-" + UUID (o "Não lembro" do recap), SHA-256 em hex (bebida do diário) ou 32 hex (bebida
 *  legada da migration 0197). Texto livre nunca é ID. Nenhum deles sai: o espelho troca por prefixo + número (renumerar). */
const ID_APP_RE = /^(?:recap-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$|^[0-9a-f]{64}$|^[0-9a-f]{32}$/;
/** Prefixo do ID novo por tabela (s1, f12…), como g1, g2… nas academias. O servidor ainda o deriva por conta ao gravar. */
export const ESPELHO_PREFIXO_ID = { session: "s", cardio_log: "c", food_log: "f", diet_target_history: "d", meal_template: "m", pain: "p" } as const;
const ID_ESP_RE = (p: string) => new RegExp(`^${p}\\d{1,6}$`);
/** ID aceito na entrada: do app (vai ser trocado) ou já do espelho com o prefixo da tabela (espelho refeito, lote seguinte). */
const idDe = (p: string): Regra => (v) => (typeof v !== "string" ? undefined : ID_ESP_RE(p).test(v) ? v : ID_APP_RE.test(v.toLowerCase()) ? v.toLowerCase() : undefined);
 // tabelas sem referência: o prefixo certo entra em renumerar
/** Cardio que o diário sincroniza ("ck-<data>"): o app o reencontra por esse id, então fica como está (só a data). */
const CK_RE = /^ck-\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** Troca todo ID do app por prefixo + número na ordem das linhas; o que já é do espelho (ou "ck-<data>") fica. `mapa` guarda
 *  original → novo para as referências (séries e pulos apontam para a sessão). */
function renumerar(rows: Linha[], p: string, mapa?: Map<string, string>): Linha[] {
  const re = ID_ESP_RE(p), usados = new Set(rows.map((r) => String(r.id)).filter((id) => re.test(id)));
  let n = 0;
  return rows.map((r) => {
    const id = String(r.id);
    if (re.test(id) || CK_RE.test(id)) return r;
    do n++; while (usados.has(`${p}${n}`));
    mapa?.set(id, `${p}${n}`);
    return { ...r, id: `${p}${n}` };
  });
}
/** Item gravado da refeição (#87): o nome fica só até a troca por "Alimento N"; a quantidade escrita vira só número + unidade da
 *  lista fechada (#270: "2 unidades" chega; o texto livre nunca) e os gramas ficam. */
const itemComida = obj({ nome: (v) => (typeof v === "string" ? v.slice(0, 200) : undefined), qtd: (v) => quantidadeEspelho(v) ?? undefined, g: nul(num(0, 5000)), kcal: num(0, 20_000), prot: num(0, 1000),
  fonte: um(["estimativa", "rotulo", "parser"]), key: nul(de(ALIMENTO_BY_KEY)) }, { req: ["kcal", "prot"], nulos: ["qtd", "g", "key"],
  depois: (o) => ({ nome: o.nome ?? "", qtd: o.qtd, g: o.g, kcal: o.kcal, prot: o.prot, fonte: o.fonte ?? "parser", key: o.key }) });
/** #270 Alimento personalizado (food_item = ajuste da pessoa sobre um alimento do catálogo): vão os números (por 100 g) e a porção em
 *  gramas; o nome vira o do catálogo e o nome de cada unidade só fica se for de uma lista fechada (a do catálogo e as medidas do
 *  app), senão "unidade". Nome e unidade digitados são texto livre e não saem. */
let _nomesUn: Set<string> | null = null;
const nomesUnidade = () => (_nomesUn ??= new Set<string>([...unidadesQtd(), ...ALIMENTOS_COMUNS.flatMap((a) => a.unidades.flatMap((u) => (u.pl ? [u.nome, u.pl] : [u.nome])))]));
const unidadeItem = obj({ nome: (v) => (typeof v === "string" ? (nomesUnidade().has(v) ? v : "unidade") : undefined), g: num(1, 1000), pl: (v) => (typeof v === "string" && nomesUnidade().has(v) ? v : undefined) },
  { req: ["nome", "g"] });
const itemBase = obj({ key: de(ALIMENTO_BY_KEY), kcal: num(0, 900), protein: num(0, 100), carb: num(0, 100), fat: num(0, 100), units: json(lista(unidadeItem, 6)), source: um(["taco", "rotulo", "usuario"]),
  uses: int(0, 1_000_000), last_used_at: nul(ms), updated_at: ms }, { fora: ["name"], req: ["key", "kcal", "protein", "carb", "fat", "source", "updated_at"], nulos: ["units", "last_used_at"],
  depois: (o) => {
    const base = ALIMENTO_BY_KEY[o.key as string];
    const units = Array.isArray(o.units) && o.units.length ? o.units : base.unidades.map((u) => ({ nome: u.nome, g: u.g, ...(u.pl ? { pl: u.pl } : {}) }));
    return { key: o.key, name: base.nome, kcal: o.kcal, protein: o.protein, carb: o.carb, fat: o.fat, units, source: o.source, uses: o.uses ?? 0, last_used_at: o.last_used_at, updated_at: o.updated_at };
  } });
/** Cardio do diário (checkout.cardio_json, como o Worker grava): tipo do catálogo com minutos e/ou passos; vazio → null. */
const cardioDoDia = obj({ type: de(CARDIO_BY_ID), minutes: int(1, 300), steps: int(0, 100_000), intensity: um(["zona2", "moderado", "intervalado"]) }, { depois: (o) => {
  const tipo = o.type !== undefined && o.minutes !== undefined;
  const out: Linha = { ...(tipo ? { type: o.type, minutes: o.minutes, ...(o.intensity !== undefined ? { intensity: o.intensity } : {}) } : {}), ...(o.steps !== undefined ? { steps: o.steps } : {}) };
  return Object.keys(out).length ? out : null;
} });

// ---------- plano do dia, semana e opções ----------
const KINDS = ["livre", "maquina", "cabo", "corpo"] as const;
const MODOS = ["normal", "compensatorio", "expresso"] as const;
const TIPOS = { sup: "Superior", inf: "Inferior", full: "Corpo inteiro", push: "Empurrar", pull: "Puxar", legs: "Pernas" } as const;
const item = obj({
  exerciseId: exId, muscle: musc, kind: um(KINDS), sets: int(0, 20), reps: (v) => (Array.isArray(v) && v.length === 2 && v.every((x) => int(0, 100)(x, {} as Ctx) !== undefined) ? [...v] : undefined),
  rest: int(0, 900), alts: lista(exId, 20), prehab: bool, manual: bool, rir: int(0, 5), par: (v) => (typeof v === "string" && /^[A-Z][1-9]$/.test(v) ? v : undefined),
}, { fora: ["nm", "personalizado"], req: ["exerciseId"], depois: (o) => {
  // nome sempre do catálogo (o da pessoa pode ser texto livre); o resto do catálogo se faltar
  const ex = EXERCISE_BY_ID[o.exerciseId as string];
  return { exerciseId: ex.id, nm: ex.nm, muscle: o.muscle ?? ex.m, kind: o.kind ?? ex.kind, sets: o.sets ?? 0, reps: o.reps ?? [...ex.r], rest: o.rest ?? ex.rest, alts: o.alts ?? [],
    ...(o.prehab !== undefined ? { prehab: o.prehab } : {}), ...(o.manual !== undefined ? { manual: o.manual } : {}), ...(o.rir !== undefined ? { rir: o.rir } : {}), ...(o.par !== undefined ? { par: o.par } : {}) };
} });
/** Nome do plano tirado da estrutura (o nome salvo pode ter sido escrito pela pessoa). */
function nomeDoPlano(o: Linha): string {
  if (o.mode === "compensatorio") return "Corpo inteiro compensatório";
  if (o.mode === "expresso") return "Expresso · só prioridades";
  const g = (o.groups as string[] | undefined) ?? [];
  const tipo = (o.tipo as keyof typeof TIPOS | undefined) ?? (g.length === 2 ? "full" : (g[0] as keyof typeof TIPOS | undefined));
  return tipo ? `${TIPOS[tipo]}${o.letra ? ` ${o.letra}` : ""}` : "Treino";
}
const plano = obj({
  mode: um(MODOS), groups: lista(um(["sup", "inf"]), 2), items: lista(item, 40), prehab: lista(item, 10), dropped: lista(musc, N_MUSC),
  missing: lista(obj({ muscle: musc, reason: um(["aparelho", "dor"]) }, { req: ["muscle", "reason"] }), N_MUSC),
  cap: int(0, 200), setsTotal: int(0, 200), estMinutes: int(0, 600), weekClosePct: num(0, 1000), suggestCompensatory: bool,
  perMuscle: mapa(musc, num(0, 100), N_MUSC), leve: bool, revisao: um(["pendente", "revisada", "mantida"]),
  tipo: um(Object.keys(TIPOS)), letra: (v) => (typeof v === "string" && /^[A-Z]$/.test(v) ? v : undefined), enfase: lista(musc, N_MUSC),
}, { fora: ["name", "why"], depois: (o) => ({
  name: nomeDoPlano(o), mode: o.mode ?? "normal", groups: o.groups ?? [], items: o.items ?? [], prehab: o.prehab ?? [], why: [], dropped: o.dropped ?? [],
  missing: o.missing ?? [], cap: o.cap ?? 0, setsTotal: o.setsTotal ?? 0, estMinutes: o.estMinutes ?? 0, weekClosePct: o.weekClosePct ?? 0,
  suggestCompensatory: o.suggestCompensatory ?? false, perMuscle: o.perMuscle ?? {},
  ...Object.fromEntries((["leve", "revisao", "tipo", "letra", "enfase"] as const).filter((k) => o[k] !== undefined).map((k) => [k, o[k]])),
}) });
const opcoes = obj({
  split: nul(um(["sup", "inf", "full"])), focus: nul(lista(musc, N_MUSC)), mode: um(MODOS), minutes: int(10, 240), gymId: gymRef,
  format: um(["tradicional", "superserie", "circuito"]), crowded: bool, keep: bool, ocupados: lista(eqId, 100),
  estilo: um(["livre", "maquina"]), leve: bool, adiantar: musc,
});
const diaSemana = obj({
  date: dia, dow, kind: um(["treino", "folga", "extra"]), plan: nul(plano), gymId: gymRef, opts: opcoes, source: um(["auto", "voce", "claude"]),
}, { fora: ["warn", "cardio", "repoe"], req: ["date", "dow", "kind"], depois: (o) => ({ date: o.date, dow: o.dow, kind: o.kind, plan: o.plan ?? null, gymId: o.gymId ?? null, opts: o.opts ?? {}, source: o.source ?? "auto", warn: [] }) });
const semana = obj({ weekStart: dia, targets: mapa(musc, int(0, 100), N_MUSC), days: lista(diaSemana, 14) }, { fora: ["avisos", "meta"], req: ["weekStart"],
  depois: (o) => ({ weekStart: o.weekStart, targets: o.targets ?? {}, days: o.days ?? [] }) });
/** Semana como o Worker guarda (Stored): plano, escolhas por dia e progressão. Textos (mudanças, motivo do deload) e as
 *  assinaturas (trocas, presença) saem; sem elas o app só recalcula a semana na próxima leitura. */
const semanaGuardada = obj({
  plan: semana, overrides: mapa(dia, obj({ kind: um(["treino", "folga", "extra"]), opts: opcoes }, { req: ["kind"] }), 14),
  progression: obj({ targets: mapa(musc, int(0, 100), N_MUSC), offsets: mapa(musc, num(-50, 50), N_MUSC), deload: obj({ on: bool }, { fora: ["reason"] }), stalled: int(0, 1000) },
    { fora: ["changes"], req: ["targets"], depois: (o) => ({ targets: o.targets, offsets: o.offsets ?? {}, changes: [], deload: { on: (o.deload as Linha | undefined)?.on ?? false, reason: null }, stalled: o.stalled ?? 0 }) }),
  basis: lista(dia, 14),
}, { fora: ["trocas", "presenca"], req: ["plan", "progression"], depois: (o) => ({ plan: o.plan, overrides: o.overrides ?? {}, progression: o.progression, basis: o.basis ?? [] }) });
const resumo = obj({
  durationMs: int(0, 7 * 86_400_000), sets: int(0, 2000), volume: num(0, 1e8),
  vs: obj({ current: num(0, 1e8), comparable: num(0, 1e8), avg4: num(0, 1e8), pct: nul(num(-1e6, 1e6)) }, { req: ["current", "comparable", "avg4"], nulos: ["pct"] }),
  prs: lista(obj({ kind: um(["reps", "e1rm", "carga"]), value: num(-1e6, 1e6), prev: num(-1e6, 1e6), exerciseId: exId }, { req: ["kind", "value", "prev", "exerciseId"] }), 60),
  perExercise: lista(obj({ exerciseId: exId, sets: int(0, 200), avgKg: num(0, 1e4), avgReps: num(0, 1e4), lastAvgKg: nul(num(0, 1e4)), lastAvgReps: nul(num(0, 1e4)), deltaKg: nul(num(-1e4, 1e4)), deltaReps: nul(num(-1e4, 1e4)) },
    { req: ["exerciseId", "sets", "avgKg", "avgReps"], nulos: ["lastAvgKg", "lastAvgReps", "deltaKg", "deltaReps"] }), 60),
}, { req: ["durationMs", "sets", "volume", "vs"], depois: (o) => ({ ...o, prs: o.prs ?? [], perExercise: o.perExercise ?? [] }) });

// ---------- perfil (só preferências de treino) ----------
const perfil = obj({
  level: int(0, 3), priorities: lista(musc, N_MUSC), subPriorities: lista(um(SUB_MUSCLE_IDS), 15),
  remembered: lista(obj({ exerciseId: exId, kg: num(0, 600), reps: int(1, 30), confidence: um(["certeza", "aproximado"]) }, { req: ["exerciseId", "kg", "reps", "confidence"] }), 4),
  calibrate: bool, daysUsual: lista(dow, 7), daysTarget: int(1, 7), minutes: int(20, 180), weekStart: dow, flexWeek: bool, hour: um(HOURS),
  prefs: mapa(musc, um(["livre", "maquina", "cabo", "tanto_faz"]), N_MUSC), pinned: mapa(musc, exId, N_MUSC), avoid: lista(exId, 30),
  dynamics: um(["tradicional", "superserie", "circuito"]), crowdedStrategy: um(["halteres", "reordenar", "esperar"]),
  mobility: obj({ squat: bool, overhead: bool }), dayGym: mapa(dow, gymRef, 7),
  goal: obj({ id: um(GOAL_IDS), horizonWeeks: um([8, 12, 16]), since: dia, metrics: obj({ bracoCm: num(-5, 10), cinturaCm: num(-20, 20), pesoKg: num(-30, 30), aderenciaPct: int(0, 100) }) }, { fora: ["statement"] }),
  places: lista(um(PLACES), 2), equipamentos: lista(eqId, 100),
}, { fora: ["sex", "age", "heightCm", "weightKg", "bodyType", "fatWhere", "diet", "autonomy", "tone", "reviewTime", "tiers", "meta", "treinoAtual", "divisaoEscolha", "ia", "iaPedidos", "iaGuia", "saude"] });

// ---------- tabelas (colunas do export) ----------
/** Origens da presença que o espelho mantém ('inicio'/'fim' = treino gravado, que o app protege; #272). Outro texto vira "app". */
export const ESPELHO_ORIGENS_PRESENCA = ["app", "claude", "resumo", "fim", "inicio", "auto"] as const;
interface Tab { regra: Regra; chave: (l: Linha) => string; max?: number }
const T: Record<Exclude<TabelaEspelho, "profile">, Tab> = {
  gym: { regra: obj({ id: (v) => (typeof v === "string" ? v : undefined), equipment: json(lista(eqId, 200)), busy_hours: json(lista(um(BUSY_SLOTS), 12)), kind: um(["academia", "casa", "hotel"]), sort: int(0, 1000), created_at: ms, deleted_at: nul(ms) },
    { fora: ["name", "lat", "lng", "address"], req: ["id", "created_at"], nulos: ["deleted_at"] }), chave: (l) => String(l.id), max: MAX_PLACES },
  gym_weekday: { regra: obj({ gym_id: gymRef, weekday: dow }, { req: ["gym_id", "weekday"] }), chave: (l) => String(l.weekday) },
  day_plan: { regra: obj({ date: dia, gym_id: gymRef, plan: json(plano), source: um(["core", "claude", "manual"]), created_at: ms }, { fora: ["input"], req: ["date", "plan", "source", "created_at"], nulos: ["gym_id"] }), chave: (l) => String(l.date) },
  session: { regra: obj({ id: idDe("s"), date: dia, gym_id: gymRef, plan: json(plano), started_at: ms, finished_at: nul(ms), closed_by: nul(um(["usuario", "auto"])), summary: nul(json(resumo)) },
    { fora: ["feedback"], req: ["id", "date", "plan", "started_at"], nulos: ["gym_id", "finished_at", "closed_by", "summary"] }), chave: (l) => String(l.id) },
  set_log: { regra: obj({ session_id: idDe("s"), exercise_id: exId, muscle: musc, set_no: int(1, 50), kg: nul(num(0, 1000)), reps: nul(int(0, 1000)), segundos: nul(int(1, 3600)), rir: nul(int(0, 10)), created_at: ms },
    { req: ["session_id", "exercise_id", "muscle", "set_no", "created_at"], nulos: ["kg", "reps", "segundos", "rir"] }), chave: (l) => `${l.session_id}|${l.exercise_id}|${l.set_no}` },
  exercise_skip: { regra: obj({ session_id: idDe("s"), exercise_id: exId, reason: um(["ocupado", "dor", "sem_tempo", "nao_quis", "outro"]), created_at: ms }, { req: ["session_id", "exercise_id", "reason", "created_at"] }),
    chave: (l) => `${l.session_id}|${l.exercise_id}` },
  attendance: { regra: obj({ date: dia, status: um(["fui", "nao_fui", "folga"]), source: (v) => (ESPELHO_ORIGENS_PRESENCA.includes(v as never) ? v : "app"), updated_at: ms },
    { fora: ["reason"], req: ["date", "status", "updated_at"], depois: (o) => ({ ...o, source: o.source ?? "app" }) }), chave: (l) => String(l.date) },
  checkin: { regra: obj({ date: dia, sleep_h: int(5, 9), energy: int(1, 3), soreness: int(0, 2), stress: int(1, 3), food: int(-1, 1), weight_kg: nul(num(30, 250)), updated_at: ms },
    { fora: ["note"], req: ["date", "sleep_h", "energy", "soreness", "stress", "food", "updated_at"], nulos: ["weight_kg"] }), chave: (l) => String(l.date) },
  week_plan: { regra: obj({ week_start: dia, version: int(1, 10_000), plan_json: json(semanaGuardada), source: um(["auto", "regenerar", "ajuste", "falta", "extra", "desfazer"]), created_at: ms },
    { req: ["week_start", "version", "plan_json", "source", "created_at"] }), chave: (l) => `${l.week_start}|${l.version}` },
  day_override: { regra: obj({ date: dia, kind: um(["treino", "folga", "extra"]), opts: json(opcoes), updated_at: ms }, { req: ["date", "kind", "updated_at"], depois: (o) => ({ ...o, opts: o.opts ?? {} }) }), chave: (l) => String(l.date) },
  cardio_log: { regra: obj({ id: (v, c) => (typeof v === "string" && CK_RE.test(v) ? v : idDe("c")(v, c)), date: dia, type: de(CARDIO_BY_ID), minutes: int(1, 300), intensity: um(["zona2", "moderado", "intervalado"]), distance_km: nul(num(0.1, 200)), created_at: ms },
    { req: ["id", "date", "type", "minutes", "intensity", "created_at"], nulos: ["distance_km"] }), chave: (l) => String(l.id) },
  // #215 diário da noite: só números e enums (0/1 como o banco guarda); nota e motivo da falta são texto livre
  checkout: { regra: obj({ date: dia, trained: nul(b01), cardio_json: nul(json(cardioDoDia)), water_ml: nul(int(0, 10_000)), alcohol_yes: nul(b01), smoke: nul(b01), smoke_qty: nul(int(1, 100)),
    caffeine_late: nul(b01), mood: nul(int(1, 5)), sleep_ok: nul(b01), source: um(["app", "resumo", "claude"]), updated_at: ms },
    { fora: ["note", "motivo_falta"], req: ["date", "updated_at"], nulos: ["trained", "cardio_json", "water_ml", "alcohol_yes", "smoke", "smoke_qty", "caffeine_late", "mood", "sleep_ok"],
      depois: (o) => ({ ...o, source: o.source ?? "app" }) }), chave: (l) => String(l.date) },
  measurement: { regra: obj({ date: dia, arm_cm: nul(num(15, 70)), waist_cm: nul(num(40, 200)), shoulder_cm: nul(num(60, 200)), updated_at: ms },
    { req: ["date", "updated_at"], nulos: ["arm_cm", "waist_cm", "shoulder_cm"] }), chave: (l) => String(l.date) },
  // nome digitado fica aqui só até o fim (pseudonimizarComida): o espelho nunca sai com ele
  food_log: { regra: obj({ id: idDe("f"), date: dia, raw_text: (v) => (typeof v === "string" ? v.slice(0, 2000) : undefined), meal: nul(um(MEALS)), items: nul(json(lista(itemComida, 40))),
    kcal: nul(num(0, 20_000)), protein: nul(num(0, 1000)), kcal_est: nul(num(0, 20_000)), protein_est: nul(num(0, 1000)), manual: b01, source: um(["local", "claude"]),
    confidence: nul(um(["alta", "media", "baixa", "estimativa", "substituida"])), created_at: ms, lote: nul((v) => (typeof v === "string" && /^lt_[0-9a-f]{8,60}$/.test(v) ? v : undefined)),
    via: nul(um(["mcp"])), corrigido_at: nul(ms), bebida: b01, bebida_ml: nul(num(0.001, 10_000)), bebida_teor: nul(num(0.001, 100)), bebida_estimada: b01, bebida_diario: b01 },
    { fora: ["raw_original", "antes"], req: ["id", "date", "created_at"], nulos: ["meal", "items", "kcal", "protein", "kcal_est", "protein_est", "confidence", "lote", "via", "corrigido_at", "bebida_ml", "bebida_teor"],
      depois: (o) => ({ id: o.id, date: o.date, meal: o.meal, raw_text: o.raw_text ?? "", items: o.items, kcal: o.kcal, protein: o.protein, kcal_est: o.kcal_est, protein_est: o.protein_est,
        manual: o.manual ?? 0, source: o.source ?? "local", confidence: o.confidence, created_at: o.created_at, lote: o.lote, via: o.via, corrigido_at: o.corrigido_at,
        bebida: o.bebida ?? 0, bebida_ml: o.bebida_ml, bebida_teor: o.bebida_ml == null ? null : o.bebida_teor, bebida_estimada: o.bebida_estimada ?? 0, bebida_diario: o.bebida_diario ?? 0 }) }),
    chave: (l) => String(l.id) },
  food_item: { regra: itemBase, chave: (l) => String(l.key), max: 200 },
  diet_target_history: { regra: obj({ id: idDe("d"), date: dia, kcal_before: int(800, 8000), kcal_after: int(800, 8000), adjust: int(-150, 150), tdee: nul(int(800, 8000)), trend_kg_week: nul(num(-5, 5)),
    code: um(["ok", "dentro", "cintura"]), created_at: ms }, { fora: ["reason"], req: ["id", "date", "kcal_before", "kcal_after", "adjust", "code", "created_at"], nulos: ["tdee", "trend_kg_week"] }),
    chave: (l) => String(l.id) },
  // nome e texto do modelo são da pessoa: viram "Modelo N" no fim (a ordem do export)
  meal_template: { regra: obj({ id: idDe("m"), name: (v) => (typeof v === "string" && PSEUDO_MODELO.test(v) ? v : undefined), meal: nul(um(MEALS)), kcal: nul(num(0, 20_000)), protein: nul(num(0, 1000)), created_at: ms },
    { fora: ["text"], req: ["id", "created_at"], nulos: ["meal", "kcal", "protein"] }), chave: (l) => String(l.id) },
  pain: { regra: obj({ id: idDe("p"), region: de(REGION_BY_ID), intensity: int(1, 3), created_at: ms, resolved_at: nul(ms) },
    { fora: ["kind", "context"], req: ["id", "region", "intensity", "created_at"], nulos: ["resolved_at"] }), chave: (l) => String(l.id) },
};

const PSEUDO_ALIMENTO = /^Alimento \d{1,6}$/, PSEUDO_MODELO = /^Modelo \d{1,4}$/;
/** #215 Nome de comida → "Alimento N": o mesmo nome (sem diferença de caixa e espaços) dá o mesmo N no espelho inteiro. */
function alimentoN(c: Ctx, nome: unknown): string {
  if (typeof nome === "string" && PSEUDO_ALIMENTO.test(nome)) return nome; // já trocado (espelho refeito, lote seguinte)
  const k = typeof nome === "string" ? nome.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase() : "";
  let v = c.alimentos.get(k);
  if (!v) { v = `Alimento ${c.alimentos.size + 1}`; c.alimentos.set(k, v); }
  return v;
}
/** Troca todo nome digitado pela pessoa na ordem final das linhas (refazer o espelho dá os mesmos números). O "Não lembro" do
 *  app e a bebida têm texto fixo do app; item com ID do catálogo leva o nome do catálogo. */
function pseudonimizarComida(rows: Linha[], c: Ctx): Linha[] {
  return rows.map((r) => {
    const items = Array.isArray(r.items) ? (r.items as Linha[]).map((i) => ({ ...i, nome: i.key ? ALIMENTO_BY_KEY[i.key as string].nome : alimentoN(c, i.nome) })) : null;
    const raw_text = r.bebida === 1 ? "Bebida"
      : r.raw_text === TEXTO_NAO_LEMBRO ? TEXTO_NAO_LEMBRO
      : items?.length ? items.map((i) => i.nome).join(", ").slice(0, 2000) : alimentoN(c, r.raw_text);
    return { ...r, raw_text, items };
  });
}

function linhas(v: unknown, t: Tab, c: Ctx): Linha[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) { c.campos++; return []; }
  const out: Linha[] = [], vistas = new Set<string>(), max = t.max ?? c.maxLinhas ?? ESPELHO_MAX_LINHAS;
  for (const x of v) {
    const l = out.length < max ? (t.regra(x, c) as Linha | undefined) : undefined;
    if (!l || vistas.has(t.chave(l))) { c.linhas++; continue; }
    vistas.add(t.chave(l)); out.push(l);
  }
  return out;
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
/** Versão do app: só números (x.y.z), hash do commit (APP_VERSION do deploy) ou "dev". Qualquer outro texto (até sufixo) vira "desconhecida". */
const VERSAO_RE = /^(?:\d{1,4}\.\d{1,4}\.\d{1,4}|[0-9a-f]{7,40}|dev)$/;
const versaoOk = (v: unknown): v is string => typeof v === "string" && VERSAO_RE.test(v);

/**
 * Export da conta (ou um espelho 1 ou 2 já feito) → espelho 2. Nunca lança e nunca devolve trecho da entrada: o erro é uma
 * frase fixa. Ordem: academias primeiro (o id novo g1, g2… vale para todas as referências), depois sessões (séries e pulos só
 * de sessão que ficou). O cabeçalho do arquivo nunca manda: as contagens são refeitas; data e versão de um espelho 2 válido
 * ficam (refazer dá o mesmo arquivo), senão vêm de `opcoes`.
 */
export function sanitizarEspelho(entrada: unknown, opcoes: OpcoesEspelho = {}): ResultadoEspelho {
  if (!isObj(entrada)) return { ok: false, erro: "o arquivo não é um export do Ciclo" };
  if (!(ESPELHO_FORMATOS_ACEITOS as readonly unknown[]).includes(entrada.formato)) return { ok: false, erro: "formato desconhecido: use o export de Conta > Dados" };
  const c: Ctx = { campos: 0, desconhecidos: 0, linhas: 0, gyms: new Map(), alimentos: new Map(),
    maxLinhas: Number.isInteger(opcoes.maxLinhas) && (opcoes.maxLinhas as number) > 0 ? opcoes.maxLinhas : undefined };
  let tabelas = 0;
  const conhecidas = new Set<string>(["formato", "exportadoEm", "gerado_em", "versao_app", "contagens", "user", ...ESPELHO_TABELAS]);
  for (const k of Object.keys(entrada)) {
    if (conhecidas.has(k)) continue;
    if ((ESPELHO_TABELAS_FORA as readonly string[]).includes(k)) tabelas++; else c.desconhecidos++;
  }
  const v2 = entrada.formato === ESPELHO_FORMATO;
  const gerado_em = v2 && typeof entrada.gerado_em === "string" && ISO_RE.test(entrada.gerado_em) && !Number.isNaN(Date.parse(entrada.gerado_em))
    ? entrada.gerado_em : new Date(opcoes.agora ?? Date.now()).toISOString();
  const versao_app = v2 && versaoOk(entrada.versao_app) ? entrada.versao_app : versaoOk(opcoes.versaoApp) ? opcoes.versaoApp : "desconhecida";

  const cont = opcoes.continuacao;
  // academias apagadas não vão (nem as referências a elas); as que ficam ganham id e nome novos, na ordem do export.
  // Lote seguinte: as academias são as que a conta já tem (do 1º lote); academia ou perfil no lote saem (contam).
  const gymsBrutas = linhas(entrada.gym, T.gym, c).filter((g) => (g.deleted_at == null && !cont ? true : (c.linhas++, false)));
  gymsBrutas.forEach((g, i) => c.gyms.set(g.id as string, `g${i + 1}`));
  for (const g of cont?.gyms ?? []) if (/^g\d{1,3}$/.test(g)) c.gyms.set(g, g);
  const gym = gymsBrutas.map((g, i) => ({ id: `g${i + 1}`, name: `Academia ${i + 1}`, kind: g.kind ?? "academia", equipment: g.equipment ?? [], busy_hours: g.busy_hours ?? [], sort: g.sort ?? i, created_at: g.created_at }));

  let profile: Espelho["profile"] = null;
  if (cont && entrada.profile != null) c.linhas++;
  else if (isObj(entrada.profile)) {
    const p = obj({ data: json(perfil), updated_at: ms }, { req: ["data", "updated_at"] })(entrada.profile, c) as Espelho["profile"] | undefined;
    if (p) profile = p; else c.linhas++;
  } else if (entrada.profile != null) c.campos++;

  const sMapa = new Map<string, string>();
  const session = renumerar(linhas(entrada.session, T.session, c), ESPELHO_PREFIXO_ID.session, sMapa);
  const sids = new Set([...session.map((s) => s.id as string), ...(cont?.sessoes ?? [])]);
  const daSessao = (l: Linha[]) => l.map((x) => ({ ...x, session_id: sMapa.get(x.session_id as string) ?? x.session_id }))
    .filter((x) => (sids.has(x.session_id as string) ? true : (c.linhas++, false)));
  const tabs: Tabelas = {
    gym, gym_weekday: linhas(entrada.gym_weekday, T.gym_weekday, c).filter((l) => (l.gym_id ? true : (c.linhas++, false))),
    day_plan: linhas(entrada.day_plan, T.day_plan, c), session,
    set_log: daSessao(linhas(entrada.set_log, T.set_log, c)), exercise_skip: daSessao(linhas(entrada.exercise_skip, T.exercise_skip, c)),
    attendance: linhas(entrada.attendance, T.attendance, c), checkin: linhas(entrada.checkin, T.checkin, c),
    week_plan: linhas(entrada.week_plan, T.week_plan, c), day_override: linhas(entrada.day_override, T.day_override, c),
    cardio_log: renumerar(linhas(entrada.cardio_log, T.cardio_log, c), ESPELHO_PREFIXO_ID.cardio_log),
    checkout: linhas(entrada.checkout, T.checkout, c), measurement: linhas(entrada.measurement, T.measurement, c),
    food_log: renumerar(pseudonimizarComida(linhas(entrada.food_log, T.food_log, c), c), ESPELHO_PREFIXO_ID.food_log),
    food_item: linhas(entrada.food_item, T.food_item, c),
    diet_target_history: renumerar(linhas(entrada.diet_target_history, T.diet_target_history, c), ESPELHO_PREFIXO_ID.diet_target_history),
    meal_template: renumerar(linhas(entrada.meal_template, T.meal_template, c), ESPELHO_PREFIXO_ID.meal_template).map((m, i) => {
      const nome = (m.name as string | undefined) ?? `Modelo ${i + 1}`;
      return { id: m.id, name: nome, text: nome, meal: m.meal, kcal: m.kcal, protein: m.protein, created_at: m.created_at };
    }),
    pain: renumerar(linhas(entrada.pain, T.pain, c), ESPELHO_PREFIXO_ID.pain),
  };
  const contagem = Object.fromEntries(ESPELHO_TABELAS.map((t) => [t, t === "profile" ? (profile ? 1 : 0) : tabs[t].length])) as Record<TabelaEspelho, number>;
  const espelho: Espelho = { formato: ESPELHO_FORMATO, gerado_em, versao_app, contagens: { ...contagem }, user: { ...ESPELHO_IDENTIDADE }, profile, ...tabs };
  return { ok: true, espelho, relatorio: { linhas: contagem, descartados: { linhas: c.linhas, campos: c.campos, desconhecidos: c.desconhecidos, tabelas } } };
}

/** Um lote sem linhas, com o cabeçalho do espelho (a ordem das chaves é a do JSON que sai; o perfil só vai no 1º). */
export function loteVazio(e: Pick<Espelho, "formato" | "gerado_em" | "versao_app" | "contagens" | "user" | "profile">, primeiro: boolean): Espelho {
  return {
    formato: e.formato, gerado_em: e.gerado_em, versao_app: e.versao_app, contagens: e.contagens, user: e.user, profile: primeiro ? e.profile : null,
    ...(Object.fromEntries(ESPELHO_TABELAS.filter((t) => t !== "profile").map((t) => [t, []])) as unknown as Tabelas),
  };
}

/** Espelho grande → lotes de até `maxBytes` (JSON), na ordem das tabelas (mães antes das filhas), cada um um espelho 2 completo.
 *  O 1º leva perfil e academias; os seguintes só linhas (o servidor confere as referências com o que o 1º já gravou). Uma
 *  tabela grande pode ser partida entre lotes. Linha sozinha maior que o teto fica num lote próprio (o servidor recusa com 413). */
export function lotesDoEspelho(e: Espelho, maxBytes: number): Espelho[] {
  const tam = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length;
  const novo = (primeiro: boolean) => loteVazio(e, primeiro);
  const lotes = [novo(true)];
  let atual = lotes[0], bytes = tam(atual), linhasNoLote = 0;
  for (const t of ESPELHO_TABELAS) {
    if (t === "profile") continue;
    for (const l of e[t]) {
      const n = tam(l) + 1;
      if (bytes + n > maxBytes && linhasNoLote > 0 && t !== "gym" && t !== "gym_weekday") {
        atual = novo(false); lotes.push(atual); bytes = tam(atual); linhasNoLote = 0;
      }
      atual[t].push(l); bytes += n; linhasNoLote++;
    }
  }
  return lotes;
}
