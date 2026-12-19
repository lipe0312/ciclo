// #379 Painel "Uso e conformidade" do dono. Regra pura: o Worker só lê as linhas e chama daqui.
// Uso: só o agregado do nível A já fechado (uso_agregado: cada linha do dia já tem 5 pessoas ou mais), somado em SEMANAS INTEIRAS
// (segunda a domingo, já fechadas): nunca o número de um dia, para não dar para subtrair um dia do outro nem um período do outro.
// Fica de fora: botões (`acao`, o dono decidiu deixar fora do painel), o funil dos Primeiros passos (#483), telas de saúde e o
// detalhado (nível B), que nem é lido. Contagem ausente = "< 5" (nunca gravada por ter menos de 5 pessoas, ou zero).
// Conformidade: aceitos na versão vigente e pendentes por documento em vigor, quem optou pela medição detalhada; par com um lado
// de 1 a 4 vira "< 5" e o outro desce para "≥ múltiplo de 5". Nada de id, e-mail, nome ou resposta de pessoa.
import { CHAVES_SAUDE_USO, EVENTO_ATIVOS, ORIGENS_SEMANA, USO_MIN_GRUPO } from "./uso.ts";
import { ITENS_CONSENT } from "./consentimento.ts";
import type { Catalogo, ItemConsent } from "./consentimento.ts";

export const MENOS_DE_5 = "< 5" as const;
export type Contagem = number | typeof MENOS_DE_5 | `≥ ${number}`;
export type PeriodoUso = 7 | 30;

/** `?dias=` do painel: só 7 ou 30 (ausente = 7); qualquer outra coisa = null (400). */
export function periodoUso(v: unknown): PeriodoUso | null {
  if (v == null || v === "") return 7;
  return v === "7" || v === 7 ? 7 : v === "30" || v === 30 ? 30 : null;
}

const MS_DIA = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export interface Semana { de: string; ate: string }
/** Semanas inteiras já fechadas antes de `hoje` (dia de São Paulo): 7 dias = 1 semana, 30 dias = 4. A mais recente primeiro. */
export function semanasFechadas(hoje: string, dias: PeriodoUso): Semana[] {
  const h = Date.parse(`${hoje}T00:00:00Z`), dow = (new Date(h).getUTCDay() + 6) % 7; // segunda = 0
  const domingo = h - (dow + 1) * MS_DIA;
  return Array.from({ length: dias === 7 ? 1 : 4 }, (_, k) => ({ de: iso(domingo - (7 * k + 6) * MS_DIA), ate: iso(domingo - 7 * k * MS_DIA) }));
}

export interface LinhaUso { dia: string; evento: string; chave: string; pessoas: number; eventos: number }
export interface PainelUso {
  periodo: { dias: PeriodoUso; de: string; ate: string; semanas: number };
  /** Telas mais vistas: soma, no período, das pessoas de cada dia (pessoas-dia) e das vezes. "outros" = telas pequenas juntas. */
  telas: { chave: string; pessoasDia: number; vezes: number }[];
  ia: { sim: Contagem; nao: Contagem; pct: number | null };
  semanasGeradas: { origem: string; pessoasDia: Contagem }[];
  ativos: { de: string; ate: string; mediaDia: Contagem; dias: number }[];
  vazio: boolean;
}

const cont = (n: number): Contagem => (n >= USO_MIN_GRUPO ? n : MENOS_DE_5);

export function painelUso(linhas: readonly LinhaUso[], hoje: string, dias: PeriodoUso): PainelUso {
  const semanas = semanasFechadas(hoje, dias), de = semanas.at(-1)!.de, ate = semanas[0]!.ate;
  // piso de novo na leitura (a escrita já corta): linha com menos de 5 pessoas, fora do período ou de saúde não entra
  const ok = linhas.filter((l) => l.dia >= de && l.dia <= ate && l.pessoas >= USO_MIN_GRUPO && !CHAVES_SAUDE_USO.includes(l.chave));
  const soma = (evento: string, chave: string) => ok.filter((l) => l.evento === evento && l.chave === chave).reduce((s, l) => s + l.pessoas, 0);

  const telas = new Map<string, { chave: string; pessoasDia: number; vezes: number }>();
  for (const l of ok) if (l.evento === "tela_vista") {
    const t = telas.get(l.chave) ?? { chave: l.chave, pessoasDia: 0, vezes: 0 };
    t.pessoasDia += l.pessoas; t.vezes += l.eventos; telas.set(l.chave, t);
  }
  const ordem = [...telas.values()].sort((a, b) => Number(a.chave === "outros") - Number(b.chave === "outros") || b.pessoasDia - a.pessoasDia || a.chave.localeCompare(b.chave));

  const sim = soma("ia_conectada", "sim"), nao = soma("ia_conectada", "nao");
  const origens = [...ORIGENS_SEMANA, ...(ok.some((l) => l.evento === "semana_gerada" && l.chave === "outros") ? ["outros"] : [])];
  const semanasGeradas = origens.map((origem) => ({ origem, pessoasDia: cont(soma("semana_gerada", origem)) }))
    .sort((a, b) => (typeof b.pessoasDia === "number" ? b.pessoasDia : 0) - (typeof a.pessoasDia === "number" ? a.pessoasDia : 0));

  const ativos = semanas.map((s) => {
    const d = ok.filter((l) => l.evento === EVENTO_ATIVOS && l.dia >= s.de && l.dia <= s.ate);
    const total = d.reduce((x, l) => x + l.pessoas, 0);
    return { ...s, mediaDia: d.length ? cont(Math.round(total / d.length)) : MENOS_DE_5, dias: d.length };
  });
  const vazio = !ok.some((l) => l.evento === "tela_vista" || l.evento === "ia_conectada" || l.evento === "semana_gerada" || l.evento === EVENTO_ATIVOS);
  return {
    periodo: { dias, de, ate, semanas: semanas.length }, telas: ordem,
    ia: { sim: cont(sim), nao: cont(nao), pct: sim >= USO_MIN_GRUPO && nao >= USO_MIN_GRUPO ? Math.round((100 * sim) / (sim + nao)) : null },
    semanasGeradas, ativos, vazio,
  };
}

/** Par de contagens que somam um total que o dono conhece (contas da turma): lado de 1 a 4 = "< 5"; aí o outro lado desce para
 *  "≥ múltiplo de 5", para a subtração não revelar o pequeno. 0 fica 0 (ninguém: não expõe pessoa). */
export function parSeguro(a: number, b: number): [Contagem, Contagem] {
  const pequeno = (n: number) => n > 0 && n < USO_MIN_GRUPO;
  if (!pequeno(a) && !pequeno(b)) return [a, b];
  const um = (n: number): Contagem => (n === 0 ? 0 : pequeno(n) ? MENOS_DE_5 : `≥ ${Math.floor(n / USO_MIN_GRUPO) * USO_MIN_GRUPO}`);
  return [um(a), um(b)];
}

export interface AceitesPorVersao { doc: string; versao: string; n: number }
export interface Conformidade {
  documentos: { item: ItemConsent; rotulo: string; versao: string; obrigatorio: boolean; aceitos: Contagem; pendentes: Contagem }[];
  medicao: { vigente: boolean; versao: string; optaram: Contagem; naoOptaram: Contagem };
  /** Pedidos do titular (acesso, correção, eliminação): espaço reservado até a #218 virar código. */
  pedidosTitular: { disponivel: false; issue: 218 };
}
/** `aceitos` = contas de treino cujo ÚLTIMO evento do item é "aceito", por versão; `contas` = contas de treino ativas. */
export function conformidade(aceitos: readonly AceitesPorVersao[], contas: number, cat: Catalogo): Conformidade {
  const naVigente = (i: ItemConsent) => Math.min(contas, aceitos.find((a) => a.doc === i && a.versao === cat[i].versao)?.n ?? 0);
  const documentos = ITENS_CONSENT.filter((i) => cat[i].vigente && i !== "medicao_detalhada").map((i) => {
    const n = naVigente(i), [a, p] = parSeguro(n, Math.max(0, contas - n));
    return { item: i, rotulo: cat[i].rotulo, versao: cat[i].versao, obrigatorio: cat[i].obrigatorio, aceitos: a, pendentes: p };
  });
  const m = naVigente("medicao_detalhada"), [optaram, naoOptaram] = parSeguro(m, Math.max(0, contas - m));
  return { documentos, medicao: { vigente: cat.medicao_detalhada.vigente, versao: cat.medicao_detalhada.versao, optaram, naoOptaram }, pedidosTitular: { disponivel: false, issue: 218 } };
}

/** Célula de CSV: o que começa com = + - @ (ou tab/CR) ganha um apóstrofo (planilha não executa fórmula); aspas quando precisa. */
export function celulaCsv(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const linhaCsv = (c: (string | number)[]) => c.map(celulaCsv).join(",");

/** CSV do painel (só números da turma; nenhuma coluna de pessoa). Uma linha por número, para abrir direto na planilha. */
export function csvDoPainel(p: PainelUso, c: Conformidade): string {
  const { de, ate } = p.periodo;
  const r: (string | number)[][] = [["secao", "item", "de", "ate", "valor", "detalhe"]];
  for (const t of p.telas) r.push(["tela", t.chave, de, ate, t.pessoasDia, `${t.vezes} vezes`]);
  r.push(["ia_conectada", "sim", de, ate, p.ia.sim, p.ia.pct == null ? "" : `${p.ia.pct}%`], ["ia_conectada", "nao", de, ate, p.ia.nao, ""]);
  for (const s of p.semanasGeradas) r.push(["semana_gerada", s.origem, de, ate, s.pessoasDia, ""]);
  for (const a of p.ativos) r.push(["ativos", "media_por_dia", a.de, a.ate, a.mediaDia, `${a.dias} dias com 5 ou mais`]);
  for (const d of c.documentos) r.push(["conformidade", d.item, "", "", d.aceitos, `${d.obrigatorio ? "pendentes" : "sem aceite"} ${d.pendentes} · versão ${d.versao}`]);
  r.push(["medicao_detalhada", c.medicao.vigente ? "em_vigor" : "desligada", "", "", c.medicao.optaram, `não optaram ${c.medicao.naoOptaram}`]);
  return r.map(linhaCsv).join("\r\n") + "\r\n";
}
