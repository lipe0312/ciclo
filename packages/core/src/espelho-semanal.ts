// #216 Cópia semanal da conta de treino do dono para o staging (decisão do dono em 2/12). O staging PUXA, a produção só
// responde: GET /api/espelho/export com o token "espelho:ler" da conta de treino (só com espelho_autorizado, #234). O export é
// o espelho 2 da #215 (mesma allowlist de tabelas e campos, mesma troca de identidade), paginado em lotes pelo tamanho; o
// staging junta os lotes, passa tudo de novo pela allowlist (sanitizarEspelho) e troca os dados da conta-espelho num batch só.
// Aqui ficam só as regras puras: escopo e validade do token, o que cada lote lê, junção dos lotes, aviso da faixa e falhas
// seguidas. TS puro.
// #272 Decisão do dono (25/12): memória, conversas e exames ficam FORA do espelho (nem o manual, nem o semanal). A allowlist
// de tabelas e campos (espelho.ts) continua como está: o staging não precisa deles.
import { ESPELHO_FORMATO, ESPELHO_PREFIXO_ID, ESPELHO_TABELAS, loteVazio } from "./espelho.ts";
import type { Espelho, TabelaEspelho } from "./espelho.ts";

/** A única rota que o token "espelho:ler" abre (só leitura). */
export const ESPELHO_EXPORT_PATH = "/api/espelho/export";
/** Cron do env staging (Cloudflare: dia da semana por nome, sem ambiguidade de 0/1 = domingo). Domingo 06:00 UTC. */
export const ESPELHO_CRON = "0 6 * * SUN";
/** O token vence 90 dias depois de criado (sem renovação pelo uso: renovar é gerar outro em Conta). */
export const ESPELHO_TOKEN_DIAS = 90;
export const ESPELHO_TOKEN_MS = ESPELHO_TOKEN_DIAS * 86_400_000;
/** Formato próprio, diferente do token do MCP (ciclo_…): um nunca é aceito no lugar do outro. */
export const ESPELHO_TOKEN_RE = /^cesp_([0-9a-f]{16})_[0-9a-f]{64}$/;
/** Faixa do staging avisa quando a última cópia boa passou deste número de dias. */
export const ESPELHO_ATRASO_DIAS = 8;
/** Teto de lotes de um export (2 MB cada: ~100 MB, muito acima de uma conta real). */
export const ESPELHO_MAX_LOTES = 50;
/** Teto de linhas por tabela na cópia semanal (o arquivo manual fica nos 20 mil de ESPELHO_MAX_LINHAS): nada some calado. */
export const ESPELHO_SEMANAL_MAX_LINHAS = 500_000;
/** Envelope de cada página do export: número do lote, total, versão da conta (o staging recusa lotes de versões diferentes) e o espelho 2. */
export const ESPELHO_LOTE_FORMATO = "ciclo-espelho-lote-1";

export type EstadoTokenEspelho = "ativo" | "vencido" | "revogado";
/** Estado do token (revogado vence tudo; data inválida falha fechado). */
export function estadoTokenEspelho(t: { expiresAt: number; revokedAt: number | null }, now: number): EstadoTokenEspelho {
  if (t.revokedAt != null) return "revogado";
  return Number.isFinite(t.expiresAt) && now < t.expiresAt ? "ativo" : "vencido";
}

/** Id público (16 hex) de um token bem formado; qualquer outra coisa → null. */
export function idDoTokenEspelho(token: string): string | null {
  return ESPELHO_TOKEN_RE.exec(token)?.[1] ?? null;
}

/** Escopo único do token: só GET na rota do export do espelho. */
export const rotaDoTokenEspelho = (method: string, path: string) => method === "GET" && path === ESPELHO_EXPORT_PATH;

// ---------- #272 custo do export: o lote 1 lê a conta uma vez; do 2 em diante, só o que o lote leva ----------
/** O lote 1 (quando há mais de um) devolve `carga`, um resumo assinado sem dado; os pedidos seguintes a mandam neste cabeçalho. */
export const ESPELHO_CARGA_HEADER = "X-Espelho-Carga";
export const ESPELHO_CARGA_RE = /^[A-Za-z0-9_-]{1,15000}\.[0-9a-f]{64}$/;

/** Trecho de uma tabela dentro de um lote: [tabela, 1ª linha (na tabela já sanitizada), quantas]. */
export type TrechoLote = [TabelaEspelho, number, number];
/** "tudo" = a tabela inteira; "ids" = só o que numera as sessões (para séries e pulos); ou a faixa de linhas. */
export type LeituraEspelho = "tudo" | "ids" | { offset: number; limit: number };
export type LeiturasLote = Partial<Record<TabelaEspelho, LeituraEspelho>>;
/** Tabelas cujo ID novo (g1, s1, f1…, e o "Alimento N") depende das linhas anteriores: ler uma faixa renumeraria errado. */
const NUMERADAS: ReadonlySet<string> = new Set(["gym", ...Object.keys(ESPELHO_PREFIXO_ID)]);

export function trechosDosLotes(lotes: readonly Espelho[]): TrechoLote[][] {
  const lidas: Partial<Record<TabelaEspelho, number>> = {};
  return lotes.map((l) => ESPELHO_TABELAS.flatMap((t): TrechoLote[] => {
    if (t === "profile" || !l[t].length) return [];
    const inicio = lidas[t] ?? 0;
    lidas[t] = inicio + l[t].length;
    return [[t, inicio, l[t].length]];
  }));
}

/** Tabelas em que nenhuma linha foi descartada: a posição no banco é a posição no espelho (a faixa vale). */
export function tabelasIntegras(bruto: Record<string, unknown>, e: Espelho): TabelaEspelho[] {
  return ESPELHO_TABELAS.filter((t) => t !== "profile" && Array.isArray(bruto[t]) && (bruto[t] as unknown[]).length === e[t].length);
}

/** O que o lote precisa ler; tabela que não está aqui nem é consultada. As academias entram sempre (as referências g1, g2…). */
export function leiturasDoLote(trechos: readonly TrechoLote[], integras: readonly string[]): LeiturasLote {
  const r: LeiturasLote = { gym: "tudo" };
  for (const [t, offset, limit] of trechos) r[t] = !NUMERADAS.has(t) && integras.includes(t) ? { offset, limit } : "tudo";
  if ((r.set_log || r.exercise_skip) && !r.session) r.session = "ids";
  return r;
}

/** Lote 2 em diante a partir do espelho sanitizado da leitura parcial (`parcial`), com as contagens da conta inteira. */
export function loteDoParcial(parcial: Espelho, trechos: readonly TrechoLote[], leituras: LeiturasLote, contagens: Espelho["contagens"]): Espelho {
  const lote = loteVazio({ ...parcial, contagens }, false);
  for (const [t, inicio, n] of trechos) {
    if (t === "profile") continue;
    const de = typeof leituras[t] === "object" ? 0 : inicio; // lida por faixa: já começa na 1ª linha do trecho
    lote[t] = parcial[t].slice(de, de + n);
  }
  return lote;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Lotes do export (na ordem em que chegaram) → uma entrada só para o sanitizarEspelho. Exige lote 1..N sem buraco nem
 * repetição, o mesmo N, a mesma versão e a mesma impressão (hash do espelho inteiro: todas as páginas saíram da mesma leitura
 * da conta) em todos, o espelho 2 com TODAS as tabelas em cada um, o perfil só no 1º, as mesmas contagens declaradas em todos
 * e a soma das linhas igual a elas (nenhuma linha some entre a produção e o staging). O erro é uma frase fixa.
 */
/** #270 Tabelas que a produção antiga (ainda sem a tabela) não manda: ausente no lote e nas contagens = 0 linha. O staging é publicado
 *  antes da produção, então a cópia semanal precisa aceitar o lote da versão anterior sem falhar. */
const TABELAS_OPCIONAIS: readonly string[] = ["food_item"];
export function juntarLotesEspelho(lotes: unknown[]):
  { ok: true; entrada: Record<string, unknown>; versao: number; impressao: string; contagens: Record<string, number> } | { ok: false; erro: string } {
  if (!Array.isArray(lotes) || lotes.length < 1) return { ok: false, erro: "export vazio" };
  if (lotes.length > ESPELHO_MAX_LOTES) return { ok: false, erro: "lotes demais" };
  const [p] = lotes;
  if (!isObj(p) || !Number.isInteger(p.versao) || (p.versao as number) < 0) return { ok: false, erro: "lote inválido" };
  if (typeof p.impressao !== "string" || !/^[0-9a-f]{64}$/.test(p.impressao)) return { ok: false, erro: "lote sem impressão" };
  const versao = p.versao as number, impressao = p.impressao;
  const pe = isObj(p.espelho) ? p.espelho : null;
  const contagens = pe && isObj(pe.contagens) ? pe.contagens : null;
  const cont = (c: Record<string, unknown>, t: string) => (c[t] === undefined && TABELAS_OPCIONAIS.includes(t) ? 0 : c[t]);
  if (!contagens || !ESPELHO_TABELAS.every((t) => Number.isInteger(cont(contagens, t)) && (cont(contagens, t) as number) >= 0)) return { ok: false, erro: "lote sem contagens" };
  const assinatura = JSON.stringify(ESPELHO_TABELAS.map((t) => cont(contagens, t)));
  const entrada: Record<string, unknown> = {};
  for (let i = 0; i < lotes.length; i++) {
    const l = lotes[i];
    if (!isObj(l) || l.formato !== ESPELHO_LOTE_FORMATO) return { ok: false, erro: "lote de formato desconhecido" };
    if (l.lote !== i + 1 || l.de !== lotes.length) return { ok: false, erro: "lotes fora de ordem ou faltando" };
    if (l.versao !== versao || l.impressao !== impressao) return { ok: false, erro: "a conta mudou durante a cópia" };
    const e = l.espelho;
    if (!isObj(e) || e.formato !== ESPELHO_FORMATO) return { ok: false, erro: "lote sem espelho válido" };
    if (!isObj(e.contagens) || JSON.stringify(ESPELHO_TABELAS.map((t) => cont(e.contagens as Record<string, unknown>, t))) !== assinatura) return { ok: false, erro: "contagens diferentes entre lotes" };
    if (i === 0) {
      for (const k of ["formato", "gerado_em", "versao_app", "user", "profile"]) entrada[k] = e[k];
    } else if (e.profile != null) return { ok: false, erro: "perfil fora do primeiro lote" };
    for (const t of ESPELHO_TABELAS) {
      if (t === "profile") continue;
      const v = e[t] === undefined && TABELAS_OPCIONAIS.includes(t) ? [] : e[t];
      if (!Array.isArray(v)) return { ok: false, erro: "tabela faltando ou inválida no lote" };
      entrada[t] = [...((entrada[t] as unknown[] | undefined) ?? []), ...v];
    }
  }
  for (const t of ESPELHO_TABELAS) {
    const n = t === "profile" ? (entrada.profile != null ? 1 : 0) : (entrada[t] as unknown[]).length;
    if (n !== cont(contagens, t)) return { ok: false, erro: "linhas diferentes das contagens declaradas" };
  }
  return { ok: true, entrada, versao, impressao, contagens: Object.fromEntries(ESPELHO_TABELAS.map((t) => [t, cont(contagens, t) as number])) };
}

const MESES = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
/** Data curta em UTC (o cron roda 06:00 UTC = madrugada no Brasil, o mesmo dia). */
const diaCurto = (ms: number) => { const d = new Date(ms); return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

/** Faixa do staging: "Espelho de <data>" da última cópia boa; passou de 8 dias (ou nunca copiou) → atrasado, com o caminho manual. */
export function avisoEspelho(ultimaOk: number | null, now: number): { texto: string; atrasado: boolean } {
  const manual = "o espelho manual (Conta → Privacidade e dados) continua valendo";
  if (ultimaOk == null || !Number.isFinite(ultimaOk)) return { texto: `Espelho: nenhuma cópia semanal ainda · ${manual}.`, atrasado: true };
  const atrasado = now - ultimaOk > ESPELHO_ATRASO_DIAS * 86_400_000;
  return { texto: atrasado ? `Espelho de ${diaCurto(ultimaOk)} · atrasado: mais de ${ESPELHO_ATRASO_DIAS} dias sem cópia nova; ${manual}.` : `Espelho de ${diaCurto(ultimaOk)}`, atrasado };
}

/** Quantas rodadas seguidas falharam, da mais nova para trás. */
export function falhasSeguidas(rodadas: readonly { status: "ok" | "erro" | string }[]): number {
  let n = 0;
  for (const r of rodadas) { if (r.status !== "erro") break; n++; }
  return n;
}
/** Duas falhas seguidas (ou mais) → push para o dono. */
export const avisarDonoDaFalha = (rodadas: readonly { status: string }[]) => falhasSeguidas(rodadas) >= 2;

/** Códigos fixos gravados na rodada (nunca a mensagem do servidor nem do banco). */
export const ESPELHO_CODIGOS = ["config", "destino", "rede", "http_401", "http_403", "http_404", "http_429", "http_5xx", "http_outro", "formato", "lotes", "banco", "conta_apagada", "nao_autorizado"] as const;
export type CodigoEspelho = (typeof ESPELHO_CODIGOS)[number];
/** #618 Os dois motivos para o staging apagar a cópia vêm com status E código no corpo: um 403 de rede, um token trocado (401) ou
 *  um erro passageiro não apagam nada. */
export const ESPELHO_APAGA: readonly CodigoEspelho[] = ["conta_apagada", "nao_autorizado"];
/** Sem rodada `ok` por este tempo, a cópia sai de qualquer jeito. */
export const ESPELHO_COPIA_VENCE_MS = 14 * 86_400_000;
export function codigoDaResposta(status: number, code?: string): CodigoEspelho {
  if (status === 410 && code === "espelho_conta_apagada") return "conta_apagada";
  if (status === 403 && code === "espelho_nao_autorizado") return "nao_autorizado";
  return codigoDoStatus(status);
}
export function codigoDoStatus(status: number): CodigoEspelho {
  if (status === 401 || status === 403 || status === 404 || status === 429) return `http_${status}`;
  return status >= 500 ? "http_5xx" : "http_outro";
}
