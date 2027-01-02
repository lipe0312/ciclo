// #425 Estado da conversa da Comida (D-03 §2.5, §2.6 e §3). Puro: a tela só desenha o que daqui sai.
//  - `decidirConversa`: o que fazer com o que a pessoa escreveu ou falou (entra com Desfazer, vira prévia, "não reconheci",
//    "não comi" que conta 0). A regra "Pedir aprovação" (Sempre · Só nas dúvidas · Nunca) tem o padrão "Só nas dúvidas".
//  - `sugestoesConversa`: no máximo 3 chips pelo contexto (refeição da hora, o que falta e "Não X"; ontem tem as suas).
// O texto da pessoa é dado: nada aqui o executa.
import { MEAL_NM } from "./comida.ts";
import type { Meal } from "./comida.ts";
import { normTexto } from "./comida-conversa.ts";
import type { ComidaAprovacao } from "./comida-conversa.ts";
import { MIN_REPETICOES, mesmaCombinacao } from "./comida-repetir.ts";

/** Um item estimado, só o que a decisão precisa (confiança 0..1 e "fora do plausível"). */
export interface ItemDaConversa { conf: number; conferir: boolean; /** #763 */ acima?: boolean; ignorado?: string }
export type AcaoConversa = "registrar" | "previa" | "nao_reconheci" | "nao_comi" | "vazio";
export interface DecisaoConversa { acao: AcaoConversa; /** só em `nao_comi` */ meal?: Meal; /** só em `nao_comi`: o dia que a frase cita ("não jantei ontem"); ausente = o dia da conversa */ dia?: "hoje" | "ontem" }

/** Abaixo disto a porção é "vaga" e a refeição vira prévia (o mesmo corte da tela de porções, #80). */
export const CONFIANCA_CLARA = 0.6;

const DIA = "(?: hoje| ontem)?";
const NAO_COMI: [RegExp, Meal][] = [
  [new RegExp(`^(?:eu )?nao lanchei${DIA}$`), "lanche"],
  [new RegExp(`^(?:eu )?nao almocei${DIA}$`), "almoco"],
  [new RegExp(`^(?:eu )?nao jantei${DIA}$`), "jantar"],
  [new RegExp(`^(?:eu )?nao ceei${DIA}$`), "ceia"],
  [new RegExp(`^(?:eu )?nao (?:tomei|fiz) (?:o )?cafe(?: da manha)?${DIA}$`), "cafe"],
  [new RegExp(`^(?:eu )?nao comi nada (?:no|na|de|do) (?:cafe(?: da manha)?${DIA})$`), "cafe"],
  [new RegExp(`^(?:eu )?nao comi nada (?:no|na|de|do) almoco${DIA}$`), "almoco"],
  [new RegExp(`^(?:eu )?nao comi nada (?:no|na|de|do) lanche${DIA}$`), "lanche"],
  [new RegExp(`^(?:eu )?nao comi nada (?:no|na|de|do) (?:jantar|janta)${DIA}$`), "jantar"],
  [new RegExp(`^(?:eu )?nao comi nada (?:na|de|da) ceia${DIA}$`), "ceia"],
  [/^sem ceia$/, "ceia"],
];

/** "não lanchei" → "lanche". Só vale quando a mensagem inteira é a negação: quem comeu outra coisa na frase não é "não comi". */
export function naoComiDoTexto(texto: string): Meal | null { return naoComiDetalhe(texto)?.meal ?? null; }
/** Igual a `naoComiDoTexto`, mais o dia citado na frase ("não jantei ontem" → ontem): marcar o dia errado esconde o que a pessoa disse. */
export function naoComiDetalhe(texto: string): { meal: Meal; dia?: "hoje" | "ontem" } | null {
  const t = normTexto(texto).replace(/[.!?]+$/, "").trim();
  for (const [re, meal] of NAO_COMI) if (re.test(t)) { const d = /(hoje|ontem)$/.exec(t)?.[1] as "hoje" | "ontem" | undefined; return { meal, ...(d ? { dia: d } : {}) }; }
  return null;
}

/**
 * O que a conversa faz com a mensagem. Claro entra já (a tela dá o Desfazer de 5 s); vago (porção incerta, quantidade fora
 * do plausível ou alimento que não reconheci) vira prévia com Registrar e Ajustar; sem nenhum alimento reconhecido, pergunta
 * "registrar assim mesmo?". "Sempre" pede prévia em tudo; "Nunca" registra direto até a dúvida.
 */
export function decidirConversa(e: { texto: string; itens: readonly ItemDaConversa[]; naoReconhecidos: readonly string[]; aprovacao?: ComidaAprovacao; /** #763 há um "você quis dizer?" esperando a pessoa */ pedeConfirmacao?: boolean }): DecisaoConversa {
  const texto = e.texto.trim();
  if (!texto) return { acao: "vazio" };
  const nao = naoComiDetalhe(texto);
  if (nao) return { acao: "nao_comi", meal: nao.meal, ...(nao.dia ? { dia: nao.dia } : {}) };
  if (!e.itens.length) return { acao: "nao_reconheci" };
  const pref = e.aprovacao ?? "so_duvidas";
  // #763 quantidade acima do limite e erro de digitação nunca entram sem a pessoa ver
  if (e.pedeConfirmacao || e.itens.some((i) => i.acima)) return { acao: "previa" };
  if (pref === "nunca") return { acao: "registrar" };
  if (pref === "sempre") return { acao: "previa" };
  const duvida = e.naoReconhecidos.length > 0 || e.itens.some((i) => i.conferir || !!i.ignorado || i.conf < CONFIANCA_CLARA);
  return { acao: duvida ? "previa" : "registrar" };
}

// ---------- sugestões pelo contexto ----------
export interface SugestaoConversa {
  acao: "salva" | "repetir" | "falta" | "nao_comi" | "texto" | "esqueci" | "tipico";
  texto: string;
  /** #545 o texto curto cabe em 390 px (3 chips numa fileira); `rotulo` é a frase inteira (leitor de tela, title e a fala do usuário). Ausente = o próprio `texto`. */ rotulo?: string;
  meal?: Meal; salvaId?: string;
  /** `repetir`: o total já registrado daquela refeição (a prévia o mantém; o estimador pode não reconhecer o prato) */ kcal?: number; prot?: number;
  /** `texto`: o que vai para o composer (ex.: "Mesmo café de hoje" manda o texto do café de hoje) */ envia?: string;
}
export interface EntradaSugestoes {
  ontem: boolean;
  /** a refeição pela hora do dia */ refeicaoDaHora: Meal;
  salvas: readonly { id: string; nome: string; meal: Meal | null }[];
  /** gramas de proteína que faltam hoje (0 ou menos = meta batida) */ faltaProt: number;
  /** refeições que já passaram sem registro e sem "não comi", da mais antiga para a mais recente */ semRegistro: readonly Meal[];
  /** há dia típico no Perfil */ tipico: boolean;
  /** ontem: uma refeição que hoje tem e ontem não */ hoje?: { meal: Meal; texto: string };
  /** #575 hoje: a refeição da hora foi comida ontem (e hoje ainda não) */ repetirOntem?: { meal: Meal; texto: string; kcal?: number; prot?: number };
  /** #575 hoje: a combinação mais frequente dessa refeição nos últimos 14 dias (a tela só passa a partir de 3 repetições) */ frequente?: { meal: Meal; texto: string; vezes: number; kcal?: number; prot?: number };
}
const NAO_ROTULO: Record<Meal, string> = { cafe: "Não tomei café", almoco: "Não almocei", lanche: "Não lanchei", jantar: "Não jantei", ceia: "Sem ceia" };
const ESQUECI: Record<Meal, string> = { cafe: "Esqueci o café", almoco: "Esqueci o almoço", lanche: "Esqueci o lanche", jantar: "Esqueci o jantar", ceia: "Esqueci a ceia" };
const MAX = 3;

/** Até 3 chips: hoje = "Igual a ontem", "De sempre" (#575), refeição salva da hora, "Faltam X g" e "Não X"; ontem = "Igual a hoje", "Esqueci" e "Igual ao típico" (as frases inteiras vão em `rotulo`). */
export function sugestoesConversa(e: EntradaSugestoes): SugestaoConversa[] {
  const out: SugestaoConversa[] = [];
  const proxima = e.semRegistro.includes(e.refeicaoDaHora) ? e.refeicaoDaHora : e.semRegistro[e.semRegistro.length - 1];
  if (e.ontem) {
    if (e.hoje) out.push({ acao: "texto", texto: "Igual a hoje", rotulo: `Mesmo ${MEAL_NM[e.hoje.meal].toLowerCase()} de hoje`, meal: e.hoje.meal, envia: e.hoje.texto });
    if (e.semRegistro.length) out.push({ acao: "esqueci", texto: "Esqueci", rotulo: ESQUECI[e.semRegistro[0]], meal: e.semRegistro[0] });
    if (e.tipico) out.push({ acao: "tipico", texto: "Igual ao típico" });
    return out.slice(0, MAX);
  }
  // #575 repetir: "Ontem · Almoço" (rótulo: "Igual a ontem · Almoço") e "De sempre · Almoço" (não repete a mesma combinação). Tocar abre a prévia, nunca grava direto.
  if (e.repetirOntem) out.push({ acao: "repetir", texto: `Ontem · ${MEAL_NM[e.repetirOntem.meal]}`, rotulo: `Igual a ontem · ${MEAL_NM[e.repetirOntem.meal]}. Repetir o ${MEAL_NM[e.repetirOntem.meal].toLowerCase()} de ontem: ${e.repetirOntem.texto}`, meal: e.repetirOntem.meal, envia: e.repetirOntem.texto, ...(e.repetirOntem.kcal != null ? { kcal: e.repetirOntem.kcal } : {}), ...(e.repetirOntem.prot != null ? { prot: e.repetirOntem.prot } : {}) });
  if (e.frequente && e.frequente.vezes >= MIN_REPETICOES && !(e.repetirOntem && mesmaCombinacao(e.repetirOntem.texto, e.frequente.texto)))
    out.push({ acao: "repetir", texto: `De sempre · ${MEAL_NM[e.frequente.meal]}`, rotulo: `De sempre · ${MEAL_NM[e.frequente.meal]}. Repetir o ${MEAL_NM[e.frequente.meal].toLowerCase()} mais frequente (${e.frequente.vezes} vezes nos últimos 14 dias): ${e.frequente.texto}`, meal: e.frequente.meal, envia: e.frequente.texto, ...(e.frequente.kcal != null ? { kcal: e.frequente.kcal } : {}), ...(e.frequente.prot != null ? { prot: e.frequente.prot } : {}) });
  const salva = e.salvas.find((s) => s.meal === e.refeicaoDaHora) ?? e.salvas[0];
  if (salva) out.push({ acao: "salva", texto: salva.nome, salvaId: salva.id, ...(salva.meal ? { meal: salva.meal } : {}) });
  if (e.faltaProt > 0) out.push({ acao: "falta", texto: `Faltam ${Math.round(e.faltaProt)} g: o que como?` });
  if (proxima) out.push({ acao: "nao_comi", texto: proxima === "cafe" ? "Não tomei" : NAO_ROTULO[proxima], rotulo: NAO_ROTULO[proxima], meal: proxima });
  return out.slice(0, MAX);
}
