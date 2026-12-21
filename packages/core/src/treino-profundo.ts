// #604 "Gerar treino" profundo, sem IA (docs/algoritmo-v2.md). Cruza perfil, objetivo, academia, histórico (séries, ranking,
// duração, presença, pulos), os treinos da IA e os editados à mão, e as dores; monta o dia dentro da régua (gerarSemana com
// histórico e semente da semana) e desconta o que a semana já fez. Puro e determinístico: mesmo dado + mesma semente = mesmo treino.
//
// CONTRATO DAS ETAPAS (usado pelo Worker #605 e pelo modal #606; não mude sem mudar os dois):
//   gerarTreinoProfundo(entrada) → { treino: TreinoGerado | null, etapas: EtapaProfunda[] }
//   etapas: sempre 6, nesta ordem: rotina, historico, volume, cuidados, escolha, pronto. Cada uma { id, titulo, achado }:
//   `titulo` é fixo (ETAPAS_PROFUNDAS); `achado` é uma frase curta (≤ 90 caracteres) calculada dos dados da pessoa.
//   O achado nunca nomeia dor ou região (só "1 cuidado aplicado") nem exercício personalizado; o ritmo da animação é do modal.
import { EXERCISE_BY_ID, MUSCLES } from "./catalog.ts";
import type { MuscleId } from "./catalog.ts";
import { FREQ_MIN, MINUTOS_MIN, faixasSemana, validarSemana } from "./gerador.ts";
import type { DiaGerado, PerfilGerador } from "./gerador.ts";
import { FOLGA_DURACAO, SESSOES_MIN_DURACAO, historicoGeracao, sementeDe } from "./historico-geracao.ts";
import type { DadosHistorico, HistoricoGeracao } from "./historico-geracao.ts";
import { metodoDoObjetivo } from "./contexto-metodo.ts";
import { resumirDia } from "./plan-day.ts";
import type { PlanItem } from "./plan-day.ts";
import { DOWS } from "./semana.ts";
import type { Dow } from "./semana.ts";
import { gerarTreinoDia } from "./treino-gerado.ts";
import type { TreinoGerado } from "./treino-gerado.ts";

export type IdEtapaProfunda = "rotina" | "historico" | "volume" | "cuidados" | "escolha" | "pronto";
export interface EtapaProfunda { id: IdEtapaProfunda; titulo: string; achado: string }
export const ETAPAS_PROFUNDAS: readonly { id: IdEtapaProfunda; titulo: string }[] = [
  { id: "rotina", titulo: "Vendo sua rotina" },
  { id: "historico", titulo: "Observando o que você já treina" },
  { id: "volume", titulo: "Conferindo o volume por músculo" },
  { id: "cuidados", titulo: "Respeitando seus cuidados" },
  { id: "escolha", titulo: "Escolhendo os exercícios" },
  { id: "pronto", titulo: "Tudo pronto" },
];

export interface EntradaProfunda {
  perfil: PerfilGerador;
  /** dia do treino (YYYY-MM-DD) */
  dia: string;
  /** hoje (YYYY-MM-DD): fim da janela do histórico e início da semana que ainda vem */
  hoje: string;
  /** id da conta: só entra na semente (hash), nunca em texto */
  usuario: string;
  dados?: DadosHistorico;
}
export interface TreinoProfundo { treino: TreinoGerado | null; etapas: EtapaProfunda[]; historico: HistoricoGeracao; descontado: boolean }

/** Códigos do validador que olham a semana inteira: com a semana já em andamento, o que foi feito cobre esses. */
const SEMANAIS = new Set(["volume_min", "frequencia", "fora"]);
const dowDe = (d: string) => DOWS[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7] as Dow;
const dowIdx = (d: string) => DOWS.indexOf(d as Dow);
const setsDe = (itens: readonly PlanItem[], m?: MuscleId) => itens.filter((i) => !m || i.muscle === m).reduce((a, i) => a + i.sets, 0);
const minusc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Minutos do dia: com ≥ SESSOES_MIN_DURACAO sessões válidas, min(minutos do perfil, média real + 10%), nunca abaixo de
 *  MINUTOS_MIN; com menos sessões, os minutos do perfil. */
export function minutosDoDia(minutosPerfil: number, h: Pick<HistoricoGeracao, "duracaoMin" | "sessoesValidas">): number {
  if (h.sessoesValidas < SESSOES_MIN_DURACAO || h.duracaoMin == null) return minutosPerfil;
  return Math.max(MINUTOS_MIN, Math.min(minutosPerfil, Math.round(h.duracaoMin * (1 + FOLGA_DURACAO))));
}

/** Séries do dia por músculo depois do que a semana já fez: o que falta dividido pelas sessões que ainda vêm,
 *  2× antes do volume (sem a 2ª sessão, fica o mínimo) e nunca acima da régua do dia (não compensa dobrado). */
export function alvoDoDia(g: TreinoGerado, h: HistoricoGeracao, hoje: string): Partial<Record<MuscleId, number>> {
  const fx = faixasSemana(g.perfil);
  const desde = dowIdx(dowDe(hoje));
  const out: Partial<Record<MuscleId, number>> = {};
  for (const m of new Set(g.dia.itens.map((i) => i.muscle))) {
    const regua = setsDe(g.dia.itens, m), f = fx.musculos[m];
    const restantes = Math.max(1, f.sessoes.filter((d) => dowIdx(d) >= desde).length);
    const falta = f.series - (h.semanaFeito[m] ?? 0);
    let alvo = falta > 0 ? Math.ceil(falta / restantes) : 0;
    if ((h.semanaFreq[m] ?? 0) < FREQ_MIN) alvo = Math.max(alvo, Math.min(FREQ_MIN, regua));
    out[m] = Math.min(regua, alvo);
  }
  return out;
}

/** Corta séries do dia até o alvo de cada músculo (tira do último exercício do músculo primeiro). */
function cortar(dia: DiaGerado, alvo: Partial<Record<MuscleId, number>>): DiaGerado {
  const sobra: Partial<Record<MuscleId, number>> = {};
  for (const m of Object.keys(alvo) as MuscleId[]) sobra[m] = setsDe(dia.itens, m) - (alvo[m] ?? 0);
  const itens = [...dia.itens].reverse().map((i) => {
    const corta = Math.min(i.sets, Math.max(0, sobra[i.muscle] ?? 0));
    sobra[i.muscle] = (sobra[i.muscle] ?? 0) - corta;
    return { ...i, sets: i.sets - corta };
  }).reverse().filter((i) => i.sets > 0);
  return { ...dia, itens };
}

function etapas(p: PerfilGerador, h: HistoricoGeracao, treino: TreinoGerado | null, alvoDia: Partial<Record<MuscleId, number>>, minutosPerfil: number): EtapaProfunda[] {
  const achado: Record<IdEtapaProfunda, string> = { rotina: "", historico: "", volume: "", cuidados: "", escolha: "", pronto: "" };
  // rotina
  const inicio = h.treinos7d ? `${plural(h.treinos7d, "treino", "treinos")} na última semana` : h.pausa ? "Voltando de uma pausa" : h.duracaoMin ? "Nenhum treino na última semana" : null;
  if (!inicio) achado.rotina = `Primeiro treino por aqui · ${plural(p.dias.length || p.diasMeta || 0, "dia", "dias")} de ${p.minutos} min no seu cadastro`;
  else achado.rotina = inicio + (h.duracaoMin ? ` · ${h.duracaoMin} min em média` : h.pausa ? " · volume um pouco menor" : "")
    + (p.minutos < minutosPerfil ? ` · treino de ${p.minutos} min` : "");
  // historico
  const nomes = h.ranking.slice(0, 2).map((r) => minusc(EXERCISE_BY_ID[r.id].nm));
  if (nomes.length) achado.historico = `Mais feitos: ${nomes.join(", ")}`;
  else if (h.baseDias) achado.historico = `Partindo de ${plural(h.baseDias, "treino salvo", "treinos salvos")} seu e da IA`;
  else achado.historico = `Sem histórico ainda · seguindo o objetivo: ${minusc(metodoDoObjetivo(p.objetivo).nome)}`;
  // volume: a 1ª prioridade que o dia treina (ou o músculo com mais séries no dia)
  if (treino) {
    const ms = [...new Set(treino.dia.itens.map((i) => i.muscle))];
    const m = p.prioridades.find((x) => ms.includes(x)) ?? ms.sort((a, b) => setsDe(treino.dia.itens, b) - setsDe(treino.dia.itens, a))[0]
      ?? p.prioridades.find((x) => (alvoDia[x] ?? -1) === 0);
    const f = m ? faixasSemana(treino.perfil).musculos[m] : null;
    achado.volume = m && f ? `${MUSCLES[m].nm}: ${h.semanaFeito[m] ?? 0} de ${f.series} séries` : "Volume da semana conferido";
  } else achado.volume = "Volume da semana conferido";
  // cuidados: só a contagem, nunca o nome da dor
  const nd = p.dores?.length ?? 0, ne = p.evitar?.length ?? 0;
  achado.cuidados = nd ? plural(nd, "cuidado aplicado", "cuidados aplicados") : ne ? plural(ne, "exercício evitado", "exercícios evitados") : "Nenhum cuidado registrado";
  // escolha e pronto
  if (treino) {
    const itens = treino.dia.itens;
    const conhecidos = itens.filter((i) => h.ranking.some((r) => r.id === i.exerciseId) || h.base[i.exerciseId]).length;
    achado.escolha = conhecidos ? `${plural(itens.length, "exercício", "exercícios")} · ${conhecidos} que você já faz` : `${plural(itens.length, "exercício", "exercícios")} para o seu objetivo`;
    const r = resumirDia({ items: itens, prehab: [] });
    achado.pronto = `${r.setsTotal} séries · cerca de ${r.estMinutes} min`;
  } else {
    achado.escolha = "Nenhuma combinação válida com a academia de hoje";
    achado.pronto = "Não deu para montar um treino válido";
  }
  return ETAPAS_PROFUNDAS.map((e) => ({ id: e.id, titulo: e.titulo, achado: achado[e.id].slice(0, 90) }));
}

/** O treino do dia com tudo o que o app sabe da pessoa, e as 6 etapas com os achados reais (contrato no topo do arquivo). */
export function gerarTreinoProfundo(e: EntradaProfunda): TreinoProfundo {
  const h = historicoGeracao(e.dados ?? {}, e.hoje);
  const perfil: PerfilGerador = { ...e.perfil, minutos: minutosDoDia(e.perfil.minutos, h), historico: h, semente: sementeDe(e.usuario, e.dia) };
  const g = gerarTreinoDia(perfil, dowDe(e.dia));
  let treino = g, descontado = false, alvo: Partial<Record<MuscleId, number>> = {};
  if (g) {
    alvo = alvoDoDia(g, h, e.hoje);
    const dia = cortar(g.dia, alvo);
    const mudou = setsDe(dia.itens) !== setsDe(g.dia.itens);
    if (mudou && dia.itens.length) {
      const semana = { dias: g.semana.dias.map((d) => (d.dow === dia.dow ? dia : d)) };
      // o dia descontado passa pelas mesmas regras (menos as da semana inteira, que o já feito cobre); senão fica a régua
      if (!validarSemana(semana, g.perfil).some((v) => !SEMANAIS.has(v.codigo))) { treino = { ...g, dia }; descontado = true; }
    }
  }
  return { treino, etapas: etapas(perfil, h, treino, alvo, e.perfil.minutos), historico: h, descontado };
}
