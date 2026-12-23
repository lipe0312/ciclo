// #480 Primeiros passos adaptativos (só a regra, nenhuma tela): o caminho sai das respostas, a tela só segue a lista.
// #653 triagem geral primeiro (objetivo, experiência, onde, semana, IA), depois o aprofundamento (músculos e "o que você tem
// em casa", condicionais) e o corpo (dores, dados básicos). 3 telas saíram do caminho (comovoce, comida, iaacesso: continuam em PASSOS_PP e no patchDoPasso, porque Perfil e MCP usam). Pesquisa: docs/pesquisa/478.
// A copy aqui é a dos Primeiros passos e passa pelo teste de palavras proibidas (nada de promessa nem papel de profissional).

import { GOAL_INFO } from "./objetivos.ts";
import { PASSOS_PP, faltaParaGerar, goalPreset } from "./perfil.ts";
import type { PassoPP, PerfilApp } from "./perfil.ts";
import { REGION_BY_ID } from "./catalog.ts";
import type { GoalId } from "./contexto-metodo.ts";

type Perfil = Partial<PerfilApp> | Record<string, any>;
/** Os ids que o caminho usa: os do perfil mais a abertura de acolhimento (que não grava nada). */
export type IdPassoPP = PassoPP | "abertura";
/** `contaNova`: abre com o acolhimento. `semDor`: tocou em "Nenhuma dor"; não muda o caminho (a pergunta de dor sempre aparece e o total é fixo). */
/** `viuMusculos`: o passo já foi aberto; desmarcar o último músculo não o tira de baixo da pessoa nem encolhe o total. */
export interface CtxPP { contaNova: boolean; semDor?: boolean; viuMusculos?: boolean }
export interface EcoPP { disse: string; faz: string }

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
/** Telas que saíram do caminho mas seguem existindo (Perfil, IA): o link delas continua abrindo a própria tela. */
const FORA_DO_CAMINHO = ["comovoce", "comida", "iaacesso"] as const;

/**
 * Os passos ativos, em ordem, para as respostas de agora. Só `objetivo` (músculos) e `places` (casa) mudam o tamanho,
 * e os dois já estão respondidos quando a pessoa passa por `onde`: depois dali o total não muda mais.
 */
export function caminhoPP(perfil: Perfil, ctx: CtxPP): IdPassoPP[] {
  const p = (perfil ?? {}) as Record<string, any>;
  const marcouMusculo = ids(p.subPriorities).length > 0 || ids(p.priorities).length > 0;
  const comMusculos = goalPreset(String(p.goal?.id ?? "")).length > 0 || marcouMusculo || !!ctx?.viuMusculos;
  const comCasa = ids(p.places).includes("casa");
  return [
    ...(ctx?.contaNova ? ["abertura" as const] : []),
    "objetivo", "experiencia", "onde", "rotina", "ia",
    ...(comMusculos ? ["musculos" as const] : []), ...(comCasa ? ["casa" as const] : []),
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

/** Passo desconhecido ou fora do caminho (casa sem Casa marcada, músculos que saíram…) leva ao primeiro que falta. */
function posicao(perfil: Perfil, ctx: CtxPP, atual: unknown): { c: IdPassoPP[]; i: number } {
  const c = caminhoPP(perfil, ctx), i = c.indexOf(atual as IdPassoPP);
  return i >= 0 ? { c, i } : { c, i: c.indexOf(primeiroQueFaltaPP(perfil, ctx)) };
}
const dentro = (perfil: Perfil, ctx: CtxPP, atual: unknown) => caminhoPP(perfil, ctx).includes(atual as IdPassoPP);
/** O passo depois do atual (null no último). Recalcula a cada resposta. */
export function passoSeguinte(perfil: Perfil, ctx: CtxPP, atual: string): IdPassoPP | null {
  if (!dentro(perfil, ctx, atual)) return primeiroQueFaltaPP(perfil, ctx);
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
  const id = passoDaRota(salvo, perfil, ctx), c = caminhoPP(perfil, ctx);
  return c.slice(0, Math.max(0, c.indexOf(id))).find((x) => travaPasso(x, perfil)) ?? id;
}

// ---------- eco: o que a pessoa disse → o que o treino faz ----------
/** Dor forte ou que dura: sempre encaminha a um profissional, sem promessa. */
export const AVISO_DOR_FORTE_PP = "Dor forte, ou que dura mais de 1 a 2 semanas, pede um profissional de saúde. O app só organiza o treino com base no que você marcou.";

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** Resume o "o que muda no seu treino" do objetivo: a 1ª parte da frase, sem ponto final. */
const resumo = (muda: string) => minuscula(muda.split(";")[0].replace(/\.$/, "").trim());

/**
 * Até 3 linhas "você disse → o treino faz" para a tela de resultado. Só texto fixo do core; nunca número de meta nem promessa.
 * Ordem: objetivo, rotina, dor, peso do corpo (a 4ª cai quando as outras 3 existem: a tela de pronto já avisa do treino sem academia).
 */
export function ecoRespostas(perfil: Perfil, dores: readonly { region: string; intensity?: number }[] | null | undefined): EcoPP[] {
  const p = (perfil ?? {}) as Record<string, any>, out: EcoPP[] = [];
  const gid = String(p.goal?.id);
  const g = Object.hasOwn(GOAL_INFO, gid) ? GOAL_INFO[gid as GoalId] : undefined;
  if (g) out.push({ disse: g.nm, faz: resumo(g.muda) });
  const dias = ids(p.daysUsual).length, min = typeof p.minutes === "number" && p.minutes > 0 ? Math.round(p.minutes) : 0;
  if (dias) out.push({ disse: `${dias} ${dias === 1 ? "dia" : "dias"}${min ? `, ${min} min` : ""}`, faz: "séries espalhadas nesses dias" });
  const nomes = [...new Set((dores ?? []).map((d) => (typeof d?.region === "string" && Object.hasOwn(REGION_BY_ID, d.region) ? REGION_BY_ID[d.region].nome : undefined)).filter((n): n is string => !!n))];
  if (nomes.length) out.push({ disse: nomes.slice(0, 3).join(", "), faz: "registrado no seu Mapa de dores; dor forte pede um profissional" });
  const lugares = ids(p.places);
  if (lugares.length && !lugares.includes("academia") && !ids(p.equipamentos).length) out.push({ disse: "Só em casa, sem equipamento", faz: "treino com o peso do corpo" });
  return out.slice(0, 3);
}

// ---------- #653 reação por resposta: retoma o que a pessoa disse e diz só o que o app faz com isso ----------
// Sem fato externo (OMS, ACSM): não há fonte conferida para eles em docs/09-base-cientifica.md.
export interface ReacaoPP { retomada: string; linha?: string }

const TEMPO_DE_TREINO = ["vai começar agora", "treina há menos de 1 ano", "treina há 1 a 3 anos", "treina há mais de 3 anos"];

/** A frase curta do passo atual, a partir das respostas já dadas (null = nada a retomar). Só texto fixo do core. */
export function reacaoPP(passo: string, perfil: Perfil): ReacaoPP | null {
  const p = (perfil ?? {}) as Record<string, any>;
  const gid = String(p.goal?.id), objetivo = Object.hasOwn(GOAL_INFO, gid) ? `Você escolheu: ${GOAL_INFO[gid as GoalId].nm}.` : null;
  const lugares = ids(p.places), casa = lugares.includes("casa"), academia = lugares.includes("academia"), dias = ids(p.daysUsual).length;
  const onde = casa && academia ? "na academia e em casa" : casa ? "em casa" : academia ? "na academia" : null;
  const com = (retomada: string | null, linha?: string): ReacaoPP | null => (retomada ? (linha ? { retomada, linha } : { retomada }) : null);
  switch (passo) {
    case "experiencia":
      return com(objetivo);
    case "onde": {
      const tempo = typeof p.level === "number" ? TEMPO_DE_TREINO[p.level] : undefined;
      return com(tempo ? `Você disse que ${tempo}.` : null, casa ? "Mais adiante você conta o que tem em casa." : undefined);
    }
    case "rotina":
      return com(onde && `Você disse que treina ${onde}.`, dias ? `Com ${dias} ${dias === 1 ? "dia, a sua semana se organiza nele" : "dias, a sua semana se organiza neles"}.` : undefined);
    case "ia": {
      if (!Array.isArray(p.ia?.usa)) return com(dias ? `Você marcou ${dias} ${dias === 1 ? "dia" : "dias"} de treino.` : null);
      if (p.ia.usa.length) return com("Você disse que já usa IA.", "Você configura depois, em Perfil → Sua IA.");
      if (p.ia.testarGratis) return com("Você disse que quer testar uma IA.", "Dá para testar depois em Perfil → Sua IA.");
      return com("Você disse que não usa IA.", "Tudo bem, o app monta o treino do mesmo jeito.");
    }
    case "musculos":
      return com(objetivo, "O que você marcar aqui ganha prioridade no treino.");
    case "casa":
      return casa ? com(`Você disse que treina ${onde}. O que você tem ${academia ? "em casa" : "aí"}?`,
        ids(p.equipamentos).length ? "O treino de casa usa o que você marcar." : "Sem nada marcado, o treino de casa usa o peso do corpo.") : null;
    case "dores":
      return com("Se algo incomoda, é aqui que você marca.", "Isso muda os exercícios e o aquecimento.");
    case "corpo":
      return com("Falta pouco, e aqui você responde só o que quiser.", "O sexo ajusta séries e repetições, e o peso entra na conta da proteína.");
    default:
      return null;
  }
}

// ---------- textos dos passos (a tela lê daqui, não escreve copy própria) ----------
export const TEXTO_PASSOS_PP: Record<IdPassoPP, { title: string; sub: string }> = {
  abertura: { title: "Vamos montar o seu treino", sub: "Poucas perguntas. O que você responder molda a sua semana, e dá para mudar depois no Perfil." },
  objetivo: { title: "Qual é o seu objetivo principal?", sub: "Ele guia o volume, as prioridades e as metas." },
  musculos: { title: "Quais músculos mais importam?", sub: "Toque no desenho ou na lista, até 5, na ordem de importância. O treino dá prioridade a esses primeiro." },
  onde: { title: "Academia, casa ou os dois?", sub: "Pode marcar os dois. Os aparelhos você cadastra depois, em Academias." },
  casa: { title: "O que você tem em casa?", sub: "Marque o que tiver. Sem nada, o treino usa o peso do corpo." },
  rotina: { title: "Como é a sua semana?", sub: "Muda como as séries se distribuem nos dias que você realmente vai." },
  experiencia: { title: "Há quanto tempo você treina?", sub: "Muda quantas séries você faz por semana." },
  dores: { title: "Algo dói ou incomoda hoje?", sub: "Muda quais exercícios saem do treino e o aquecimento." },
  corpo: { title: "Seus dados básicos", sub: "Sexo ajusta séries e repetições se você informar; o peso calcula a proteína. Sexo, idade, altura e peso vão para o resumo que a sua IA lê, se você usar uma." },
  comovoce: { title: "Como você se vê hoje?", sub: "Se você usa IA, vai para o resumo que ela lê." },
  comida: { title: "E a comida, como quer registrar?", sub: "Dá para mudar quando quiser." },
  ia: { title: "Você já usa alguma inteligência artificial?", sub: "Se você usar a sua IA, o Myko Health não cobra por isso, mas o provedor dela pode cobrar. Sem IA, o app monta o treino." },
  iaacesso: { title: "Como você usa?", sub: "Para cada IA, pode marcar mais de um jeito." },
  resumo: { title: "Tudo pronto", sub: "Confira e gere a sua semana." },
};
