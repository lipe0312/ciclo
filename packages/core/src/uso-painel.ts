// #379 Painel "Uso e conformidade" do dono. Regra pura: o Worker só lê as linhas e chama daqui.
// Uso: só o agregado do nível A já fechado (uso_agregado: cada linha do dia já tem 5 pessoas ou mais), somado em SEMANAS INTEIRAS
// (segunda a domingo, já fechadas): nunca o número de um dia, para não dar para subtrair um dia do outro nem um período do outro.
// Entram telas e botões (`acao`): os dois são nível A (docs/legal/medicao.md §2). Fica de fora o funil dos Primeiros passos
// (#483), telas de saúde e o detalhado (nível B), que nem é lido. Contagem ausente = "< 5" (nunca gravada, ou zero).
// Conformidade: FOTO do fim da última semana fechada (o mesmo corte do uso; ler ao vivo deixaria cruzar duas leituras com as datas
// de Pessoas). Aceitos na versão vigente e pendentes por documento em vigor; par seguro (parSeguro) nos obrigatórios; nos itens
// opcionais/revogáveis (saúde, transferências, relógio, medição detalhada), só múltiplo de 5 (0 a 4 juntos) e o outro lado some.
// Nada de id, e-mail, nome ou resposta de pessoa.
import { CHAVES_SAUDE_USO, EVENTO_ATIVOS, ORIGENS_SEMANA, USO_MIN_GRUPO } from "./uso.ts";
import { ITENS_CONSENT } from "./consentimento.ts";
import type { Catalogo, ItemConsent } from "./consentimento.ts";

export const MENOS_DE_5 = "< 5" as const;
/** Valor omitido: mostrá-lo revelaria o lado pequeno de um par pela subtração com o total. */
export const OCULTO = "—" as const;
export type Contagem = number | typeof MENOS_DE_5 | typeof OCULTO | `≥ ${number}`;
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
  /** Ações mais usadas (botões da lista fechada ACOES_USO), na mesma regra das telas. */
  acoes: { chave: string; pessoasDia: number; vezes: number }[];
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

  const ranking = (evento: string) => {
    const m = new Map<string, { chave: string; pessoasDia: number; vezes: number }>();
    for (const l of ok) if (l.evento === evento) {
      const t = m.get(l.chave) ?? { chave: l.chave, pessoasDia: 0, vezes: 0 };
      t.pessoasDia += l.pessoas; t.vezes += l.eventos; m.set(l.chave, t);
    }
    return [...m.values()].sort((a, b) => Number(a.chave === "outros") - Number(b.chave === "outros") || b.pessoasDia - a.pessoasDia || a.chave.localeCompare(b.chave));
  };

  // #585 "Com IA" e "Sem IA" somam só os dias em que os DOIS lados foram gravados (5 pessoas ou mais cada). Num dia com um lado só, o
  // outro tem menos de 5 e sairia por subtração das pessoas ativas do dia: o dia inteiro fica fora das duas somas.
  const lados = (dia: string) => ["sim", "nao"].every((c) => ok.some((l) => l.dia === dia && l.evento === "ia_conectada" && l.chave === c));
  const somaPar = (chave: string) => ok.filter((l) => l.evento === "ia_conectada" && l.chave === chave && lados(l.dia)).reduce((s, l) => s + l.pessoas, 0);
  const sim = somaPar("sim"), nao = somaPar("nao");
  // sem dia completo: com algo gravado, os dois ficam escondidos ("—"); sem nada, "< 5"
  const semPar = ok.some((l) => l.evento === "ia_conectada") ? OCULTO : MENOS_DE_5;
  const origens = [...ORIGENS_SEMANA, ...(ok.some((l) => l.evento === "semana_gerada" && l.chave === "outros") ? ["outros"] : [])];
  const semanasGeradas = origens.map((origem) => ({ origem, pessoasDia: cont(soma("semana_gerada", origem)) }))
    .sort((a, b) => (typeof b.pessoasDia === "number" ? b.pessoasDia : 0) - (typeof a.pessoasDia === "number" ? a.pessoasDia : 0));

  const ativos = semanas.map((s) => {
    const d = ok.filter((l) => l.evento === EVENTO_ATIVOS && l.dia >= s.de && l.dia <= s.ate);
    const total = d.reduce((x, l) => x + l.pessoas, 0);
    return { ...s, mediaDia: d.length ? cont(Math.round(total / d.length)) : MENOS_DE_5, dias: d.length };
  });
  const vazio = !ok.some((l) => l.evento === "tela_vista" || l.evento === "acao" || l.evento === "ia_conectada" || l.evento === "semana_gerada" || l.evento === EVENTO_ATIVOS);
  return {
    periodo: { dias, de, ate, semanas: semanas.length }, telas: ranking("tela_vista"), acoes: ranking("acao"),
    ia: { sim: sim || semPar, nao: nao || semPar, pct: sim && nao ? Math.round((100 * sim) / (sim + nao)) : null },
    semanasGeradas, ativos, vazio,
  };
}

const piso5 = (n: number) => Math.floor(n / USO_MIN_GRUPO) * USO_MIN_GRUPO;
/** Par de contagens que somam um total que o dono conhece (contas da turma). Total < 5: o par inteiro é "< 5" (até o 0, senão
 *  "todos aceitaram" sai exato). Um lado de 1 a 4 = "< 5" e o outro = "≥ múltiplo de 5 abaixo de (total − 4)": o piso nunca
 *  passa de total − 4, então a subtração deixa o pequeno entre 1 e 4. Piso 0 (total de 5 a 8) = o grande some ("—"). */
export function parSeguro(a: number, b: number): [Contagem, Contagem] {
  const total = a + b, pequeno = (n: number) => n > 0 && n < USO_MIN_GRUPO;
  if (total < USO_MIN_GRUPO) return [MENOS_DE_5, MENOS_DE_5];
  if (!pequeno(a) && !pequeno(b)) return [a, b];
  const p = piso5(total - (USO_MIN_GRUPO - 1));
  const um = (n: number): Contagem => (pequeno(n) ? MENOS_DE_5 : p > 0 ? `≥ ${p}` : OCULTO);
  return [um(a), um(b)];
}
/** Item opcional ou revogável (saúde, transferências, relógio, medição detalhada): aceitar ou retirar revela escolha íntima; só o
 *  múltiplo de 5 (0 a 4 juntos) e nunca o lado complementar. */
export const itemSensivelConformidade = (i: ItemConsent) =>
  i === "medicao_detalhada" || i === "saude_dados" || i.startsWith("relogio") || i.startsWith("transferencia_");
const multiplo5 = (n: number): Contagem => (n < USO_MIN_GRUPO ? MENOS_DE_5 : `≥ ${piso5(n)}`);
const contarItem = (i: ItemConsent, n: number, contas: number): [Contagem, Contagem] =>
  itemSensivelConformidade(i) ? [multiplo5(n), OCULTO] : parSeguro(n, Math.max(0, contas - n));

export interface AceitesPorVersao { doc: string; versao: string; n: number }
export interface Conformidade {
  /** Dia (São Paulo) do fim da semana fechada da foto. */
  foto: string;
  documentos: { item: ItemConsent; rotulo: string; versao: string; obrigatorio: boolean; aceitos: Contagem; pendentes: Contagem }[];
  medicao: { vigente: boolean; versao: string; optaram: Contagem; naoOptaram: Contagem };
  /** Pedidos do titular (acesso, correção, eliminação): espaço reservado até a #218 virar código. */
  pedidosTitular: { disponivel: false; issue: 218 };
}
/** `aceitos` = contas de treino cujo ÚLTIMO evento do item até a foto é "aceito", por versão; `contas` = contas de treino que já
 *  existiam na foto; `foto` = último dia da semana fechada. */
export function conformidade(aceitos: readonly AceitesPorVersao[], contas: number, cat: Catalogo, foto: string): Conformidade {
  const naVigente = (i: ItemConsent) => Math.min(contas, aceitos.find((a) => a.doc === i && a.versao === cat[i].versao)?.n ?? 0);
  const documentos = ITENS_CONSENT.filter((i) => cat[i].vigente && i !== "medicao_detalhada").map((i) => {
    const [a, p] = contarItem(i, naVigente(i), contas);
    return { item: i, rotulo: cat[i].rotulo, versao: cat[i].versao, obrigatorio: cat[i].obrigatorio, aceitos: a, pendentes: p };
  });
  const [optaram, naoOptaram] = contarItem("medicao_detalhada", naVigente("medicao_detalhada"), contas);
  return { foto, documentos, medicao: { vigente: cat.medicao_detalhada.vigente, versao: cat.medicao_detalhada.versao, optaram, naoOptaram }, pedidosTitular: { disponivel: false, issue: 218 } };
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
  for (const t of p.acoes) r.push(["acao", t.chave, de, ate, t.pessoasDia, `${t.vezes} vezes`]);
  r.push(["ia_conectada", "sim", de, ate, p.ia.sim, p.ia.pct == null ? "" : `${p.ia.pct}%`], ["ia_conectada", "nao", de, ate, p.ia.nao, ""]);
  for (const s of p.semanasGeradas) r.push(["semana_gerada", s.origem, de, ate, s.pessoasDia, ""]);
  for (const a of p.ativos) r.push(["ativos", "media_por_dia", a.de, a.ate, a.mediaDia, `${a.dias} dias com 5 ou mais`]);
  for (const d of c.documentos) r.push(["conformidade", d.item, "", c.foto, d.aceitos, `${d.obrigatorio ? "pendentes" : "sem aceite"} ${d.pendentes} · versão ${d.versao}`]);
  r.push(["medicao_detalhada", c.medicao.vigente ? "em_vigor" : "desligada", "", c.foto, c.medicao.optaram, `não optaram ${c.medicao.naoOptaram}`]);
  return r.map(linhaCsv).join("\r\n") + "\r\n";
}
