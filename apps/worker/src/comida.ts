// Comida 2.0 (#28): registros (editar/apagar), refeições salvas, calorias adaptativas e transcrição de voz.
// Todo SQL com bind e filtrado por user_id; entrada validada com http.ts. Nada de texto do usuário em log.
import { ALIMENTO_BY_KEY, CONF_SUBSTITUIDA, MAX_ITENS_PESSOAIS, UNIDADE_NOME_RE, MEALS, PACES, kcalBebida, mesclarMedida, adaptiveTarget, estimarComBase, estimateFood, TETO_MACROS_REFEICAO, LIMITE_PROPRIO, alimentoProprio, ehProprio, proprioGravado, validarProprio } from "@ciclo/core";
import type { Alimento, Meal, Pace, ParteReconhecida, Unidade } from "@ciclo/core";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, date, id, json, num, oneOf, readJson, str } from "./http.ts";
import { limpador } from "./texto-livre.ts";
import { devolverTranscricao, reservarTranscricao } from "./limites.ts";
import { exigirEnvio, iaDaCloudflare } from "./terceiros.ts";
import { marcarEnvio } from "./envio-unico.ts";
import { getProfile, saveProfile } from "./db.ts";
import { MEDIDAS_IDS, PRATO_BY_KEY } from "@ciclo/core/porcoes";
import { MAX_PORCOES_PESSOAIS, porcoesPessoais, salvarPorcao } from "./porcao-ia.ts";
import { buscarPorCodigo } from "./alimento-codigo.ts";
import { MSG_NAO_ACHEI } from "@ciclo/core/comida-codigo";
import { desmarcarNaoComi, marcarNaoComi, naoComiDe, naoComiIn, regrasMedias, salvarRegrasMedias } from "./comida-medias.ts";

import { consultaAlcool, diasAlcool, medidaIn } from "./alcool.ts";
import { CONTA_SQL, NAO_SUBSTITUIDA, SAI_DO_LOTE, alterou, lidos, mesmaLinha, reconciliar } from "./comida-estimativa.ts";

export type Handler = (req: Request, env: Env, p: Record<string, string>, u: AuthUser) => Promise<Response>;
export const MAX_AUDIO = 4 * 1024 * 1024;
const MAX_TEMPLATES = 20;
/** Só áudio de gravação do navegador (MediaRecorder: webm/opus no Chrome, mp4 no Safari). */
export const AUDIO_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"] as const;
const WINDOW_DAYS = 62;

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const mealOrNull = (v: unknown): Meal | null => (v == null || v === "" ? null : oneOf(v, "meal", MEALS));
/** #573 carb/gord (g) opcionais no corpo: ausente fica o padrão; null apaga (sem o dado); número entre 0 e o teto da coluna. */
// A estimativa do texto acima do teto do banco (CHECK de food_log, TETO_MACROS_REFEICAO) fica sem o dado: nunca derruba o registro.
const noTeto = (v: number | null, teto: number) => (v != null && v > teto ? null : v);
const macrosIn = (b: Record<string, unknown>, padrao: { carb: number | null; gord: number | null }) => ({
  carb: b.carb === undefined ? noTeto(padrao.carb, TETO_MACROS_REFEICAO.carb) : num(b.carb, "carb", 0, TETO_MACROS_REFEICAO.carb, false),
  gord: b.gord === undefined ? noTeto(padrao.gord, TETO_MACROS_REFEICAO.gord) : num(b.gord, "gord", 0, TETO_MACROS_REFEICAO.gord, false),
});

function marcaBebida(b: Record<string, unknown>, atual: boolean): boolean {
  if (b.bebida !== undefined && typeof b.bebida !== "boolean") throw new HttpError(400, "bebida deve ser booleano");
  const marca = b.bebida ?? atual;
  if (!marca && (b.ml != null || b.teor != null)) throw new HttpError(400, "ml e teor requerem bebida");
  return marca;
}

interface FoodRow { bebida_diario: number; bebida: number; bebida_ml: number | null; bebida_teor: number | null; bebida_estimada: number; id: string; date: string; raw_text: string; meal: Meal | null; kcal: number | null; protein: number | null; kcal_est: number | null; protein_est: number | null; manual: 0 | 1; source: "local" | "claude"; confidence: string | null; created_at: number; via?: "mcp" | null; /** #573 */ carb: number | null; fat: number | null }
// #81 via = "mcp": entrou pela IA conectada (selo "via Chat, 12:40 · ≈ estimativa" no app)
export const foodOut = (r: FoodRow) => ({ id: r.id, date: r.date, text: r.raw_text, meal: r.meal, kcal: r.kcal, prot: r.protein, kcalEst: r.kcal_est, protEst: r.protein_est, manual: !!r.manual, source: r.source, confidence: r.confidence, createdAt: r.created_at, via: r.via ?? null, bebida: !!r.bebida, bebidaDiario: !!r.bebida_diario, ml: r.bebida_ml, teor: r.bebida_teor, estimado: !!r.bebida_estimada,
  carb: r.carb ?? null, gord: r.fat ?? null }); // #573 só leitura a mais (null = sem o dado, "—"); o kcal é o de sempre
/** #247 o dia como conta, lido no fim do mesmo lote da escrita: o app troca o dia inteiro (a estimativa que voltou aparece na hora). */
const diaDepois = (env: Env, uid: string, d: string) =>
  env.DB.prepare(`SELECT ${FOOD_COLS} FROM food_log WHERE user_id = ?1 AND date = ?2 AND ${CONTA_SQL} ORDER BY created_at LIMIT 200`).bind(uid, d);
const diaOut = (r: D1Result) => (r.results as FoodRow[]).map(foodOut);
export const FOOD_COLS = "id, date, raw_text, meal, kcal, protein, kcal_est, protein_est, manual, source, confidence, created_at, via, bebida, bebida_ml, bebida_teor, bebida_estimada, bebida_diario, carb, fat";

// ---- base de alimentos pessoal (#43) ----
interface ItemRow { key: string; name: string; kcal: number; protein: number; carb: number; fat: number; units: string; source: Alimento["fonte"]; uses: number }
const ITEM_COLS = "key, name, kcal, protein, carb, fat, units, source, uses";
const itemToAlimento = (r: ItemRow): Alimento | null => {
  const base = ALIMENTO_BY_KEY[r.key];
  let unidades: Unidade[] = base?.unidades ?? [];
  try { const u = JSON.parse(r.units); if (Array.isArray(u) && u.length) unidades = u; } catch { /* fica a da base comum */ }
  if (ehProprio(r.key)) return proprioGravado({ key: r.key, nome: r.name, kcal: r.kcal, prot: r.protein, carb: r.carb, gord: r.fat, unidades }); // #763
  if (!base) return null;
  return { ...base, nome: r.name, kcal: r.kcal, prot: r.protein, carb: r.carb, gord: r.fat, unidades, fonte: r.source };
};
const ACIMA_DO_TETO = "o texto soma mais de 20000 kcal ou 1000 g de proteína: confira os números ou divida em registros";
/**
 * #763 A estimativa do texto para gravar. Sem número no corpo (`dados`), faixa, negativo, absurdo e soma acima do teto do
 * banco viram 400 com o conserto, nunca um erro genérico. "0 kcal" escrito é zero; sem nada, "sem dado".
 */
function estimativaDoTexto(text: string, base: Parameters<typeof estimarComBase>[1], dados: boolean) {
  const est = estimarComBase(text, base), passou = est.kcal > 20000 || est.prot > 1000;
  if (!dados && est.invalidos.length) throw new HttpError(400, `${est.invalidos[0]}. Escreva um número só.`);
  if (!dados && passou) throw new HttpError(400, ACIMA_DO_TETO);
  return { ...est, kcalTexto: passou ? null : est.informado ? est.kcal : est.kcal || null, protTexto: passou ? null : est.prot || null };
}

/** A base pessoal da conta, mais usados primeiro (é a ordem das sugestões do "o que falta"). */
export async function basePessoal(env: Env, uid: string): Promise<(Alimento & { usos: number })[]> {
  const { results } = await env.DB.prepare(`SELECT ${ITEM_COLS} FROM food_item WHERE user_id = ?1 ORDER BY uses DESC, last_used_at DESC, key LIMIT ?2`)
    .bind(uid, MAX_ITENS_PESSOAIS).all<ItemRow>();
  return results.flatMap((r) => { const a = itemToAlimento(r); return a ? [{ ...a, usos: r.uses }] : []; });
}
/** Cada alimento reconhecido vira (ou reforça) um item da base pessoal, semeado pela base comum. Teto de itens checado no mesmo comando. */
function lembrar(env: Env, uid: string, partes: ParteReconhecida[], now: number) {
  const keys = [...new Set(partes.flatMap((p) => (p.key && ALIMENTO_BY_KEY[p.key] ? [p.key] : [])))];
  const meus = [...new Set(partes.flatMap((p) => (ehProprio(p.key) ? [p.key!] : [])))]; // #763 só conta o uso: o item já existe
  return [...meus.map((k) => env.DB.prepare("UPDATE food_item SET uses = uses + 1, last_used_at = ?3 WHERE user_id = ?1 AND key = ?2").bind(uid, k, now)), ...keys.flatMap((k) => {
    const a = ALIMENTO_BY_KEY[k];
    return [
      env.DB.prepare("UPDATE food_item SET uses = uses + 1, last_used_at = ?3 WHERE user_id = ?1 AND key = ?2").bind(uid, k, now),
      env.DB.prepare(`INSERT INTO food_item (user_id, key, name, kcal, protein, carb, fat, units, source, uses, last_used_at, updated_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10, ?10
        WHERE NOT EXISTS (SELECT 1 FROM food_item WHERE user_id = ?1 AND key = ?2) AND (SELECT COUNT(*) FROM food_item WHERE user_id = ?1) < ?11`)
        .bind(uid, k, a.nome, a.kcal, a.prot, a.carb, a.gord, JSON.stringify(a.unidades), a.fonte, now, MAX_ITENS_PESSOAIS),
    ];
  })];
}
/** Cria ou atualiza o item da base pessoal que a pessoa escreveu (o teto de itens vale no mesmo comando). */
async function gravarItem(env: Env, uid: string, key: string, a: Pick<Alimento, "nome" | "kcal" | "prot" | "carb" | "gord" | "unidades">) {
  const r = await env.DB.prepare(`INSERT INTO food_item (user_id, key, name, kcal, protein, carb, fat, units, source, uses, updated_at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'usuario', 0, ?9
    WHERE EXISTS (SELECT 1 FROM food_item WHERE user_id = ?1 AND key = ?2) OR (SELECT COUNT(*) FROM food_item WHERE user_id = ?1) < ?10
    ON CONFLICT (user_id, key) DO UPDATE SET name = excluded.name, kcal = excluded.kcal, protein = excluded.protein, carb = excluded.carb, fat = excluded.fat,
      units = excluded.units, source = 'usuario', updated_at = excluded.updated_at`)
    .bind(uid, key, a.nome, a.kcal, a.prot, a.carb, a.gord, JSON.stringify(a.unidades), Date.now(), MAX_ITENS_PESSOAIS).run();
  if (!r.meta.changes) throw new HttpError(409, `até ${MAX_ITENS_PESSOAIS} alimentos na base`);
}
/** Unidades caseiras da pessoa: nome (e plural) só letras, espaço e hífen; sem plural, vale o da base comum para o mesmo nome. */
function unidadesIn(v: unknown, base: Alimento): Unidade[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 6) throw new HttpError(400, "unidades: de 1 a 6");
  const nomeOk = (x: unknown, f: string, req: boolean) => {
    const t = str(x, f, 30, req)?.trim() ?? null;
    if (t != null && !UNIDADE_NOME_RE.test(t)) throw new HttpError(400, `${f}: só letras, espaço e hífen`);
    return t;
  };
  return v.map((u, i) => {
    const o = (u ?? {}) as Record<string, unknown>;
    const nome = nomeOk(o.nome, `unidades[${i}].nome`, true)!, g = num(o.g, `unidades[${i}].g`, 1, 1000)!;
    const pl = nomeOk(o.pl, `unidades[${i}].pl`, false) ?? base.unidades.find((x) => x.nome === nome)?.pl;
    return pl ? { nome, g, pl } : { nome, g };
  });
}

/** Lê o corpo com teto de bytes, mesmo sem Content-Length (chunked). */
async function readLimited(req: Request, max: number): Promise<Uint8Array> {
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => {}); throw new HttpError(413, "áudio grande demais (máx. 4 MB, ~2 min)", "audio_grande"); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  return out;
}

export function registerComida(on: (method: string, path: string, h: Handler) => void) {
  // ---- registros ----
  on("GET", "/api/food", async (req, env, _p, u) => {
    const q = new URL(req.url).searchParams;
    const from = date(q.get("from"), "from"), to = date(q.get("to"), "to");
    if (to < from || diffDays(from, to) > WINDOW_DAYS) throw new HttpError(400, `período inválido (máx. ${WINDOW_DAYS} dias)`);
    const [comida, al] = await env.DB.batch([
      env.DB.prepare(`SELECT ${FOOD_COLS} FROM food_log WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 AND ${CONTA_SQL} ORDER BY date, created_at LIMIT 600`).bind(u.id, from, to),
      consultaAlcool(env, u.id, from, to),
    ]);
    return json({ entries: (comida.results as FoodRow[]).map(foodOut), alcool: diasAlcool(al), naoComi: await naoComiDe(env, u.id, from, to) }); // #115
  });

  // ---- #115 "não comi" (conta 0 de verdade, nunca completado pela média) e as regras das médias ----
  on("PUT", "/api/food-nao-comi", async (req, env, _p, u) => {
    const b = await readJson<Record<string, unknown>>(req, 1024);
    await marcarNaoComi(env, u.id, naoComiIn(b.date, b.meal)).run();
    return json({ ok: true });
  });
  on("DELETE", "/api/food-nao-comi/:date/:meal", async (_req, env, p, u) => {
    const r = await desmarcarNaoComi(env, u.id, naoComiIn(p.date, p.meal)).run();
    if (!r.meta.changes) throw new HttpError(404, "marca não encontrada");
    return json({ ok: true });
  });
  // #572 produto por código de barras (Open Food Facts, com a autorização do item; sem ela, 403 e a tela pede). Não achado = 200 com a mensagem.
  on("GET", "/api/food-codigo/:codigo", async (_req, env, p, u) => {
    const r = await buscarPorCodigo(env, u.id, str(p.codigo, "codigo", 20)!);
    if (r.achado) return json({ achado: true, produto: r.produto });
    return json({ achado: false, motivo: r.motivo, mensagem: r.motivo === "nao_achado" ? MSG_NAO_ACHEI : "O Open Food Facts não respondeu agora. Tente de novo ou digite os valores." });
  });
  on("GET", "/api/food-metricas", async (_req, env, _p, u) => json({ regras: await regrasMedias(env, u.id) }));
  on("PUT", "/api/food-metricas", async (req, env, _p, u) => json({ regras: await salvarRegrasMedias(env, u.id, await readJson(req, 2 * 1024)) }));

  on("POST", "/api/food", async (req, env, _p, u) => {
    const b = await readJson<Record<string, unknown>>(req);
    const fid = id(), d = date(b.date), meal = mealOrNull(b.meal);
    const bebida = marcaBebida(b, false);
    const text = (await limpador(env, u.id)).texto(str(b.text ?? (bebida ? "Bebida" : null), "text", 2000)!, 2000); // #231 antes de food_log e da caixa
    if (bebida) {
      const m = medidaIn(b), kcal = m ? kcalBebida(m.ml, m.teor) : null;
      await env.DB.batch([env.DB.prepare(`INSERT INTO food_log (user_id,id,date,raw_text,meal,kcal,protein,kcal_est,protein_est,source,created_at,bebida,bebida_ml,bebida_teor)
        VALUES (?1,?2,?3,?4,?5,?6,0,?6,0,'local',?7,1,?8,?9)`)
        .bind(u.id, fid, d, text, meal, kcal, Date.now(), m?.ml ?? null, m?.teor ?? null), ...marcarEnvio(env, u.id, u.envio, fid)]);
      return json({ id: fid, meal, kcal, prot: 0, bebida, ml: m?.ml ?? null, teor: m?.teor ?? null, estimado: false }, 201);
    }
    const given = { kcal: num(b.kcal, "kcal", 0, 20000, false), prot: num(b.protein, "protein", 0, 1000, false) };
    const est = estimativaDoTexto(text, await basePessoal(env, u.id), given.kcal != null || given.prot != null), now = Date.now();
    const kcal = given.kcal ?? est.kcalTexto, prot = given.prot ?? est.protTexto;
    // #573 carb/gordura: só leitura a mais. Com kcal/proteína dados pelo app (refeição salva, repetição) a estimativa do texto pode
    // não ser o prato: fica o que veio no corpo, senão sem o dado (nunca um zero falso)
    const { carb, gord } = macrosIn(b, given.kcal != null || given.prot != null ? { carb: null, gord: null } : est);
    await env.DB.batch([
      ...lembrar(env, u.id, est.partes, now),
      env.DB.prepare("INSERT INTO food_log (user_id, id, date, raw_text, meal, kcal, protein, kcal_est, protein_est, source, created_at, carb, fat) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'local', ?10, ?11, ?12)")
        .bind(u.id, fid, d, text, meal, kcal, prot, est.kcalTexto, est.protTexto, Date.now(), carb, gord),
      env.DB.prepare("INSERT INTO inbox (user_id, id, created_at, text, action, tier) VALUES (?4, ?1, ?2, ?3, 'registrar_comida', 'haiku')").bind(id(), Date.now(), `[comida ${d}] ${text}`, u.id),
      ...reconciliar(env, u.id, { date: d }), // #247 o registro real troca a estimativa da refeição, no mesmo lote
      ...marcarEnvio(env, u.id, u.envio, fid),
    ]);
    return json({ id: fid, meal, kcal, prot, carb, gord }, 201);
  });

  // #264 a estimativa que o registro real já trocou some da tela; editá-la (tela velha em outro aparelho) viraria linha manual sem kcal
  const vigente = (r: FoodRow) => r.confidence !== CONF_SUBSTITUIDA;
  const TROCADA = "Essa estimativa já foi trocada pelo registro da refeição.";
  const MUDOU = "O registro mudou em outro aparelho.";
  /** #275 o PUT parcial mescla com a linha lida: o UPDATE só vale se ela ainda é a mesma (trava em comida-estimativa.ts, #339 com items/raw_original/antes). */
  type LinhaPut = FoodRow & { items: string | null; raw_original: string | null; antes: string | null };
  const lerLinha = (env: Env, uid: string, fid: string) => env.DB.prepare(`SELECT ${FOOD_COLS}, items, raw_original, antes FROM food_log WHERE user_id = ?1 AND id = ?2`).bind(uid, fid);
  const TENTATIVAS = 3;
  /**
   * Uma tentativa do PUT sobre a linha lida: a resposta, ou a linha como ficou se outra escrita a mudou entre a leitura e o
   * UPDATE (#339 relida no fim do próprio lote: o conflito não faz outra leitura). Apagada = 404; trocada pelo real = 409 (#264).
   */
  async function editarUmaVez(env: Env, u: AuthUser, fid: string, cur: LinhaPut | null, b: Record<string, unknown>): Promise<Response | { cur: LinhaPut | null }> {
    if (!cur) throw new HttpError(404, "registro não encontrado");
    if (!vigente(cur)) throw new HttpError(409, TROCADA);
    const text = b.text === undefined ? cur.raw_text : (await limpador(env, u.id)).texto(str(b.text, "text", 2000)!, 2000); // #231
    const meal = b.meal === undefined ? cur.meal : mealOrNull(b.meal);
    const bebida = marcaBebida(b, !!cur.bebida);
    /** undefined = o UPDATE pegou; senão a linha relida no fim do lote (null = apagada no meio). */
    const perdeu = (res: D1Result[]) => (alterou(res[0]) ? undefined : { cur: (res[res.length - 1].results[0] as LinhaPut | undefined) ?? null });
    if (bebida) {
      const medicao = b.ml !== undefined || b.teor !== undefined;
      const m = medidaIn(mesclarMedida({ ml: cur.bebida_ml, teor: cur.bebida_teor }, b)); // #222 ausente preserva, null apaga
      const kcal = m ? kcalBebida(m.ml, m.teor) : cur.bebida && !medicao ? cur.kcal : null;
      const estimado = !!cur.bebida_estimada && (b.ml === undefined || b.teor === undefined); // #222 a medida preservada de uma estimativa segue estimada; só reenviar as duas a confirma
      const res = await env.DB.batch([env.DB.prepare(`UPDATE food_log SET raw_text=?3, meal=?4, kcal=?5, protein=0, kcal_est=?5, protein_est=0,
        bebida=1, bebida_ml=?6, bebida_teor=?7, bebida_estimada=?8, bebida_diario=0, manual=1, source='local', confidence=NULL, carb=NULL, fat=NULL, ${SAI_DO_LOTE}
        WHERE user_id=?1 AND id=?2${NAO_SUBSTITUIDA}${mesmaLinha(8)}`).bind(u.id, fid, text, meal, kcal, m?.ml ?? null, m?.teor ?? null, Number(estimado), ...lidos(cur)),
        ...reconciliar(env, u.id, { date: cur.date }), // #247 o real virou bebida: a refeição pode ter ficado sem registro
        lerLinha(env, u.id, fid)]);
      const p = perdeu(res);
      if (p) return p;
      return json({ ok: true, kcal, prot: 0, source: "local", bebida, ml: m?.ml ?? null, teor: m?.teor ?? null, estimado });
    }
    const kcalIn = num(b.kcal, "kcal", 0, 20000, false), protIn = num(b.protein, "protein", 0, 1000, false);
    let { kcal, protein, kcal_est, protein_est, source, confidence, manual } = cur;
    // #573 carb/gordura seguem o registro: ajuste de kcal/proteína não mexe neles; texto novo reestima; o corpo pode mandar os dois
    let carb = cur.carb ?? null, gord = cur.fat ?? null;
    if (kcalIn != null || protIn != null) { kcal = kcalIn ?? kcal; protein = protIn ?? protein; source = "local"; confidence = null; manual = 1; } // ajuste manual do dono: o Claude não sobrescreve
    else if (cur.bebida || text !== cur.raw_text) {
      const est = estimativaDoTexto(text, await basePessoal(env, u.id), false);
      kcal = kcal_est = est.kcalTexto; protein = protein_est = est.protTexto; source = "local"; confidence = null; manual = 0;
      carb = est.carb; gord = est.gord;
    }
    ({ carb, gord } = macrosIn(b, { carb, gord }));
    // revisão #573: carb/gordura mandados pela pessoa são ajuste dela, como kcal/proteína: o Claude (MCP) não sobrescreve
    if (b.carb !== undefined || b.gord !== undefined) { source = "local"; confidence = null; manual = 1; }
    const res = await env.DB.batch([
      env.DB.prepare(`UPDATE food_log SET raw_text = ?3, meal = ?4, kcal = ?5, protein = ?6, kcal_est = ?7, protein_est = ?8, source = ?9, confidence = ?10, manual = ?11, carb = ?12, fat = ?13, bebida=0, bebida_ml=NULL, bebida_teor=NULL, bebida_estimada=0, bebida_diario=0, ${SAI_DO_LOTE} WHERE user_id = ?1 AND id = ?2${NAO_SUBSTITUIDA}${mesmaLinha(13)}`)
        .bind(u.id, fid, text, meal, kcal, protein, kcal_est, protein_est, source, confidence, manual, carb, gord, ...lidos(cur)),
      ...reconciliar(env, u.id, { date: cur.date }), // #247 a edição pode ter virado registro real (ou mudado de refeição)
      diaDepois(env, u.id, cur.date),
      lerLinha(env, u.id, fid),
    ]);
    const p = perdeu(res);
    if (p) return p;
    return json({ ok: true, kcal, prot: protein, carb, gord, source, dia: diaOut(res[res.length - 2]) });
  }
  on("PUT", "/api/food/:id", async (req, env, p, u) => {
    const b = await readJson<Record<string, unknown>>(req);
    let cur = await lerLinha(env, u.id, p.id).first<LinhaPut>();
    for (let t = 0; t < TENTATIVAS; t++) {
      const r = await editarUmaVez(env, u, p.id, cur, b);
      if (r instanceof Response) return r;
      cur = r.cur; // #275 outra escrita no meio: mescla de novo sobre a linha relida no lote
    }
    if (!cur) throw new HttpError(404, "registro não encontrado");
    if (!vigente(cur)) throw new HttpError(409, TROCADA);
    throw new HttpError(409, MUDOU); // #275 corrida sem fim: o app relê o dia
  });

  on("DELETE", "/api/food/:id", async (_req, env, p, u) => {
    const cur = await env.DB.prepare("SELECT date FROM food_log WHERE user_id = ?1 AND id = ?2").bind(u.id, p.id).first<{ date: string }>();
    if (!cur) throw new HttpError(404, "registro não encontrado");
    // #247 apagou o real da refeição: a estimativa que ele tinha trocado volta a contar, no mesmo lote
    const res = await env.DB.batch([env.DB.prepare("DELETE FROM food_log WHERE user_id = ?1 AND id = ?2").bind(u.id, p.id), ...reconciliar(env, u.id, { date: cur.date }), diaDepois(env, u.id, cur.date)]);
    return json({ ok: true, date: cur.date, dia: diaOut(res[res.length - 1]) });
  });

  // ---- base de alimentos pessoal ----
  on("GET", "/api/food-items", async (_req, env, _p, u) => {
    const itens = await basePessoal(env, u.id);
    return json({ itens: itens.map((a) => ({ key: a.key, nome: a.nome, kcal: a.kcal, prot: a.prot, carb: a.carb, gord: a.gord, unidades: a.unidades, fonte: a.fonte, usos: a.usos })) });
  });
  // ajuste da pessoa (por 100 g): vence a base comum nos próximos registros; os antigos ficam como estão
  on("PUT", "/api/food-items/:key", async (req, env, p, u) => {
    // #763 alimento próprio (chave "meu-…"): cadastrar e editar com os valores da porção do rótulo
    if (ehProprio(p.key)) {
      const b = await readJson<Record<string, unknown>>(req, 2 * 1024);
      const nome = (await limpador(env, u.id)).texto(str(b.nome, "nome", 200)!, LIMITE_PROPRIO.nome); // #231
      const v = validarProprio({ ...b, nome });
      if (!v.ok) throw new HttpError(400, v.erro);
      await gravarItem(env, u.id, p.key, alimentoProprio(p.key, v.dados));
      return json({ ok: true });
    }
    const base = ALIMENTO_BY_KEY[p.key];
    if (!base) throw new HttpError(404, "alimento não encontrado");
    const b = await readJson<Record<string, unknown>>(req, 8 * 1024);
    const nome = (str(b.nome, "nome", 60, false) ?? "").trim() || base.nome;
    const kcal = num(b.kcal, "kcal", 0, 900)!, prot = num(b.prot, "prot", 0, 100)!, carb = num(b.carb, "carb", 0, 100)!, gord = num(b.gord, "gord", 0, 100)!;
    await gravarItem(env, u.id, p.key, { nome, kcal, prot, carb, gord, unidades: unidadesIn(b.unidades, base) });
    return json({ ok: true });
  });
  // volta para os valores da base comum (TACO)
  on("DELETE", "/api/food-items/:key", async (_req, env, p, u) => {
    const r = await env.DB.prepare("DELETE FROM food_item WHERE user_id = ?1 AND key = ?2").bind(u.id, p.key).run();
    if (!r.meta.changes) throw new HttpError(404, "alimento não encontrado");
    return json({ ok: true });
  });

  // ---- #80 porção pessoal: "meu prato de arroz é uns 200 g" muda a próxima estimativa, sem IA ----
  const alimentoIn = (v: unknown) => {
    const k = str(v, "alimento", 40)!;
    if (!ALIMENTO_BY_KEY[k] && !PRATO_BY_KEY[k]) throw new HttpError(400, "alimento: use um da base");
    return k;
  };
  on("GET", "/api/porcao-pessoal", async (_req, env, _p, u) => json({ porcoes: await porcoesPessoais(env, u.id) }));
  on("PUT", "/api/porcao-pessoal", async (req, env, _p, u) => {
    const b = await readJson<Record<string, unknown>>(req, 2 * 1024);
    const alimento = alimentoIn(b.alimento), medida = oneOf(b.medida, "medida", MEDIDAS_IDS), gramas = num(b.gramas, "gramas", 1, 2000)!;
    const r = await salvarPorcao(env, u.id, { alimento, medida, gramas });
    if (!r.meta.changes) throw new HttpError(409, `até ${MAX_PORCOES_PESSOAIS} porções pessoais`);
    return json({ ok: true });
  });
  on("DELETE", "/api/porcao-pessoal/:alimento/:medida", async (_req, env, p, u) => {
    let m = "";
    try { m = decodeURIComponent(p.medida); } catch { throw new HttpError(400, "medida inválida"); }
    const r = await env.DB.prepare("DELETE FROM porcao_pessoal WHERE user_id = ?1 AND alimento = ?2 AND medida = ?3").bind(u.id, alimentoIn(p.alimento), oneOf(m, "medida", MEDIDAS_IDS)).run();
    if (!r.meta.changes) throw new HttpError(404, "porção não encontrada");
    return json({ ok: true });
  });

  // ---- refeições salvas ----
  on("POST", "/api/meal-templates", async (req, env, _p, u) => {
    const b = await readJson<Record<string, unknown>>(req);
    const lp = await limpador(env, u.id); // #231
    const name = lp.texto(str(b.name, "name", 40)!, 40), text = lp.texto(str(b.text, "text", 2000)!, 2000), meal = mealOrNull(b.meal);
    const est = estimateFood(text);
    const kcal = num(b.kcal, "kcal", 0, 20000, false) ?? (est.kcal || null), prot = num(b.protein, "protein", 0, 1000, false) ?? (est.prot || null);
    if ((kcal ?? 0) > 20000 || (prot ?? 0) > 1000) throw new HttpError(400, ACIMA_DO_TETO);
    const tid = id();
    // o teto de 20 é checado no mesmo comando (atômico)
    const [r] = await env.DB.batch([env.DB.prepare(`INSERT INTO meal_template (user_id, id, name, meal, text, kcal, protein, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE (SELECT COUNT(*) FROM meal_template WHERE user_id = ?1) < ?9`)
      .bind(u.id, tid, name, meal, text, kcal, prot, Date.now(), MAX_TEMPLATES), ...marcarEnvio(env, u.id, u.envio, tid, "meal_template")]);
    if (!r!.meta.changes) throw new HttpError(409, `até ${MAX_TEMPLATES} refeições salvas`);
    return json({ id: tid }, 201);
  });
  on("DELETE", "/api/meal-templates/:id", async (_req, env, p, u) => {
    const r = await env.DB.prepare("DELETE FROM meal_template WHERE user_id = ?1 AND id = ?2").bind(u.id, p.id).run();
    if (!r.meta.changes) throw new HttpError(404, "refeição não encontrada");
    return json({ ok: true });
  });

  // ---- metas e calorias adaptativas ----
  on("GET", "/api/diet", async (req, env, _p, u) => {
    const today = date(new URL(req.url).searchParams.get("date"), "date");
    const [tpl, hist, w, pref] = await Promise.all([
      env.DB.prepare("SELECT id, name, meal, text, kcal, protein FROM meal_template WHERE user_id = ?1 ORDER BY created_at LIMIT 20").bind(u.id).all<{ id: string; name: string; meal: Meal | null; text: string; kcal: number | null; protein: number | null }>(),
      env.DB.prepare("SELECT date, kcal_before, kcal_after, adjust, tdee, trend_kg_week, code, reason FROM diet_target_history WHERE user_id = ?1 ORDER BY date DESC, created_at DESC LIMIT 8").bind(u.id)
        .all<{ date: string; kcal_before: number; kcal_after: number; adjust: number; tdee: number | null; trend_kg_week: number | null; code: string; reason: string }>(),
      env.DB.prepare("SELECT date, weight_kg FROM checkin WHERE user_id = ?1 AND weight_kg IS NOT NULL AND date BETWEEN ?2 AND ?3 ORDER BY date").bind(u.id, addDays(today, -60), today).all<{ date: string; weight_kg: number }>(),
      env.DB.prepare("SELECT comida_aprovacao AS v FROM ui_pref WHERE user_id = ?1").bind(u.id).first<{ v: string | null }>(),
    ]);
    const medias = await regrasMedias(env, u.id);
    return json({
      templates: tpl.results.map((t) => ({ id: t.id, name: t.name, meal: t.meal, text: t.text, kcal: t.kcal, prot: t.protein })),
      history: hist.results.map((h) => ({ date: h.date, before: h.kcal_before, after: h.kcal_after, adjust: h.adjust, tdee: h.tdee, trendKgWeek: h.trend_kg_week, code: h.code, reason: h.reason })),
      weights: w.results.map((x) => ({ date: x.date, kg: x.weight_kg })),
      aprovacao: pref?.v ?? "sempre", // #81 Comida → Ajustes
      medias, // #115 Configurações de métricas
    });
  });

  // Revisão semanal da meta de calorias: no máximo uma por 7 dias; sem dados suficientes não grava nada.
  on("POST", "/api/diet/adapt", async (req, env, _p, u) => {
    const b = await readJson<Record<string, unknown>>(req, 2 * 1024);
    const today = date(b.date), end = addDays(today, -1);
    const profile = await getProfile(env, u.id);
    if (!profile) return json({ changed: false, code: "sem_perfil", reason: "Faça os Primeiros passos para a meta de calorias poder se ajustar." });
    const diet = (profile.diet ?? {}) as { kcal?: number; pace?: string };
    const current = typeof diet.kcal === "number" ? diet.kcal : 2650;
    const pace: Pace = PACES.includes(diet.pace as Pace) ? (diet.pace as Pace) : "moderado";
    const last = await env.DB.prepare("SELECT date FROM diet_target_history WHERE user_id = ?1 ORDER BY date DESC LIMIT 1").bind(u.id).first<{ date: string }>();
    if (last && diffDays(last.date, today) < 7) return json({ changed: false, code: "recente", kcal: current, reason: `Última revisão em ${last.date}. A próxima é a partir de ${addDays(last.date, 7)}.` });

    const [food, w, waist] = await Promise.all([
      env.DB.prepare(`SELECT date, SUM(COALESCE(kcal, 0)) AS kcal FROM food_log WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 AND ${CONTA_SQL} GROUP BY date`).bind(u.id, addDays(end, -20), end).all<{ date: string; kcal: number }>(),
      env.DB.prepare("SELECT date, weight_kg FROM checkin WHERE user_id = ?1 AND weight_kg IS NOT NULL AND date BETWEEN ?2 AND ?3 ORDER BY date").bind(u.id, addDays(end, -90), end).all<{ date: string; weight_kg: number }>(),
      env.DB.prepare("SELECT date, waist_cm FROM measurement WHERE user_id = ?1 AND waist_cm IS NOT NULL AND date <= ?2 ORDER BY date DESC LIMIT 12").bind(u.id, end).all<{ date: string; waist_cm: number }>(),
    ]);
    const wl = waist.results; // mais recente primeiro
    const ref = wl.find((x) => wl[0] && diffDays(x.date, wl[0].date) >= 24 && diffDays(x.date, wl[0].date) <= 35);
    const waistDelta = wl[0] && ref ? Math.round((wl[0].waist_cm - ref.waist_cm) * 10) / 10 : null;
    const r = adaptiveTarget({ weights: w.results.map((x) => ({ date: x.date, kg: x.weight_kg })), intake: food.results, currentKcal: current, pace, end, waistDeltaCm4w: waistDelta });
    if (r.code === "sem_dados") return json({ changed: false, code: r.code, kcal: current, reason: r.reason });

    // a trava de 7 dias é checada de novo no mesmo comando (dois aparelhos abrindo ao mesmo tempo ajustam uma vez só)
    const ins = await env.DB.prepare(`INSERT INTO diet_target_history (user_id, id, date, kcal_before, kcal_after, adjust, tdee, trend_kg_week, code, reason, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11 WHERE NOT EXISTS (SELECT 1 FROM diet_target_history WHERE user_id = ?1 AND date > ?12)`)
      .bind(u.id, id(), today, current, r.kcal, r.adjust, r.tdee, r.trendKgWeek, r.code, r.reason, Date.now(), addDays(today, -7)).run();
    if (!ins.meta.changes) return json({ changed: false, code: "recente", kcal: current, reason: "A meta já foi revisada há pouco." });
    if (r.adjust !== 0) await saveProfile(env, u.id, { diet: { kcal: r.kcal } }, "merge");
    return json({ changed: r.adjust !== 0, code: r.code, adjust: r.adjust, kcal: r.kcal, faixa: r.faixa, tdee: r.tdee, trendKgWeek: r.trendKgWeek, reason: r.reason });
  });

  // ---- voz: Whisper (Workers AI). Erros tipados: o app mostra o motivo e cai para o navegador. ----
  on("POST", "/api/transcribe", async (req, env, _p, u) => {
    const len = Number(req.headers.get("Content-Length") ?? "0");
    if (len > MAX_AUDIO) throw new HttpError(413, "áudio grande demais (máx. 4 MB, ~2 min)", "audio_grande");
    if (!env.AI) throw new HttpError(501, "transcrição no servidor desativada", "sem_servidor");
    await exigirEnvio(env, u.id, { recurso: "voz", operador: "cloudflare" }); // #625 antes de ler o áudio e de reservar a cota
    const mime = (req.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
    if (!(AUDIO_TYPES as readonly string[]).includes(mime)) throw new HttpError(415, `use áudio (${AUDIO_TYPES.map((t) => t.slice(6)).join(", ")})`, "tipo_invalido");
    const buf = await readLimited(req, MAX_AUDIO);
    if (!buf.byteLength) throw new HttpError(400, "áudio vazio", "audio_vazio");
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    let text = "";
    // #350 reserva atômica da escrita antes do provedor (trava de 95%, mesma regra do upload); falha do provedor devolve a vaga
    const dia = await reservarTranscricao(env);
    try {
      const out = (await iaDaCloudflare(env, u.id, "voz", "@cf/openai/whisper-large-v3-turbo", { audio: btoa(bin), language: "pt", task: "transcribe" })) as { text?: string };
      text = (out.text ?? "").trim();
    } catch (e) {
      console.error("transcribe", e instanceof Error ? e.name : "erro"); // sem o conteúdo do áudio nem do texto
      await devolverTranscricao(env, dia);
      throw new HttpError(502, "a transcrição falhou no servidor", "falha_modelo");
    }
    return json({ text, engine: "whisper" });
  });
}

