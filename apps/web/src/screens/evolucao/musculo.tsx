// #424 Evolução › Músculos (#evolucao/musculo[/<músculo>]): lista (uma linha por músculo: séries no período contra a meta proporcional, média por
// semana, 1ª e 2ª vez, tendência do e1RM), "Ver no mapa" (corpo Esporo pintado pela média semanal do período, 4 degraus com legenda) e a página
// de detalhe (séries por barra, e1RM por exercício). #610 Tudo segue o período escolhido (Semana a Tudo, como as outras abas): o dado é o mesmo
// `EvolucaoView` (`musculos`), sem consulta por músculo. No computador: lista à esquerda e detalhe à direita (§12.1).
// `Exercicio` (último treino série a série, do aparelho) continua exportado: o Detalhe do exercício, no Treino, usa.
import { useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { degrauNoPeriodo, musculoDaRegiao, parearSeries, recordesPorSemana, regioesDoMusculo, tendenciaComBase, tendenciaE1rm, ultimosTreinos } from "@ciclo/core/evolucao-musculo";
import type { TendenciaE1rm, TreinoMusculo } from "@ciclo/core/evolucao-musculo";
import type { EvolucaoView, MusculoEvo } from "@ciclo/core/evolucao";
import { C, S, calc } from "../../lib/store/index.ts";
import { EXB, lugarAtual, mName, nomeLugar } from "../../lib/store/regras.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha as LinhaLista } from "../../lib/ui/linha.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { SemFoto } from "../../lib/sem-foto/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { go } from "../../lib/roteador/index.ts";
import { fmt } from "../../lib/util.ts";
import { CartaoGrafico, BarraDuasVezes, Linha } from "../../lib/grafico/solido.tsx";
import { BarrasPareadas } from "../../lib/grafico/pareadas.tsx";
import { Sparkline } from "../../lib/grafico/sparkline.tsx";
import { CorpoEsporo } from "../../lib/mapa-corpo/esporo.tsx";
import type { VistaFig } from "../../lib/mapa-corpo/esporo.tsx";
import { nomeExercicio } from "./estado.ts";
import { diaMes } from "./datas.ts";
import { FaixaFantasma, VazioGrafico } from "./vazio.tsx";
import { GRUPO_NM, Metrica, diasDe, faixa, pl, rotLongo, val } from "./metrica.tsx";

type M = C.MuscleId;
const sing = (n: number, a: string, b: string) => (n === 1 ? a : b);
const estadoTend = (t: TendenciaE1rm) => (t.tipo === "subiu" ? "feito" : t.tipo === "caiu" ? "atencao" : "info") as "feito" | "atencao" | "info";
/** O que a linha diz do período: o total contra a meta proporcional (a Semana usa a semana inteira) e, fora da Semana, a média por semana. */
const resumoTxt = (l: MusculoEvo) => l.total === 0 ? "sem séries no período"
  : `${l.total}${l.metaPeriodo > 0 ? ` de ${l.metaPeriodo}` : ""} ${sing(l.metaPeriodo > 0 ? l.metaPeriodo : l.total, "série", "séries")}`;
const mediaTxt = (l: MusculoEvo) => l.mediaSemanal == null || l.semanas === 1 ? "" : `Média de ${fmt(l.mediaSemanal, 1)} por semana${l.meta > 0 ? ` (meta ${l.meta})` : ""}`;
/** #587 "subiu/caiu X%" só com série no período; sem série, o convite (e nada de %); com 1 só medida, "ainda sem base para comparar". */
function DicaTend({ l }: { l: MusculoEvo }) {
  const t = tendenciaComBase(tendenciaE1rm(l.e1rm[0]?.s.baldes ?? []), l.total);
  return t ? <Dica estado={estadoTend(t)} as="span">{t.texto}</Dica> : <Dica estado="info" as="span">Sem séries no período; faça a 1ª para a curva sair do lugar</Dica>;
}

/** Lista ou mapa: trocar o período recarrega a tela (monta de novo), então a escolha fica fora do componente e vale a sessão inteira. */
let modoEscolhido: "lista" | "mapa" = "lista";
export default function Musculos({ id, v, cab, notas, filtrosDetalhe, periodo, rotaMusculo }: { id: string | undefined; v: EvolucaoView; cab: ComponentChildren; notas: ComponentChildren; filtrosDetalhe: ComponentChildren; periodo: string; rotaMusculo: (m: string) => string }) {
  const [modo, setModo0] = useState<"lista" | "mapa">(modoEscolhido);
  const temMeta = v.musculos.linhas.some((l) => l.meta > 0); // #667 só a Semana tem meta
  const topo = Math.max(...v.musculos.linhas.map((l) => l.primeira + l.segunda)); // sem meta, as barras se comparam entre si
  const setModo = (m: "lista" | "mapa") => { modoEscolhido = m; setModo0(m); };
  const j = v.janela, linhas = v.musculos.linhas;
  const kicker = <p class="kicker mu-k num">{periodo} · {faixa(j.inicio, j.ate)} · séries {GRUPO_NM[j.grupo]}</p>;
  if (!v.baldes.length) return <>{cab}<Cartao cls="vz-card vz-pagina"><VazioGrafico titulo="Seus músculos começam aqui" convite="Faça o 1º treino: cada músculo ganha a barra de 1ª e 2ª vez e a curva da força."
    meta="meta de séries por semana" acao={{ label: "Ver o Treino de hoje", href: "#treino" }} /></Cartao></>;
  if (!v.musculos.temDados) return <>{cab}{notas}<Cartao cls="vz-card vz-pagina"><VazioGrafico titulo="Sem séries neste período" convite="Escolha um período maior ou faça o próximo treino: as séries de cada músculo aparecem aqui."
    meta="meta de séries por semana" acao={{ label: "Ver o Treino de hoje", href: "#treino" }} /></Cartao></>;
  const aberto = id && linhas.some((l) => l.muscle === id) ? id : null, sel = linhas.find((l) => l.muscle === (aberto ?? linhas[0].muscle))!;
  return <div class="mu" data-aberto={aberto ? "" : undefined}>
    <section class="mu-mestre" aria-label="Músculos">
      {cab}{notas}
      {kicker}
      <div class="mu-barra">
        <Botao onClick={() => setModo(modo === "lista" ? "mapa" : "lista")} aria-pressed={modo === "mapa"}><Icon id={modo === "lista" ? "body" : "grid"} />{modo === "lista" ? "Ver no mapa" : "Ver em lista"}</Botao>
        {modo === "lista" && <p class="gr-leg tiny" aria-label="Legenda"><span><i class="gr-lg s1" aria-hidden="true" />1ª vez</span><span><i class="gr-lg s2" aria-hidden="true" />2ª vez</span>{temMeta && <span><i class="gr-lg meta" aria-hidden="true" />meta</span>}</p>}
      </div>
      {modo === "lista"
        ? <ul class="mu-lista">{linhas.map((l) => <li key={l.muscle}><Cartao cls={`mu-lin${l.muscle === sel.muscle ? " atual" : ""}`}>
          <LinhaLista alta href={rotaMusculo(l.muscle)} atual={l.muscle === aberto} titulo={mName(l.muscle)} sub={<span class="num">{resumoTxt(l)}</span>}
            valor={l.e1rm[0] && l.total > 0 ? <span class="mu-spark"><Sparkline values={l.e1rm[0].s.baldes.slice(-12)} label={`e1RM de ${nomeExercicio(l.e1rm[0].exerciseId)}`} unit=" kg" /></span> : undefined}>
            {l.total > 0 ? <BarraDuasVezes primeira={l.primeira} segunda={l.segunda} meta={l.meta} topo={temMeta && C.doPlano(l.muscle as M) ? undefined : topo} /> : <FaixaFantasma semMeta={!temMeta} />}
            {mediaTxt(l) && <p class="tiny sub num mu-media">{mediaTxt(l)}</p>}
            <DicaTend l={l} />
          </LinhaLista></Cartao></li>)}</ul>
        : <Mapa linhas={linhas} temMeta={temMeta} rotaMusculo={rotaMusculo} />}
    </section>
    <section class={`mu-detalhe${aberto ? " aberto" : ""}`} aria-label={`Detalhe: ${mName(sel.muscle)}`}><Detalhe key={sel.muscle} v={v} l={sel} periodo={periodo} filtros={filtrosDetalhe} /></section>
  </div>;
}

// ---------- Ver no mapa ----------
const DEGRAUS = ["sem séries", "até metade da meta", "mais da metade", "meta batida"];
const DEGRAUS_REC = ["sem séries", "até metade do recomendado", "mais da metade", "no recomendado"];
/** Frente e Costas lado a lado (uma figura por lado, cada uma com o próprio toque); a lista completa é o "Ver em lista" (a cor não é o único sinal: cada músculo tem nome e valor lá).
 *  #610 A cor é a média semanal do período contra a meta semanal (a mesma conta da barra da lista); #703 com série no período, nunca apagado.
 *  #667 Sem meta (períodos com semanas passadas), a referência é o alvo recomendado de hoje, escrito assim: não diz se a meta de então foi batida. */
function Mapa({ linhas, temMeta, rotaMusculo }: { linhas: MusculoEvo[]; temMeta: boolean; rotaMusculo: (m: string) => string }) {
  const dor: Record<string, number> = {};
  const rec = temMeta ? null : C.weeklyTargets(calc().level, S.profile.priorities), base = rec ? DEGRAUS_REC : DEGRAUS;
  // #692 músculo sem meta (antebraço) que teve série pinta no 1º degrau, e a legenda diz isso só quando ele está no mapa
  const degraus = linhas.some((l) => l.total > 0 && !C.doPlano(l.muscle as M)) ? base.map((t, i) => (i === 1 ? `${t} (ou músculo sem meta)` : t)) : base;
  for (const l of linhas) { const d = degrauNoPeriodo(l.muscle as M, l.total, l.mediaSemanal ?? 0, rec ? rec[l.muscle as M] : l.meta); if (d) for (const id of regioesDoMusculo(l.muscle as M)) dor[id] = d; }
  const abrir = (ids: string[]) => { const m = ids.map(musculoDaRegiao).find((x): x is M => !!x && linhas.some((l) => l.muscle === x)); if (m) go(rotaMusculo(m)); };
  const rotulo = (lado: string) => `Corpo, ${lado}, pintado pela média semanal de séries do período contra ${rec ? "o recomendado para você hoje" : "a meta"}; toque num músculo para abrir. Ver em lista escreve cada valor`;
  return <Cartao cls="mu-mapa-c">
    <div class="mu-mapa-figs">{(["frente", "costas"] as VistaFig[]).map((lado) =>
      <CorpoEsporo key={lado} vistas={[lado]} dor={dor} legenda cls="mu-mapa" nivel={(d) => degraus[d]} rotulo={rotulo(lado)} onEscolha={(e) => abrir(e.tipo === "um" ? [e.id] : e.tipo === "seletor" ? e.ids : [])} />)}</div>
    <div class="mu-leg-l"><span>{rec ? "média de séries por semana no período, contra o recomendado para você hoje:" : "média de séries por semana no período, de pouco a na meta:"}</span>
      <ul class="mu-leg" aria-label="Legenda do mapa">{degraus.map((t, i) => <li key={t}><i class={`mu-sw d${i}`} aria-hidden="true" /><span>{t}</span></li>)}</ul></div>
    <p class="sub small mu-dica"><Icon id="info" />Toque num músculo para abrir a evolução dele.</p>
  </Cartao>;
}

// ---------- página de detalhe ----------
/** As sessões do aparelho para o exercício (o que o app guardou do último treino de cada academia). */
function sessoesDe(exId: string): C.SessaoLugar[] {
  const lista = (C.historicoPorLocal(exId, S.personalizados) ? S.historyGym : S.historyRecent)[exId];
  if (lista) return lista;
  // demonstração / 1ª vez: só o que o aparelho tem. Máquina e polia não dizem de que academia vieram: ficam sem academia (a tela avisa que é de outra), nunca como "daqui"
  const u = S.history[exId]?.length ? S.history[exId] : null, porLocal = C.historicoPorLocal(exId, S.personalizados);
  return [...(u ? [u] : []), ...(S.past[exId] ?? []).filter((x) => x.length)].map((sets, i): C.SessaoLugar => ({ gymId: porLocal ? null : lugarAtual(), startedAt: 1e9 - i, sets }));
}
const kg = (n: number) => `${fmt(n, Number.isInteger(n) ? 0 : 1)} kg`;

function Detalhe({ v, l, periodo, filtros }: { v: EvolucaoView; l: MusculoEvo; periodo: string; filtros: ComponentChildren }) {
  const j = v.janela, nome = mName(l.muscle), semanal = j.grupo === "semana", nada = l.total === 0;
  const falta2 = j.periodo === "semana" && l.total > 0 && l.segunda === 0 && l.meta >= 8; // só 1 dia de treino na semana: o plano pede 2
  const resumo = `${l.total} ${sing(l.total, "série", "séries")} no período${l.mediaSemanal != null ? `, média de ${fmt(l.mediaSemanal, 1)} por semana` : ""}${l.meta > 0 ? `; o plano pede ${l.meta} por semana` : ""}.`;
  // os exercícios do músculo: os com e1RM no período e os que o aparelho já tem no histórico (até 2)
  const exercicios = [...l.e1rm.map((e) => e.exerciseId), ...Object.keys(S.history).filter((id) => EXB[id]?.m === l.muscle)].filter((id, i, a) => a.indexOf(id) === i).slice(0, 2);
  return <>
    {filtros}
    <header class="mu-cab"><p class="kicker num">{periodo} · {faixa(j.inicio, j.ate)} · {nomeLugar(lugarAtual())}</p><h2 class="mu-h">{nome}</h2></header>
    <div class="mu-cartoes">
      <Metrica v={v} titulo="Séries" sub={nada ? undefined : l.metaPeriodo > 0 ? `meta do período: ${l.metaPeriodo}` : undefined} valor={`${l.total} ${sing(l.total, "série", "séries")}`} s={l.s} un={["série", "séries"]} unit=" séries"
        grafico="colunas" meta={semanal && l.meta > 0 ? l.meta : undefined} metaTxt={`meta de ${l.meta} séries por semana`} cob={diasDe} cobNaBarra={false} cobLeg="dias com registro / dias" resumo={resumo}
        convite={`Faça a 1ª série de ${nome.toLowerCase()} neste período para ver a curva.`}
        extra={<>{l.mediaSemanal != null && <p class="small num evo-mt"><b>{fmt(l.mediaSemanal, 1)}</b> séries por semana · 1ª vez {fmt(l.primeira, 1)} · 2ª vez {fmt(l.segunda, 1)}</p>}
          {falta2 && <Dica estado="atencao" role="status">Só 1 vez nesta semana; o plano pede 2.</Dica>}</>} />
      {l.e1rm.map((e) => <Metrica key={e.exerciseId} v={v} titulo={`Força: ${nomeExercicio(e.exerciseId)}`} sub="e1RM · melhor do período" valor={val(e.s.valor, 1, " kg")} s={e.s} un={["kg", "kg"]} casas={1} unit=" kg"
        grafico="linha" cob={(c) => `${c.registrados} ${pl(c.registrados, "treino", "treinos")}`}
        resumo={`O número grande é o melhor do período; cada ponto da linha, o melhor ${j.grupo === "mes" ? "do mês" : j.grupo === "semana" ? "da semana" : "do dia"}. e1RM = carga máxima estimada para 1 repetição (Epley).`}
        extra={e.recorde ? <p class="evo-mt"><span class="badge ok"><Icon id="check" />recorde de todos os tempos</span></p> : null} />)}
      {exercicios.map((ex, k) => <UltimoTreino key={ex} v={v} id={ex} musculo={l.muscle} ordem={k + 2} />)}
      {!l.e1rm.length && !exercicios.length && <Cartao><p class="small sub" role="status">A força aparece depois de 2 semanas com o mesmo exercício de {nome.toLowerCase()}.</p><Botao v="texto" href="#treino">Ver o Treino de hoje</Botao></Cartao>}
    </div>
  </>;
}

/** #610 A carga da melhor série (por barra do período, do aparelho) e o último treino série a série: o que o cartão de força não tem. Convive com o `Metrica` do e1RM. */
function UltimoTreino({ v, id, musculo, ordem }: { v: EvolucaoView; id: string; musculo: string; ordem: number }) {
  const nome = nomeExercicio(id), j = v.janela, t = ultimosTreinos(id, sessoesDe(id), lugarAtual(), S.personalizados);
  const rot = v.baldes.map((b) => b.rotulo), longos = v.baldes.map((b) => rotLongo(b, j.grupo));
  const carga: (number | null)[] = v.baldes.map(() => null);
  for (const tr of [t.ultimo, t.anterior]) {
    const i = tr?.dia ? v.baldes.findIndex((b) => tr.dia! >= b.inicio && tr.dia! <= b.fim) : -1;
    if (tr?.melhor && i >= 0) carga[i] = Math.max(carga[i] ?? 0, tr.melhor.kg);
  }
  const comCarga = carga.filter((x) => x != null).length >= 2, par = t.ultimo ? parearSeries(t.ultimo, t.anterior) : null;
  const melhor = t.ultimo?.melhor ? `${kg(t.ultimo.melhor.kg)} × ${t.ultimo.melhor.reps}` : "—";
  const tabela = comCarga ? { legenda: `${nome}: carga da melhor série por ${j.grupo === "dia" ? "dia" : j.grupo === "semana" ? "semana" : "mês"}`, colunas: ["Período", "Carga"],
    linhas: longos.flatMap((lg, i) => (carga[i] == null ? [] : [[lg, kg(carga[i]!)]])) } : undefined;
  return <CartaoGrafico cls="mu-exc" titulo={`Último treino: ${nome}`} valor={t.ultimo?.melhor ? melhor : undefined} sub={t.ultimo?.melhor ? "melhor série do último treino" : undefined} nome={`o último treino de ${nome}`} ordem={ordem}
    tabela={tabela}
    depois={<>
      {par && t.ultimo && <BarrasPareadas linhas={par.linhas} nome={`Último treino de ${nome}, série a série`} rotuloAtual={t.ultimo.dia ? diaMes(t.ultimo.dia) : "último"}
        rotuloAnterior={t.anterior ? (t.anterior.dia ? diaMes(t.anterior.dia) : "anterior") : undefined}
        cabecalho={par.tendencia.tipo !== "sem" ? <Dica estado={estadoTend(par.tendencia)} as="span">volume {par.tendencia.texto}</Dica> : undefined} />}
      {!t.ultimo && <p class="small sub" role="status">{t.origem === "outra" ? `${C.AVISO_OUTRA_ACADEMIA}. As cargas de outra academia não entram aqui.` : "Sem treino registrado deste exercício ainda."}</p>}
      {t.ultimo && <p class="tiny sub">{nomeLugar(t.ultimo.gymId)}{t.ultimo.melhor?.e1rm != null ? ` · melhor série e1RM ${fmt(t.ultimo.melhor.e1rm, 1)} kg` : ""}</p>}
    </>}>
    <div class="mu-exfig"><SemFoto size={56} /><span class="sub small">{mName(musculo)}</span></div>
    {comCarga && <><p class="sub small">Carga da melhor série, em kg</p><Linha values={carga} rotulos={rot} rotulosLongos={longos} nome={`${nome}, carga da melhor série`} unit=" kg" semArea /></>}
  </CartaoGrafico>;
}

/** #528 UM cartão por exercício: e1RM (com miniatura), carga da melhor série e o último treino em barras pareadas. #430 também é o "Suas cargas" do detalhe do exercício (D-02 §6). */
export function Exercicio({ v, id, rot, longos, ordem, musculo, semBase = false }: { v: C.HomeView; id: string; rot: string[]; longos: string[]; ordem: number; musculo: M; /** #587 sem série do músculo na semana: nada de "subiu/caiu X%" */ semBase?: boolean }) {
  const nome = nomeExercicio(id), chave = (v.series.e1rmTodos ?? v.series.e1rm).find((e) => e.exerciseId === id), n = rot.length, sem = v.series.semanas;
  const gym = lugarAtual(), t = ultimosTreinos(id, sessoesDe(id), gym, S.personalizados); // o boot guarda só as últimas sessões: o recorde do último treino não é decidido aqui
  const serie = chave?.serie.slice(-n) ?? [], rec = chave ? recordesPorSemana(chave.serie).slice(-n) : [], tend = tendenciaE1rm(serie);
  // o valor grande é o do último e1RM medido, com a semana dele escrita (nunca a da semana passada como "desta semana")
  let iUlt = -1; chave?.serie.forEach((x, i) => { if (x != null) iUlt = i; });
  const dessa = iUlt === (chave?.serie.length ?? 0) - 1, quando = dessa ? "e1RM desta semana" : `e1RM da semana de ${iUlt >= 0 && sem[iUlt] ? diaMes(sem[iUlt]) : "?"}`;
  // carga da melhor série: um gráfico à parte (nunca dois eixos). O aparelho guarda só o último treino e o anterior.
  const semana = (dia: string | null) => { let i = -1; if (dia) sem.forEach((s, k) => { if (s <= dia) i = k; }); return i < 0 ? -1 : i - (sem.length - n); };
  const carga: (number | null)[] = rot.map(() => null);
  for (const tr of [t.ultimo, t.anterior]) { const i = tr ? semana(tr.dia) : -1; if (tr?.melhor && i >= 0 && i < n) carga[i] = Math.max(carga[i] ?? 0, tr.melhor.kg); }
  const comCarga = carga.filter((x) => x != null).length >= 2, melhorTxt = (tr: TreinoMusculo | null) => (tr?.melhor ? `${kg(tr.melhor.kg)} × ${tr.melhor.reps}` : "—");
  const temE1 = !!chave && iUlt >= 0, par = t.ultimo ? parearSeries(t.ultimo, t.anterior) : null;
  // o botão de tabela existe quando há algum gráfico no cartão (e1RM e/ou carga por semana); cada gráfico tem os mesmos números na tabela
  const colunas = ["Semana", ...(temE1 ? ["e1RM"] : []), ...(comCarga ? ["Carga"] : [])];
  const tabela = temE1 || comCarga ? { legenda: `${nome}: ${temE1 && comCarga ? "e1RM e carga da melhor série" : temE1 ? "e1RM" : "carga da melhor série"} por semana`, colunas,
    linhas: longos.flatMap((lg, i) => (serie[i] == null && carga[i] == null ? [] : [[lg, ...(temE1 ? [serie[i] == null ? "sem registro" : `${fmt(serie[i]!, 1)} kg${rec[i] ? " · recorde" : ""}`] : []), ...(comCarga ? [carga[i] == null ? "—" : kg(carga[i]!)] : [])]])) } : undefined;
  return <CartaoGrafico cls="mu-exc" titulo={nome} valor={temE1 ? `${fmt(chave!.serie[iUlt]!, 1)} kg` : undefined} sub={temE1 ? quando : melhorTxt(t.ultimo)} nome={`os números de ${nome}`} ordem={ordem}
    antes={temE1 && !semBase ? <Dica estado={estadoTend(tend)} as="span">{tend.texto}</Dica> : null} tabela={tabela}
    depois={<>
      {par && t.ultimo && <BarrasPareadas linhas={par.linhas} nome={`Último treino de ${nome}, série a série`} rotuloAtual={t.ultimo.dia ? diaMes(t.ultimo.dia) : "último"}
        rotuloAnterior={t.anterior ? (t.anterior.dia ? diaMes(t.anterior.dia) : "anterior") : undefined}
        cabecalho={par.tendencia.tipo !== "sem" ? <Dica estado={estadoTend(par.tendencia)} as="span">volume {par.tendencia.texto}</Dica> : undefined} />}
      {!t.ultimo && <p class="small sub" role="status">{t.origem === "outra" ? `${C.AVISO_OUTRA_ACADEMIA}. As cargas de outra academia não entram aqui.` : "Sem treino registrado deste exercício ainda."}</p>}
      {t.ultimo && <p class="tiny sub">{nomeLugar(t.ultimo.gymId)}{t.ultimo.melhor?.e1rm != null ? ` · melhor série e1RM ${fmt(t.ultimo.melhor.e1rm, 1)} kg` : ""}</p>}
    </>}>
    <div class="mu-exfig"><SemFoto size={56} /><span class="sub small">{mName(musculo)}</span></div>
    {temE1 && <>
      <p class="sub small">e1RM em kg · <svg class="gr-lg-rec" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" /></svg> = recorde</p>
      <Linha values={serie} rotulos={rot} rotulosLongos={longos} nome={`${nome}, e1RM`} unit=" kg" recordes={rec} semArea /></>}
    {t.ultimo?.melhor && <p class="sub small">Carga da melhor série · {melhorTxt(t.ultimo)} no último treino</p>}
    {comCarga && <Linha values={carga} rotulos={rot} rotulosLongos={longos} nome={`${nome}, carga da melhor série`} unit=" kg" semArea />}
  </CartaoGrafico>;
}
