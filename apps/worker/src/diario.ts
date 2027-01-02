// Diário (#27): checkout da noite, resumo dos dias sem abrir, lembrete e exames. SQL só com bind e SEMPRE por user_id.
// Regras no core (@ciclo/core: diario.ts); aqui só formato (http.ts) e banco. Dado de saúde nunca vai para log.
import { CONTA_SQL, reconciliar, semRealNaRefeicao } from "./comida-estimativa.ts";
import {
  BEBIDAS, CARDIO_BY_ID, EXAM_MAX_TEXT, MEALS, MOTIVO_FALTA_MAX, RECAP_MES_DIAS, kcalBebida, checkExamSummary, checkoutCardioEntry, estimateFood, estimativaRefeicao, CONF_SUBSTITUIDA, TEXTO_NAO_LEMBRO,
  examExpiresAt, faltasComMotivo, healthMaintenance, healthText, healthWeek, mergeRecap, limparMotivoFalta, mondayOf, motivoAoSalvar, recapDias, reviewWindow, totalDoses, weekDates,
  cardioDoCheckout, cardioMinutos, checkoutCardioJson, passosDoCheckout, treinosPorDia,
} from "@ciclo/core";
import type { CardioEntry, CheckoutLite, Doses, Meal } from "@ciclo/core";
import { apagadaNoMeio, semCorteSql } from "./categoria-corte.ts";
import { campoPii, cortarPii, reduzirLaudo } from "@ciclo/core/pii";
import type { ResultadoPii } from "@ciclo/core/pii";
import { contaPii, exigirSemSuspeita, limpador, limpadorDe, textoLivre } from "./texto-livre.ts";
import type { Env } from "./env.ts";
import { marcarEnvio } from "./envio-unico.ts";
import type { Envio } from "./envio-unico.ts";
import { HttpError, date, id, int, oneOf, str } from "./http.ts";
import { consultaAlcool, diasAlcool, gravarMedidas, idsAdicao, relatoAlcool } from "./alcool.ts";
import { parse } from "./db.ts";
import {
  AVISO_PRESENCA, cardioDias, cardioDoCheckoutPorDia, conferirPresenca, consultaCardio, consultaPresenca, consultaSessoes, linhasCardio, presencaDosDias, presencaPorDia,
  registrosDoDia, responderTreinou,
} from "./registros-dia.ts";

// #166/#231 texto livre: o filtro mora em texto-livre.ts (db.ts também usa); reexportado para quem já importava daqui
export { contaPii, exigirSemSuspeita, limpador, limpadorDe, textoLivre } from "./texto-livre.ts";

const INTENS = ["zona2", "moderado", "intervalado"] as const;
const SOURCES = ["app", "resumo", "claude"] as const;
export type CheckoutSource = (typeof SOURCES)[number];

/** booleano opcional → 0/1/null (a validação de formato do http.ts não tem bool). */
function bool(v: unknown, field: string): 0 | 1 | null {
  if (v == null) return null;
  if (typeof v !== "boolean") throw new HttpError(400, `${field} deve ser true|false`);
  return v ? 1 : 0;
}
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

// ---------- checkout ----------
// #199 fonte única: o "Treinou?" vem da presença (attendance) ∪ sessões, como em Hoje e na Evolução; o cardio com tipo/minutos é a
// linha "ck-<data>" de cardio_log e `cardioMinDia` é o total do dia; o checkout grava só os passos em cardio_json. As colunas
// legadas (trained, tipo/minutos em cardio_json) ficam no banco e não são lidas.
interface CheckoutRow { date: string; cardio_json: string | null; water_ml: number | null; alcohol_yes: number | null; smoke: number | null; smoke_qty: number | null; caffeine_late: number | null; mood: number | null; sleep_ok: number | null; note: string | null; motivo_falta: string | null; source: string; updated_at: number }
const b01 = (v: number | null) => (v == null ? null : v === 1);
type CkDia = { type: string; minutes: number; intensity: CardioEntry["intensity"] };
interface DoDia { treinou?: boolean | null; ck?: CkDia | null; cardioMin?: number | null }
const passos = (r: CheckoutRow) => passosDoCheckout(parse<unknown>(r.cardio_json, null));
export const checkoutOut = (r: CheckoutRow, x: DoDia = {}) => ({
  date: r.date, trained: x.treinou ?? null, cardio: cardioDoCheckout(passos(r), x.ck), cardioMinDia: x.cardioMin ?? null, waterMl: r.water_ml, alcoholReported: b01(r.alcohol_yes), alcohol: b01(r.alcohol_yes),
  smoke: b01(r.smoke), smokeQty: r.smoke_qty, caffeineLate: b01(r.caffeine_late), mood: r.mood, sleptWell: b01(r.sleep_ok), note: r.note, motivoFalta: r.motivo_falta, source: r.source, updatedAt: r.updated_at,
});
const lite = (r: CheckoutRow, ck?: CkDia): CheckoutLite =>
  ({ date: r.date, alcohol: b01(r.alcohol_yes), smoke: b01(r.smoke), smokeQty: r.smoke_qty, caffeineLate: b01(r.caffeine_late), waterMl: r.water_ml, cardioMin: ck?.minutes ?? null, steps: passos(r), mood: r.mood });
/** Checkouts do intervalo com o "Treinou?" e o cardio do dia, e `registrosDia` (todo dia com presença, sessão ou cardio, mesmo
 *  sem checkout): uma consulta por tabela, as funções do core de Hoje e da Evolução. */
function checkoutsComDia(co: D1Result, att: D1Result, ses: D1Result, ca: D1Result, alcool: ReturnType<typeof diasAlcool>) {
  const registrosDia = registrosDoDia(att, ses, ca), dia = new Map(registrosDia.map((x) => [x.date, x]));
  const ck = cardioDoCheckoutPorDia(linhasCardio(ca)), porDia = new Map(alcool.map(d => [d.date, d.alcohol]));
  const checkouts = (co.results as CheckoutRow[]).map(r => ({
    ...checkoutOut(r, { treinou: dia.get(r.date)?.treinou, ck: ck.get(r.date), cardioMin: dia.get(r.date)?.cardioMin }), alcohol: porDia.get(r.date) ?? null,
  }));
  return { checkouts, registrosDia };
}
const CO_COLS = "date, cardio_json, water_ml, alcohol_yes, smoke, smoke_qty, caffeine_late, mood, sleep_ok, note, motivo_falta, source, updated_at";

function parseCardio(v: unknown) {
  if (v == null) return null;
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "cardio inválido");
  const c = v as Record<string, unknown>;
  const type = c.type == null || c.type === "" ? null : oneOf(c.type, "cardio.type", Object.keys(CARDIO_BY_ID));
  const minutes = int(c.minutes, "cardio.minutes", 1, 300, false), steps = int(c.steps, "cardio.steps", 0, 100000, false);
  const intensity = c.intensity == null ? null : oneOf(c.intensity, "cardio.intensity", INTENS);
  if (minutes != null && !type) throw new HttpError(400, "cardio.type obrigatório com minutos");
  if (type && minutes == null) throw new HttpError(400, "cardio.minutes obrigatório com o tipo");
  if (!type && steps == null) return null;
  return { ...(type ? { type, minutes, ...(intensity ? { intensity } : {}) } : {}), ...(steps != null ? { steps } : {}) };
}

/** Grava o checkout do dia (substitui), o cardio "ck-<date>" (dono dos minutos) e a resposta do "Treinou?" na presença (#199).
 *  #124 "Treinou? → Não" leva a justificativa opcional (até 280); treinou ou sem resposta apaga o motivo (core). */
export async function putCheckout(env: Env, uid: string, d: string, b: Record<string, unknown>, source: CheckoutSource = "app") {
  const [conta, atual] = await Promise.all([contaPii(env, uid), presencaDosDias(env, uid, [d])]);
  const smoke = bool(b.smoke, "smoke");
  const cardio = parseCardio(b.cardio), mantemCardio = b.cardio === undefined; // #646 o campo que não veio (saiu com a categoria apagada) fica como está salvo
  const trained = bool(b.trained, "trained");
  const now = Date.now(), pres = responderTreinou(env, uid, d, atual.get(d), trained == null ? null : trained === 1, source, now, b.trained === undefined ? "completar" : "checkout");
  const motivo = motivoAoSalvar(trained == null ? null : pres.treinou, limpadorDe(conta).texto(str(b.motivoFalta, "motivoFalta", MOTIVO_FALTA_MAX, false))); // #231
  // #166 nota é texto livre: dado pessoal sai antes de gravar (a resposta diz quantos e de que tipo, nunca o valor)
  const notaF = textoLivre(str(b.note, "note", 1000, false), 1000, conta);
  const relato = relatoAlcool(b);
  const vals = [
    checkoutCardioJson(cardio), int(b.waterMl, "waterMl", 0, 10000, false), relato.resposta,
    smoke, smoke ? int(b.smokeQty, "smokeQty", 1, 100, false) : null, bool(b.caffeineLate, "caffeineLate"), int(b.mood, "mood", 1, 5, false),
    bool(b.sleptWell, "sleptWell"), notaF ? notaF.texto : null, motivo,
  ];
  const entry = checkoutCardioEntry(d, cardio as never);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO checkout (user_id, date, cardio_json, water_ml, alcohol_yes, smoke, smoke_qty, caffeine_late, mood, sleep_ok, note, motivo_falta, source, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
      ON CONFLICT(user_id, date) DO UPDATE SET cardio_json=CASE WHEN ?15 THEN cardio_json ELSE ?3 END, water_ml=?4, alcohol_yes=?5, smoke=?6, smoke_qty=?7, caffeine_late=?8, mood=?9, sleep_ok=?10, note=?11, motivo_falta=?12, source=?13, updated_at=?14`)
      .bind(uid, d, ...vals, source, now, mantemCardio ? 1 : 0),
    ...pres.st,
    ...gravarMedidas(env, uid, d, relato, now),
    ...(mantemCardio ? [] : [entry
      ? env.DB.prepare(`INSERT INTO cardio_log (user_id, id, date, type, minutes, intensity, distance_km, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7)
          ON CONFLICT(user_id, id) DO UPDATE SET type=?4, minutes=?5, intensity=?6`).bind(uid, entry.id, d, entry.type, entry.minutes, entry.intensity, now)
      : env.DB.prepare("DELETE FROM cardio_log WHERE user_id = ?1 AND id = ?2").bind(uid, `ck-${d}`)]),
  ]);
  const mantida = await conferirPresenca(env, uid, [pres.quer]);
  return { ok: true, cardio: entry, ...(mantida.length ? { presencaMantida: mantida, aviso: AVISO_PRESENCA } : {}), ...(notaF ? campoPii(notaF) : {}) };
}

/** #576 Água do resumo da Comida: soma ou tira só a água do checkout, no banco (`water_ml` entre 0 e 10 L), sem ler e regravar a linha inteira: duas somas
 *  ao mesmo tempo não se perdem e o "não fui", a nota e o resto ficam como estão. Sem linha do dia, o +250 cria uma só com a água (origem "resumo"); tirar não cria. */
export async function somarAguaCheckout(env: Env, uid: string, d: string, b: Record<string, unknown>, envio?: Envio) {
  const delta = int(b.deltaMl, "deltaMl", -10000, 10000, true);
  if (!delta) throw new HttpError(400, "deltaMl: diferente de 0");
  const now = Date.now();
  const st = delta > 0
    ? env.DB.prepare(`INSERT INTO checkout (user_id, date, water_ml, source, updated_at) VALUES (?1, ?2, MIN(?3, 10000), 'resumo', ?4)
        ON CONFLICT(user_id, date) DO UPDATE SET water_ml = MIN(MAX(COALESCE(water_ml, 0) + ?3, 0), 10000), updated_at = ?4 RETURNING water_ml`).bind(uid, d, delta, now)
    : env.DB.prepare("UPDATE checkout SET water_ml = MIN(MAX(COALESCE(water_ml, 0) + ?3, 0), 10000), updated_at = ?4 WHERE user_id = ?1 AND date = ?2 RETURNING water_ml").bind(uid, d, delta, now);
  const [r] = await env.DB.batch<{ water_ml: number }>([st, ...marcarEnvio(env, uid, envio)]); // #740 a soma e a chave, juntas
  return { ok: true, waterMl: r?.results[0]?.water_ml ?? 0 };
}

/** Resumo dos dias sem abrir (formulário único ou relato ao Claude): completa o que faltava, sem apagar o que já existe. */
export async function saveDaysSummary(env: Env, uid: string, input: unknown, source: "resumo" | "claude") {
  if (!Array.isArray(input) || !input.length || input.length > 14) throw new HttpError(400, "dias: de 1 a 14");
  const now = Date.now(), seen = new Set<string>(), notas: ResultadoPii[] = [], conta = await contaPii(env, uid);
  const dias = input.map((x, i) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const d = date(o.date, `dias[${i}].date`);
    if (seen.has(d)) throw new HttpError(400, `dias[${i}].date repetida`); seen.add(d);
    return { i, o, d };
  });
  const presenca = await presencaDosDias(env, uid, [...seen]), pedidos: ReturnType<typeof responderTreinou>["quer"][] = [];
  const st = dias.flatMap(({ i, o, d }) => {
    const trained = bool(o.trained, `dias[${i}].trained`);
    const nota = textoLivre(str(o.note, `dias[${i}].note`, 500, false), 500, conta); // #166 #231
    if (nota) notas.push(nota);
    // Formulário do próprio dono ('resumo'): o que ele marcou vale. Relato via Claude: SÓ completa o que falta
    // (COALESCE(coluna, novo)) e nunca troca nota, álcool, presença nem a origem de um registro que já existe.
    const relato = relatoAlcool(o);
    // #199 "foi treinar?" mora na presença (regra do core); #124 o dia que fica "treinou" perde o motivo da falta
    const pres = responderTreinou(env, uid, d, presenca.get(d), trained == null ? null : trained === 1, source, now, source === "claude" ? "completar" : "substituir");
    const upd = source === "claude"
      ? "motivo_falta = CASE WHEN ?3 = 1 THEN NULL ELSE motivo_falta END, alcohol_yes = COALESCE(alcohol_yes, ?4), sleep_ok = COALESCE(sleep_ok, ?5), note = COALESCE(note, ?6)"
      : "motivo_falta = CASE WHEN ?3 = 1 THEN NULL ELSE motivo_falta END, alcohol_yes = COALESCE(?4, alcohol_yes), sleep_ok = COALESCE(?5, sleep_ok), note = COALESCE(?6, note)";
    const q = [env.DB.prepare(`INSERT INTO checkout (user_id, date, alcohol_yes, sleep_ok, note, source, updated_at) VALUES (?1, ?2, ?4, ?5, ?6, ?7, ?8)
      ON CONFLICT(user_id, date) DO UPDATE SET ${upd}, updated_at = ?8`) // upd é constante do código, não do usuário
      .bind(uid, d, pres.treinou ? 1 : 0, relato.resposta, bool(o.sleptWell, `dias[${i}].sleptWell`), nota ? nota.texto : null, source, now)];
    q.push(...gravarMedidas(env, uid, d, relato, now, source === "claude" ? "completar" : "substituir"), ...pres.st);
    pedidos.push(pres.quer);
    return q;
  });
  st.push(env.DB.prepare("UPDATE reminder_state SET absence_from = NULL, absence_to = NULL, updated_at = ?2 WHERE user_id = ?1").bind(uid, now));
  await env.DB.batch(st);
  const mantida = await conferirPresenca(env, uid, pedidos);
  return { ok: true, dias: [...seen].sort(), ...(mantida.length ? { presencaMantida: mantida, aviso: AVISO_PRESENCA } : {}), ...campoPii(...notas) };
}

// ---------- recap do período (#42) ----------
const RECAP_REFEICOES_MAX = 120;
function parseDoses(v: unknown, field: string): Doses | null {
  if (v == null) return null;
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, `${field} inválido`);
  const o = v as Record<string, unknown>, out: Doses = {};
  for (const k of Object.keys(o)) {
    const b = oneOf(k, `${field}.tipo`, BEBIDAS);
    out[b] = int(o[k], `${field}.${b}`, 0, 30)!;
  }
  if (totalDoses(out) > 30) throw new HttpError(400, `${field}: até 30 doses no dia`);
  return out;
}

/**
 * Recap do período: completa cada dia sem apagar o que existe (regra da #27: o que o dono marcou vale; vazio não apaga),
 * bebidasAdicionar preserva cada registro anterior e deduplica o UUID por conta/dia. A lista bebidas substitui as do diário. Refeição que faltou entra só se
 * aquela refeição ainda não tem registro ("não lembro" = estimativa), o texto livre fica na nota do último dia e o
 * recap pendente sai da faixa. Só confirmar = mandar só o período.
 */
export async function saveRecap(env: Env, uid: string, b: Record<string, unknown>) {
  const from = date(b.from, "from"), to = date(b.to, "to");
  if (from > to || days(from, to) >= RECAP_MES_DIAS) throw new HttpError(400, `período de até ${RECAP_MES_DIAS} dias`);
  const inP = new Set(recapDias({ from, to }));
  const dias = b.dias ?? [], refs = b.refeicoes ?? [];
  if (!Array.isArray(dias) || dias.length > RECAP_MES_DIAS) throw new HttpError(400, `dias: até ${RECAP_MES_DIAS}`);
  if (!Array.isArray(refs) || refs.length > RECAP_REFEICOES_MAX) throw new HttpError(400, `refeicoes: até ${RECAP_REFEICOES_MAX}`);
  const textoF = textoLivre((str(b.texto, "texto", 1000, false) ?? "").trim() || null, 1000, await contaPii(env, uid)), texto = textoF?.texto || null; // #166 #231
  const now = Date.now(), seen = new Set<string>(), st: D1PreparedStatement[] = [];
  const kcalDia: Record<string, number | null> = {};
  const presenca = await presencaDosDias(env, uid, dias.length ? [...inP] : []), pedidos: ReturnType<typeof responderTreinou>["quer"][] = []; // #199 o "Treinou?" mora na presença
  for (const [i, x] of dias.entries()) {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const d = date(o.date, `dias[${i}].date`);
    if (!inP.has(d)) throw new HttpError(400, `dias[${i}].date fora do período`);
    if (seen.has(d)) throw new HttpError(400, `dias[${i}].date repetida`); seen.add(d);
    const trained = bool(o.trained, `dias[${i}].trained`), smoke = bool(o.smoke, `dias[${i}].smoke`);
    const doses = parseDoses(o.alcool, `dias[${i}].alcool`);
    const adicionar = o.bebidasAdicionar !== undefined;
    if (adicionar && (doses || o.bebidas !== undefined || !Array.isArray(o.bebidasAdicionar))) {
      throw new HttpError(400, "bebidasAdicionar deve ser uma lista separada da substituição de bebidas");
    }
    const relato = relatoAlcool(doses ? { alcohol: totalDoses(doses) } : adicionar ? { ...o, bebidas: o.bebidasAdicionar } : o);
    const ids = adicionar ? await idsAdicao(uid, d, o.bebidasAdicionar as unknown[]) : undefined;
    const cardio = o.cardio == null ? null : parseCardio(o.cardio);
    const entry = checkoutCardioEntry(d, cardio as never);
    const pres = responderTreinou(env, uid, d, presenca.get(d), trained == null ? null : trained === 1, "resumo", now);
    pedidos.push(pres.quer);
    // #199 cardio_json guarda só os passos (o cardio com tipo vai para cardio_log, abaixo); passos não enviados ficam como estão
    st.push(env.DB.prepare(`INSERT INTO checkout (user_id, date, cardio_json, alcohol_yes, smoke, smoke_qty, sleep_ok, source, updated_at) VALUES (?1, ?2, ?4, ?5, ?6, ?7, ?8, 'resumo', ?9)
      ON CONFLICT(user_id, date) DO UPDATE SET motivo_falta = CASE WHEN ?3 = 1 THEN NULL ELSE motivo_falta END, cardio_json = COALESCE(?4, cardio_json), alcohol_yes = COALESCE(?5, alcohol_yes),
        smoke = COALESCE(?6, smoke), smoke_qty = CASE WHEN ?6 IS NULL THEN smoke_qty ELSE ?7 END, sleep_ok = COALESCE(?8, sleep_ok), updated_at = ?9`)
      .bind(uid, d, pres.treinou ? 1 : 0, checkoutCardioJson(cardio), relato.resposta, smoke,
        smoke ? int(o.smokeQty, `dias[${i}].smokeQty`, 1, 100, false) : null, bool(o.sleptWell, `dias[${i}].sleptWell`), now), ...pres.st);
    if (entry) st.push(env.DB.prepare(`INSERT INTO cardio_log (user_id, id, date, type, minutes, intensity, distance_km, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7)
      ON CONFLICT(user_id, id) DO UPDATE SET type=?4, minutes=?5, intensity=?6`).bind(uid, entry.id, d, entry.type, entry.minutes, entry.intensity, now));
    st.push(...gravarMedidas(env, uid, d, relato, now, adicionar ? "adicionar" : "substituir", ids));
    if (relato.medidas) {
      const conhecidas = relato.medidas.flatMap(m => m.teor == null ? [] : [kcalBebida(m.ml, m.teor)]);
      kcalDia[d] = conhecidas.length ? conhecidas.reduce((s, k) => s + k, 0) : null;
    }
  }
  if (refs.length) {
    // #264 a bebida não é a refeição: fica fora da média que estima o "Não lembro"
    const { results: hist } = await env.DB.prepare(`SELECT meal, kcal FROM food_log WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 AND meal IS NOT NULL AND kcal IS NOT NULL AND bebida = 0 AND ${CONTA_SQL}`)
      .bind(uid, addDays(to, -28), to).all<{ meal: Meal; kcal: number }>();
    const seenRef = new Set<string>(), diasRelato = new Set<string>();
    refs.forEach((x, i) => {
      const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
      const d = date(o.date, `refeicoes[${i}].date`);
      if (!inP.has(d)) throw new HttpError(400, `refeicoes[${i}].date fora do período`);
      const meal = oneOf(o.meal, `refeicoes[${i}].meal`, MEALS);
      if (seenRef.has(`${d}|${meal}`)) throw new HttpError(400, `refeicoes[${i}] repetida`); seenRef.add(`${d}|${meal}`);
      const dito = (str(o.text, `refeicoes[${i}].text`, 500, false) ?? "").trim();
      // #247 o texto exato do "Não lembro" é o "Não lembro" (idempotente), nunca um relato
      const text = dito === TEXTO_NAO_LEMBRO ? "" : dito;
      const naoLembro = o.naoLembro === true || dito === TEXTO_NAO_LEMBRO;
      if (!text && !naoLembro) throw new HttpError(400, `refeicoes[${i}]: texto ou naoLembro`);
      const est = text ? estimateFood(text) : { kcal: 0, prot: 0 };
      const kcal = est.kcal || estimativaRefeicao(meal, hist), prot = est.prot || null;
      // #247 o relato da pessoa é registro real: entra se a refeição não tem outro registro real e troca o "Não lembro" dela;
      // o "Não lembro" só entra se a refeição está vazia (regravar não duplica nem um nem outro). #264 bebida não é registro
      // da refeição: a cerveja do jantar não barra o "Não lembro" (e, na ordem inversa, as duas já contavam juntas)
      const vazia = text ? semRealNaRefeicao("?3", "?5")
        : `NOT EXISTS (SELECT 1 FROM food_log WHERE user_id = ?1 AND date = ?3 AND meal = ?5 AND bebida = 0 AND confidence IS NOT '${CONF_SUBSTITUIDA}')`;
      st.push(env.DB.prepare(`INSERT INTO food_log (user_id, id, date, raw_text, meal, kcal, protein, kcal_est, protein_est, confidence, source, created_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?6, ?7, 'estimativa', 'local', ?8 WHERE ${vazia}`)
        .bind(uid, `recap-${id()}`, d, text || TEXTO_NAO_LEMBRO, meal, kcal, prot, now));
      if (text) diasRelato.add(d);
    });
    for (const d of diasRelato) st.push(...reconciliar(env, uid, { date: d }));
  }
  if (texto) st.push(env.DB.prepare(`INSERT INTO checkout (user_id, date, note, source, updated_at) VALUES (?1, ?2, ?3, 'resumo', ?4)
    ON CONFLICT(user_id, date) DO UPDATE SET note = CASE WHEN note IS NULL OR note = '' THEN ?3 WHEN instr(note, ?3) > 0 THEN note ELSE substr(note || ' · ' || ?3, 1, 1000) END, updated_at = ?4`)
    .bind(uid, to, texto, now));
  st.push(env.DB.prepare("UPDATE reminder_state SET absence_from = NULL, absence_to = NULL, updated_at = ?2 WHERE user_id = ?1").bind(uid, now));
  await env.DB.batch(st);
  const mantida = await conferirPresenca(env, uid, pedidos);
  return { ok: true, from, to, bebidaKcal: kcalDia, ...(mantida.length ? { presencaMantida: mantida, aviso: AVISO_PRESENCA } : {}), ...(textoF ? campoPii(textoF) : {}) };
}

// ---------- lembrete ----------
interface ReminderRow { last_open: string | null; snoozed_on: string | null; absence_days: number; absence_from: string | null; absence_to: string | null }
const reminderOut = (r: ReminderRow | null) => {
  const absence = r?.absence_from && r.absence_to ? { from: r.absence_from, to: r.absence_to } : null;
  // #42: o período pendente é o recap (fds | semana | mês), um por vez
  return { lastOpen: r?.last_open ?? null, snoozedOn: r?.snoozed_on ?? null, absenceDays: r?.absence_days ?? 2, absence, recap: mergeRecap(absence, null) };
};
const getReminder = (env: Env, uid: string) =>
  env.DB.prepare("SELECT last_open, snoozed_on, absence_days, absence_from, absence_to FROM reminder_state WHERE user_id = ?1").bind(uid).first<ReminderRow>();

/**
 * Abriu o app (#42): o dia do diário vira às 07:00 (fuso America/Bahia) e vem do relógio do servidor. Se a janela do core
 * (reviewWindow) pede recap (fds / semana / mês), junta com o pendente — um por vez — até concluir ou pular.
 */
export async function openDiary(env: Env, uid: string, agora = Date.now()) {
  const r = await getReminder(env, uid);
  const w = reviewWindow(r?.last_open ?? null, agora);
  const pend = r?.absence_from && r.absence_to ? { from: r.absence_from, to: r.absence_to } : null;
  const rec = w.from && w.to ? mergeRecap(pend, { from: w.from, to: w.to }) : pend;
  await env.DB.prepare(`INSERT INTO reminder_state (user_id, last_open, absence_from, absence_to, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT(user_id) DO UPDATE SET last_open = CASE WHEN last_open IS NULL OR last_open < ?2 THEN ?2 ELSE last_open END, absence_from = ?3, absence_to = ?4, updated_at = ?5`)
    .bind(uid, w.hoje, rec?.from ?? null, rec?.to ?? null, Date.now()).run();
  return { ...reminderOut(await getReminder(env, uid)), hoje: w.hoje };
}

/** "Mais tarde" (1× no dia), X dias sem abrir e dispensar o resumo pendente. */
export async function setReminder(env: Env, uid: string, b: Record<string, unknown>) {
  const snooze = b.snoozedOn == null ? null : date(b.snoozedOn, "snoozedOn");
  const x = int(b.absenceDays, "absenceDays", 1, 14, false);
  const dismiss = b.dismissAbsence === true;
  await env.DB.prepare(`INSERT INTO reminder_state (user_id, snoozed_on, absence_days, updated_at) VALUES (?1, ?2, COALESCE(?3, 2), ?5)
    ON CONFLICT(user_id) DO UPDATE SET snoozed_on = COALESCE(?2, snoozed_on), absence_days = COALESCE(?3, absence_days),
      absence_from = CASE WHEN ?4 = 1 THEN NULL ELSE absence_from END, absence_to = CASE WHEN ?4 = 1 THEN NULL ELSE absence_to END, updated_at = ?5`)
    .bind(uid, snooze, x, dismiss ? 1 : 0, Date.now()).run();
  return reminderOut(await getReminder(env, uid));
}

// ---------- leitura ----------
/** Check-ins, checkouts, lembrete e exames de um intervalo (calendário de 7/30 dias, até 62). */
export async function getDiary(env: Env, uid: string, from: string, to: string) {
  if (from > to || days(from, to) > 62) throw new HttpError(400, "intervalo de até 62 dias");
  await purgeExpiredExams(env, Date.now(), uid);
  const [ci, co, rem, ex, al, att, ses, ca] = await env.DB.batch([
    env.DB.prepare("SELECT date, sleep_h, energy, soreness, stress, food, weight_kg, note FROM checkin WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 ORDER BY date").bind(uid, from, to),
    env.DB.prepare(`SELECT ${CO_COLS} FROM checkout WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 ORDER BY date`).bind(uid, from, to),
    env.DB.prepare("SELECT last_open, snoozed_on, absence_days, absence_from, absence_to FROM reminder_state WHERE user_id = ?1").bind(uid),
    env.DB.prepare("SELECT id, label, created_at, expires_at, analyzed_at, status, summary_json, raw_text IS NOT NULL AS has_text FROM health_exam WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 30").bind(uid),
    consultaAlcool(env, uid, from, to),
    consultaPresenca(env, uid, from, to), consultaSessoes(env, uid, from, to), consultaCardio(env, uid, from, to),
  ]);
  const alcool = diasAlcool(al), { checkouts, registrosDia } = checkoutsComDia(co, att, ses, ca, alcool);
  return {
    alcool, registrosDia, checkins: (ci.results as { date: string; sleep_h: number; energy: number; soreness: number; stress: number; food: number; weight_kg: number | null; note: string | null }[])
      .map((c) => ({ date: c.date, sleepH: c.sleep_h, energy: c.energy, soreness: c.soreness, stress: c.stress, food: c.food, weightKg: c.weight_kg, note: c.note })),
    checkouts,
    reminder: reminderOut((rem.results[0] as ReminderRow | undefined) ?? null),
    exams: (ex.results as { id: string; label: string; created_at: number; expires_at: number; analyzed_at: number | null; status: string; summary_json: string | null; has_text: number }[])
      .map((e) => ({ id: e.id, label: e.label, createdAt: e.created_at, expiresAt: e.expires_at, analyzedAt: e.analyzed_at, status: e.status, summary: parse(e.summary_json, null), hasText: !!e.has_text })),
  };
}

/** Saúde da semana (core) para o resumo de contexto do Claude (ciclo_estado / ciclo_diario) e a revisão. */
export async function healthOfWeek(env: Env, uid: string, anyDate: string) {
  const dates = weekDates(mondayOf(anyDate));
  const [ci, co, ca, al] = await env.DB.batch([
    env.DB.prepare("SELECT date, sleep_h FROM checkin WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3").bind(uid, dates[0], dates[6]),
    env.DB.prepare(`SELECT ${CO_COLS} FROM checkout WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3`).bind(uid, dates[0], dates[6]),
    consultaCardio(env, uid, dates[0], dates[6]),
    consultaAlcool(env, uid, dates[0], dates[6]),
  ]);
  // #199 cardio: todas as linhas de cardio_log (a do checkout e as do treino), somadas pela mesma função de Hoje e da Evolução
  const ck = cardioDoCheckoutPorDia(linhasCardio(ca));
  const hw = healthWeek(dates, (ci.results as { date: string; sleep_h: number }[]).map((c) => ({ date: c.date, sleepH: c.sleep_h })),
    (co.results as CheckoutRow[]).map((r) => lite(r, ck.get(r.date))), cardioMinutos(cardioDias(ca), dates[0], dates[6]), diasAlcool(al));
  const m = healthMaintenance(hw);
  return { semana: dates[0], medias: hw, manutencao: m, texto: healthText(hw, m) };
}

/** #124 Faltas da semana com o motivo (core: faltasComMotivo), para ciclo_estado e ciclo_contexto revisao. Só da conta. */
export async function faltasDaSemana(env: Env, uid: string, anyDate: string, hoje: string) {
  const dates = weekDates(mondayOf(anyDate));
  const [att, ses, co] = await env.DB.batch([
    consultaPresenca(env, uid, dates[0], dates[6]), consultaSessoes(env, uid, dates[0], dates[6]),
    env.DB.prepare("SELECT date, motivo_falta FROM checkout WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3").bind(uid, dates[0], dates[6]),
  ]);
  // #199 o "Treinou?" de cada dia pela mesma função de Hoje e da Evolução (sessão registrada vence "não fui")
  const pres = presencaPorDia(att);
  const treinou = new Map(treinosPorDia((ses.results as { date: string }[]).map((x) => x.date), [...pres.values()]).map((x) => [x.date, x.treinou]));
  return faltasComMotivo(dates, hoje, Object.fromEntries([...pres].map(([d, p]) => [d, treinou.get(d) ? "fui" : p.status])),
    (co.results as { date: string; motivo_falta: string | null }[]).map((c) => ({ date: c.date, trained: treinou.get(c.date) ?? null, motivoFalta: c.motivo_falta })));
}

/** #124 Presença dada pela IA (ciclo_marcar_presenca): o "Treinou?" do dia já é a presença (#199). "não fui" grava o motivo no
 *  check-in (sem motivo, fica o que a pessoa já escreveu); "fui" apaga o motivo de um check-in que já existe. */
export function sincronizarCheckinDaPresenca(env: Env, uid: string, d: string, status: "fui" | "nao_fui" | "folga", motivo: string | null, now: number) {
  if (status === "nao_fui") return env.DB.prepare(`INSERT INTO checkout (user_id, date, motivo_falta, source, updated_at) VALUES (?1, ?2, ?3, 'claude', ?4)
    ON CONFLICT(user_id, date) DO UPDATE SET motivo_falta = COALESCE(?3, motivo_falta), updated_at = ?4`).bind(uid, d, limparMotivoFalta(motivo), now);
  if (status === "fui") return env.DB.prepare("UPDATE checkout SET motivo_falta = NULL, updated_at = ?3 WHERE user_id = ?1 AND date = ?2").bind(uid, d, now);
  return null;
}

export async function checkoutsBetween(env: Env, uid: string, from: string, to: string) {
  const [co, al, att, ses, ca] = await env.DB.batch([
    env.DB.prepare(`SELECT ${CO_COLS} FROM checkout WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 ORDER BY date`).bind(uid, from, to),
    consultaAlcool(env, uid, from, to), consultaPresenca(env, uid, from, to), consultaSessoes(env, uid, from, to), consultaCardio(env, uid, from, to),
  ]);
  const alcool = diasAlcool(al);
  return { alcool, ...checkoutsComDia(co, att, ses, ca, alcool) };
}

// ---------- exames ----------
const MAX_PENDING_EXAMS = 5;
/** Texto do laudo (extraído no aparelho ou colado) → pendente de análise do Claude, com prazo de 7 dias. */
export async function createExam(env: Env, uid: string, b: Record<string, unknown>, hora = Date.now()) {
  // #166 o app já filtra na prévia; aqui roda de novo (defesa em profundidade: cliente antigo ou chamada direta).
  // #231 lista de permitidos: só as linhas de resultado + data da coleta chegam ao D1 (o mesmo reduzirLaudo da prévia).
  const bruto = (str(b.text, "text", EXAM_MAX_TEXT) ?? "").trim();
  if (!bruto) throw new HttpError(400, "text obrigatório");
  const conta = await contaPii(env, uid), lau = reduzirLaudo(bruto, { conta });
  exigirSemSuspeita(lau.texto, { laudo: true }); // #313 a mesma suspeita de laudo da prévia (lau.suspeito)
  if (!lau.resultados) throw new HttpError(400, "Não achamos linhas de resultado no laudo (analito, valor e unidade). Cole o trecho dos resultados.", "sem_resultado");
  const text = cortarPii(lau.texto, EXAM_MAX_TEXT), textF = { removidos: lau.pii.removidos };
  const labelF = textoLivre((str(b.label, "label", 80, false) ?? "").trim(), 80, conta)!, label = labelF.texto || "Exame";
  const pend = await env.DB.prepare("SELECT COUNT(*) AS n FROM health_exam WHERE user_id = ?1 AND status = 'pendente' AND raw_text IS NOT NULL").bind(uid).first<{ n: number }>();
  if ((pend?.n ?? 0) >= MAX_PENDING_EXAMS) throw new HttpError(409, `até ${MAX_PENDING_EXAMS} exames aguardando análise`);
  const eid = id(), now = Date.now();
  const [novo] = await env.DB.batch([
    // #646 a pessoa pode ter apagado Exames enquanto o laudo subia
    env.DB.prepare(`INSERT INTO health_exam (user_id, id, label, created_at, raw_text, expires_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE ${semCorteSql("exames", 7)} RETURNING id`).bind(uid, eid, label, now, text, examExpiresAt(now), hora),
    // a caixa só avisa que há exame; o texto fica em health_exam (ciclo_exame_pendente)
    env.DB.prepare("INSERT INTO inbox (user_id, id, created_at, text, action, tier) SELECT ?1, ?2, ?3, ?4, 'analisar_exame', 'sonnet' FROM health_exam WHERE user_id = ?1 AND id = ?5")
      .bind(uid, id(), now, "Exame novo para analisar: use ciclo_exame_pendente e conclua com ciclo_exame_concluir.", eid),
  ]);
  if (!novo!.results.length) throw apagadaNoMeio("exames");
  const pii = campoPii(textF, labelF);
  return { id: eid, expiresAt: examExpiresAt(now), piiRemovidos: pii.pii?.total ?? 0, linhasDescartadas: lau.descartadas, ...pii };
}

/** Apaga o texto bruto vencido (7 dias sem análise). Cron: todas as contas; leitura: só a conta. */
export async function purgeExpiredExams(env: Env, now = Date.now(), uid: string | null = null) {
  return env.DB.prepare(`UPDATE health_exam SET raw_text = NULL, status = CASE WHEN status = 'pendente' THEN 'expirado' ELSE status END
    WHERE raw_text IS NOT NULL AND expires_at <= ?1 AND (?2 IS NULL OR user_id = ?2)`).bind(now, uid).run();
}

/** Só leitura (a purga fica no cron e no GET /api/diario): o vencido já fica de fora pelo expires_at. 1 exame por chamada. */
export async function pendingExam(env: Env, uid: string, now = Date.now()) {
  const [one, count] = await env.DB.batch([
    env.DB.prepare("SELECT id, label, created_at, expires_at, raw_text FROM health_exam WHERE user_id = ?1 AND status = 'pendente' AND raw_text IS NOT NULL AND expires_at > ?2 ORDER BY created_at LIMIT 1").bind(uid, now),
    env.DB.prepare("SELECT COUNT(*) AS n FROM health_exam WHERE user_id = ?1 AND status = 'pendente' AND raw_text IS NOT NULL AND expires_at > ?2").bind(uid, now),
  ]);
  const e = one.results[0] as { id: string; label: string; created_at: number; expires_at: number; raw_text: string } | undefined;
  const n = (count.results[0] as { n: number }).n;
  return {
    exame: e ? { id: e.id, rotulo: e.label, enviadoEm: new Date(e.created_at).toISOString().slice(0, 10), expiraEm: new Date(e.expires_at).toISOString().slice(0, 10), texto: e.raw_text } : null,
    depoisDeste: Math.max(0, n - 1),
  };
}

/** Salva o resumo estruturado (validado no core) e apaga o texto bruto na mesma escrita. */
export async function concludeExam(env: Env, uid: string, eid: unknown, resumo: unknown) {
  const exId = str(eid, "id", 60)!;
  const r = checkExamSummary(resumo);
  if (!r.ok) throw new HttpError(400, r.errors.join("; "));
  r.value = (await limpador(env, uid)).json(r.value); // #231 o resumo da IA pode repetir um nome do laudo
  const u = await env.DB.prepare("UPDATE health_exam SET summary_json = ?3, raw_text = NULL, analyzed_at = ?4, status = 'analisado' WHERE user_id = ?1 AND id = ?2 AND status = 'pendente' AND raw_text IS NOT NULL")
    .bind(uid, exId, JSON.stringify(r.value), Date.now()).run();
  if (!u.meta.changes) throw new HttpError(404, "exame não encontrado, já analisado ou vencido");
  return { ok: true, textoApagado: true, resumo: r.value };
}

export async function deleteExam(env: Env, uid: string, eid: string) {
  const r = await env.DB.prepare("DELETE FROM health_exam WHERE user_id = ?1 AND id = ?2").bind(uid, eid).run();
  if (!r.meta.changes) throw new HttpError(404, "exame não encontrado");
  return { ok: true };
}

