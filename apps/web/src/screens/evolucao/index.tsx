// #147 Evolução (#evolucao/<aba>?p=<período>[&de=AAAA-MM&ate=AAAA-MM]): Músculos · Treino · Comida · Saúde · Corpo, o mesmo filtro de
// período nas 4 últimas (Semana · Mês · 3 meses · 6 meses · 1 ano · Tudo · Personalizado de 2 a 12 meses). #424 A aba Por músculo
// (#evolucao/musculo[/<músculo>]), mora em ./musculo.tsx, tem a semana como janela e #528 é a que abre primeiro. As visões (#557) são o título seletor, de
// uma linha; o período é um botão que abre a folha. Cada número vem escrito, com a diferença em palavras contra o período anterior e
// contra o começo, e com quantos dias foram registrados (a queda foi real ou foi esquecimento?). Os gráficos são os mesmos do detalhe
// do treino (#159). Baixa sob demanda.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { CUSTOM_MESES, PERIODOS_EVO, PERIODO_NM, difTextoEvo, mesDe, somaMeses } from "@ciclo/core/evolucao";
import type { Aba, Balde, Cob, EvolucaoView, Grupo, JanelaEvo, PeriodoEvo, SerieEvo } from "@ciclo/core/evolucao";
import { C, S, calc, today } from "../../lib/store/index.ts";
import { mName } from "../../lib/store/regras.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { TituloSeletor } from "../../lib/ui/titulo-seletor.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { href, replace } from "../../lib/roteador/index.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { fmt } from "../../lib/util.ts";
import { CartaoGrafico, Colunas, Linha } from "../../lib/grafico/solido.tsx";
import { carregarEvolucao, marcarVistas, nomeExercicio } from "./estado.ts";
import type { Resultado } from "./estado.ts";
import "./evolucao.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { LimiteErro } from "./limite.tsx";
import { dataCurta } from "./datas.ts";
import Musculos from "./musculo.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { VazioGrafico } from "./vazio.tsx";

type AbaTela = Aba | "musculo";
const ABAS: [AbaTela, string][] = [["musculo", "Músculos"], ["treino", "Treino"], ["comida", "Comida"], ["saude", "Saúde"], ["corpo", "Corpo"]];
const ABA_NM = Object.fromEntries(ABAS) as Record<AbaTela, string>;
const PADRAO: PeriodoEvo = "3m";
const GRUPO_NM: Record<Grupo, string> = { dia: "por dia", semana: "por semana", mes: "por mês" };
const ANDAMENTO: Record<Grupo, string> = { dia: "hoje", semana: "semana em andamento", mes: "mês em andamento" };
/** #587 A aba sem nenhum dado: título, convite, ação (e a meta que o gráfico fantasma já desenha). */
const VAZIO: Record<Aba, [string, string, string, string]> = {
  treino: ["Sua evolução de treino começa aqui", "Faça o 1º treino ou marque presença: os dias treinados e a curva de cada músculo aparecem aqui.", "Ver o Treino de hoje", "#treino"],
  comida: ["A média de comida começa aqui", "Registre o 1º dia de comida e a média de calorias e proteína aparece aqui.", "Registrar comida", "#comida"],
  saude: ["Água e sono começam aqui", "Faça o check-in e o checkout do Diário (e registre álcool, na Comida): as médias aparecem aqui.", "Abrir o Diário", "#diario"],
  corpo: ["Sua linha de corpo começa aqui", "Registre o peso no check-in ou as medidas de braço, cintura e ombro para a linha sair do lugar.", "Medir agora", "#corpo"],
};

const ano = today.slice(0, 4);
const dm = (iso: string) => dataCurta(iso, ano); // sem Intl.DateTimeFormat: o Safari do iOS 16 já falhou aqui (#506)
const faixa = (a: string, b: string) => (a === b ? dm(a) : `${dm(a)} a ${dm(b)}`);
const pl = (n: number | null, s: string, p: string) => (n === 1 ? s : p);
const val = (v: number | null, casas = 0, unit = "") => (v == null ? "—" : `${fmt(v, casas)}${unit}`);
const rotLongo = (b: Balde, g: Grupo) => `${g === "semana" ? faixa(b.inicio, b.fim) : g === "dia" ? dm(b.inicio) : b.rotulo}${b.andamento ? " (em andamento)" : ""}`;

/** A visão aberta; sem nada na rota (`#evolucao`) é Por músculo. */
const abaDe = (route: Route) => (ABAS.some(([a]) => a === route.parts[0]) ? route.parts[0] : "musculo") as AbaTela;

function EvolucaoTela({ route }: { route: Route }) {
  const abaT = abaDe(route), musculo = abaT === "musculo", aba = (musculo ? "treino" : abaT) as Aba;
  const q = route.query, p = ((PERIODOS_EVO as readonly string[]).includes(q.p) ? q.p : PADRAO) as PeriodoEvo;
  const mesHoje = mesDe(today), de = q.de ?? somaMeses(mesHoje, -2), ate = q.ate ?? mesHoje;
  const key = p === "custom" ? `${p}|${de}|${ate}` : p;
  const [res, setRes] = useState<{ key: string; r: Resultado } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (musculo) return; // Por músculo tem o próprio dado (a semana, do mesmo cálculo do Detalhe do treino)
    let vivo = true;
    void carregarEvolucao(p, p === "custom" ? { de, ate } : {}).then((r) => { if (vivo) setRes({ key, r }); });
    return () => { vivo = false; };
  }, [key, tick, musculo]);
  const r = res?.key === key ? res.r : null, v = r?.ok ? r.view : null;
  useEffect(() => { if (v?.conquistas.length) marcarVistas(v.conquistas.map((c) => c.id)); }, [v]);
  const rota = (o: { aba?: AbaTela; p?: PeriodoEvo; de?: string; ate?: string }) => {
    const pp = o.p ?? p;
    return href("evolucao", [o.aba ?? aba], { p: pp === PADRAO ? null : pp, de: pp === "custom" ? o.de ?? de : null, ate: pp === "custom" ? o.ate ?? ate : null });
  };
  const ir = (o: { aba?: AbaTela; p?: PeriodoEvo; de?: string; ate?: string }) => replace(rota(o));

  // #528 Músculos abre primeiro; o período é um botão que abre a folha (sem 7 chips em 2 linhas). #557 as visões são o título seletor
  // "Evolução ⌄" (no lugar do Seg de 5 botões), que também é o h1 da tela.
  const visoes = <TituloSeletor como="h1" cls="evo-vis" titulo="Evolução" rotulo="Visões da Evolução" atual={abaT}
    vistas={ABAS.map(([id, rotulo]) => ({ id, rotulo }))} onEscolher={(a) => ir({ aba: a as AbaTela })} />;
  const abrirPeriodo = () => openSheet(() => <>
    <SheetHead kicker="Evolução" title="Período" />
    <div class="evo-per-grade" role="group" aria-label="Período">{PERIODOS_EVO.map((x) => <Botao key={x} v={x === p ? "pri" : undefined} cheio aria-pressed={x === p}
      onClick={() => { closeSheet(); ir({ p: x }); }}>{PERIODO_NM[x]}</Botao>)}</div></>);
  if (musculo) return <Musculos id={route.parts[1]} visoes={visoes} />;

  const cab = <header class="evo-top">{visoes}
    <p class="small sub evo-sub">Quanto mudou no período, contra o período anterior de mesmo tamanho e contra o começo.</p>
    <div class="evo-filtros">
      <Botao cls="evo-per-bt" aria-haspopup="dialog" onClick={abrirPeriodo}><Icon id="cal" />Período: {PERIODO_NM[p]}</Botao>
      {p === "custom" && <Personalizado de={de} ate={ate} onPick={(d, a) => ir({ p: "custom", de: d, ate: a })} erro={r && !r.ok && !r.rede && !r.interno ? r.erro : null} />}
    </div></header>;
  if (!r) return <>{cab}<Esqueleto linhas={4} /></>;
  if (!r.ok) return <>{cab}{(r.rede || r.interno) && <Estado tipo={r.interno || navigator.onLine ? "erro" : "offline"} acao={{ label: "Tentar de novo", onClick: () => setTick((t) => t + 1) }}>{r.erro}</Estado>}</>;
  const j = v!.janela;
  const semHistorico = !j.primeiro && !v!.baldes.length;
  // #587 sem registro nenhum não há "de quando a quando" a dizer; com histórico mais curto que o período, diz desde quando há dado
  const notaDesde = j.recortada && j.primeiro ? `Há dados desde ${dm(j.primeiro)}; ${PERIODO_NM[j.periodo]} começa aí.` : "";
  const semBase = !j.anterior && !(j.periodo === "tudo" && j.comeco) ? "Ainda sem base para comparar com um período anterior." : "";
  const periodo = semHistorico ? null : <><p class="small sub num evo-per" role="status">{faixa(j.inicio, j.ate)} · {GRUPO_NM[j.grupo]}
    {j.anterior ? ` · comparado com ${faixa(j.anterior.inicio, j.anterior.fim)}` : j.periodo === "tudo" && j.comeco ? " · o mês atual comparado com o primeiro" : ""}</p>
    {(notaDesde || semBase) && <p class="small sub evo-per evo-desde">{notaDesde}{notaDesde && semBase ? " " : ""}{semBase}</p>}</>;
  ordemCartao = 0;
  const [tit, convite, cta, h] = VAZIO[aba];
  const vazio = !v!.baldes.length || !v![aba].temDados;
  return <>{cab}{periodo}
    <Conquistas v={v!} aba={aba} rota={(a) => rota({ aba: a })} />
    {vazio ? <Cartao cls="vz-card vz-pagina"><VazioGrafico titulo={tit} convite={convite} meta={metaDaAba(aba)} acao={{ label: cta, href: h }} /></Cartao>
      : <div class="grade-cartoes evo-lista">{aba === "treino" ? <AbaTreino v={v!} /> : aba === "comida" ? <AbaComida v={v!} /> : aba === "saude" ? <AbaSaude v={v!} estimado={r.alcoolEstimado} /> : <AbaCorpo v={v!} />}</div>}</>;
}

/** A meta que o gráfico fantasma da aba vazia já marca. */
function metaDaAba(aba: Aba): string | undefined {
  const ctx = C.ctxDoPerfil(S.profile);
  if (aba === "treino") return `meta de ${ctx.diasMeta} ${pl(ctx.diasMeta, "dia", "dias")} por semana`;
  if (aba === "comida") return ctx.dieta.kcal ? `meta de ${fmt(ctx.dieta.kcal)} kcal` : undefined;
  if (aba === "saude") return "meta de 8 h de sono";
  return undefined;
}

/** #506 Erro ao desenhar a tela (formatação, dado fora do formato) não passa pelo catch do carregamento: o limite mostra o erro interno. */
export default function Evolucao({ route }: { route: Route }) {
  return <LimiteErro key={`${abaDe(route)}|${JSON.stringify(route.query)}`}><EvolucaoTela route={route} /></LimiteErro>;
}

function Personalizado({ de, ate, onPick, erro }: { de: string; ate: string; onPick: (de: string, ate: string) => void; erro: string | null }) {
  const max = mesDe(today), min = somaMeses(max, -59);
  const muda = (campo: "de" | "ate") => (e: Event) => { const x = (e.currentTarget as HTMLInputElement).value; if (x) onPick(campo === "de" ? x : de, campo === "ate" ? x : ate); };
  return <div class="evo-custom">
    <div class="evo-meses"><div><label class="f" for="evoDe">De (mês)</label><input class="input num" id="evoDe" type="month" min={min} max={max} value={de} onChange={muda("de")} /></div>
      <div><label class="f" for="evoAte">Até (mês)</label><input class="input num" id="evoAte" type="month" min={min} max={max} value={ate} onChange={muda("ate")} /></div></div>
    <p class="tiny sub">De {CUSTOM_MESES.min} a {CUSTOM_MESES.max} meses, de um mês a outro, até o mês atual.</p>
    {erro && <p class="small evo-erro" role="alert">Período personalizado: {erro}.</p>}
  </div>;
}

const CONQ_VISIVEIS = 4;
function Conquistas({ v, aba, rota }: { v: EvolucaoView; aba: Aba; rota: (a: Aba) => string }) {
  const [todas, setTodas] = useState(false);
  if (!v.conquistas.length) return null;
  const resto = v.conquistas.length - CONQ_VISIVEIS;
  return <Cartao cls="evo-conq" data-destaque="" aria-label="Conquistas do período"><p class="kicker">Conquistas do período · {v.conquistas.length}</p>
    <ul class="evo-conq-l" id="evoConq">{(todas ? v.conquistas : v.conquistas.slice(0, CONQ_VISIVEIS)).map((c) => <li key={c.id}><Icon id="check" cls="evo-ok" />
      <span class="small evo-txt">{c.texto}</span>
      {c.aba !== aba && <a class="link44 small evo-ir" href={rota(c.aba)} aria-label={`Ver ${ABA_NM[c.aba]}`}>{ABA_NM[c.aba]}<Icon id="arrow" /></a>}</li>)}</ul>
    {resto > 0 && <button type="button" class="link44 small evo-mais" aria-expanded={todas} aria-controls="evoConq" onClick={() => setTodas((x) => !x)}>
      {todas ? "Ver menos" : `Ver mais ${resto} ${pl(resto, "conquista", "conquistas")}`}</button>}</Cartao>;
}

// ---------- um número com comparação, cobertura e (se couber) gráfico ----------
interface MetricaP {
  v: EvolucaoView; titulo: string; sub?: string; valor: string; s: SerieEvo; un: readonly [string, string]; casas?: number; unit: string;
  grafico?: "colunas" | "linha" | null; meta?: number; metaTxt?: string; max?: number;
  /** como ler a cobertura de cada barra (tabela e, com `cobNaBarra`, a linha embaixo das barras) */ cob: (c: Cob) => string; cobLeg?: string; resumo: string;
  /** false = a cobertura fica só na tabela (ex.: cada semana vale 1, a linha embaixo não diz nada) */ cobNaBarra?: boolean;
  extra?: ComponentChildren;
  /** #587 o convite do estado de poucos dados (sem gráfico para desenhar) */ convite?: string;
}
function Comparacao({ s, un, casas = 0, unit, j }: { s: SerieEvo; un: readonly [string, string]; casas?: number; unit: string; j: JanelaEvo }) {
  const tudo = j.periodo === "tudo", temAnt = !tudo && s.difAnterior != null, temCom = s.difComeco != null;
  // #587 comparação só com base: sem dado no período atual ou no de comparação, nada de "subiu/caiu"
  if (!temAnt && !temCom) return null; // a linha do topo já diz "ainda sem base para comparar" (uma vez só, não em cada cartão)
  return <ul class="evo-cmp small">
    {temAnt && <li>{difTextoEvo(s.difAnterior, un, "anterior", casas)}{s.anterior != null && <span class="sub"> · antes {val(s.anterior, casas, unit)}</span>}</li>}
    {temCom && <li>{tudo && "Mês atual: "}{difTextoEvo(s.difComeco, un, "comeco", casas)}{s.comeco != null && <span class="sub"> · no começo {val(s.comeco, casas, unit)}</span>}</li>}
  </ul>;
}
let ordemCartao = 0;
function Metrica(m: MetricaP) {
  const { v, s, casas = 0 } = m, j = v.janela, n = v.baldes.length, rot = v.baldes.map((b) => b.rotulo);
  // #424 a linha de cobertura embaixo das barras só aparece quando diz algo (algum balde com buraco; por dia cada barra já é um dia)
  const naBarra = m.cobNaBarra !== false && j.grupo !== "dia" && s.cobertura.some((c) => c.registrados < c.dias);
  // "1 dia", não "1 dias": a unidade escrita vai no singular quando o valor é 1
  const uni = (x: number | null) => (x === 1 && m.unit.trim() === m.un[1] && m.un[0] !== m.un[1] ? ` ${m.un[0]}` : m.unit);
  const ordem = useRef(-1); if (ordem.current < 0) ordem.current = ordemCartao++;
  const longos = v.baldes.map((b) => rotLongo(b, j.grupo)), cobs = naBarra ? s.cobertura.map(m.cob) : undefined;
  // #587 menos de 2 pontos com valor: o gráfico não vira tracinho; mostra o gráfico fantasma com o convite
  const pontos = s.baldes.filter((x, i) => x != null && s.cobertura[i].registrados > 0).length, desenha = !!m.grafico && n >= 2 && pontos >= 2, fantasma = !!m.grafico && !desenha;
  return <CartaoGrafico cls="evo-bloco" titulo={m.titulo} valor={m.valor} sub={m.sub} nome={m.titulo} ordem={ordem.current} soTabela={!desenha && !fantasma}
    tabela={n > 0 && !fantasma ? { legenda: `${m.titulo} ${GRUPO_NM[j.grupo]}`, colunas: [j.grupo === "dia" ? "Dia" : j.grupo === "semana" ? "Semana" : "Mês", "Valor", "Registro"],
      linhas: v.baldes.map((b, i) => [rotLongo(b, j.grupo), s.baldes[i] == null ? "sem registro" : val(s.baldes[i], casas, uni(s.baldes[i])), m.cob(s.cobertura[i])]) } : undefined}
    antes={<><Comparacao s={s} un={m.un} casas={casas} unit={m.unit} j={j} />{m.extra}</>}
    depois={<p class="tiny sub evo-cob">{m.resumo}</p>}>
    {fantasma && <VazioGrafico titulo={pontos ? "Falta mais um registro para a curva" : "A curva começa no 1º registro"} meta={m.meta != null ? m.metaTxt : undefined}
      convite={m.convite ?? (pontos ? `Já há ${pontos} ${pl(pontos, "registro", "registros")}. Com mais um, a curva aparece aqui.` : "Faça o 1º registro e a curva aparece aqui.")} />}
    {desenha && (m.grafico === "linha"
      ? <Linha values={s.baldes} rotulos={rot} rotulosLongos={longos} nome={m.titulo} unit={m.unit} casas={casas} />
      : <Colunas values={s.baldes} rotulos={rot} rotulosLongos={longos} nome={m.titulo} unit={m.unit} casas={casas} formato={(x) => val(x, casas, uni(x))} meta={m.meta} metaTxt={m.metaTxt} max={m.max}
        atual={!!v.baldes[n - 1]?.andamento} atualTxt={ANDAMENTO[j.grupo]} cobertura={cobs} cobTxt={m.cobLeg} />)}
  </CartaoGrafico>;
}
const diasDe = (c: Cob) => `${c.registrados}/${c.dias}`;
const resumoDias = (s: SerieEvo, o: string) => `Registro em ${s.registrados} de ${s.dias} ${pl(s.dias, "dia", "dias")} ${o}.`;

// ---------- abas ----------
function AbaTreino({ v }: { v: EvolucaoView }) {
  const t = v.treino, j = v.janela, meta = C.ctxDoPerfil(S.profile).diasMeta, semanal = j.grupo === "semana", porDia = j.grupo === "dia";
  const alvo = C.weeklyTargets(calc().level, S.profile.priorities) as Partial<Record<string, number>>;
  const resumoT = resumoDias(t.dias, "(treino feito ou presença marcada, inclusive \"não fui\")");
  return <>
    <Metrica v={v} titulo="Dias treinados" valor={`${t.dias.valor ?? 0} ${pl(t.dias.valor, "dia", "dias")}`} s={t.dias} un={["dia", "dias"]} unit=" dias"
      grafico={porDia ? null : "colunas"} meta={semanal ? meta : undefined} metaTxt={`meta de ${meta} ${pl(meta, "dia", "dias")} por semana`}
      cob={diasDe} cobNaBarra={false} cobLeg="dias com registro / dias" resumo={resumoT} convite="Treine ou marque presença e os dias treinados aparecem aqui."
      extra={t.semanasSeguidas >= 2 ? <p class="small evo-mt"><b class="num">{t.semanasSeguidas}</b> semanas seguidas na meta de {meta} {pl(meta, "dia", "dias")}</p> : null} />
    {t.series.map(({ muscle, s }) => <Metrica key={muscle} v={v} titulo={`Séries de ${mName(muscle)}`} sub="músculo prioritário" valor={`${fmt(s.valor ?? 0)} séries`} s={s}
      un={["série", "séries"]} unit=" séries" grafico="colunas" meta={semanal ? alvo[muscle] : undefined} metaTxt={`meta de ${alvo[muscle] ?? 0} séries por semana`}
      cob={diasDe} cobNaBarra={false} cobLeg="dias com registro / dias" resumo={resumoT} convite={`Faça a 1ª série de ${mName(muscle).toLowerCase()} esta semana para ver a curva.`} />)}
    <Metrica v={v} titulo="Músculos com 2× na semana" sub="% dos músculos" valor={val(t.freq2.valor, 0, "%")} s={t.freq2} un={["ponto", "pontos"]} unit="%"
      grafico={porDia ? null : "colunas"} max={100} cob={(c) => `${c.registrados} ${pl(c.registrados, "semana", "semanas")}`} cobNaBarra={false}
      resumo={`Média de ${t.freq2.registrados} ${pl(t.freq2.registrados, "semana", "semanas")} (a semana em andamento só conta quando é a única).`}
      convite="Treine o mesmo músculo 2 vezes na semana e a barra aparece aqui." />
    {t.e1rm.length ? t.e1rm.map((e) => <Metrica key={e.exerciseId} v={v} titulo={`Força: ${nomeExercicio(e.exerciseId)}`} sub="e1RM · melhor do período" valor={val(e.s.valor, 1, " kg")}
      s={e.s} un={["kg", "kg"]} casas={1} unit=" kg" grafico="linha" cob={(c) => `${c.registrados} ${pl(c.registrados, "treino", "treinos")}`}
      resumo={`O número grande é o melhor do período; cada ponto da linha, o melhor ${j.grupo === "mes" ? "do mês" : j.grupo === "semana" ? "da semana" : "do dia"}. Medido em ${e.s.registrados} ${pl(e.s.registrados, "treino", "treinos")}. e1RM = carga máxima estimada para 1 repetição (Epley).`}
      extra={e.recorde ? <p class="evo-mt"><span class="badge ok"><Icon id="check" />recorde de todos os tempos</span></p> : null} />)
      : <Cartao cls="vz-card"><h2>Força (e1RM)</h2><VazioGrafico titulo="A linha da força começa aqui" acao={{ label: "Ver o Treino de hoje", href: "#treino" }}
        convite={`Faça o mesmo exercício em 2 ${porDia ? "dias" : GRUPO_NM[j.grupo].replace("por ", "") + "s"} diferentes e a linha da força aparece.`} /></Cartao>}
    <Metrica v={v} titulo="Cardio" sub="minutos" valor={`${fmt(t.cardio.valor ?? 0)} min`} s={t.cardio} un={["min", "min"]} unit=" min" grafico="colunas"
      cob={diasDe} cobNaBarra={false} cobLeg="dias com registro / dias" resumo={resumoDias(t.cardio, "(cardio, treino ou presença marcada)")} convite="Registre um cardio e os minutos aparecem aqui." />
    <Botao cheio href="#treino/resumo">Ver o detalhe semana a semana<Icon id="arrow" /></Botao>
  </>;
}

function AbaComida({ v }: { v: EvolucaoView }) {
  const c = v.comida, ctx = C.ctxDoPerfil(S.profile);
  const media = (c2: Cob) => `${c2.naMedia}/${c2.dias}`;
  const resumo = `Comida registrada em ${c.kcal.registrados} de ${c.kcal.dias} ${pl(c.kcal.dias, "dia", "dias")}; ${c.kcal.naMedia} ${pl(c.kcal.naMedia, "entrou", "entraram")} na média.`;
  return <>
    <Metrica v={v} titulo="Calorias" sub="média por dia" valor={val(c.kcal.valor, 0, " kcal")} s={c.kcal} un={["kcal", "kcal"]} unit=" kcal" grafico="colunas"
      meta={ctx.dieta.kcal || undefined} metaTxt={`meta de ${fmt(ctx.dieta.kcal)} kcal`} cob={media} cobLeg="dias na média / dias" resumo={resumo} />
    <Metrica v={v} titulo="Proteína" sub="média por dia" valor={val(c.prot.valor, 0, " g")} s={c.prot} un={["g", "g"]} unit=" g" grafico="colunas"
      meta={ctx.dieta.protein || undefined} metaTxt={`meta de ${fmt(ctx.dieta.protein)} g`} cob={media} cobLeg="dias na média / dias" resumo={resumo} />
    <Metrica v={v} titulo="Dias que bateu a proteína" sub={`≥ 95% de ${fmt(ctx.dieta.protein)} g`} valor={val(c.protDias.valor, 0, "%")} s={c.protDias} un={["ponto", "pontos"]} unit="%"
      grafico={v.janela.grupo === "dia" ? null : "colunas"} max={100} cob={media} cobLeg="dias na média / dias" resumo={resumo} />
    <Metrica v={v} titulo="Bebida" sub="kcal de bebida alcoólica" valor={val(c.bebida.valor, 0, " kcal")} s={c.bebida} un={["kcal", "kcal"]} unit=" kcal" grafico="colunas"
      cob={(x) => `${x.registrados} ${pl(x.registrados, "dia", "dias")}`} resumo={`Bebida registrada em ${c.bebida.registrados} ${pl(c.bebida.registrados, "dia", "dias")} (do Diário e da Comida).`} />
    <Cartao><h2>Como a média é feita</h2><p class="small sub evo-mt">Dia sem nenhum registro fica fora da média (ou conta 0, se você escolheu). Café, almoço e jantar que faltaram num dia com registro entram pela média de cada um; "não comi" conta 0.</p>
      <Botao v="texto" cls="evo-mt2" href="#comida">Mudar na Comida<Icon id="arrow" /></Botao></Cartao>
  </>;
}

function AbaSaude({ v, estimado }: { v: EvolucaoView; estimado: boolean }) {
  const s = v.saude, diasR = (c: Cob) => `${c.registrados}/${c.dias}`;
  return <>
    <Metrica v={v} titulo="Água" sub="média dos dias registrados" valor={val(s.agua.valor, 1, " L")} s={s.agua} un={["L", "L"]} casas={1} unit=" L" grafico="colunas"
      cob={diasR} cobLeg="dias registrados / dias" resumo={resumoDias(s.agua, "(checkout do Diário)")} />
    <Metrica v={v} titulo="Sono" sub="média das noites registradas" valor={val(s.sono.valor, 1, " h")} s={s.sono} un={["h", "h"]} casas={1} unit=" h" grafico="colunas"
      meta={v.janela.grupo === "dia" || v.janela.grupo === "semana" || v.janela.grupo === "mes" ? 8 : undefined} metaTxt="meta de 8 h por noite"
      cob={diasR} cobLeg="noites registradas / dias" resumo={resumoDias(s.sono, "(check-in do Diário)")} />
    <Metrica v={v} titulo="Dias com álcool" valor={s.alcoolDias.valor == null ? "—" : `${s.alcoolDias.valor} ${pl(s.alcoolDias.valor, "dia", "dias")}`} s={s.alcoolDias}
      un={["dia", "dias"]} unit="" grafico="colunas" cob={diasR} cobLeg="dias informados / dias" resumo={resumoDias(s.alcoolDias, "(Diário e Comida)")} />
    {s.alcoolMl.valor != null && <Metrica v={v} titulo="Volume de bebida alcoólica" sub={estimado ? "inclui estimativas" : "soma do período"}
      valor={val(s.alcoolMl.valor, Number.isInteger(s.alcoolMl.valor) ? 0 : 2, " ml")} s={s.alcoolMl} un={["ml", "ml"]} unit=" ml"
      grafico="colunas" cob={diasR} cobLeg="dias com volume / dias" resumo={resumoDias(s.alcoolMl, "(volume informado)")} />}
    {s.alcoolKcal.valor != null && <Metrica v={v} titulo="Calorias do álcool" sub={estimado ? "inclui estimativas" : "soma do período"}
      valor={val(s.alcoolKcal.valor, 0, " kcal")} s={s.alcoolKcal} un={["kcal", "kcal"]} unit=" kcal"
      grafico="colunas" cob={diasR} cobLeg="dias com calorias / dias" resumo={resumoDias(s.alcoolKcal, "(calorias registradas)")} />}
  </>;
}

function AbaCorpo({ v }: { v: EvolucaoView }) {
  const c = v.corpo;
  const itens: [string, SerieEvo, string, string, string][] = [["Peso", c.peso, " kg", "pesagem", "pesagens"], ["Braço", c.braco, " cm", "medida", "medidas"],
    ["Cintura", c.cintura, " cm", "medida", "medidas"], ["Ombro", c.ombro, " cm", "medida", "medidas"]];
  const com = itens.filter(([, s]) => s.cobertura.some((x) => x.registrados > 0));
  return <>
    {com.map(([nm, s, u, oque, oques]) => <Metrica key={nm} v={v} titulo={nm} sub="último valor do período" valor={val(s.valor, 1, u)} s={s} un={[u.trim(), u.trim()]} casas={1} unit={u} grafico="linha"
      cob={(x) => `${x.registrados} ${pl(x.registrados, oque, oques)}`} resumo={`${s.registrados} ${pl(s.registrados, oque, oques)} no período. O começo é a sua 1ª ${oque}.`} />)}
    {com.length < itens.length && <Cartao><p class="small sub">Sem registro no período: {itens.filter((x) => !com.includes(x)).map(([nm]) => nm.toLowerCase()).join(", ")}.</p>
      <Botao v="texto" cls="evo-mt2" href="#corpo">Registrar medidas<Icon id="arrow" /></Botao></Cartao>}
  </>;
}
