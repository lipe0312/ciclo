// #397 Preferência de aparência por conta: GET/PUT /api/preferencias (tema, modo, vidro, graf). Valores e padrão no core
// (aparencia.ts, TEMA_IDS); aqui só leitura e upsert na ui_pref, SQL com bind e sempre pelo user_id da sessão.
// Conta sem linha: GET devolve o padrão (Reishi escuro) sem gravar. PUT muda só os campos enviados (COALESCE no upsert).
import { GRAFICOS, MODOS_APARENCIA, TEMA_IDS, VIDROS, aparenciaDaLinha, camposForaDaAparencia } from "@ciclo/core";
import type { PreferenciaAparencia } from "@ciclo/core";
import type { Env } from "./env.ts";
import type { Handler } from "./comida.ts";
import { HttpError, json, oneOf, readJson } from "./http.ts";
import { exigirFaceIdAdmin } from "./auth-conta.ts";

export async function lerAparencia(env: Env, uid: string): Promise<PreferenciaAparencia> {
  const r = await env.DB.prepare("SELECT tema, modo, vidro, graf FROM ui_pref WHERE user_id = ?1").bind(uid).first<Record<string, string | null>>();
  return aparenciaDaLinha(r);
}

/** Corpo: objeto só com os 4 campos (ao menos 1); cada um da lista do core. Fora disso → 400 (sem ecoar o valor). */
export function validarAparencia(b: unknown): Partial<PreferenciaAparencia> {
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "corpo inválido");
  const corpo = b as Record<string, unknown>;
  if (camposForaDaAparencia(corpo).length) throw new HttpError(400, "use só tema, modo, vidro e graf");
  const v: Partial<PreferenciaAparencia> = {};
  if ("tema" in corpo) v.tema = oneOf(corpo.tema, "tema", TEMA_IDS);
  if ("modo" in corpo) v.modo = oneOf(corpo.modo, "modo", MODOS_APARENCIA);
  if ("vidro" in corpo) v.vidro = oneOf(corpo.vidro, "vidro", VIDROS);
  if ("graf" in corpo) v.graf = oneOf(corpo.graf, "graf", GRAFICOS);
  if (!Object.keys(v).length) throw new HttpError(400, "diga tema, modo, vidro ou graf");
  return v;
}

export async function salvarAparencia(env: Env, uid: string, v: Partial<PreferenciaAparencia>, agora = Date.now()): Promise<PreferenciaAparencia> {
  await env.DB.prepare(`INSERT INTO ui_pref (user_id, tema, modo, vidro, graf, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
    ON CONFLICT(user_id) DO UPDATE SET tema = COALESCE(excluded.tema, ui_pref.tema), modo = COALESCE(excluded.modo, ui_pref.modo),
      vidro = COALESCE(excluded.vidro, ui_pref.vidro), graf = COALESCE(excluded.graf, ui_pref.graf), updated_at = excluded.updated_at`)
    .bind(uid, v.tema ?? null, v.modo ?? null, v.vidro ?? null, v.graf ?? null, agora).run();
  return lerAparencia(env, uid);
}

export function registerAparencia(on: (method: string, path: string, h: Handler) => void) {
  on("GET", "/api/preferencias", async (_req, env, _p, u) => json({ preferencias: await lerAparencia(env, u.id) }));
  on("PUT", "/api/preferencias", async (req, env, _p, u) => {
    if (u.role === "owner") exigirFaceIdAdmin(u); // #397 escrita da administração: Face ID (passkey) recente, como as outras
    return json({ ok: true, preferencias: await salvarAparencia(env, u.id, validarAparencia(await readJson(req, 1024))) });
  });
}
