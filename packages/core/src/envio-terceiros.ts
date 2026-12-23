// #625 Nenhum dado vai a terceiro sem a autorização da pessoa. Regra ÚNICA (pura): o Worker só lê os aceites e pergunta aqui
// antes de cada envio (apps/worker/src/terceiros.ts). Cada operador tem o SEU item: em vigor, aceito na versão vigente, não
// revogado e com o operador nomeado. Os textos são rascunho: o que o app envia por conta dele fica DESLIGADO até o dono publicar.
import { CATALOGO, ITENS_PARA_IA, estadoConsent, rotuloDaCaixa } from "./consentimento.ts";
import type { Catalogo, EventoAceite, ItemConsent } from "./consentimento.ts";

/** ia_app: a IA que o app usa com a chave dele ou pela Cloudflare. ia_propria: a chave ou o assistente que a própria pessoa ligou.
 *  off: Open Food Facts. mapa: OpenStreetMap (busca e blocos do mapa). voz: ditado (navegador ou Cloudflare). */
export const RECURSOS_ENVIO = ["ia_app", "ia_propria", "off", "mapa", "voz"] as const;
export type RecursoEnvio = (typeof RECURSOS_ENVIO)[number];

interface DefOperador { nome: string | null; host: string | null }
/** `nome` = como o item do catálogo nomeia o operador (null = o assistente conectado, coberto pelo item da IA da pessoa).
 *  `host` = único destino que o Worker aceita para ele (null = binding ou navegador). */
const OPERADOR = {
  anthropic: { nome: "Anthropic", host: "api.anthropic.com" },
  openai: { nome: "OpenAI", host: "api.openai.com" },
  gemini: { nome: "Google Gemini", host: "generativelanguage.googleapis.com" },
  openrouter: { nome: "OpenRouter", host: "openrouter.ai" },
  deepseek: { nome: "DeepSeek", host: "api.deepseek.com" },
  assistente: { nome: null, host: null },
  cloudflare: { nome: "Cloudflare", host: null },
  openfoodfacts: { nome: "Open Food Facts", host: "world.openfoodfacts.org" },
  openstreetmap: { nome: "OpenStreetMap", host: "nominatim.openstreetmap.org" },
  navegador: { nome: "Google, Apple ou Microsoft (quem faz o seu navegador)", host: null },
} as const satisfies Record<string, DefOperador>;
export type OperadorEnvio = keyof typeof OPERADOR;
export const hostDoOperador = (o: OperadorEnvio): string | null => OPERADOR[o].host;

interface DefRecurso {
  /** O item que cada operador do recurso exige. */
  itens: Partial<Record<OperadorEnvio, ItemConsent>>;
  /** O que acontece enquanto o item não está em vigor. "livre" só para o que a própria pessoa ligou (chave ou assistente dela):
   *  sem aceite próprio até o item valer; base legal em aberto [advogado]. */
  semPublicar: "desligado" | "livre";
  /** Itens de base exigidos junto, quando em vigor (dado de saúde e transferência internacional). */
  base: readonly ItemConsent[];
}
const BASE_SAUDE = ITENS_PARA_IA.filter((i) => i !== "transferencia_ia");
const daPropria = "transferencia_ia" as const;
const RECURSO: Record<RecursoEnvio, DefRecurso> = {
  ia_app: { itens: { openai: "transferencia_app_openai", anthropic: "transferencia_app_anthropic", cloudflare: "transferencia_app_cloudflare" }, semPublicar: "desligado", base: BASE_SAUDE },
  ia_propria: { itens: { anthropic: daPropria, openai: daPropria, gemini: daPropria, openrouter: daPropria, deepseek: daPropria, assistente: daPropria }, semPublicar: "livre", base: BASE_SAUDE },
  off: { itens: { openfoodfacts: "transferencia_off" }, semPublicar: "desligado", base: [] },
  mapa: { itens: { openstreetmap: "transferencia_osm" }, semPublicar: "desligado", base: [] },
  voz: { itens: { navegador: "transferencia_voz_navegador", cloudflare: "transferencia_voz_cloudflare" }, semPublicar: "desligado", base: BASE_SAUDE },
};
export const OPERADORES_DO_RECURSO: Readonly<Record<RecursoEnvio, readonly OperadorEnvio[]>> =
  Object.fromEntries(RECURSOS_ENVIO.map((r) => [r, Object.keys(RECURSO[r].itens)])) as Record<RecursoEnvio, OperadorEnvio[]>;

export interface DestinoEnvio { recurso: RecursoEnvio; operador: OperadorEnvio }
export const itemDoDestino = (d: DestinoEnvio): ItemConsent | null => RECURSO[d.recurso].itens[d.operador] ?? null;
/** "conta" (conta apagada ou em revisão) é do Worker, que sabe o estado dela. */
export type MotivoEnvio = "desligado" | "sem_aceite" | "conta";
export type DecisaoEnvio = { ok: true } | { ok: false; motivo: MotivoEnvio; item: ItemConsent };

/** Pode enviar AGORA? Vale o último evento de cada item: revogar barra a chamada seguinte. */
export function decidirEnvio(destino: DestinoEnvio, eventos: readonly EventoAceite[], cat: Catalogo = CATALOGO): DecisaoEnvio {
  const r = RECURSO[destino.recurso], item = itemDoDestino(destino);
  const nao = (motivo: MotivoEnvio, i: ItemConsent): DecisaoEnvio => ({ ok: false, motivo, item: i });
  if (!item) return nao("desligado", Object.values(r.itens)[0]);
  const def = cat[item], nome = OPERADOR[destino.operador].nome;
  if (def.vigente && nome && !def.operadores?.some((o) => o.nome === nome)) return nao("desligado", item);
  if (!def.vigente && r.semPublicar === "desligado") return nao("desligado", item);
  const est = estadoConsent(eventos, cat);
  const falta = [...r.base, item].find((i) => cat[i].vigente && !(est[i].estado === "aceito" && est[i].versao === cat[i].versao));
  return falta ? nao("sem_aceite", falta) : { ok: true };
}

/** O que a tela mostra antes de pedir: o que vai, para quem, para quê, em que país e a frase que será marcada (tudo do item). */
export interface AvisoEnvio { recurso: RecursoEnvio; item: ItemConsent; versao: string; titulo: string; frase: string; vai: string; quem: { nome: string; pais: string; para: string }[] }
export function avisoDoEnvio(destino: DestinoEnvio, cat: Catalogo = CATALOGO): AvisoEnvio {
  const item = itemDoDestino(destino) ?? Object.values(RECURSO[destino.recurso].itens)[0], def = cat[item];
  return { recurso: destino.recurso, item, versao: def.versao, titulo: def.pedido?.titulo ?? def.rotulo, frase: rotuloDaCaixa(item, cat), vai: def.pedido?.vai ?? "",
    quem: (def.operadores ?? []).map(({ nome, pais, para }) => ({ nome, pais, para })) };
}

/** O que a tela pede na hora. `pedido_treino` = a IA que um ajuste de treino usaria AGORA (a chave da pessoa vence a do app):
 *  quem decide é o servidor; a tela nunca pede o aceite da IA do app a quem usa a própria chave. */
export type PedidoTela = "mapa" | "off" | "ia_propria" | "pedido_treino" | "ditado_navegador" | "ditado_servidor";
export const DESTINO_DO_PEDIDO: Readonly<Record<Exclude<PedidoTela, "pedido_treino">, DestinoEnvio>> = {
  mapa: { recurso: "mapa", operador: "openstreetmap" },
  off: { recurso: "off", operador: "openfoodfacts" },
  ia_propria: { recurso: "ia_propria", operador: "assistente" },
  ditado_navegador: { recurso: "voz", operador: "navegador" },
  ditado_servidor: { recurso: "voz", operador: "cloudflare" },
};
/** O que o GET /api/terceiros devolve por pedido. `disponivel` = o servidor tem com que usar (chave ou binding). */
export interface SituacaoEnvio { estado: "ok" | MotivoEnvio; disponivel: boolean; /** o item já vale? Se não, a IA da própria pessoa só recebe o aviso, sem aceite */ emVigor: boolean; aviso: AvisoEnvio }
