// #159 Detalhe do treino (#treino/resumo): os gráficos que saíram da Home, com valor escrito em cada barra, meta tracejada com
// legenda e janela curta (4 semanas; 3 meses = 12 semanas é o teto; 6 meses, 1 ano e Tudo abrem a aba Treino da Evolução, #147,
// com estes mesmos gráficos). Baixa sob demanda.
// Dado: o mesmo HomeView da Home (servidor: GET /api/home; demonstração: o core sobre dados fictícios).
import { useEffect } from "preact/hooks";
import { C, S } from "../../lib/store/index.ts";
import { EXB, mName } from "../../lib/store/regras.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { Icon, Seg } from "../../lib/ui/index.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { href, replace } from "../../lib/roteador/index.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { fmt } from "../../lib/util.ts";
import { H, carregarHome } from "../hoje/estado.ts";
import { garantirSemana, metasDaSemana } from "../semana/estado.ts";
import { BarrasDuasVezes, CartaoGrafico, Colunas, Linha, PreferenciaTabelas } from "../../lib/grafico/solido.tsx";
import { Lacunas, Objetivo, ResumoTreino } from "./resumo.tsx";
import "./treino-resumo.css";
import { Botao } from "../../lib/ui/botao.tsx";

const JANELAS: [number, string][] = [[C.DETALHE_SEMANAS.curta, "4 semanas"], [C.DETALHE_SEMANAS.longa, "3 meses"]];
/** #147 a aba Treino da Evolução estende esta tela (mesmos gráficos) */
const MAIS_TEMPO: [string, string][] = [["6m", "6 meses"], ["1a", "1 ano"], ["tudo", "Tudo"]];
const sinal = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n), d)}`;
const media = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

const ddmm = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
const pl = (n: number, a: string, b: string) => (n === 1 ? a : b);
/** Atalhos do grupo (Mudar prioridades, Ver a semana...): no pé do último cartão do grupo. */
const Ctas = ({ ctas }: { ctas: [string, string][] }) => <div class="hm-ctas">{ctas.map(([t, h], i) => <Botao key={h} v={i ? "texto" : "sec"} href={h}>{t}{i > 0 && <Icon id="arrow" />}</Botao>)}</div>;

export default function TreinoResumo({ route }: { route: Route }) {
  useEffect(() => { void carregarHome(true); void garantirSemana(); }, []);
  const n = Number(route.query.j) === C.DETALHE_SEMANAS.longa ? C.DETALHE_SEMANAS.longa : C.DETALHE_SEMANAS.curta;
  const v = H.view;
  const cab = <div style="margin:4px 0 12px"><p class="kicker">Treino</p><h1>Detalhes do treino</h1>
    <p class="small sub" style="margin-top:4px">Semana a semana, de segunda a domingo. A semana atual ainda está em andamento.</p>
    <div class="row wrapx" style="margin-top:10px;gap:4px 12px"><Seg<number> label="Janela do gráfico" value={n} opts={JANELAS} onPick={(j) => replace(href("treino", ["resumo"], j === C.DETALHE_SEMANAS.curta ? {} : { j: String(j) }))} />
      <span class="small sub">Mais tempo na Evolução:</span>
      {MAIS_TEMPO.map(([p, t]) => <a key={p} class="link44 small" href={`#evolucao/treino?p=${p}`}>{t}</a>)}</div></div>;
  if (!v) return <>{cab}{H.erro
    ? <Estado tipo="erro" acao={{ label: "Tentar de novo", onClick: () => void carregarHome(true) }}>Sem conexão ou o servidor não respondeu. Seus registros estão salvos.</Estado>
    : <Esqueleto />}</>;
  if (v.vazio) return <>{cab}<Lacunas gaps={v.gaps} /><Estado tipo="vazio" titulo="Precisa de mais registros" acao={{ label: "Ver o Treino de hoje", href: "#treino" }}>Os gráficos aparecem depois dos primeiros treinos.</Estado></>;

  // semanas antes do 1º registro da conta ficam de fora (não são "0 treinos"): nem barra, nem média
  const s = v.series, ini = C.inicioDaJanela(s.semanas.length, n, s.inicio ?? 0), semanas = s.semanas.slice(ini);
  // #431 o resumo Semana | Mês (com o tempo médio por treino), o Objetivo e as lacunas saíram da Hoje e moram no topo daqui
  const topo = <div class="grade-cartoes rtd-lista rtd-topo"><ResumoTreino view={v} /><Objetivo view={v} /><Lacunas gaps={v.gaps} /></div>;
  if (!semanas.length) return <>{cab}{topo}<Estado tipo="vazio" titulo="Precisa de mais registros" acao={{ label: "Ver o Treino de hoje", href: "#treino" }}>Os gráficos aparecem depois dos primeiros treinos.</Estado></>;
  const fatia = <T,>(a: T[]) => a.slice(ini);
  return <>{cab}
    {semanas.length < n && <p class="small sub" role="status" style="margin-bottom:10px">Seus registros começam há {semanas.length} {semanas.length === 1 ? "semana" : "semanas"}: só elas aparecem, sem contar zero antes disso.</p>}
    {topo}
    <PreferenciaTabelas />
    <div class="grade-cartoes rtd-lista">
      <VolumeBloco view={v} ini={ini} semanas={semanas} />
      <ForcaBloco view={v} ini={ini} semanas={semanas} />
      <PresencaBloco sem={fatia(s.presenca.semana)} meta={s.presenca.meta} semanas={semanas} />
      <CardioBloco cardio={fatia(s.cardio)} semanas={semanas} />
    </div></>;
}

function VolumeBloco({ view, ini, semanas }: { view: C.HomeView; ini: number; semanas: string[] }) {
  const t = metasDaSemana(); // #667 a mesma meta da Hoje e da Semana
  const pri = S.profile.priorities as string[];
  // prioritários primeiro, na ordem em que a pessoa os escolheu
  const ms = C.MUSCLE_IDS.filter((m) => view.series.volume[m]).sort((a, b) => (pri.indexOf(a) + 1 || 99) - (pri.indexOf(b) + 1 || 99));
  const tem = ms.some((m) => view.series.volume[m]!.slice(ini).some((x) => x > 0));
  const rot = semanas.map(ddmm), ctas: [string, string][] = [["Mudar prioridades", "#perfil/prioridades"], ["Ver a semana", "#semana"]];
  if (!tem) return <CartaoGrafico titulo="Volume por músculo" sub="séries por semana" nome="o volume por músculo" depois={<><p class="small sub" role="status">Precisa de mais registros para mostrar este gráfico.</p><Ctas ctas={ctas} /></>}>{null}</CartaoGrafico>;
  const meta = (m: C.MuscleId) => t?.[m] ?? 0;
  // a semana atual em duas vezes: 1ª vez = o que veio no 1º dia do músculo; 2ª vez = o resto (volume − volume2 = 1ª)
  const linhas = ms.map((m) => { const x = view.series.volume[m]!, y = view.series.volume2?.[m] ?? [], tot = x[x.length - 1] ?? 0, seg = Math.min(tot, y[y.length - 1] ?? 0); return { nome: mName(m), primeira: tot - seg, segunda: seg, meta: meta(m) }; });
  const temDuasVezes = !!view.series.volume2; // cache antigo (sem volume2): não dá para separar 1ª e 2ª vez, então não afirma nada
  const totalSem = linhas.reduce((a, l) => a + l.primeira + l.segunda, 0), com2 = linhas.filter((l) => l.segunda > 0).length;
  const falta = linhas.filter((l) => l.segunda === 0 && l.primeira > 0);
  return <>
    {temDuasVezes && <CartaoGrafico titulo="Volume da semana" valor={`${totalSem} séries`} sub={`${com2} de ${linhas.length} ${pl(linhas.length, "músculo", "músculos")} 2 vezes na semana`} nome="o volume da semana" ordem={0}
      tabela={{ legenda: "Séries por músculo na semana", colunas: ["Músculo", "1ª vez", "2ª vez", "Total"], linhas: linhas.map((l) => [l.nome, String(l.primeira), String(l.segunda), String(l.primeira + l.segunda)]) }}
      depois={falta.length ? <Dica estado="atencao" role="status">{falta.map((l) => l.nome).join(", ")}: só 1 vez nesta semana; o plano pede 2</Dica> : null}>
      <BarrasDuasVezes linhas={linhas} meta={0} nome="Volume da semana por músculo" />
    </CartaoGrafico>}
    {ms.map((m, k) => {
      const vs = view.series.volume[m]!.slice(ini), atual = vs[vs.length - 1];
      return <CartaoGrafico key={m} titulo={mName(m)} valor={`${atual} séries`} sub={<>esta semana{meta(m) > 0 && <> de {meta(m)}</>} · média {fmt(media(vs), 1)}</>} nome={`as séries de ${mName(m)}`} ordem={k + 1}
        tabela={{ legenda: `${mName(m)}, séries por semana`, colunas: ["Semana", "Séries"], linhas: vs.map((x, i) => [`semana de ${rot[i]}`, `${x}`]) }}
        depois={k === ms.length - 1 ? <Ctas ctas={ctas} /> : null}>
        <Colunas values={vs} rotulos={rot} rotulosLongos={rot.map((r) => `semana de ${r}`)} nome={`${mName(m)}, séries por semana`} unit=" séries" meta={meta(m) || undefined} metaTxt={`meta de ${meta(m)} séries por semana`} atual atualTxt="semana em andamento" />
      </CartaoGrafico>;
    })}
  </>;
}

function ForcaBloco({ view, ini, semanas }: { view: C.HomeView; ini: number; semanas: string[] }) {
  const ex = view.series.e1rm, ctas: [string, string][] = [["Ver histórico", "#treino/historico"], ["Mudar cargas lembradas", "#perfil/experiencia"]];
  const nota = <p class="tiny sub">e1RM = carga máxima estimada para 1 repetição (Epley). Sobe quando a força sobe.</p>;
  if (!ex.length) return <CartaoGrafico titulo="Força (e1RM)" sub="exercícios-chave" nome="a força" depois={<><p class="small sub" role="status">Precisa de mais registros: um exercício feito em 2 semanas diferentes mostra a evolução.</p>{nota}<Ctas ctas={ctas} /></>}>{null}</CartaoGrafico>;
  const rot = semanas.map(ddmm);
  return <>{ex.map((e, k) => {
    const vs = e.serie.slice(ini), nn = vs.filter((x): x is number => x != null), nm = EXB[e.exerciseId]?.nm ?? e.exerciseId;
    const ult = nn[nn.length - 1];
    return <CartaoGrafico key={e.exerciseId} titulo={`Força: ${nm}`} valor={nn.length ? `${fmt(ult, 1)} kg` : undefined}
      sub={nn.length ? (nn.length > 1 ? `e1RM · ${sinal(ult - nn[0])} kg em ${semanas.length} ${pl(semanas.length, "semana", "semanas")}` : "e1RM · uma semana medida só") : "sem registro nesta janela"}
      nome={`a força em ${nm}`} ordem={k}
      tabela={nn.length ? { legenda: `${nm}, e1RM por semana`, colunas: ["Semana", "e1RM"], linhas: vs.map((x, i) => [`semana de ${rot[i]}`, x == null ? "sem registro" : `${fmt(x, 1)} kg`]) } : undefined}
      depois={k === ex.length - 1 ? <>{nota}<Ctas ctas={ctas} /></> : null}>
      {nn.length ? <Linha values={vs} rotulos={rot} rotulosLongos={rot.map((r) => `semana de ${r}`)} nome={`${nm}, e1RM`} unit=" kg" /> : null}
    </CartaoGrafico>;
  })}</>;
}

function PresencaBloco({ sem, meta, semanas }: { sem: number[]; meta: number; semanas: string[] }) {
  const atual = sem[sem.length - 1], fechadas = sem.slice(0, -1), noAlvo = fechadas.filter((x) => x >= meta).length, rot = semanas.map(ddmm);
  const ctas: [string, string][] = [["Mudar dias de treino", "#perfil/rotina"], ["Ver a semana", "#semana"]];
  const vazio = sem.every((x) => x === 0);
  return <CartaoGrafico titulo="Presença" valor={`${atual} ${pl(atual, "dia", "dias")}`} sub={`esta semana de ${meta} · dias treinados por semana`} nome="a presença" ordem={0}
    tabela={vazio ? undefined : { legenda: "Dias treinados por semana", colunas: ["Semana", "Dias"], linhas: sem.map((x, i) => [`semana de ${rot[i]}`, `${x}`]) }}
    depois={<>{vazio ? <p class="small sub" role="status">Precisa de mais registros para mostrar este gráfico.</p>
      : fechadas.length ? <p class="small num">Bateu a meta em <b>{noAlvo}</b> de {fechadas.length} {pl(fechadas.length, "semana fechada", "semanas fechadas")}</p> : null}<Ctas ctas={ctas} /></>}>
    {vazio ? null : <Colunas values={sem} rotulos={rot} rotulosLongos={rot.map((r) => `semana de ${r}`)} nome="Dias treinados por semana" unit=" dias" meta={meta} metaTxt={`meta de ${meta} ${pl(meta, "dia", "dias")} por semana`} max={meta} atual atualTxt="semana em andamento" />}
  </CartaoGrafico>;
}

function CardioBloco({ cardio, semanas }: { cardio: number[]; semanas: string[] }) {
  const total = cardio.reduce((a, b) => a + b, 0), atual = cardio[cardio.length - 1], rot = semanas.map(ddmm);
  return <CartaoGrafico titulo="Cardio" valor={`${fmt(atual)} min`} sub={`esta semana · média ${fmt(media(cardio), 0)} min por semana`} nome="o cardio" ordem={1}
    tabela={total === 0 ? undefined : { legenda: "Minutos de cardio por semana", colunas: ["Semana", "Minutos"], linhas: cardio.map((x, i) => [`semana de ${rot[i]}`, `${fmt(x)} min`]) }}
    depois={<>{total === 0 ? <p class="small sub" role="status">Sem cardio registrado nesta janela. Registre ao terminar: soma na semana.</p> : null}<Ctas ctas={[["Registrar cardio", "#treino/cardio"], ["Ver treinos", "#treino/historico"]]} /></>}>
    {total === 0 ? null : <Colunas values={cardio} rotulos={rot} rotulosLongos={rot.map((r) => `semana de ${r}`)} nome="Minutos de cardio por semana" unit=" min" atual atualTxt="semana em andamento" />}
  </CartaoGrafico>;
}
