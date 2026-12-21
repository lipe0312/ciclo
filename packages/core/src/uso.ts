// #377 Medição de uso no servidor (L-07). Regra pura: o Worker só grava e lê.
// Dois níveis:
//  - A (padrão, sempre): por (dia, evento, chave), quantas PESSOAS distintas e quantos eventos. Para contar pessoas sem guardar quem,
//    o dia corrente usa uma marca = HMAC(sal do dia, conta), com o sal do dia derivado do segredo do Worker (HMAC(ANALYTICS_SALT, dia)),
//    nunca gravado. Ao fechar o dia (cron), as marcas viram só os dois números (piso de 5 pessoas) e são apagadas.
//  - B (detalhado, opt-in): só com o item `medicao_detalhada` em vigor e aceito na versão vigente. Pseudônimo (HMAC), só tela
//    vista (contagem e segundos), 90 dias; revogar ou apagar a conta apaga na hora.
// Allowlist fechada de eventos e propriedades; qualquer outra coisa é rejeitada. O canário de PII (CPF, e-mail, telefone) roda
// sobre o lote inteiro antes de tudo, e o erro nunca ecoa o valor. Nunca: peso, dor, comida, exame, mídia, texto, IP, user agent.
import { TELAS } from "./navegacao.ts";
import { PASSOS_PP } from "./perfil.ts";
import { CATALOGO } from "./consentimento.ts";
import { LINHAS_POR_ESCRITA } from "./limites.ts";
import type { Catalogo, EventoAceite } from "./consentimento.ts";

export const EVENTOS_USO = ["tela_vista", "acao", "primeiros_passos", "ia_conectada", "semana_gerada"] as const;
export type EventoUsoNome = (typeof EVENTOS_USO)[number];
/** Evento que só o servidor grava (cron): pessoas ativas no dia, só o número. O app não manda. */
export const EVENTO_ATIVOS = "pessoas_ativas";

/** Botões que contam (lista fechada; nome novo entra aqui com teste). Botão é nível A (docs/legal/medicao.md §2). Deixar de fora
 *  os botões que revelam dado de saúde (dor, comida) é escolha de minimização do dono, não restrição do nível. */
export const ACOES_USO = [
  "iniciar_treino", "concluir_treino", "registrar_serie", "trocar_exercicio", "pular_exercicio", "gerar_semana", "trocar_dia",
  "marcar_presenca", "abrir_chat", "enviar_chat", "conectar_ia", "instalar_app", "exportar_dados",
] as const;
/** Passos dos Primeiros passos + como terminou. */
export const PASSOS_USO: readonly string[] = [...PASSOS_PP, "concluido", "pulado"];
/** De onde veio a semana gerada. */
export const ORIGENS_SEMANA = ["primeiros_passos", "app", "chat", "mcp"] as const;
export const IA_CONECTADA = ["sim", "nao"] as const;
/** Telas e passos que revelam saúde: não são medidos (nem no agregado nem no detalhado). O evento é aceito e descartado em silêncio,
 *  para o lote do app não falhar por causa deles. */
export const CHAVES_SAUDE_USO: readonly string[] = ["comida", "corpo", "dores", "diario", "comovoce"]; // diário (sono, humor, álcool) e "como você está" também

export const LOTE_USO_MAX = 50;
/** Chaves distintas (evento + chave) por lote: cada uma é uma linha escrita, então o teto segura o custo de um lote. */
export const USO_CHAVES_MAX = 15;
/** Teto de segundos de uma tela vista num evento (uma hora). */
export const USO_SEGUNDOS_MAX = 3600;
/** Grupo com menos PESSOAS que isto não aparece em leitura nenhuma. */
export const USO_MIN_GRUPO = 5;
export const USO_DETALHADO_DIAS = 90;
/** Corpo máximo de POST /api/uso (50 eventos curtos cabem com folga). */
export const USO_CORPO_MAX = 16 * 1024;

export interface EventoUso { evento: EventoUsoNome; chave: string; segundos: number }
export type ResultadoLoteUso = { ok: true; eventos: EventoUso[] } | { ok: false; erro: string; pii: boolean };

const TELA_RE = /^[a-z][a-z-]{0,39}$/;
/** Rota → nome da tela, sem id, data, subtela nem query (`#treino/123` → `treino`). Tela fora da lista = null. */
export function normalizarRota(rota: unknown): string | null {
  if (typeof rota !== "string" || rota.length > 200) return null;
  const s = rota.trim().replace(/^[#/]+/, "").split(/[/?#]/)[0]!.toLowerCase();
  const tela = s === "claude" ? "chat" : s;
  return TELA_RE.test(tela) && TELAS.includes(tela) ? tela : null;
}

// Canário: CPF (11 dígitos, com ou sem pontuação, fora de número maior), e-mail e telefone com DDD.
const CPF_RE = /(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/;
const EMAIL_RE = /@/;
const TEL_RE = /(?<!\d)\(?\d{2}\)?\s?9?\d{4}-?\d{4}(?!\d)/;
/** O lote tem cara de dado pessoal (em chave ou valor)? */
export function temPiiNoLote(b: unknown): boolean {
  let txt: string;
  try { txt = JSON.stringify(b) ?? ""; } catch { return false; }
  return EMAIL_RE.test(txt) || CPF_RE.test(txt) || TEL_RE.test(txt);
}

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const so = (o: Record<string, unknown>, permitidas: readonly string[]) => Object.keys(o).every((k) => permitidas.includes(k));
const daLista = <T extends string>(v: unknown, lista: readonly T[]): T | null => (typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : null);

function umEvento(e: unknown): EventoUso | null {
  if (!objeto(e)) return null;
  const ev = daLista(e.evento, EVENTOS_USO);
  if (!ev) return null;
  if (ev === "tela_vista") {
    if (!so(e, ["evento", "tela", "segundos"])) return null;
    const tela = normalizarRota(e.tela);
    const seg = e.segundos ?? 0;
    if (!tela || typeof seg !== "number" || !Number.isInteger(seg) || seg < 0 || seg > USO_SEGUNDOS_MAX) return null;
    return { evento: ev, chave: tela, segundos: seg };
  }
  const [campo, lista] = ({
    acao: ["botao", ACOES_USO], primeiros_passos: ["passo", PASSOS_USO], ia_conectada: ["conectada", IA_CONECTADA], semana_gerada: ["origem", ORIGENS_SEMANA],
  } as const)[ev];
  if (!so(e, ["evento", campo])) return null;
  const chave = daLista(e[campo], lista as readonly string[]);
  return chave ? { evento: ev, chave, segundos: 0 } : null;
}

/** Corpo de POST /api/uso: `{ eventos: [...] }` com 1 a 50 eventos da allowlist. Qualquer coisa fora = rejeitado (o lote inteiro). */
export function validarLoteUso(b: unknown): ResultadoLoteUso {
  if (temPiiNoLote(b)) return { ok: false, erro: "o lote tem dado pessoal: medição não aceita texto nem identificador", pii: true };
  if (!objeto(b) || !so(b, ["eventos"]) || !Array.isArray(b.eventos)) return { ok: false, erro: "envie { eventos: [...] }", pii: false };
  if (!b.eventos.length || b.eventos.length > LOTE_USO_MAX) return { ok: false, erro: `de 1 a ${LOTE_USO_MAX} eventos por lote`, pii: false };
  const eventos: EventoUso[] = [];
  for (let i = 0; i < b.eventos.length; i++) {
    const e = umEvento(b.eventos[i]);
    if (!e) return { ok: false, erro: `evento ${i + 1} fora da lista de eventos e propriedades`, pii: false };
    if ((e.evento === "tela_vista" || e.evento === "primeiros_passos") && CHAVES_SAUDE_USO.includes(e.chave)) continue; // saúde: não mede
    eventos.push(e);
  }
  if (new Set(eventos.map((e) => `${e.evento}\u0000${e.chave}`)).size > USO_CHAVES_MAX) return { ok: false, erro: `no máximo ${USO_CHAVES_MAX} telas e botões diferentes por lote`, pii: false };
  return { ok: true, eventos };
}

export interface LinhaAgregada { evento: EventoUsoNome; chave: string; contagem: number }
export interface LinhaDetalhada { tela: string; contagem: number; segundos: number }
/** Lote → upserts: agregado por (evento, chave), sem identidade; detalhado só da tela vista, por tela (contagem e segundos). */
export function agruparLote(eventos: readonly EventoUso[]): { agregado: LinhaAgregada[]; detalhado: LinhaDetalhada[] } {
  const ag = new Map<string, LinhaAgregada>(), det = new Map<string, LinhaDetalhada>();
  for (const e of eventos) {
    const k = `${e.evento}\u0000${e.chave}`;
    const a = ag.get(k) ?? { evento: e.evento, chave: e.chave, contagem: 0 };
    a.contagem++; ag.set(k, a);
    if (e.evento === "tela_vista") {
      const d = det.get(e.chave) ?? { tela: e.chave, contagem: 0, segundos: 0 };
      d.contagem++; d.segundos += e.segundos; det.set(e.chave, d);
    }
  }
  return { agregado: [...ag.values()], detalhado: [...det.values()] };
}

/** Leitura de qualquer contagem: grupo com menos de USO_MIN_GRUPO PESSOAS some (não importa quantos eventos tenha). */
export const agregadoVisivel = <T extends { pessoas: number }>(linhas: readonly T[]): T[] => linhas.filter((l) => l.pessoas >= USO_MIN_GRUPO);

/** Linhas que o D1 escreve por comando do lote, no pior caso (a linha e até dois índices: a chave e o dia do detalhado). */
export const LINHAS_POR_COMANDO_USO = 3;
/** Fixos de todo lote: o limite por conta, o contador global e o sal do dia. */
export const LINHAS_FIXAS_USO = 3;
/** Peso do lote na cota global, em "escritas" (cada uma estimada em LINHAS_POR_ESCRITA linhas): arredonda para cima, nunca para baixo. */
export const pesoDoLoteUso = (comandos: number): number => Math.ceil((comandos * LINHAS_POR_COMANDO_USO + LINHAS_FIXAS_USO) / LINHAS_POR_ESCRITA);

/** Dia da medição: o de São Paulo (UTC−3, sem horário de verão). */
export const diaDoUso = (ms: number): string => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
/** Início (ms) do dia de São Paulo. */
export const inicioDoDiaUso = (dia: string): number => Date.parse(`${dia}T03:00:00Z`);
/** Primeiro dia que o detalhado guarda (hoje e os 89 anteriores = 90 dias); linha de dia anterior a este é apagada. */
export const corteDetalhado = (ms: number): string => diaDoUso(ms - (USO_DETALHADO_DIAS - 1) * 86_400_000);

/** O detalhado liga só com o item em vigor E o último evento dele aceito na versão vigente. */
export function detalhadoLigado(eventos: readonly EventoAceite[], cat: Catalogo = CATALOGO): boolean {
  const def = cat.medicao_detalhada;
  if (!def?.vigente) return false;
  const ultimo = eventos.filter((e) => e.item === "medicao_detalhada").at(-1);
  return ultimo?.acao === "aceito" && ultimo.versao === def.versao;
}
