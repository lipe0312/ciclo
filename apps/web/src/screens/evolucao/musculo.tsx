// #424 Evolução › Por músculo (#evolucao/musculo[/<músculo>]): lista (uma linha por músculo, 1ª e 2ª vez, meta, e1RM do principal),
// "Ver no mapa" (corpo Esporo pintado pelo volume da semana, 4 degraus com legenda) e a página de detalhe (séries por semana, e1RM com
// recordes, carga da melhor série e o último treino série a série). No computador: lista à esquerda e detalhe à direita (§12.1).
// Dado: o mesmo da Home/Detalhe do treino (volume e e1RM por semana, `carregarHome`) + o histórico do aparelho (últimos treinos).
import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { degrauMapa, musculoDaRegiao, parearSeries, recordesPorSemana, regioesDoMusculo, resumoMusculo, tendenciaComBase, tendenciaE1rm, ultimosTreinos } from "@ciclo/core/evolucao-musculo";
import type { ResumoMusculo, TendenciaE1rm, TreinoMusculo } from "@ciclo/core/evolucao-musculo";
import { C, S, calc, today } from "../../lib/store/index.ts";
import { EXB, lugarAtual, mName, nomeLugar } from "../../lib/store/regras.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha as LinhaLista } from "../../lib/ui/linha.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { SemFoto } from "../../lib/sem-foto/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { go, href } from "../../lib/roteador/index.ts";
import { fmt } from "../../lib/util.ts";
import { CartaoGrafico, BarraDuasVezes, ColunasEmpilhadas, Linha } from "../../lib/grafico/solido.tsx";
import { BarrasPareadas } from "../../lib/grafico/pareadas.tsx";
import { Sparkline } from "../../lib/grafico/sparkline.tsx";
import { CorpoEsporo } from "../../lib/mapa-corpo/esporo.tsx";
import type { VistaFig } from "../../lib/mapa-corpo/esporo.tsx";
import { H, carregarHome } from "../hoje/estado.ts";
import { nomeExercicio } from "./estado.ts";
import { diaMes, faixaSemana } from "./datas.ts";
import { FaixaFantasma, VazioGrafico } from "./vazio.tsx";

type M = C.MuscleId;
interface Linha1 { m: M; nome: string; r: ResumoMusculo; chave?: C.ExercicioChave; tend: TendenciaE1rm }
const pl = (n: number, a: string, b: string) => (n === 1 ? a : b);
const ROTULO_VEZES: Record<number, string> = { 1: "1×", 2: "2×" };

/** Um músculo por linha: os das prioridades da pessoa primeiro (na ordem em que escolheu), depois todo outro músculo com série registrada. */
function linhasDe(v: C.HomeView): Linha1[] {
  const metas = C.weeklyTargets(calc().level, S.profile.priorities) as Partial<Record<string, number>>, pri = S.profile.priorities as string[];
  const vol = { ...v.series.volumeExtra?.volume, ...v.series.volume }, vol2 = { ...v.series.volumeExtra?.volume2, ...v.series.volume2 };
  const ordem = (m: string) => (pri.indexOf(m) >= 0 ? pri.indexOf(m) : 50 + C.MUSCLE_IDS.indexOf(m as M));
  const chaves = v.series.e1rmTodos ?? v.series.e1rm;
  return C.MUSCLE_IDS.filter((m) => vol[m]).sort((a, b) => ordem(a) - ordem(b)).map((m) => {
    const chave = chaves.find((e) => e.muscle === m);
    return { m, nome: mName(m), chave, tend: tendenciaE1rm(chave?.serie.slice(-6) ?? []),
      r: resumoMusculo({ volume: vol[m]!, volume2: vol2[m], meta: metas[m] ?? 0, inicio: v.series.inicio }) };
  });
}
const rotaMusculo = (m: M) => href("evolucao", ["musculo", m]);
const resumoTxt = (l: Linha1) => `${l.r.total} de ${l.r.meta} ${pl(l.r.meta, "série", "séries")}${l.r.vezes ? ` · ${ROTULO_VEZES[l.r.vezes]}` : l.r.vezes === 0 ? " · sem séries" : ""}`;
/** #587 "subiu/caiu X%" só com série na semana; sem série, o convite (e nada de %); com 1 só medida, "ainda sem base para comparar". */
function DicaTend({ l }: { l: Linha1 }) {
  const t = tendenciaComBase(l.tend, l.r.total);
  return t ? <Dica estado={estadoTend(t)} as="span">{t.texto}</Dica> : <Dica estado="info" as="span">Faça a 1ª série esta semana para a curva sair do lugar</Dica>;
}
const estadoTend = (t: TendenciaE1rm) => (t.tipo === "subiu" ? "feito" : t.tipo === "caiu" ? "atencao" : "info") as "feito" | "atencao" | "info";

export default function Musculos({ id, visoes }: { id: string | undefined; visoes: ComponentChildren }) {
  useEffect(() => { void carregarHome(); }, []);
  const [modo, setModo] = useState<"lista" | "mapa">("lista");
  const v = H.view;
  if (!v) return <>{visoes}{H.erro
    ? <Estado tipo="erro" acao={{ label: "Tentar de novo", onClick: () => void carregarHome(true) }}>Sem conexão ou o servidor não respondeu. Seus registros estão salvos.</Estado>
    : <Esqueleto linhas={4} />}</>;
  const linhas = v.vazio ? [] : linhasDe(v);
  if (!linhas.length) return <>{visoes}<Cartao cls="vz-card vz-pagina"><VazioGrafico titulo="Seus músculos começam aqui" convite="Faça o 1º treino: cada músculo ganha a barra de 1ª e 2ª vez e a curva da força."
    meta="meta de séries por semana" acao={{ label: "Ver o Treino de hoje", href: "#treino" }} /></Cartao></>;
  const ini = faixaSemana(v.series.semanas[v.series.semanas.length - 1] ?? today);
  const aberto = id && linhas.some((l) => l.m === id) ? (id as M) : null, sel = linhas.find((l) => l.m === (aberto ?? linhas[0].m))!;
  return <div class="mu" data-aberto={aberto ? "" : undefined}>
    <section class="mu-mestre" aria-label="Músculos">
      <p class="kicker mu-k">Semana de {ini}</p>
      {visoes}
      <div class="mu-barra">
        <Botao onClick={() => setModo(modo === "lista" ? "mapa" : "lista")} aria-pressed={modo === "mapa"}><Icon id={modo === "lista" ? "body" : "grid"} />{modo === "lista" ? "Ver no mapa" : "Ver em lista"}</Botao>
        {modo === "lista" && <p class="gr-leg tiny" aria-label="Legenda"><span><i class="gr-lg s1" aria-hidden="true" />1ª vez</span><span><i class="gr-lg s2" aria-hidden="true" />2ª vez</span><span><i class="gr-lg meta" aria-hidden="true" />meta</span></p>}
      </div>
      {modo === "lista"
        ? <ul class="mu-lista">{linhas.map((l) => <li key={l.m}><Cartao cls={`mu-lin${l.m === sel.m ? " atual" : ""}`}>
          <LinhaLista alta href={rotaMusculo(l.m)} atual={l.m === aberto} titulo={l.nome} sub={<span class="num">{resumoTxt(l)}</span>}
            valor={l.chave && l.r.total > 0 ? <span class="mu-spark"><Sparkline values={l.chave.serie.slice(-6)} label={`e1RM de ${nomeExercicio(l.chave.exerciseId)}`} unit=" kg" /></span> : undefined}>
            {l.r.total > 0 ? <BarraDuasVezes primeira={l.r.primeira} segunda={l.r.segunda} meta={l.r.meta} /> : <FaixaFantasma />}
            <DicaTend l={l} />
          </LinhaLista></Cartao></li>)}</ul>
        : <Mapa linhas={linhas} />}
    </section>
    <section class={`mu-detalhe${aberto ? " aberto" : ""}`} aria-label={`Detalhe: ${sel.nome}`}><Detalhe key={sel.m} v={v} l={sel} /></section>
  </div>;
}

// ---------- Ver no mapa ----------
const DEGRAUS = ["sem séries", "até metade da meta", "mais da metade", "meta batida"];
/** Frente e Costas lado a lado (uma figura por lado, cada uma com o próprio toque); a lista completa é o "Ver em lista" (a cor não é o único sinal: cada músculo tem nome e valor lá). */
function Mapa({ linhas }: { linhas: Linha1[] }) {
  const dor: Record<string, number> = {};
  for (const l of linhas) { const d = degrauMapa(l.r.total, l.r.meta); if (d) for (const id of regioesDoMusculo(l.m)) dor[id] = d; }
  const abrir = (ids: string[]) => { const m = ids.map(musculoDaRegiao).find((x): x is M => !!x && linhas.some((l) => l.m === x)); if (m) go(rotaMusculo(m)); };
  const rotulo = (lado: string) => `Corpo, ${lado}, pintado pelo volume de séries da semana contra a meta; toque num músculo para abrir. Ver em lista escreve cada valor`;
  return <Cartao cls="mu-mapa-c">
    <div class="mu-mapa-figs">{(["frente", "costas"] as VistaFig[]).map((lado) =>
      <CorpoEsporo key={lado} vistas={[lado]} dor={dor} legenda cls="mu-mapa" nivel={(d) => DEGRAUS[d]} rotulo={rotulo(lado)} onEscolha={(e) => abrir(e.tipo === "um" ? [e.id] : e.tipo === "seletor" ? e.ids : [])} />)}</div>
    <div class="mu-leg-l"><span>séries da semana, de pouco a na meta:</span>
      <ul class="mu-leg" aria-label="Legenda do mapa">{DEGRAUS.map((t, i) => <li key={t}><i class={`mu-sw d${i}`} aria-hidden="true" /><span>{t}</span></li>)}</ul></div>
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

function Detalhe({ v, l }: { v: C.HomeView; l: Linha1 }) {
  const semanas = v.series.semanas, rot = l.r.semanas.map((_, i) => semanas[semanas.length - l.r.semanas.length + i]).map(diaMes), longos = rot.map((r) => `semana de ${r}`);
  const exercicios = [...(v.series.e1rmTodos ?? v.series.e1rm).filter((e) => e.muscle === l.m).map((e) => e.exerciseId),
    ...Object.keys(S.history).filter((id) => EXB[id]?.m === l.m)].filter((id, i, a) => a.indexOf(id) === i).slice(0, 2);
  const falta2 = l.r.vezes === 1;
  const semHistorico = l.r.semanas.every((x) => x.total === 0); // #587 nenhuma série nas últimas semanas: o gráfico fantasma, não colunas de zero
  return <>
    <header class="mu-cab"><p class="kicker">Últimas {l.r.semanas.length} semanas · {nomeLugar(lugarAtual())}</p><h2 class="mu-h">{l.nome}</h2></header>
    <div class="mu-cartoes">
      <CartaoGrafico cls="mu-series" titulo="Séries por semana · 2 vezes" valor={`${l.r.total} de ${l.r.meta}`} sub="nesta semana" nome={`as séries de ${l.nome} por semana`} ordem={0}
        tabela={semHistorico ? undefined : { legenda: `${l.nome}: séries por semana, 1ª e 2ª vez`, colunas: ["Semana", "1ª vez", "2ª vez", "Total"], linhas: l.r.semanas.map((s, i) => [longos[i], `${s.primeira}`, `${s.segunda}`, `${s.total}`]) }}
        depois={falta2 ? <Dica estado="atencao" role="status">Só 1 vez nesta semana; o plano pede 2.</Dica> : null}>
        {semHistorico
          ? <VazioGrafico titulo="A curva começa na 1ª série" convite={`Faça a 1ª série de ${l.nome.toLowerCase()} esta semana para ver a curva.`} meta={`meta de ${l.r.meta} séries por semana`} acao={{ label: "Ver o Treino de hoje", href: "#treino" }} />
          : <ColunasEmpilhadas rotulos={rot} rotulosLongos={longos} nome={`${l.nome}, séries por semana`} unit=" séries" meta={l.r.meta} metaTxt={`meta de ${l.r.meta} séries por semana`} totalNaUltima
            series={[{ nome: "1ª vez", values: l.r.semanas.map((s) => s.primeira) }, { nome: "2ª vez", values: l.r.semanas.map((s) => s.segunda) }]} />}
      </CartaoGrafico>
      {exercicios.map((ex, k) => <Exercicio key={ex} v={v} id={ex} rot={rot} longos={longos} ordem={k * 2 + 1} musculo={l.m} semBase={l.r.total === 0} />)}
      {!exercicios.length && <Cartao><p class="small sub" role="status">A força aparece depois de 2 semanas com o mesmo exercício de {l.nome.toLowerCase()}.</p><Botao v="texto" href="#treino">Ver o Treino de hoje</Botao></Cartao>}
    </div>
  </>;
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
