// #480 Primeiros passos adaptativos (só a regra, nenhuma tela): o caminho sai das respostas, a tela só segue a lista.
// #653 triagem geral primeiro (objetivo, o que atrapalha, experiência, onde, semana, IA, o que mais cuidar), depois os músculos
// (condicional) e o corpo (dores, dados básicos). 4 telas saíram do caminho (casa, comovoce, comida, iaacesso: continuam em PASSOS_PP e no patchDoPasso, porque Perfil e MCP usam). Pesquisa: docs/pesquisa/478.
// A copy aqui é a dos Primeiros passos e passa pelo teste de palavras proibidas (nada de promessa nem papel de profissional).

import { GOAL_INFO } from "./objetivos.ts";
import { ACOMPANHAR, BARREIRAS, PASSOS_PP, faltaParaGerar, goalPreset } from "./perfil.ts";
import type { Acompanhar, Barreira, PassoPP, PerfilApp } from "./perfil.ts";
import { REGION_BY_ID, SUB_MUSCLES } from "./catalog.ts";
import { groupsOfSubs, priorityGroups } from "./prioridades.ts";
import type { MuscleId, SubMuscleId } from "./catalog.ts";
import { ETAPAS_PROFUNDAS } from "./treino-profundo.ts";
import type { EtapaProfunda, IdEtapaProfunda } from "./treino-profundo.ts";
import type { GoalId } from "./contexto-metodo.ts";

type Perfil = Partial<PerfilApp> | Record<string, any>;
/** Os ids que o caminho usa: os do perfil mais a abertura de acolhimento (que não grava nada). */
export type IdPassoPP = PassoPP | "abertura";
/** `contaNova`: abre com o acolhimento. `semDor`: tocou em "Nenhuma dor"; não muda o caminho (a pergunta de dor sempre aparece e o total é fixo). */
/** `viuMusculos`: o passo já foi aberto; desmarcar o último músculo não o tira de baixo da pessoa nem encolhe o total. */
export interface CtxPP { contaNova: boolean; semDor?: boolean; viuMusculos?: boolean }
/** `passo`: a tela que a linha reabre. */
export interface EcoPP { passo: IdPassoPP; disse: string; faz: string }

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
/** Telas que saíram do caminho mas seguem existindo (Perfil, IA): o link delas continua abrindo a própria tela. */
const FORA_DO_CAMINHO = ["casa", "comovoce", "comida", "iaacesso"] as const;

/**
 * Os passos ativos, em ordem, para as respostas de agora. Só `objetivo` (e os músculos já marcados) muda o tamanho.
 */
export function caminhoPP(perfil: Perfil, ctx: CtxPP): IdPassoPP[] {
  const p = (perfil ?? {}) as Record<string, any>;
  const marcouMusculo = ids(p.subPriorities).length > 0 || ids(p.priorities).length > 0;
  const comMusculos = goalPreset(String(p.goal?.id ?? "")).length > 0 || marcouMusculo || !!ctx?.viuMusculos;
  return [
    ...(ctx?.contaNova ? ["abertura" as const] : []),
    "objetivo", "barreira", "experiencia", "onde", "rotina", "acompanhar", "ia",
    ...(comMusculos ? ["musculos" as const] : []),
    "dores", "corpo", "resumo",
  ];
}

/** O que impede o Continuar do passo (null = pode seguir). Mesma regra do "gerar", só que dita na hora. */
export function travaPasso(id: string, perfil: Perfil): string | null {
  if (id !== "objetivo" && id !== "experiencia" && id !== "rotina" && id !== "onde") return null;
  const falta = faltaParaGerar(perfil).filter((f) => f.passo === id);
  if (!falta.length) return null;
  if (id === "objetivo") return "Escolha um objetivo para continuar.";
  if (id === "experiencia") return "Diga há quanto tempo você treina para continuar.";
  if (id === "onde") return "Escolha academia, casa ou os dois para continuar.";
  const dias = falta.some((f) => f.rotulo === "Dias em que você treina"), duracao = falta.some((f) => f.rotulo === "Duração do treino");
  return dias && duracao ? "Marque os dias e a duração do treino para continuar." : dias ? "Marque ao menos um dia para continuar." : "Escolha a duração do treino para continuar.";
}

/** O 1º passo do caminho com trava aberta; com tudo respondido, o resumo (que gera a semana). */
export function primeiroQueFaltaPP(perfil: Perfil, ctx: CtxPP): IdPassoPP {
  return caminhoPP(perfil, ctx).find((id) => travaPasso(id, perfil)) ?? "resumo";
}

/** Passo desconhecido ou fora do caminho (casa, músculos que saíram…) leva ao primeiro que falta. */
function posicao(perfil: Perfil, ctx: CtxPP, atual: unknown): { c: IdPassoPP[]; i: number } {
  const c = caminhoPP(perfil, ctx), i = c.indexOf(atual as IdPassoPP);
  return i >= 0 ? { c, i } : { c, i: c.indexOf(primeiroQueFaltaPP(perfil, ctx)) };
}
const dentro = (perfil: Perfil, ctx: CtxPP, atual: unknown) => caminhoPP(perfil, ctx).includes(atual as IdPassoPP);
/** O passo depois do atual (null no último). Recalcula a cada resposta. */
export function passoSeguinte(perfil: Perfil, ctx: CtxPP, atual: string): IdPassoPP | null {
  // saindo de uma tela fora do caminho (casa, comida…): o que falta; sem nada faltando, dores (nunca direto ao resumo)
  if (!dentro(perfil, ctx, atual)) { const f = primeiroQueFaltaPP(perfil, ctx); return f === "resumo" ? "dores" : f; }
  const { c, i } = posicao(perfil, ctx, atual);
  return c[i + 1] ?? null;
}
/** O passo antes do atual (null no primeiro). Nunca devolve um passo que saiu do caminho. */
export function passoAnterior(perfil: Perfil, ctx: CtxPP, atual: string): IdPassoPP | null {
  if (!dentro(perfil, ctx, atual)) return primeiroQueFaltaPP(perfil, ctx);
  const { c, i } = posicao(perfil, ctx, atual);
  return c[i - 1] ?? null;
}
/** "Pergunta N de M" no caminho de agora (a abertura conta). M só muda até a tela `onde`. */
export function progressoPP(perfil: Perfil, ctx: CtxPP, atual: string): { n: number; total: number } {
  const { c, i } = posicao(perfil, ctx, atual);
  return { n: i + 1, total: c.length };
}

/** #656 Sentido da troca de pergunta. */
export type DirecaoPP = "ida" | "volta" | "nenhuma";
/** Pela posição no caminho. Passo fora do caminho (link próprio: casa, iaacesso…) é um desvio: entrar nele é ida, sair é volta. */
export function direcaoPP(perfil: Perfil, ctx: CtxPP, de: string | null | undefined, para: string): DirecaoPP {
  if (!de || de === para) return "nenhuma";
  const c = caminhoPP(perfil, ctx), a = c.indexOf(de as IdPassoPP), b = c.indexOf(para as IdPassoPP);
  if (b < 0) return "ida";
  if (a < 0) return "volta";
  return b > a ? "ida" : "volta";
}

/** #655 As cenas curtas entre uma pergunta e outra (lib/cenas desenha; os ids são os de lá). */
export type CenaPP = "em-casa" | "sua-semana" | "sua-ia" | "seu-foco";
/**
 * As cenas entre `de` (onde a pessoa tocou em Continuar) e `para`. Cada uma só entra com a resposta real de que precisa
 * (a de IA é um exemplo e não depende de nenhuma). Quem avisa "uma vez cada" e "só na ida" é a tela.
 */
export function cenasPP(perfil: Perfil, de: string, para: string): CenaPP[] {
  const p = (perfil ?? {}) as Record<string, any>, out: CenaPP[] = [];
  if (de === "onde" && ids(p.places).length) out.push("em-casa");
  if (de === "rotina" && ids(p.daysUsual).length && typeof p.minutes === "number") out.push("sua-semana");
  if (para === "ia") out.push("sua-ia");
  if (de === "musculos" && ids(p.subPriorities).length) out.push("seu-foco");
  return out;
}

/**
 * O passo da rota `#primeiros-passos/<parte>`: aceita o id (`objetivo`) e o número antigo (índice de `PASSOS_PP`, que só cresce
 * no fim para os links velhos seguirem valendo). Lixo, id fora do caminho ou número fora da lista leva ao 1º que falta.
 * As telas que saíram do caminho (comida, IA…) continuam abrindo no próprio link.
 */
export function passoDaRota(parte: string | number | null | undefined, perfil: Perfil, ctx: CtxPP): IdPassoPP {
  const s = typeof parte === "number" ? String(parte) : parte;
  const id = typeof s === "string" && /^\d{1,3}$/.test(s) ? PASSOS_PP[Number(s)] : s === "abertura" ? s : (PASSOS_PP as readonly string[]).includes(s as string) ? s : undefined;
  if (id && (dentro(perfil, ctx, id) || (FORA_DO_CAMINHO as readonly string[]).includes(id))) return id as IdPassoPP;
  return primeiroQueFaltaPP(perfil, ctx);
}

/**
 * Reabrir sem link (o passo salvo no aparelho): se ficou para trás um obrigatório sem resposta (rascunho de outra ordem),
 * volta a ele. Link direto e Voltar usam `passoDaRota` e abrem o pedido.
 */
export function passoDeRetomada(salvo: string, perfil: Perfil, ctx: CtxPP): IdPassoPP {
  const c = caminhoPP(perfil, ctx);
  // `casa` saiu do caminho: quem parou nela segue do que vinha depois (o link direto continua abrindo a tela)
  const id = salvo === "casa" ? "dores" : passoDaRota(salvo, perfil, ctx);
  return c.slice(0, Math.max(0, c.indexOf(id))).find((x) => travaPasso(x, perfil)) ?? id;
}

// ---------- eco: o que a pessoa disse → o que o treino faz ----------
/** Dor forte ou que dura: sempre encaminha a um profissional, sem promessa. */
export const AVISO_DOR_FORTE_PP = "Dor forte, ou que dura mais de 1 a 2 semanas, pede um profissional de saúde. O app só organiza o treino com base no que você marcou.";

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** #655 (#664) Treina só em casa e não contou o que tem: o treino sai só com o peso do corpo. */
export function soPesoDoCorpo(perfil: Perfil): boolean {
  const p = (perfil ?? {}) as Record<string, any>, lugares = ids(p.places);
  return lugares.includes("casa") && !lugares.includes("academia") && !ids(p.equipamentos).length;
}
export const AVISO_PESO_DO_CORPO_PP = "Por enquanto o treino usa só o peso do corpo: as costas treinam pouco e o bíceps fica de fora. Contar o que tem em casa completa o treino.";
export const LINK_PESO_DO_CORPO_PP = "Contar o que tenho (opcional)";
/** Resume o "o que muda no seu treino" do objetivo: a 1ª parte da frase, sem ponto final. */
const resumo = (muda: string) => minuscula(muda.split(";")[0].replace(/\.$/, "").trim());
const juntar = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);
const barreiraDe = (p: Record<string, any>): Barreira | undefined => (typeof p.barreira === "string" && Object.hasOwn(BARREIRAS, p.barreira) ? (p.barreira as Barreira) : undefined);
/** undefined = não respondeu; [] = só o treino. */
const cuidarDe = (p: Record<string, any>): Acompanhar[] | undefined => (Array.isArray(p.acompanhar) ? ids(p.acompanhar).filter((x): x is Acompanhar => Object.hasOwn(ACOMPANHAR, x)) : undefined);

const FAZ_BARREIRA: Record<Barreira, string> = {
  tempo: "a semana se reorganiza quando um dia falha",
  constancia: "semana flexível: uma falta não apaga o que você fez",
  nao_sei: "treino montado, com séries e repetições",
  enjoo: "dá para trocar um exercício por outro do mesmo músculo",
  nada: "a semana segue o que você marcou",
};
const ONDE_REGISTRA: Record<Acompanhar, string> = { comida: "na Comida", sono: "no Diário", agua: "no Diário", medidas: "em Corpo" };
const MAX_ECO = 4;

/**
 * Até 4 linhas "você disse → o app faz" para a tela de resultado. Só texto fixo do core; nunca número de meta nem promessa.
 * Ordem: objetivo, barreira, o que cuidar, rotina (ou o peso do corpo de quem só treina em casa), dor. Sobrando linha, saem
 * a rotina e depois o objetivo; a dor e o peso do corpo ficam.
 */
export function ecoRespostas(perfil: Perfil, dores: readonly { region: string; intensity?: number }[] | null | undefined): EcoPP[] {
  const p = (perfil ?? {}) as Record<string, any>, out: EcoPP[] = [];
  const gid = String(p.goal?.id);
  const g = Object.hasOwn(GOAL_INFO, gid) ? GOAL_INFO[gid as GoalId] : undefined;
  if (g) out.push({ passo: "objetivo", disse: g.nm, faz: resumo(g.muda) });
  const b = barreiraDe(p);
  if (b) out.push({ passo: "barreira", disse: BARREIRAS[b], faz: FAZ_BARREIRA[b] });
  const cuidar = cuidarDe(p);
  if (cuidar) out.push(cuidar.length
    ? { passo: "acompanhar", disse: juntar(cuidar.map((x, i) => (i ? minuscula(ACOMPANHAR[x]) : ACOMPANHAR[x]))), faz: `registro ${juntar([...new Set(cuidar.map((x) => ONDE_REGISTRA[x]))])}` }
    : { passo: "acompanhar", disse: "Só o treino por enquanto", faz: "o resto fica para quando você quiser" });
  const dias = ids(p.daysUsual).length, min = typeof p.minutes === "number" && p.minutes > 0 ? Math.round(p.minutes) : 0;
  const pesoDoCorpo = soPesoDoCorpo(p);
  const rotina = dias ? `${dias} ${dias === 1 ? "dia" : "dias"}${min ? `, ${min} min` : ""}` : "";
  if (pesoDoCorpo) out.push({ passo: "onde", disse: rotina ? `${rotina}, em casa` : "Só em casa", faz: rotina ? "treino com o peso do corpo, espalhado nesses dias" : "treino com o peso do corpo" });
  else if (rotina) out.push({ passo: "rotina", disse: rotina, faz: "séries espalhadas nesses dias" });
  const nomes = [...new Set((dores ?? []).map((d) => (typeof d?.region === "string" && Object.hasOwn(REGION_BY_ID, d.region) ? REGION_BY_ID[d.region].nome : undefined)).filter((n): n is string => !!n))];
  if (nomes.length) out.push({ passo: "dores", disse: nomes.slice(0, 3).join(", "), faz: "registrado no seu Mapa de dores; dor forte pede um profissional" });
  for (const passo of ["rotina", "objetivo"] as const) {
    const i = out.findIndex((l) => l.passo === passo);
    if (out.length > MAX_ECO && i >= 0) out.splice(i, 1);
  }
  return out;
}

// ---------- #653/#655 retomada (abre a pergunta seguinte) e reação (responde ao toque) ----------
// Sem fato externo (OMS, ACSM): não há fonte conferida para eles em docs/09-base-cientifica.md.
/** `acolhe` primeiro; `linha` diz o que muda; `apoio` liga a resposta ao que o app faz hoje (no máximo um, e só onde a resposta puxa). */
export interface ReacaoPP { acolhe: string; linha?: string; apoio?: string }
/** O que o passo de dores sabe e o perfil não guarda. */
export interface MarcasPP { dores?: readonly { intensity?: number }[] | null; semDor?: boolean }

const TEMPO_DE_TREINO = ["vai começar agora", "treina há menos de 1 ano", "treina há 1 a 3 anos", "treina há mais de 3 anos"];
const nivelDe = (p: Record<string, any>): 0 | 1 | 2 | 3 | undefined => (p.level === 0 || p.level === 1 || p.level === 2 || p.level === 3 ? p.level : undefined);
const objetivoDe = (p: Record<string, any>) => { const id = String(p.goal?.id); return Object.hasOwn(GOAL_INFO, id) ? GOAL_INFO[id as GoalId] : undefined; };
const lugarDe = (p: Record<string, any>) => {
  const l = ids(p.places), casa = l.includes("casa"), academia = l.includes("academia");
  return casa && academia ? "dois" : casa ? "casa" : academia ? "academia" : undefined;
};

// as séries por nível seguem weeklyTargets (plan-day.ts): -2, 0, +2, +4 nos músculos grandes
const REACAO_NIVEL: ReacaoPP[] = [
  { acolhe: "Começar conta muito.", linha: "O treino começa com menos séries por semana.", apoio: "No treino, você consegue abrir como fazer cada exercício antes de começar." },
  { acolhe: "Você já pegou o primeiro ritmo.", linha: "As séries da semana ficam na medida de quem está ganhando base." },
  { acolhe: "Boa, você já tem base.", linha: "O treino vem com um pouco mais de séries nos músculos grandes." },
  { acolhe: "Bastante chão de treino.", linha: "O treino vem com mais séries nos músculos grandes.", apoio: "No Myko Health você registra carga e repetições e acompanha a sua evolução." },
];
const REACAO_LUGAR: Record<"academia" | "casa" | "dois", ReacaoPP> = {
  academia: { acolhe: "Academia, anotado.", linha: "O treino parte dos aparelhos mais comuns.", apoio: "Depois, em Academias, você ajusta os aparelhos do seu lugar." },
  casa: { acolhe: "Em casa também dá treino.", linha: "Sem aparelho, o treino usa o peso do corpo.", apoio: "Tem halter ou elástico? Dá para marcar depois." },
  dois: { acolhe: "Os dois valem.", linha: "Você não precisa escolher um lugar só.", apoio: "Cada lugar guarda os seus aparelhos, e o treino segue o lugar do dia." },
};
const REACAO_BARREIRA: Record<Barreira, ReacaoPP> = {
  tempo: { acolhe: "Entendi, o tempo anda curto.", linha: "Semana cheia acontece, e o treino pode caber nela.",
    apoio: "Dá para ajustar a duração do treino. Quando você marca que não foi, o app reorganiza os dias que restam." },
  constancia: { acolhe: "Manter a constância é a parte difícil, mesmo.", linha: "Faltar um dia não apaga o que você já fez.",
    apoio: "Se um dia falhar, a semana se reorganiza com os dias que ainda restam." },
  nao_sei: { acolhe: "Chegar sem saber o que fazer trava mesmo.", linha: "Você não precisa decidir tudo antes de começar.",
    apoio: "Aqui o treino chega montado, com séries e repetições, e dá para abrir como fazer cada exercício." },
  enjoo: { acolhe: "Repetir sempre o mesmo cansa, faz sentido.", linha: "Dá para variar sem começar tudo de novo.",
    apoio: "Aqui você consegue trocar um exercício por outro do mesmo músculo." },
  nada: { acolhe: "Então o caminho é seguir no seu ritmo." },
};
const APOIO_CUIDAR: Record<Acompanhar, string> = {
  comida: "Aqui você consegue registrar a refeição na Comida, e a proteína e as calorias aparecem no Hoje.",
  sono: "O Myko Health também guarda o seu sono pelo check-in do Diário e mostra no Hoje.",
  agua: "Aqui você consegue somar a água no próprio Hoje, de copo em copo.",
  medidas: "Aqui você consegue anotar braço e cintura na tela Corpo.",
};

/** "comida e sono"; com 3 ou mais, só a contagem (a frase não vira parágrafo nem muda de tamanho a cada toque). */
const listaCurta = (c: Acompanhar[]) => (c.length > 2 ? `${c.length} cuidados` : juntar(c.map((x) => minuscula(ACOMPANHAR[x]))));
/** A frase que abre a pergunta, retomando o que já foi respondido (null = nada a retomar). Não muda enquanto a pessoa responde nela. */
export function retomadaPP(passo: string, perfil: Perfil): string | null {
  const p = (perfil ?? {}) as Record<string, any>;
  const g = objetivoDe(p), dias = ids(p.daysUsual).length;
  switch (passo) {
    case "experiencia": return g ? `Você escolheu: ${g.nm}.` : null;
    case "onde": { const n = nivelDe(p); return n === undefined ? null : `Você disse que ${TEMPO_DE_TREINO[n]}.`; }
    case "rotina": { const l = lugarDe(p); return l ? `Você disse que treina ${l === "dois" ? "na academia e em casa" : l === "casa" ? "em casa" : "na academia"}.` : null; }
    case "acompanhar": return dias ? `Você marcou ${dias} ${dias === 1 ? "dia" : "dias"} de treino.` : null;
    case "ia": {
      // o que cuidar, se marcou; senão a duração, que é do que a cena de antes fala
      const c = cuidarDe(p);
      if (c?.length) return `Além do treino, você marcou ${listaCurta(c)}.`;
      return typeof p.minutes === "number" && p.minutes > 0 ? `Você reservou ${Math.round(p.minutes)} min por treino.` : null;
    }
    case "musculos": return g ? `Voltando ao seu objetivo: ${g.nm}.` : null;
    case "dores": return "Se algo incomoda, é aqui que você marca.";
    case "corpo": return "Falta pouco, e aqui você responde só o que quiser.";
    case "resumo": return "Pronto. Isto saiu do que você contou.";
    default: return null;
  }
}

/** A reação ao que a pessoa acabou de marcar neste passo (null = ainda não marcou). Só texto fixo do core. */
export function reacaoPP(passo: string, perfil: Perfil, marcas?: MarcasPP): ReacaoPP | null {
  const p = (perfil ?? {}) as Record<string, any>;
  switch (passo) {
    case "objetivo": {
      const g = objetivoDe(p);
      return g ? { acolhe: "Boa, é por aí que o treino vai.", linha: `O que muda: ${g.muda}` } : null;
    }
    case "barreira": {
      const b = barreiraDe(p);
      return b ? { ...REACAO_BARREIRA[b] } : null;
    }
    case "experiencia": { const n = nivelDe(p); return n === undefined ? null : { ...REACAO_NIVEL[n] }; }
    case "onde": { const l = lugarDe(p); return l ? { ...REACAO_LUGAR[l] } : null; }
    case "rotina": {
      const dias = ids(p.daysUsual).length;
      if (!dias) return null;
      const r: ReacaoPP = { acolhe: "Semana anotada.", linha: `Com ${dias} ${dias === 1 ? "dia, a sua semana se organiza nele" : "dias, a sua semana se organiza neles"}.` };
      // quem marcou "tempo" ou "constância" como barreira já ouviu isto na própria barreira
      if (barreiraDe(p) !== "tempo" && barreiraDe(p) !== "constancia") r.apoio = "Se um dia não der, o app reorganiza o que falta nos dias que restam.";
      return r;
    }
    case "ia": {
      if (!Array.isArray(p.ia?.usa)) return null;
      if (p.ia.usa.length) return { acolhe: "Você disse que já usa IA.", linha: "Você configura depois, em Perfil → Sua IA.",
        apoio: "Depois de conectada, ela pode, com a sua permissão, montar e ajustar o treino e conversar sobre a sua semana. Antes de conectar, o app mostra o que será enviado a ela." };
      if (p.ia.testarGratis) return { acolhe: "Você disse que quer testar uma IA.", linha: "Dá para testar depois em Perfil → Sua IA." };
      return { acolhe: "Você disse que não usa IA.", linha: "Tudo bem, o app monta o treino do mesmo jeito." };
    }
    case "acompanhar": {
      const c = cuidarDe(p);
      if (!c) return null;
      if (!c.length) return { acolhe: "Por enquanto, só o treino.", linha: "Tudo bem, começar só pelo treino funciona e o resto espera você.",
        apoio: "Comida, sono, água e medidas continuam no app para quando você quiser." };
      const apoio = c.length === 1 ? APOIO_CUIDAR[c[0]] : c.includes("medidas")
        ? "Aqui você consegue registrar tudo isso: o dia a dia aparece no Hoje, e as medidas ficam em Corpo."
        : "Aqui você consegue registrar tudo isso, e o que marcar no dia aparece no Hoje.";
      return { acolhe: c.length > 2 ? `Anotado: ${c.length} cuidados além do treino.` : `Anotado: ${listaCurta(c)}.`, linha: "Cada coisa tem o seu lugar, e você começa quando quiser.", apoio };
    }
    case "musculos": {
      const grupos = groupsOfSubs(ids(p.subPriorities) as SubMuscleId[]).map((x) => minuscula(priorityGroups[x].nm));
      return grupos.length ? { acolhe: grupos.length > 2 ? `Foco em ${grupos.length} grupos, na sua ordem.` : `Foco em ${juntar(grupos)}.`, linha: "O que você marcou ganha prioridade no treino." } : null;
    }
    case "dores": {
      const d = marcas?.dores ?? [];
      // com dor forte quem fala é o alerta (AVISO_DOR_FORTE_PP): nada ao lado dele
      if (d.some((x) => (x?.intensity ?? 0) >= 3)) return null;
      // revisão LGPD/CDC: diz o que o app faz com a marca e o que ele não é
      if (d.length) return { acolhe: "Anotado.", linha: "O app usa o que você marcou para organizar o treino.",
        apoio: "Não é avaliação nem tratamento; se a dor persistir, procure um profissional de saúde." };
      return marcas?.semDor ? { acolhe: "Que bom começar sem dor.", linha: "Se aparecer, você marca em Corpo e dores." } : null;
    }
    default:
      return null;
  }
}

/** #655 A linha do resumo que cita a IA (a tela põe o link para Perfil → Sua IA). null = não respondeu. */
export function iaNoResumoPP(perfil: Perfil): string | null {
  const ia = (perfil ?? {} as Record<string, any>).ia;
  if (!Array.isArray(ia?.usa)) return null;
  if (ia.usa.length) return "Você já usa IA: dá para conectar quando quiser.";
  return ia.testarGratis ? "Você quer testar uma IA: dá para começar quando quiser." : "Sem IA por enquanto: o app monta o treino do mesmo jeito.";
}

// ---------- textos dos passos (a tela lê daqui, não escreve copy própria) ----------
export const TEXTO_PASSOS_PP: Record<IdPassoPP, { title: string; sub: string }> = {
  abertura: { title: "Vamos montar o seu treino", sub: "O que você responder ajuda a montar a sua semana e o seu começo aqui. Dá para mudar depois no Perfil." },
  objetivo: { title: "Qual é o seu objetivo principal?", sub: "Ele guia o volume, as prioridades e as metas." },
  musculos: { title: "Quais músculos mais importam?", sub: "Toque no desenho ou na lista, até 5, na ordem de importância. O treino dá prioridade a esses primeiro." },
  onde: { title: "Academia, casa ou os dois?", sub: "Pode marcar os dois. Os aparelhos você cadastra depois, em Academias." },
  casa: { title: "O que você tem em casa?", sub: "Marque o que tiver. Sem nada, o treino usa o peso do corpo." },
  rotina: { title: "Como é a sua semana?", sub: "Muda como as séries se distribuem nos dias que você realmente vai." },
  barreira: { title: "O que mais atrapalha o seu treino hoje?", sub: "Opcional, um toque. Serve para adaptar o app a você e vai no resumo para a IA que responder os seus pedidos." },
  acompanhar: { title: "Além do treino, o que você quer cuidar?", sub: "Opcional, marque quantas quiser. Serve para adaptar o app a você e vai no resumo para a IA que responder os seus pedidos." },
  experiencia: { title: "Há quanto tempo você treina?", sub: "Muda quantas séries você faz por semana." },
  dores: { title: "Algo dói ou incomoda hoje?", sub: "Muda quais exercícios saem do treino e o aquecimento." },
  corpo: { title: "Seus dados básicos", sub: "Sexo ajusta séries e repetições se você informar; o peso calcula a proteína. Sexo, idade, altura e peso vão para o resumo que a sua IA lê, se você usar uma." },
  comovoce: { title: "Como você se vê hoje?", sub: "Se você usa IA, vai para o resumo que ela lê." },
  comida: { title: "E a comida, como quer registrar?", sub: "Dá para mudar quando quiser." },
  ia: { title: "Você já usa alguma inteligência artificial?", sub: "Se você usar a sua IA, o Myko Health não cobra por isso, mas o provedor dela pode cobrar. Sem IA, o app monta o treino." },
  iaacesso: { title: "Como você usa?", sub: "Para cada IA, pode marcar mais de um jeito." },
  resumo: { title: "Tudo pronto", sub: "Confira e gere a sua semana." },
};

/** O que a tela de carregamento precisa da semana gerada. */
export interface SemanaDasEtapas { days: readonly { plan: { items: readonly { exerciseId: string; muscle: MuscleId; sets: number }[] } | null }[] }
/** #655 Conta nova não tem treino para observar: só nesta tela, a 2ª etapa fala da experiência que a pessoa disse. */
export const TITULOS_CONTA_NOVA_PP: Partial<Record<IdEtapaProfunda, string>> = { historico: "Vendo sua experiência" };
/**
 * #655 As etapas da tela de carregamento ao gerar a semana no resumo: os títulos fixos do treino e achados tirados só do que a
 * pessoa respondeu e da semana gerada (nada de porcentagem). Sem dado real, o achado vem vazio e a tela mostra só o título.
 * A dor é só contada, nunca nomeada.
 */
export function etapasDaSemanaPP(perfil: Perfil, semana: SemanaDasEtapas | null | undefined,
  ctx: { contaNova: boolean; dores?: readonly unknown[] | null; semDor?: boolean }): EtapaProfunda[] {
  const p = (perfil ?? {}) as Record<string, any>;
  const dias = ids(p.daysUsual).length, lugar = lugarDe(p), nivel = nivelDe(p), nd = ctx.dores?.length ?? 0;
  const rotina = [
    dias ? `${dias} ${dias === 1 ? "dia" : "dias"} por semana` : "",
    typeof p.minutes === "number" && p.minutes > 0 ? `${Math.round(p.minutes)} min por treino` : "",
    lugar ? (lugar === "dois" ? "academia e casa" : lugar === "casa" ? "em casa" : "na academia") : "",
  ].filter(Boolean).join(" · ");

  const treinos = (semana?.days ?? []).map((d) => d.plan?.items ?? []).filter((x) => x.length);
  const itens = treinos.flat();
  const series = (xs: readonly { sets: number }[]) => xs.reduce((a, i) => a + i.sets, 0);
  // a 1ª prioridade que a semana treina; sem nenhuma, o total
  let volume = itens.length ? `${series(itens)} séries nesta semana` : "";
  for (const g of groupsOfSubs(ids(p.subPriorities) as SubMuscleId[])) {
    const musculos = priorityGroups[g].subs.map((s) => SUB_MUSCLES[s].muscle);
    const n = series(itens.filter((i) => musculos.includes(i.muscle)));
    if (n) { volume = `${priorityGroups[g].nm}: ${n} séries nesta semana`; break; }
  }
  const exercicios = new Set(itens.map((i) => i.exerciseId)).size;

  const achado: Record<IdEtapaProfunda, string> = {
    rotina,
    // conta que já existe pode ter treino registrado, que esta tela não conhece: não afirma nada
    historico: ctx.contaNova && nivel !== undefined ? `Você disse que ${TEMPO_DE_TREINO[nivel]}` : "",
    volume,
    cuidados: nd ? `${nd} ${nd === 1 ? "dor marcada considerada" : "dores marcadas consideradas"}` : ctx.semDor ? "Nenhuma dor marcada" : "",
    escolha: exercicios ? `${exercicios} ${exercicios === 1 ? "exercício" : "exercícios diferentes"} nesta semana` : "",
    pronto: treinos.length ? `${treinos.length} ${treinos.length === 1 ? "treino" : "treinos"} nesta semana` : "",
  };
  return ETAPAS_PROFUNDAS.map((e) => ({ id: e.id, titulo: (ctx.contaNova && TITULOS_CONTA_NOVA_PP[e.id]) || e.titulo, achado: achado[e.id].slice(0, 90) }));
}
