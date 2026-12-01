import { alcoolPorDia, kcalBebida, medidaDoseLegada } from "@ciclo/core";
import type { MedidaBebida } from "@ciclo/core";
import type { Env } from "./env.ts";
import { sha256Hex } from "./auth.ts";
import { HttpError, id, int, num } from "./http.ts";

export function medidaIn(b: Record<string, unknown>): MedidaBebida | null {
  if (b.ml == null && b.teor == null) return null;
  const ml = num(b.ml, "ml", 0.01, 10000)!, teor = num(b.teor, "teor", 0.01, 100, false);
  if (teor != null && kcalBebida(ml, teor) > 20000) throw new HttpError(400, "kcal da bebida acima do limite do registro");
  return { ml, teor };
}

export function relatoAlcool(b: Record<string, unknown>) {
  let resposta: boolean | null = null;
  let medidas: MedidaBebida[] | null = null;
  const estimado = typeof b.alcohol === "number";
  if (estimado) {
    const doses = int(b.alcohol, "alcohol", 0, 30)!;
    resposta = doses > 0;
    medidas = doses ? [medidaDoseLegada(doses)] : [];
  } else if (b.alcohol != null) {
    if (typeof b.alcohol !== "boolean") throw new HttpError(400, "alcohol deve ser booleano");
    resposta = b.alcohol;
  }
  if (b.bebidas !== undefined) {
    if (estimado || !Array.isArray(b.bebidas) || b.bebidas.length > 30) throw new HttpError(400, "bebidas inválidas");
    medidas = b.bebidas.map(item => {
      const m = item && typeof item === "object" && !Array.isArray(item) ? medidaIn(item) : null;
      if (!m) throw new HttpError(400, "bebidas requerem ml");
      return m;
    });
    if (medidas.length && resposta === false) throw new HttpError(400, "bebidas incompatíveis com alcohol=false");
    if (medidas.length) resposta = true;
  }
  return { resposta: resposta == null ? null : Number(resposta), medidas, estimado };
}

/** IDs do app duram entre tentativas. O id público da linha é exclusivo por conta, data e UUID recebido. */
export async function idsAdicao(uid: string, d: string, bebidas: unknown[]) {
  const vistos = new Set<string>();
  return Promise.all(bebidas.map(item => {
    const uuid = item && typeof item === "object" && "id" in item && typeof item.id === "string" ? item.id.toLowerCase() : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(uuid) || vistos.has(uuid)) {
      throw new HttpError(400, "bebidasAdicionar: id inválido ou repetido");
    }
    vistos.add(uuid);
    return sha256Hex(JSON.stringify(["recap-bebida", uid, d, uuid]));
  }));
}

/** O recap substitui somente quantidades registradas pelo diário. MCP só completa dias sem quantidade nem resposta negativa. */
export function gravarMedidas(env: Env, uid: string, d: string, relato: ReturnType<typeof relatoAlcool>, now: number, modo: "substituir" | "completar" | "adicionar" = "substituir", ids?: readonly string[]) {
  const { medidas, estimado } = relato;
  if (!medidas) return [];
  const st: D1PreparedStatement[] = [];
  if (modo === "substituir") st.push(env.DB.prepare("DELETE FROM food_log WHERE user_id = ?1 AND date = ?2 AND bebida_diario = 1 AND manual = 0").bind(uid, d));
  if (medidas.length) {
    const aoReenviar = modo === "adicionar" ? "ON CONFLICT(id) DO NOTHING" : "";
    // Uma instrução para o conjunto: a guarda do MCP vê as bebidas anteriores ao relato inteiro.
    st.push(env.DB.prepare(`INSERT INTO food_log (user_id,id,date,raw_text,kcal,protein,kcal_est,protein_est,source,created_at,bebida,bebida_ml,bebida_teor,bebida_estimada,bebida_diario)
      SELECT ?1, j.value ->> '$.id', ?2, 'Bebida', j.value ->> '$.kcal', 0, j.value ->> '$.kcal', 0, 'local', ?4, 1, j.value ->> '$.ml', j.value ->> '$.teor', ?5, 1
      FROM json_each(?3) AS j WHERE ?6 = 0 OR (
        NOT EXISTS (SELECT 1 FROM food_log WHERE user_id = ?1 AND date = ?2 AND bebida = 1)
        AND NOT EXISTS (SELECT 1 FROM checkout WHERE user_id = ?1 AND date = ?2 AND alcohol_yes = 0))
      ${aoReenviar}`)
      .bind(uid, d, JSON.stringify(medidas.map((m, i) => ({ ...m, id: ids?.[i] ?? id(), kcal: kcalBebida(m.ml, m.teor) }))), now, Number(estimado), Number(modo === "completar")));
  }
  return st;
}

/** Une as duas entradas com a regra do core. O SQL agrupa as quantidades antes de trazê-las do D1. */
export function consultaAlcool(env: Env, uid: string, from: string, to: string) {
  return env.DB.prepare(`SELECT date, alcohol_yes AS resposta, 0 AS bebida, NULL AS ml, NULL AS kcal, 0 AS estimado
      FROM checkout WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3
    UNION ALL SELECT date, NULL, 1, SUM(bebida_ml), SUM(kcal), MAX(bebida_estimada)
      FROM food_log WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 AND bebida = 1 GROUP BY date`).bind(uid, from, to);
}

export function diasAlcool(result: D1Result) {
  const rows = result.results as { date: string; resposta: number | null; bebida: number; ml: number | null; kcal: number | null; estimado: number }[];
  return alcoolPorDia(rows.filter(r => !r.bebida).map(r => ({ date: r.date, alcohol: r.resposta == null ? null : !!r.resposta })),
    rows.filter(r => r.bebida).map(r => ({ date: r.date, ml: r.ml, kcal: r.kcal, estimado: !!r.estimado })));
}
