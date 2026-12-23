// #625 Nenhum dado vai a terceiro sem a autorização da pessoa. Regra ÚNICA (pura): o Worker só lê os aceites e pergunta aqui
// antes de cada envio (apps/worker/src/terceiros.ts). Item em vigor, aceito na versão vigente, não revogado e com o operador
// nomeado. Os textos são rascunho: o que o app envia por conta dele fica DESLIGADO até o dono publicar.
import { CATALOGO, ITENS_PARA_IA, estadoConsent } from "./consentimento.ts";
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
  navegador: { nome: "Fabricante do seu navegador", host: null },
} as const satisfies Record<string, DefOperador>;
export type OperadorEnvio = keyof typeof OPERADOR;
export const hostDoOperador = (o: OperadorEnvio): string | null => OPERADOR[o].host;

interface DefRecurso {
  item: ItemConsent;
  operadores: readonly OperadorEnvio[];
  /** O que acontece enquanto o item não está em vigor. "livre" só para o que a própria pessoa ligou (chave ou assistente dela). */
  semPublicar: "desligado" | "livre";
  /** Itens de base exigidos junto, quando em vigor (dado de saúde e transferência internacional). */
  base: readonly ItemConsent[];
  titulo: string;
  vai: string;
}
const BASE_IA = ITENS_PARA_IA.filter((i) => i !== "transferencia_ia");
const RECURSO: Record<RecursoEnvio, DefRecurso> = {
  ia_app: { item: "transferencia_ia_app", operadores: ["anthropic", "openai", "cloudflare"], semPublicar: "desligado", base: BASE_IA,
    titulo: "Usar a IA do app?", vai: "O relato da refeição e, num pedido de treino, o pedido com os seus dados de treino e dores." },
  ia_propria: { item: "transferencia_ia", operadores: ["anthropic", "openai", "gemini", "openrouter", "deepseek", "assistente"], semPublicar: "livre", base: BASE_IA,
    titulo: "Enviar para a sua IA?", vai: "O que você escrever ou pedir, com os dados de treino, comida e saúde que a resposta precisar." },
  off: { item: "transferencia_off", operadores: ["openfoodfacts"], semPublicar: "desligado", base: [],
    titulo: "Buscar no Open Food Facts?", vai: "Só o nome do alimento que a tabela do app não tem." },
  mapa: { item: "transferencia_osm", operadores: ["openstreetmap"], semPublicar: "desligado", base: [],
    titulo: "Mostrar o mapa?", vai: "O texto da busca de endereço, o seu IP e a área do mapa que você olhar." },
  voz: { item: "transferencia_voz", operadores: ["navegador", "cloudflare"], semPublicar: "desligado", base: [],
    titulo: "Usar o ditado por voz?", vai: "O áudio do que você falar no microfone." },
};
export const OPERADORES_DO_RECURSO: Readonly<Record<RecursoEnvio, readonly OperadorEnvio[]>> =
  Object.fromEntries(RECURSOS_ENVIO.map((r) => [r, RECURSO[r].operadores])) as Record<RecursoEnvio, readonly OperadorEnvio[]>;

export interface DestinoEnvio { recurso: RecursoEnvio; operador: OperadorEnvio }
/** "conta" (conta apagada ou em revisão) é do Worker, que sabe o estado dela. */
export type MotivoEnvio = "desligado" | "sem_aceite" | "conta";
export type DecisaoEnvio = { ok: true } | { ok: false; motivo: MotivoEnvio; item: ItemConsent };

/** Pode enviar AGORA? Vale o último evento de cada item: revogar barra a chamada seguinte. */
export function decidirEnvio(destino: DestinoEnvio, eventos: readonly EventoAceite[], cat: Catalogo = CATALOGO): DecisaoEnvio {
  const r = RECURSO[destino.recurso], def = cat[r.item];
  const nao = (motivo: MotivoEnvio, item: ItemConsent): DecisaoEnvio => ({ ok: false, motivo, item });
  if (!r.operadores.includes(destino.operador)) return nao("desligado", r.item);
  const nome = OPERADOR[destino.operador].nome;
  if (def.vigente && nome && !def.operadores?.some((o) => o.nome === nome)) return nao("desligado", r.item);
  if (!def.vigente && r.semPublicar === "desligado") return nao("desligado", r.item);
  const est = estadoConsent(eventos, cat);
  const falta = [...r.base, r.item].find((i) => cat[i].vigente && !(est[i].estado === "aceito" && est[i].versao === cat[i].versao));
  return falta ? nao("sem_aceite", falta) : { ok: true };
}

/** O que a tela mostra antes de pedir: o que vai, para quem e em que país (os do item do catálogo). */
export interface AvisoEnvio { recurso: RecursoEnvio; item: ItemConsent; versao: string; titulo: string; vai: string; quem: { nome: string; pais: string }[] }
export function avisoDoEnvio(recurso: RecursoEnvio, cat: Catalogo = CATALOGO): AvisoEnvio {
  const r = RECURSO[recurso], def = cat[r.item], nomes = new Set<string | null>(r.operadores.map((o) => OPERADOR[o].nome));
  return { recurso, item: r.item, versao: def.versao, titulo: r.titulo, vai: r.vai,
    quem: (def.operadores ?? []).filter((o) => nomes.has(o.nome)).map(({ nome, pais }) => ({ nome, pais })) };
}
/** O que o GET /api/terceiros devolve por recurso. `disponivel` = o servidor tem com que usar (chave ou binding). */
export interface SituacaoEnvio { estado: "ok" | MotivoEnvio; disponivel: boolean; aviso: AvisoEnvio }
