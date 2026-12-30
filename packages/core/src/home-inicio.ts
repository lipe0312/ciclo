// #73 Hoje como home: o cartão de boas-vindas com prazo de validade, o "Complete o perfil" adiável, o caminho de evolução
// (marcos), as médias de 7 dias (proteína, água, sono), o próximo treino e (#431) a saudação, o "foco da semana" (home-foco.ts), as séries da semana e
// as 4 métricas do dia. Tudo puro: o Worker manda datas e
// números já agregados, o app só desenha.

import { mondayOf } from "./checkin.ts";
import { foodAverages } from "./comida.ts";
import type { FoodEntry } from "./comida.ts";
import { healthWeek, lastDays } from "./diario.ts";
import { EQUIPMENT, MUSCLES } from "./catalog.ts";

const DAY = 864e5;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isIso = (v: unknown): v is string => typeof v === "string" && ISO.test(v) && !Number.isNaN(Date.parse(v));
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY);
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Dia (AAAA-MM-DD) de um instante em America/Sao_Paulo (UTC−3, sem horário de verão desde 2019). */
export const dataSP = (ms: number | null | undefined): string | null =>
  finite(ms) ? new Date(ms - 3 * 3600e3).toISOString().slice(0, 10) : null;

// ---------- cartão de boas-vindas ----------
export type Visibilidade = "mostrar" | "oculto";
/** Dias que o cartão "Sua semana está pronta" fica no Hoje depois do checkup (escolha nossa; não há número consagrado). */
export const BOAS_VINDAS_DIAS = 3;
export interface BoasVindasInput { checkupEm: string | null; primeiroTreinoEm: string | null; dispensadoEm: string | null; hoje: string }

/** Some no 1º destes: 1º treino registrado, 3 dias desde o checkup ou "Dispensar". Sem checkup feito, não há cartão. */
export function cartaoBoasVindas(i: BoasVindasInput): Visibilidade {
  if (!isIso(i.checkupEm) || !isIso(i.hoje)) return "oculto";
  if (i.primeiroTreinoEm || i.dispensadoEm) return "oculto";
  return diffDays(i.checkupEm, i.hoje) < BOAS_VINDAS_DIAS ? "mostrar" : "oculto";
}

/** "Lembrar depois" do "Complete o Perfil de treino" esconde por 7 dias; o cartão só existe enquanto falta algo. */
export const PERFIL_ADIA_DIAS = 7;
export function cartaoCompletePerfil(i: { falta: number; adiadoEm: string | null; hoje: string }): Visibilidade {
  if (i.falta <= 0) return "oculto";
  if (isIso(i.adiadoEm) && isIso(i.hoje) && diffDays(i.adiadoEm, i.hoje) < PERFIL_ADIA_DIAS) return "oculto";
  return "mostrar";
}

// ---------- #482 Seus próximos passos ----------
/** Os aparelhos com que a academia dos Primeiros passos nasce (a pessoa ajusta depois em Academias). */
export const EQUIP_ACADEMIA_PADRAO: readonly string[] = EQUIPMENT.map((e) => e.id).filter((e) => !["hack", "kettle", "scott", "roscamaq", "tricmaq", "pantsent"].includes(e));
export type PassoId = "ia" | "casa" | "aparelhos" | "comida" | "perfil";
/** `href` leva à tela; sem `href`, `acao` diz o que o app abre ali mesmo (a folha das 3 opções da comida). */
export interface ProximoPasso { id: PassoId; icone: string; titulo: string; texto: string; cta: string; href: string | null; acao?: "folha-comida" }
export interface ProximosPassosCtx {
  /** a semana já existe (o 1º valor foi entregue); antes disso os Primeiros passos ainda não terminaram */
  primeiroValor: boolean; checkup: "feito" | "pulado" | "nunca";
  gyms: readonly { id: string; name: string; kind?: string; equipment: readonly string[] }[];
  adiadoEm: string | null; hoje: string;
}
const MAX_PASSOS = 3;
const mesmoConjunto = (a: readonly string[], b: readonly string[]) => a.length === b.length && b.every((x) => a.includes(x));
const iaVazia = (ia: unknown) => { const o = ia as { usa?: unknown[]; principal?: unknown } | null | undefined; return !o || typeof o !== "object" || (!(o.usa?.length) && !o.principal); };
/** #653 "Não uso IA" é resposta: só quem não disse nada (ou quer testar) vê o convite. */
const semIa = (ia: unknown) => { const o = ia as { usa?: unknown[]; testarGratis?: unknown } | null | undefined; return Array.isArray(o?.usa) && !o.usa.length && o.testarGratis === false; };
/** #653 Marcou Casa e não disse o que tem lá: nem na academia Casa, nem no perfil. Leva à tela onde a resposta muda o treino. */
function pedirCasa(p: Record<string, any>, gyms: ProximosPassosCtx["gyms"]): string | null {
  const casas = gyms.filter((g) => g.kind === "casa");
  if (!Array.isArray(p.places) || !p.places.includes("casa") || Array.isArray(p.equipamentos) || casas.some((g) => g.equipment.length)) return null;
  return casas[0] ? `#academias/${casas[0].id}/editar` : gyms.length ? "#academias/novo" : "#perfil/onde";
}
/** #653 Salvar a Casa sem marcar nada é responder "nada": o perfil grava `equipamentos: []` e o pedido some. */
export const respondeuCasa = (perfil: { equipamentos?: unknown }, lugar: { kind?: string; equipment: readonly string[] }): boolean =>
  lugar.kind === "casa" && !lugar.equipment.length && !Array.isArray(perfil.equipamentos);
const modoVazio = (d: unknown) => { const m = (d as { mode?: unknown } | null | undefined)?.mode; return m == null || m === ""; };
/** Academia que nasceu do padrão dos Primeiros passos e ninguém tocou: mesmo id, nome e aparelhos de lá. */
const academiaDoPadrao = (g: ProximosPassosCtx["gyms"][number]) => g.id === "acad1" && g.name === "Academia 1" && g.kind !== "casa" && mesmoConjunto(g.equipment, EQUIP_ACADEMIA_PADRAO);

/** O que ainda falta depois do 1º valor: até 3 itens (IA, casa, aparelhos, comida, Perfil de treino); cada um só enquanto falta a
 *  resposta. #653 `acompanhar` ordena: quem quer cuidar da comida vê a comida primeiro; "só o treino" a deixa por último. "Lembrar depois" esconde a lista por `PERFIL_ADIA_DIAS`. Nada que a pessoa já respondeu volta. */
export function proximosPassos(perfil: Record<string, any> | null | undefined, c: ProximosPassosCtx): ProximoPasso[] {
  if (!c.primeiroValor) return [];
  if (isIso(c.adiadoEm) && isIso(c.hoje) && diffDays(c.adiadoEm, c.hoje) < PERFIL_ADIA_DIAS) return [];
  const p = perfil ?? {};
  const out: ProximoPasso[] = [];
  if (iaVazia(p.ia) && !semIa(p.ia)) out.push({ id: "ia", icone: "sparkles", titulo: "Conectar a sua IA", texto: "Para o Chat responder e montar com você.", cta: "Conectar", href: "#perfil/ia" });
  const casa = pedirCasa(p, c.gyms);
  if (casa) out.push({ id: "casa", icone: "house", titulo: "O que você tem em casa?", texto: "Sem marcar, o treino de casa usa o peso do corpo.", cta: "Marcar", href: casa });
  if (c.gyms.some(academiaDoPadrao)) out.push({ id: "aparelhos", icone: "building-2", titulo: "Confira os aparelhos da sua academia", texto: "Começou com os mais comuns. Tire o que não tem.", cta: "Conferir", href: "#academias" });
  if (modoVazio(p.diet)) out.push({ id: "comida", icone: "utensils", titulo: "Como você quer registrar a comida?", texto: "Escolha uma das 3 opções.", cta: "Escolher", href: null, acao: "folha-comida" });
  if (c.checkup === "pulado") out.push({ id: "perfil", icone: "sliders-horizontal", titulo: "Completar o Perfil de treino", texto: "Você pulou o checkup. Responda quando quiser.", cta: "Completar", href: "#perfil" });
  const cuidar: unknown = p.acompanhar;
  const peso = (x: ProximoPasso) => (x.id !== "comida" || !Array.isArray(cuidar) ? 0 : cuidar.includes("comida") ? -1 : cuidar.length ? 0 : 1);
  return out.sort((a, b) => peso(a) - peso(b)).slice(0, MAX_PASSOS);
}

// ---------- caminho de evolução ----------
export interface MarcosRaw {
  contaEm: string | null; perfilEm: string | null; semanaEm: string | null; primeiroTreinoEm: string | null; primeiraMedidaEm: string | null;
  /** dias com comida (os primeiros 7 bastam) */
  diasComida: readonly string[];
  /** dias com treino registrado (para as 4 semanas seguidas) */
  diasTreino: readonly string[];
}
export type MarcoId = "conta" | "perfil" | "semana" | "treino" | "medida" | "comida7" | "semanas4";
export interface Marco { id: MarcoId; feito: boolean; data?: string; href: string; texto: string; cta: string; progresso?: string; proximo: boolean }

const COMIDA_DIAS = 7, SEMANAS_SEGUIDAS = 4;

/** 4 segundas seguidas com treino: a data do 1º treino da 4ª semana (ou null) e a sequência que ainda está viva hoje. */
function sequencia(dias: readonly string[], hoje?: string): { data: string | null; viva: number } {
  const ds = [...new Set(dias.filter(isIso))].sort();
  const porSemana = new Map<string, string>();
  for (const d of ds) { const m = mondayOf(d); if (!porSemana.has(m)) porSemana.set(m, d); }
  const segs = [...porSemana.keys()].sort();
  let run = 0, prev: string | null = null, data: string | null = null;
  for (const s of segs) {
    run = prev && diffDays(prev, s) === 7 ? run + 1 : 1; prev = s;
    if (run === SEMANAS_SEGUIDAS && !data) data = porSemana.get(s)!;
  }
  // viva = a sequência termina nesta semana ou na passada (a desta semana ainda pode chegar)
  const ref = mondayOf(hoje && isIso(hoje) ? hoje : segs[segs.length - 1] ?? "2000-01-03");
  const viva = prev && diffDays(prev, ref) <= 7 ? run : 0;
  return { data, viva };
}

/** Os 7 marcos do caminho, na ordem. O primeiro não feito é o `proximo` (destacado, com CTA para a tela certa). */
export function marcosEvolucao(r: MarcosRaw, hoje?: string): Marco[] {
  const comida = [...new Set(r.diasComida.filter(isIso))].sort();
  const seq = sequencia(r.diasTreino, hoje);
  const m = (id: MarcoId, data: string | null | undefined, texto: string, cta: string, href: string, progresso?: string): Omit<Marco, "proximo"> =>
    ({ id, feito: !!data, ...(data ? { data } : {}), texto, cta, href, ...(data || !progresso ? {} : { progresso }) });
  const out = [
    m("conta", r.contaEm, "Conta criada", "Ver a conta", "#conta"),
    m("perfil", r.perfilEm, "Perfil de treino", "Responder o perfil", "#primeiros-passos"),
    m("semana", r.semanaEm, "1ª semana gerada", "Ver a semana", "#semana"),
    m("treino", r.primeiroTreinoEm, "1º treino", "Fazer o 1º treino", "#treino"),
    m("medida", r.primeiraMedidaEm, "1ª medida", "Medir braço e cintura", "#corpo"),
    m("comida7", comida.length >= COMIDA_DIAS ? comida[COMIDA_DIAS - 1] : null, "7 dias de comida", "Registrar comida", "#comida", `${Math.min(comida.length, COMIDA_DIAS)} de ${COMIDA_DIAS}`),
    m("semanas4", seq.data, "4 semanas seguidas", "Treinar esta semana", "#treino", `${Math.min(seq.viva, SEMANAS_SEGUIDAS)} de ${SEMANAS_SEGUIDAS}`),
  ];
  const prox = out.findIndex((x) => !x.feito);
  return out.map((x, i) => ({ ...x, proximo: i === prox }));
}

// ---------- médias da semana ----------
export type MediaId = "prot" | "agua" | "sono" | "kcal";
export interface MediaCard {
  id: MediaId; nome: string; unidade: string; media: number | null; meta: number | null; anterior: number | null;
  variacao: "sobe" | "desce" | "igual" | null;
  /** 7 dias até hoje (do mais antigo ao mais novo); v = null quando não houve registro */
  dias: { date: string; v: number | null }[];
  vazio: { texto: string; cta: string; href: string };
  /** #607 média da semana de CALENDÁRIO (segunda até hoje); null = sem registro nesta semana. Ausente em cache antigo. */
  naSemana?: number | null;
  /** #607 média das últimas semanas de calendário COM registro (até 4, sem a atual); null sem histórico. Ausente em cache antigo. */
  historico?: number | null;
}
export interface MediasRaw { comida: readonly { date: string; kcal: number; prot: number }[]; agua: readonly { date: string; litros: number }[]; sono: readonly { date: string; horas: number }[] }

const r1 = (n: number) => Math.round(n * 10) / 10;
const variacao = (a: number | null, b: number | null, eps: number): MediaCard["variacao"] =>
  a == null || b == null ? null : Math.abs(a - b) < eps ? "igual" : a > b ? "sobe" : "desce";
const CO_NULO = { alcohol: null, smoke: null, smokeQty: null, caffeineLate: null, cardioMin: null, steps: null, mood: null };

/** Média de 7 dias (só dias registrados entram, como no resto do app) e a dos 7 anteriores. Sem registro: null, nunca 0. */
export function mediasSemana(raw: MediasRaw, hoje: string, metaProt: number | null): MediaCard[] {
  const sem = lastDays(hoje, 7), ant = lastDays(addDays(hoje, -7), 7);
  const okDia = (d: unknown) => isIso(d);

  const food: FoodEntry[] = raw.comida.filter((c) => okDia(c.date) && finite(c.prot)).map((c) => ({ date: c.date, kcal: finite(c.kcal) ? c.kcal : 0, prot: c.prot }));
  const alvo = { kcal: 0, protein: finite(metaProt) ? metaProt : 0 };
  const pA = foodAverages(food, hoje, alvo, 7), pB = foodAverages(food, addDays(hoje, -7), alvo, 7);

  // água (checkout) e sono (check-in): a mesma regra das médias da saúde da semana (healthWeek)
  const agua = raw.agua.filter((a) => okDia(a.date) && finite(a.litros) && a.litros >= 0 && a.litros <= 10).map((a) => ({ ...CO_NULO, date: a.date, waterMl: Math.round(a.litros * 1000) }));
  const sono = raw.sono.filter((s) => okDia(s.date) && finite(s.horas) && s.horas >= 0 && s.horas <= 24).map((s) => ({ date: s.date, sleepH: s.horas }));
  const hA = healthWeek(sem, sono, agua, 0), hB = healthWeek(ant, sono, agua, 0);
  const litros = (ml: number | null) => (ml == null ? null : r1(ml / 1000));
  const porDia = <T extends { date: string }>(xs: readonly T[], f: (x: T) => number) => {
    const m = new Map<string, number>(); for (const x of xs) m.set(x.date, (m.get(x.date) ?? 0) + f(x)); return m;
  };
  const protDia = new Map(pA.days.filter((d) => d.logged).map((d) => [d.date, d.prot])), aguaDia = porDia(agua, (a) => a.waterMl / 1000), sonoDia = porDia(sono, (s) => s.sleepH);
  const serie = (m: Map<string, number>, f = (v: number) => v) => sem.map((date) => ({ date, v: m.has(date) ? f(m.get(date)!) : null }));

  const aguaA = litros(hA.waterAvgMl), aguaB = litros(hB.waterAvgMl);
  // #607 semana de calendário: vazia = sem registro desde a segunda; o histórico é a média das médias das até 4 semanas anteriores que têm registro
  const protCal = porDia(food.filter((c) => c.prot != null && c.prot > 0), (c) => c.prot ?? 0);
  const cal = (m: Map<string, number>) => {
    const seg = mondayOf(hoje), media = (de: string, ate: string) => { const vs = [...m].filter(([d]) => d >= de && d <= ate).map(([, v]) => v); return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null; };
    const semanas = [1, 2, 3, 4].map((k) => media(addDays(seg, -7 * k), addDays(seg, -7 * k + 6))).filter((v): v is number => v != null), atual = media(seg, hoje);
    return { naSemana: atual == null ? null : r1(atual), historico: semanas.length ? r1(semanas.reduce((a, b) => a + b, 0) / semanas.length) : null };
  };
  return [
    { id: "prot", nome: "Proteína", unidade: "g/dia", media: pA.avgProt, meta: finite(metaProt) && metaProt > 0 ? metaProt : null, anterior: pB.avgProt,
      variacao: variacao(pA.avgProt, pB.avgProt, 3), dias: serie(protDia), ...cal(protCal),
      vazio: { texto: "Registre o que você come e a média de proteína aparece aqui.", cta: "Registrar comida", href: "#comida" } },
    { id: "agua", nome: "Água", unidade: "L/dia", media: aguaA, meta: null, anterior: aguaB, variacao: variacao(aguaA, aguaB, 0.1), dias: serie(aguaDia, r1), ...cal(aguaDia),
      vazio: { texto: "Registre a água no checkout da noite.", cta: "Fazer o checkout", href: "#diario/checkout" } },
    { id: "sono", nome: "Sono", unidade: "h/noite", media: hA.sleepAvg, meta: null, anterior: hB.sleepAvg, variacao: variacao(hA.sleepAvg, hB.sleepAvg, 0.2), dias: serie(sonoDia, r1), ...cal(sonoDia),
      vazio: { texto: "Registre o sono no check-in da manhã.", cta: "Fazer o check-in", href: "#diario" } },
  ];
}

// ---------- #404 box de métrica da Hoje ----------
export type EstadoDicaBox = "feito" | "atencao" | "falta" | "info";
export interface BoxMedia {
  /** 0 a 100: média / meta; sem meta, média / melhor dos 7 dias (o box nunca inventa uma meta que a pessoa não definiu) */
  pct: number; escala: "meta" | "melhor-dia";
  /** estado do box: sempre ícone + palavra (a dica); nunca só a cor */
  dica: { estado: EstadoDicaBox; texto: string };
}
const UNID_BOX: Record<MediaId, string> = { prot: "g", agua: "L", sono: "h", kcal: "kcal" };
const numBox = (n: number, casas: number) => String(Math.round(n * 10 ** casas) / 10 ** casas).replace(".", ",");

/** O que o box de métrica da Hoje mostra além do número: o quanto encher e a dica de estado. `null` quando não há média (o box é o vazio). */
export function boxDaMedia(m: MediaCard): BoxMedia | null {
  if (m.media == null || !Number.isFinite(m.media)) return null;
  const un = UNID_BOX[m.id], casas = m.id === "prot" ? 0 : 1;
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  if (m.meta != null && m.meta > 0) {
    const pct = clamp((m.media / m.meta) * 100);
    return { pct, escala: "meta", dica: m.media >= m.meta ? { estado: "feito", texto: "Meta batida" }
      : { estado: "falta", texto: `Faltam ${numBox(m.meta - m.media, casas)} ${un} por dia` } };
  }
  const teto = Math.max(m.media, ...m.dias.map((d) => d.v ?? 0));
  const dif = m.anterior == null ? 0 : Math.abs(m.media - m.anterior);
  const texto = m.variacao === "sobe" ? `Subiu ${numBox(dif, 1)} ${un} na semana` : m.variacao === "desce" ? `Caiu ${numBox(dif, 1)} ${un} na semana`
    : m.variacao === "igual" ? "Igual à semana passada" : "Sem dado da semana passada";
  return { pct: teto > 0 ? clamp((m.media / teto) * 100) : 0, escala: "melhor-dia", dica: { estado: "info", texto } };
}

// ---------- próximo treino ----------
export interface DiaLite { date: string; kind: string; status: string; temPlano: boolean }
/** Há treino hoje (com plano e ainda não feito)? Se não, o próximo dia da semana com treino (ou null). */
export function proximoTreino(dias: readonly DiaLite[], hoje: string): { hojeTreino: boolean; proximo: string | null } {
  const treina = (d: DiaLite) => d.kind !== "folga" && d.temPlano && d.status !== "feito" && d.status !== "faltou";
  const h = dias.find((d) => d.date === hoje);
  if (h && treina(h)) return { hojeTreino: true, proximo: null };
  const prox = dias.filter((d) => d.date > hoje && treina(d)).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  return { hojeTreino: false, proximo: prox?.date ?? null };
}

// ---------- #431 Hoje do preview d01: saudação, "% do dia", séries da semana e as 4 métricas do dia ----------
const NOME_MAX = 20;
/** "Bom dia/Boa tarde/Boa noite, <primeiro nome>" pela hora (0 a 23) de São Paulo. Sem nome, só a saudação. */
export function saudacao(hora: number, nome: string | null | undefined): string {
  const h = finite(hora) ? hora : 9;
  const oi = h >= 5 && h < 12 ? "Bom dia" : h >= 12 && h < 18 ? "Boa tarde" : "Boa noite";
  const primeiro = (nome ?? "").trim().split(/\s+/)[0] ?? "";
  if (!primeiro) return oi;
  return `${oi}, ${primeiro.length > NOME_MAX ? primeiro.slice(0, NOME_MAX) + "…" : primeiro}`;
}

const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
export interface SeriesSemana { feitas: number; meta: number; pct: number; dica: { estado: EstadoDicaBox; texto: string } }
const nomeMusculo = (m: string) => ((MUSCLES as Record<string, { nm: string } | undefined>)[m]?.nm ?? m).toLowerCase();
/** "Séries da semana N/M": cada músculo conta até a meta dele (passar do alvo não cobre outro). A dica diz o que falta e quem já
 *  passou do mínimo. Sem meta nenhuma: null (o cartão não aparece). */
export function seriesDaSemana(feitas: Readonly<Record<string, number>> | null | undefined, metas: Readonly<Record<string, number>> | null | undefined): SeriesSemana | null {
  let soma = 0, meta = 0;
  const passou: { m: string; r: number }[] = [];
  for (const [m, alvo] of Object.entries(metas ?? {})) {
    if (!finite(alvo) || alvo <= 0) continue;
    const f = finite(feitas?.[m]) ? Math.max(0, feitas![m]) : 0;
    meta += alvo; soma += Math.min(alvo, f);
    if (f >= alvo) passou.push({ m, r: f / alvo });
  }
  if (meta <= 0) return null;
  const falta = meta - soma;
  if (falta <= 0) return { feitas: soma, meta, pct: 100, dica: { estado: "feito", texto: "Semana fechada" } };
  passou.sort((a, b) => b.r - a.r || (a.m < b.m ? -1 : 1));
  const nomes = passou.map((p) => nomeMusculo(p.m)).sort();
  const quem = passou.length === 1 ? ` · ${nomeMusculo(passou[0].m)} já passou do mínimo` : passou.length === 2 ? ` · ${nomes[0]} e ${nomes[1]} já passaram do mínimo`
    : passou.length > 2 ? ` · ${passou.length} músculos já passaram do mínimo` : "";
  return { feitas: soma, meta, pct: clamp100((soma / meta) * 100), dica: { estado: "falta", texto: `${falta === 1 ? "Falta 1 série" : `Faltam ${falta} séries`}${quem}` } };
}

export type MetricaId = "sono" | "prot" | "agua" | "kcal";
export interface MetricaDia {
  id: MetricaId; nome: string; /** unidade curta do número (h, g, L, kcal) */ un: string;
  /** o valor de hoje (null = sem registro hoje) e a meta da pessoa (null = não há meta: compara com a média da semana) */
  hoje: number | null; meta: number | null;
  /** 0 a 100: hoje ÷ meta; sem meta, hoje ÷ melhor dia dos 7 */
  pct: number; dica: { estado: EstadoDicaBox; texto: string };
  /** os 7 dias e a média, para a folha */
  semana: MediaCard;
}
export interface MetricasInput {
  hoje: string; medias: readonly MediaCard[] | null | undefined;
  comida: { hoje: { kcal: number; prot: number; logged: boolean }; media: { days: readonly { date: string; kcal: number; logged: boolean; conta?: boolean }[] };
    avgKcal: number | null; metaKcal: number; metaProt: number };
}
const NOME_MET: Record<MetricaId, string> = { sono: "Sono", prot: "Proteína", agua: "Água", kcal: "Kcal" };
const UN_MET: Record<MetricaId, string> = { sono: "h", prot: "g", agua: "L", kcal: "kcal" };
const EPS_MET: Record<MetricaId, number> = { sono: 0.2, prot: 3, agua: 0.1, kcal: 50 };
const numPt = (n: number, casas: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: casas }).format(n);
const VAZIO_MET: Record<MetricaId, MediaCard["vazio"]> = {
  sono: { texto: "Registre o sono no check-in da manhã.", cta: "Fazer o check-in", href: "#diario" },
  prot: { texto: "Registre o que você come e a média de proteína aparece aqui.", cta: "Registrar comida", href: "#comida" },
  agua: { texto: "Registre a água no checkout da noite.", cta: "Fazer o checkout", href: "#diario/checkout" },
  kcal: { texto: "Registre o que você come e as calorias aparecem aqui.", cta: "Registrar comida", href: "#comida" },
};
/** #544 Meta de sono da caixa de Hoje (preview d01: "meta 8h"). Fixa: o perfil ainda não tem meta de sono; a média da semana não usa. */
export const META_SONO_H = 8;
const UNIDADE_MET: Record<MetricaId, string> = { sono: "h/noite", prot: "g/dia", agua: "L/dia", kcal: "kcal/dia" };

/** As 4 caixas da Hoje (preview d01): sono, proteína, água e kcal com o valor de HOJE. Toda caixa abre a folha (com ou sem dado);
 *  a folha mostra os 7 dias (`semana`). Proteína e kcal têm meta; água e sono comparam com a média da semana. */
export function metricasDoDia(i: MetricasInput): MetricaDia[] {
  const semDado = (id: MetricaId): MediaCard => ({ id, nome: NOME_MET[id], unidade: UNIDADE_MET[id], media: null, meta: null, anterior: null, variacao: null,
    dias: lastDays(i.hoje, 7).map((date) => ({ date, v: null })), vazio: VAZIO_MET[id] });
  const da = (id: MediaId) => i.medias?.find((m) => m.id === id) ?? semDado(id);
  const c = i.comida, metaKcal = finite(c.metaKcal) && c.metaKcal > 0 ? c.metaKcal : null;
  const kcal: MediaCard = { ...semDado("kcal"), media: finite(c.avgKcal) ? c.avgKcal : null, meta: metaKcal,
    dias: c.media.days.map((d) => ({ date: d.date, v: (d.conta ?? d.logged) && finite(d.kcal) ? Math.round(d.kcal) : null })) };
  const doDia = (m: MediaCard) => m.dias.find((d) => d.date === i.hoje)?.v ?? null;
  const logged = c.hoje.logged;
  const linhas: [MetricaId, MediaCard, number | null][] = [
    ["sono", da("sono"), doDia(da("sono"))],
    ["prot", da("prot"), logged && finite(c.hoje.prot) ? Math.round(c.hoje.prot) : null],
    ["agua", da("agua"), doDia(da("agua"))],
    ["kcal", kcal, logged && finite(c.hoje.kcal) ? Math.round(c.hoje.kcal) : null],
  ];
  return linhas.map(([id, semana0, hoje]) => {
    const un = UN_MET[id], casas = id === "sono" || id === "agua" ? 1 : 0;
    const semana = id === "sono" ? { ...semana0, meta: META_SONO_H } : semana0, meta = semana.meta; // #544 o sono tem meta de 8 h só aqui
    const base = { id, nome: NOME_MET[id], un, hoje, meta, semana };
    if (hoje == null) return { ...base, pct: 0, dica: { estado: "info" as const, texto: "Sem registro hoje" } };
    if (id === "sono") { // preview: 7h12 de 8h é "ok" (a partir de 90% da meta); abaixo, quanto falta
      const pct = clamp100((hoje / META_SONO_H) * 100);
      return { ...base, pct, dica: hoje >= META_SONO_H ? { estado: "feito" as const, texto: "Meta batida" }
        : hoje >= META_SONO_H * 0.9 ? { estado: "feito" as const, texto: "Ok" } : { estado: "falta" as const, texto: `Faltam ${numPt(META_SONO_H - hoje, 1)} h` } };
    }
    if (meta != null && meta > 0) {
      const pct = clamp100((hoje / meta) * 100);
      if (id === "kcal") {
        const dica = hoje > meta * 1.1 ? { estado: "atencao" as const, texto: `${numPt(hoje - meta, 0)} kcal acima da meta` }
          : hoje >= meta * 0.9 ? { estado: "feito" as const, texto: "Na meta" } : { estado: "falta" as const, texto: `Faltam ${numPt(meta - hoje, 0)} kcal` };
        return { ...base, pct, dica };
      }
      return { ...base, pct, dica: hoje >= meta ? { estado: "feito" as const, texto: "Meta batida" } : { estado: "falta" as const, texto: `Faltam ${numPt(meta - hoje, casas)} ${un}` } };
    }
    const teto = Math.max(hoje, semana.media ?? 0, ...semana.dias.map((d) => d.v ?? 0));
    const pct = teto > 0 ? clamp100((hoje / teto) * 100) : 0, med = semana.media;
    const dica = med == null ? { estado: "info" as const, texto: "Primeiro registro da semana" }
      : Math.abs(hoje - med) < EPS_MET[id] ? { estado: "feito" as const, texto: "Na média da semana" }
      : hoje > med ? { estado: "feito" as const, texto: "Acima da média da semana" } : { estado: "falta" as const, texto: `Média da semana: ${numPt(med, casas)} ${un}` };
    return { ...base, pct, dica };
  });
}
