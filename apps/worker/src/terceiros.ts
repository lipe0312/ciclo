// #625 Porta ÚNICA de saída de dado para terceiros. Todo envio a provedor de IA (com chave ou pelo binding `AI`), ao Open Food
// Facts e ao OpenStreetMap passa por aqui; o teste terceiros-625.test.ts falha se aparecer `fetch` ou `env.AI.run` fora. A
// decisão é do core (envio-terceiros.ts); aqui só se lê a conta e os aceites, a CADA chamada (revogar vale na seguinte, também
// para rotina e fila). A conta do dono não é exceção. Nada do que é enviado vai para log.
import { DESTINO_DO_PEDIDO, avisoDoEnvio, decidirEnvio, hostDoOperador } from "@ciclo/core/envio-terceiros";
import type { DecisaoEnvio, DestinoEnvio, MotivoEnvio, PedidoTela, RecursoEnvio, SituacaoEnvio } from "@ciclo/core/envio-terceiros";
import { configOpenai, fonteOpenai } from "@ciclo/core";
import type { Env } from "./env.ts";
import { HttpError } from "./http.ts";
import { catalogoDe, eventosDe } from "./consent.ts";
import { contaLiberada } from "./conta-revisao.ts";

const contaPodeEnviar = async (env: Env, uid: string) =>
  !!(await env.DB.prepare(`SELECT 1 AS x FROM user WHERE id = ?1 AND deleted_at IS NULL AND ${contaLiberada("?1")}`).bind(uid).first());

export async function podeEnviar(env: Env, uid: string, destino: DestinoEnvio): Promise<DecisaoEnvio> {
  const cat = catalogoDe(env);
  if (!(await contaPodeEnviar(env, uid))) return { ok: false, motivo: "conta", item: avisoDoEnvio(destino, cat).item };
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
  return fetch(u.href, { ...init, redirect: "manual" }); // redirecionamento não é seguido: levaria o corpo a outro destino
}

/** Único uso do binding `AI` (Workers AI): não tem chave, então a trava é a mesma. */
export async function iaDaCloudflare(env: Env, uid: string, recurso: "ia_app" | "voz", modelo: string, entrada: Record<string, unknown>): Promise<unknown> {
  await exigirEnvio(env, uid, { recurso, operador: "cloudflare" });
  return (env.AI!.run as (m: string, i: unknown) => Promise<unknown>).call(env.AI, modelo, entrada);
}

/** GET /api/terceiros: o que a tela pede na hora de usar, um por operador. `chaveOpenai` = a pessoa tem a própria chave ativa. */
export async function situacaoDosEnvios(env: Env, uid: string, chaveOpenai: boolean): Promise<Record<PedidoTela, SituacaoEnvio>> {
  const cat = catalogoDe(env), eventos = await eventosDe(env, uid), conta = await contaPodeEnviar(env, uid);
  const situacao = (destino: DestinoEnvio, disponivel: boolean): SituacaoEnvio => {
    const d = decidirEnvio(destino, eventos, cat);
    const aviso = avisoDoEnvio(destino, cat);
    return { estado: !conta ? "conta" : d.ok ? "ok" : d.motivo, disponivel, emVigor: cat[aviso.item].vigente, aviso };
  };
  // a mesma escolha do pedido de treino (cerebro.ts): a chave da pessoa vence a do app
  const fonte = fonteOpenai({ chaveUsuario: chaveOpenai, servidor: configOpenai(env) });
  return {
    mapa: situacao(DESTINO_DO_PEDIDO.mapa, true),
    off: situacao(DESTINO_DO_PEDIDO.off, true),
    ia_propria: situacao(DESTINO_DO_PEDIDO.ia_propria, true),
    ditado_navegador: situacao(DESTINO_DO_PEDIDO.ditado_navegador, true),
    ditado_servidor: situacao(DESTINO_DO_PEDIDO.ditado_servidor, !!env.AI),
    pedido_treino: situacao({ recurso: fonte === "usuario" ? "ia_propria" : "ia_app", operador: "openai" }, !!fonte),
  };
}
