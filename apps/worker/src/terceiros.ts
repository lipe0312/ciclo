// #625 Porta ÚNICA de saída de dado para terceiros. Todo envio a provedor de IA (com chave ou pelo binding `AI`), ao Open Food
// Facts e ao OpenStreetMap passa por aqui; o teste terceiros-625.test.ts falha se aparecer `fetch` ou `env.AI.run` fora. A
// decisão é do core (envio-terceiros.ts); aqui só se lê a conta e os aceites, a CADA chamada (revogar vale na seguinte, também
// para rotina e fila). A conta do dono não é exceção. Nada do que é enviado vai para log.
import { avisoDoEnvio, decidirEnvio, hostDoOperador, RECURSOS_ENVIO } from "@ciclo/core/envio-terceiros";
import type { DecisaoEnvio, DestinoEnvio, MotivoEnvio, RecursoEnvio, SituacaoEnvio } from "@ciclo/core/envio-terceiros";
import { configHaiku } from "@ciclo/core/porcao-ia";
import { configOpenai } from "@ciclo/core";
import type { Env } from "./env.ts";
import { HttpError } from "./http.ts";
import { catalogoDe, eventosDe } from "./consent.ts";
import { foraDeRevisao } from "./conta-revisao.ts";

const contaPodeEnviar = async (env: Env, uid: string) =>
  !!(await env.DB.prepare(`SELECT 1 AS x FROM user WHERE id = ?1 AND deleted_at IS NULL AND ${foraDeRevisao("?1")}`).bind(uid).first());

export async function podeEnviar(env: Env, uid: string, destino: DestinoEnvio): Promise<DecisaoEnvio> {
  const cat = catalogoDe(env);
  if (!(await contaPodeEnviar(env, uid))) return { ok: false, motivo: "conta", item: avisoDoEnvio(destino.recurso, cat).item };
  return decidirEnvio(destino, await eventosDe(env, uid), cat);
}

const MENSAGEM: Record<Exclude<MotivoEnvio, "conta">, Record<RecursoEnvio, string>> = {
  desligado: {
    ia_app: "A IA do app está desligada por enquanto. O registro à mão segue funcionando.",
    ia_propria: "O envio para a sua IA está desligado por enquanto.",
    off: "A busca no Open Food Facts está desligada por enquanto.",
    mapa: "O mapa está desligado por enquanto. Dá para salvar o lugar sem ele.",
    voz: "O ditado está desligado por enquanto. Use o microfone do teclado ou escreva.",
  },
  sem_aceite: {
    ia_app: "Falta a sua autorização para usar a IA do app.",
    ia_propria: "Falta a sua autorização para enviar dados à sua IA.",
    off: "Falta a sua autorização para buscar no Open Food Facts.",
    mapa: "Falta a sua autorização para usar o mapa.",
    voz: "Falta a sua autorização para usar o ditado. Use o microfone do teclado ou escreva.",
  },
};
export class EnvioNegado extends HttpError {
  constructor(recurso: RecursoEnvio, motivo: MotivoEnvio) {
    const m = motivo === "conta" ? "desligado" : motivo;
    super(403, MENSAGEM[m][recurso], m === "desligado" ? "recurso_desligado" : "sem_autorizacao");
  }
}
export async function exigirEnvio(env: Env, uid: string, destino: DestinoEnvio): Promise<void> {
  const d = await podeEnviar(env, uid, destino);
  if (!d.ok) throw new EnvioNegado(destino.recurso, d.motivo);
}

/** Único `fetch` a um terceiro com dado da pessoa: confere a autorização e que a URL é do operador autorizado. */
export async function buscarTerceiro(env: Env, uid: string, destino: DestinoEnvio, url: string | URL, init?: RequestInit): Promise<Response> {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== hostDoOperador(destino.operador)) throw new EnvioNegado(destino.recurso, "desligado");
  await exigirEnvio(env, uid, destino);
  return fetch(u.href, init);
}

/** Único uso do binding `AI` (Workers AI): não tem chave, então a trava é a mesma. */
export async function iaDaCloudflare(env: Env, uid: string, recurso: "ia_app" | "voz", modelo: string, entrada: Record<string, unknown>): Promise<unknown> {
  await exigirEnvio(env, uid, { recurso, operador: "cloudflare" });
  return (env.AI!.run as (m: string, i: unknown) => Promise<unknown>).call(env.AI, modelo, entrada);
}

/** GET /api/terceiros: a situação de cada recurso para a tela pedir na hora de usar. `ia_propria` olha o assistente. */
export async function situacaoDosEnvios(env: Env, uid: string): Promise<Record<RecursoEnvio, SituacaoEnvio>> {
  const cat = catalogoDe(env), eventos = await eventosDe(env, uid), conta = await contaPodeEnviar(env, uid);
  const operador = { ia_app: "openai", ia_propria: "assistente", off: "openfoodfacts", mapa: "openstreetmap", voz: "navegador" } as const;
  const disponivel = { ia_app: !!env.AI || configHaiku(env).ligado || configOpenai(env).ligado, ia_propria: true, off: true, mapa: true, voz: true };
  return Object.fromEntries(RECURSOS_ENVIO.map((recurso) => {
    const d = decidirEnvio({ recurso, operador: operador[recurso] }, eventos, cat);
    return [recurso, { estado: !conta ? "conta" : d.ok ? "ok" : d.motivo, disponivel: disponivel[recurso], aviso: avisoDoEnvio(recurso, cat) }];
  })) as Record<RecursoEnvio, SituacaoEnvio>;
}
