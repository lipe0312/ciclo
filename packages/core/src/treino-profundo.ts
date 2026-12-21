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
import { MINUTOS_MIN, cortarDia, faixasSemana, gerarSemana, validarSemana } from "./gerador.ts";
import type { DiaGerado, PerfilGerador, SemanaGerada } from "./gerador.ts";
import { CODIGOS_SEMANAIS, FOLGA_DURACAO, SESSOES_MIN_DURACAO, historicoGeracao, sementeDe } from "./historico-geracao.ts";
import type { DadosHistorico, HistoricoGeracao } from "./historico-geracao.ts";
import { metodoDoObjetivo } from "./contexto-metodo.ts";
import { LEVE_RIR, resumirDia } from "./plan-day.ts";
import type { PlanItem } from "./plan-day.ts";
import { DOWS } from "./semana.ts";
import type { Dow } from "./semana.ts";
import { perfilComDia } from "./treino-gerado.ts";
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
/** #605 respostas do "Gerar outro" que viram restrição extra (ocupados e estilo entram no perfil antes; aqui só o leve). */
export interface RestricoesProfundas { leve?: boolean }
export interface TreinoProfundo { treino: TreinoGerado | null; etapas: EtapaProfunda[]; historico: HistoricoGeracao; descontado: boolean; leve: boolean }

export const ACHADO_SESSAO_LEVE = "Volume da semana já batido · sessão leve";
const dowDe = (d: string) => DOWS[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7] as Dow;
const setsDe = (itens: readonly PlanItem[], m?: MuscleId) => itens.filter((i) => !m || i.muscle === m).reduce((a, i) => a + i.sets, 0);
const minusc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Minutos do dia: com ≥ SESSOES_MIN_DURACAO sessões válidas, min(minutos do perfil, média real + 10%), nunca abaixo de
 *  MINUTOS_MIN; com menos sessões, os minutos do perfil. */
export function minutosDoDia(minutosPerfil: number, h: Pick<HistoricoGeracao, "duracaoMin" | "sessoesValidas">): number {
  if (h.sessoesValidas < SESSOES_MIN_DURACAO || h.duracaoMin == null) return minutosPerfil;
  return Math.max(MINUTOS_MIN, Math.min(minutosPerfil, Math.round(h.duracaoMin * (1 + FOLGA_DURACAO))));
}

function etapas(p: PerfilGerador, h: HistoricoGeracao, treino: TreinoGerado | null, sessaoLeve: boolean, minutosPerfil: number): EtapaProfunda[] {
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
    const m = p.prioridades.find((x) => ms.includes(x)) ?? ms.sort((a, b) => setsDe(treino.dia.itens, b) - setsDe(treino.dia.itens, a))[0];
    const f = m ? faixasSemana(treino.perfil).musculos[m] : null;
    achado.volume = sessaoLeve ? ACHADO_SESSAO_LEVE : m && f ? `${MUSCLES[m].nm}: ${h.semanaFeito[m] ?? 0} de ${f.series} séries` : "Volume da semana conferido";
  } else achado.volume = "Volume da semana conferido";
  // cuidados: só a contagem, nunca o nome da dor
  const nd = (p.dores?.length ?? 0) + (p.saude?.length ?? 0), ne = p.evitar?.length ?? 0; // saúde (gestação etc.) também é cuidado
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

const tentar = (p: PerfilGerador) => { try { return gerarSemana(p); } catch { return null; } };
const comDia = (semana: SemanaGerada, dia: DiaGerado) => ({ ...semana, dias: semana.dias.map((d) => (d.dow === dia.dow ? dia : d)) });
const valido = (semana: SemanaGerada, p: PerfilGerador) => !validarSemana(semana, p).some((v) => !CODIGOS_SEMANAIS.includes(v.codigo));

/** Sessão leve (semana já batida): os músculos prioritários do dia da régua (ou todos, sem prioridade no dia), até 2 séries
 *  por músculo, sobrando 3 repetições. Passa pelas regras do dia; senão null. */
function sessaoLeve(regua: DiaGerado, semana: SemanaGerada, p: PerfilGerador): DiaGerado | null {
  const ms = new Set(regua.itens.map((i) => i.muscle));
  const prio = p.prioridades.filter((m) => ms.has(m));
  const escolhidos = new Set(prio.length ? prio : ms);
  const alvo = Object.fromEntries([...ms].map((m) => [m, escolhidos.has(m) ? 2 : 0])) as Partial<Record<MuscleId, number>>;
  const dia = cortarDia(regua, alvo);
  const leve = { ...dia, itens: dia.itens.map((i) => ({ ...i, rir: LEVE_RIR })) };
  return leve.itens.length && valido(comDia(semana, leve), p) ? leve : null;
}

/** O treino do dia com tudo o que o app sabe da pessoa, e as 6 etapas com os achados reais (contrato no topo do arquivo).
 *  O desconto pela semana do plano vem do gerarSemana (com histórico); músculo que já bateu a meta sai do dia; se todos
 *  bateram, sai uma sessão leve (nunca o treino inteiro de novo). `r.leve` ("Gerar outro" → mais leve) põe 3 em reserva. */
export function gerarTreinoProfundo(e: EntradaProfunda, r: RestricoesProfundas = {}): TreinoProfundo {
  const h = historicoGeracao(e.dados ?? {}, e.hoje, e.dia);
  const dow = dowDe(e.dia);
  let perfil = perfilComDia({ ...e.perfil, minutos: minutosDoDia(e.perfil.minutos, h), historico: h, semente: sementeDe(e.usuario, e.dia), diaAlvo: dow }, dow);
  // a régua sem desconto (mesma base, ranking e semente): para saber se descontou e montar a sessão leve
  const semDesconto = (p: PerfilGerador) => tentar({ ...p, historico: { ...p.historico!, semanaFeito: {}, semanaFreq: {} } });
  let regua = semDesconto(perfil);
  let diaRegua = regua?.dias.find((d) => d.dow === dow);
  if (!diaRegua?.itens.length && h.divisaoBase[dow]) {
    // a divisão da base não cabe hoje (aparelho, dor, tempo): volta à divisão da régua
    perfil = { ...perfil, historico: { ...h, divisaoBase: {} } };
    regua = semDesconto(perfil);
    diaRegua = regua?.dias.find((d) => d.dow === dow);
  }
  const semana = tentar(perfil);
  let dia = semana?.dias.find((d) => d.dow === dow) ?? null;
  let leve = false;
  if (semana && diaRegua?.itens.length && !dia?.itens.length) { dia = sessaoLeve(diaRegua, semana, perfil); leve = !!dia; }
  if (dia && r.leve && !leve) dia = { ...dia, itens: dia.itens.map((i) => ({ ...i, rir: LEVE_RIR })) };
  const treino: TreinoGerado | null = semana && dia?.itens.length ? { perfil, semana: comDia(semana, dia), dia } : null;
  const descontado = !!treino && !!diaRegua && setsDe(treino.dia.itens) !== setsDe(diaRegua.itens);
  return { treino, etapas: etapas(perfil, h, treino, leve, e.perfil.minutos), historico: h, descontado, leve };
}
