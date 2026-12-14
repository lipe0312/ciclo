// #424 Evolução › Por músculo (#evolucao/musculo[/<músculo>]): lista (uma linha por músculo, 1ª e 2ª vez, meta, e1RM do principal),
// "Ver no mapa" (corpo Esporo pintado pelo volume da semana, 4 degraus com legenda) e a página de detalhe (séries por semana, e1RM com
// recordes, carga da melhor série e o último treino série a série). No computador: lista à esquerda e detalhe à direita (§12.1).
// Dado: o mesmo da Home/Detalhe do treino (volume e e1RM por semana, `carregarHome`) + o histórico do aparelho (últimos treinos).
import { useEffect, useState } from "preact/hooks";
import { degrauMapa, musculoDaRegiao, recordesPorSemana, regioesDoMusculo, resumoMusculo, tendenciaE1rm, ultimosTreinos } from "@ciclo/core/evolucao-musculo";
import type { ResumoMusculo, TendenciaE1rm, TreinoMusculo } from "@ciclo/core/evolucao-musculo";
import { C, S, calc, today } from "../../lib/store/index.ts";
import { EXB, lugarAtual, mName, nomeLugar } from "../../lib/store/regras.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha as LinhaLista } from "../../lib/ui/linha.tsx";
import { Seg } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { go, href } from "../../lib/roteador/index.ts";
import { fmt } from "../../lib/util.ts";
import { CartaoGrafico, BarraDuasVezes, ColunasEmpilhadas, Linha, PreferenciaTabelas } from "../../lib/grafico/solido.tsx";
import { Sparkline } from "../../lib/grafico/sparkline.tsx";
import { CorpoEsporo } from "../../lib/mapa-corpo/esporo.tsx";
import type { VistaFig } from "../../lib/mapa-corpo/esporo.tsx";
import { H, carregarHome } from "../hoje/estado.ts";
import { nomeExercicio } from "./estado.ts";
import { diaMes, faixaSemana } from "./datas.ts";

type M = C.MuscleId;
interface Linha1 { m: M; nome: string; r: ResumoMusculo; chave?: C.ExercicioChave; tend: TendenciaE1rm }
const pl = (n: number, a: string, b: string) => (n === 1 ? a : b);
const ROTULO_VEZES: Record<number, string> = { 1: "1×", 2: "2×" };

/** Um músculo por linha, na ordem das prioridades da pessoa (as que ela escolheu primeiro). */
function linhasDe(v: C.HomeView): Linha1[] {
  const metas = C.weeklyTargets(calc().level, S.profile.priorities) as Partial<Record<string, number>>, pri = S.profile.priorities as string[];
  return C.MUSCLE_IDS.filter((m) => v.series.volume[m]).sort((a, b) => (pri.indexOf(a) + 1 || 99) - (pri.indexOf(b) + 1 || 99)).map((m) => {
    const chave = v.series.e1rm.find((e) => e.muscle === m);
    return { m, nome: mName(m), chave, tend: tendenciaE1rm(chave?.serie.slice(-6) ?? []),
      r: resumoMusculo({ volume: v.series.volume[m]!, volume2: v.series.volume2?.[m], meta: metas[m] ?? 0, inicio: v.series.inicio }) };
  });
}
const rotaMusculo = (m: M) => href("evolucao", ["musculo", m]);
const resumoTxt = (l: Linha1) => `${l.r.total} de ${l.r.meta} ${pl(l.r.meta, "série", "séries")}${l.r.vezes ? ` · ${ROTULO_VEZES[l.r.vezes]}` : l.r.vezes === 0 ? " · sem séries" : ""}`;
const estadoTend = (t: TendenciaE1rm) => (t.tipo === "subiu" ? "feito" : t.tipo === "caiu" ? "atencao" : "info") as "feito" | "atencao" | "info";

export default function Musculos({ id }: { id: string | undefined }) {
  useEffect(() => { void carregarHome(); }, []);
  const [modo, setModo] = useState<"lista" | "mapa">("lista"), [vista, setVista] = useState<VistaFig>("frente");
  const v = H.view;
  if (!v) return H.erro
    ? <Estado tipo="erro" acao={{ label: "Tentar de novo", onClick: () => void carregarHome(true) }}>Sem conexão ou o servidor não respondeu. Seus registros estão salvos.</Estado>
    : <Esqueleto linhas={4} />;
  const linhas = v.vazio ? [] : linhasDe(v);
  if (!linhas.length) return <Estado tipo="vazio" titulo="Precisa de mais registros" acao={{ label: "Ver o Treino de hoje", href: "#treino" }}>Os músculos aparecem depois dos primeiros treinos.</Estado>;
  const ini = faixaSemana(v.series.semanas[v.series.semanas.length - 1] ?? today);
  const aberto = id && linhas.some((l) => l.m === id) ? (id as M) : null, sel = linhas.find((l) => l.m === (aberto ?? linhas[0].m))!;
  return <div class="mu" data-aberto={aberto ? "" : undefined}>
    <section class="mu-mestre" aria-label="Músculos">
      <p class="kicker">Semana de {ini}</p><h1>Por músculo</h1>
      <div class="mu-barra">
        <Botao onClick={() => setModo(modo === "lista" ? "mapa" : "lista")} aria-pressed={modo === "mapa"}>{modo === "lista" ? "Ver no mapa" : "Ver em lista"}</Botao>
        <p class="gr-leg tiny" aria-label="Legenda"><span><i class="gr-lg s1" aria-hidden="true" />1ª vez</span><span><i class="gr-lg s2" aria-hidden="true" />2ª vez</span><span><i class="gr-lg meta" aria-hidden="true" />meta</span></p>
      </div>
      {modo === "lista"
        ? <ul class="mu-lista">{linhas.map((l) => <li key={l.m}><Cartao href={rotaMusculo(l.m)} cls={`mu-lin${l.m === sel.m ? " atual" : ""}`} aria-label={`${l.nome}: ${resumoTxt(l)}. ${l.tend.texto}. Abrir detalhe`} aria-current={l.m === aberto ? "page" : undefined}>
          <div class="mu-topo"><div class="mu-nome"><b>{l.nome}</b><span class="sub small num">{resumoTxt(l)}</span></div>
            {l.chave && <span class="mu-spark"><Sparkline values={l.chave.serie.slice(-6)} label={`e1RM de ${nomeExercicio(l.chave.exerciseId)}`} unit=" kg" /></span>}</div>
          <BarraDuasVezes primeira={l.r.primeira} segunda={l.r.segunda} meta={l.r.meta} />
          <div class="mu-pe"><Dica estado={estadoTend(l.tend)} as="span">{l.tend.texto}</Dica></div>
        </Cartao></li>)}</ul>
        : <Mapa linhas={linhas} vista={vista} setVista={setVista} />}
    </section>
    <section class={`mu-detalhe${aberto ? " aberto" : ""}`} aria-label={`Detalhe: ${sel.nome}`}><Detalhe key={sel.m} v={v} l={sel} /></section>
  </div>;
}

// ---------- Ver no mapa ----------
const DEGRAUS = ["sem séries", "até metade da meta", "mais da metade", "meta batida"];
function Mapa({ linhas, vista, setVista }: { linhas: Linha1[]; vista: VistaFig; setVista: (v: VistaFig) => void }) {
  const dor: Record<string, number> = {};
  for (const l of linhas) { const d = degrauMapa(l.r.total, l.r.meta); if (d) for (const id of regioesDoMusculo(l.m)) dor[id] = d; }
  const abrir = (ids: string[]) => { const m = ids.map(musculoDaRegiao).find((x): x is M => !!x && linhas.some((l) => l.m === x)); if (m) go(rotaMusculo(m)); };
  return <Cartao cls="mu-mapa-c">
    <div class="mu-mapa-fig">
      <Seg<VistaFig> label="Lado do corpo" value={vista} onPick={setVista} opts={[["frente", "Frente"], ["costas", "Costas"]]} />
      <CorpoEsporo vistas={[vista]} dor={dor} cls="mu-mapa" rotulo="Corpo pintado pelo volume de séries da semana contra a meta; toque num músculo para abrir" onEscolha={(e) => abrir(e.tipo === "um" ? [e.id] : e.tipo === "seletor" ? e.ids : [])} />
    </div>
    <div class="mu-mapa-lis">
      <ul class="mu-leg" aria-label="Legenda do mapa">{DEGRAUS.map((t, i) => <li key={t}><i class={`mu-sw d${i}`} aria-hidden="true" />{t}</li>)}</ul>
      <nav class="linhas" aria-label="Músculos">{linhas.map((l) => <LinhaLista key={l.m} titulo={l.nome} sub={`${l.r.vezes ? ROTULO_VEZES[l.r.vezes] + " na semana" : "sem séries"}`} valor={`${l.r.total} de ${l.r.meta}`} href={rotaMusculo(l.m)} />)}</nav>
    </div>
  </Cartao>;
}

// ---------- página de detalhe ----------
/** As sessões do aparelho para o exercício (o que o app guardou do último treino de cada academia). */
function sessoesDe(exId: string): C.SessaoLugar[] {
  const lista = (C.historicoPorLocal(exId, S.personalizados) ? S.historyGym : S.historyRecent)[exId];
  if (lista) return lista;
  const u = S.history[exId]?.length ? S.history[exId] : null; // demonstração / 1ª vez: só o que o aparelho tem, tomado como "daqui"
  return [...(u ? [u] : []), ...(S.past[exId] ?? []).filter((x) => x.length)].map((sets, i): C.SessaoLugar => ({ gymId: lugarAtual(), startedAt: 1e9 - i, sets }));
}
const kg = (n: number) => `${fmt(n, Number.isInteger(n) ? 0 : 1)} kg`;

function Detalhe({ v, l }: { v: C.HomeView; l: Linha1 }) {
  const semanas = v.series.semanas, rot = l.r.semanas.map((_, i) => semanas[semanas.length - l.r.semanas.length + i]).map(diaMes), longos = rot.map((r) => `semana de ${r}`);
  const exercicios = [...v.series.e1rm.filter((e) => e.muscle === l.m).map((e) => e.exerciseId),
    ...Object.keys(S.history).filter((id) => EXB[id]?.m === l.m)].filter((id, i, a) => a.indexOf(id) === i).slice(0, 2);
  const falta2 = l.r.vezes === 1;
  return <>
    <header class="mu-cab"><p class="kicker">Últimas {l.r.semanas.length} semanas · {nomeLugar(lugarAtual())}</p><h2 class="mu-h">{l.nome}</h2></header>
    <PreferenciaTabelas />
    <div class="mu-cartoes">
      <CartaoGrafico cls="mu-series" titulo="Séries por semana · 2 vezes" valor={`${l.r.total} de ${l.r.meta}`} sub="nesta semana" nome={`as séries de ${l.nome} por semana`} ordem={0}
        tabela={{ legenda: `${l.nome}: séries por semana, 1ª e 2ª vez`, colunas: ["Semana", "1ª vez", "2ª vez", "Total"], linhas: l.r.semanas.map((s, i) => [longos[i], `${s.primeira}`, `${s.segunda}`, `${s.total}`]) }}
        depois={falta2 ? <Dica estado="atencao" role="status">Só 1 vez nesta semana; o plano pede 2.</Dica> : null}>
        <ColunasEmpilhadas rotulos={rot} rotulosLongos={longos} nome={`${l.nome}, séries por semana`} unit=" séries" meta={l.r.meta} metaTxt={`meta de ${l.r.meta} séries por semana`}
          series={[{ nome: "1ª vez", values: l.r.semanas.map((s) => s.primeira) }, { nome: "2ª vez", values: l.r.semanas.map((s) => s.segunda) }]} />
      </CartaoGrafico>
      {exercicios.map((ex, k) => <Exercicio key={ex} v={v} id={ex} rot={rot} longos={longos} ordem={k * 3 + 1} />)}
      {!exercicios.length && <Cartao><p class="small sub" role="status">A força aparece depois de 2 semanas com o mesmo exercício de {l.nome.toLowerCase()}.</p><Botao v="texto" href="#treino">Ver o Treino de hoje</Botao></Cartao>}
    </div>
  </>;
}

function Exercicio({ v, id, rot, longos, ordem }: { v: C.HomeView; id: string; rot: string[]; longos: string[]; ordem: number }) {
  const nome = nomeExercicio(id), chave = v.series.e1rm.find((e) => e.exerciseId === id), n = rot.length;
  const gym = lugarAtual(), t = ultimosTreinos(id, sessoesDe(id), gym, S.personalizados);
  const serie = chave?.serie.slice(-n) ?? [], rec = chave ? recordesPorSemana(chave.serie).slice(-n) : [], tend = tendenciaE1rm(serie);
  // carga da melhor série: um gráfico à parte (nunca dois eixos). Só os treinos que o aparelho guarda (último e anterior) têm a carga.
  const semana = (dia: string | null) => { let i = -1; if (dia) v.series.semanas.forEach((s, k) => { if (s <= dia) i = k; }); return i < 0 ? -1 : i - (v.series.semanas.length - n); };
  const carga: (number | null)[] = rot.map(() => null);
  for (const tr of [t.ultimo, t.anterior]) { const i = tr ? semana(tr.dia) : -1; if (tr?.melhor && i >= 0 && i < n) carga[i] = Math.max(carga[i] ?? 0, tr.melhor.kg); }
  const comCarga = carga.filter((x) => x != null).length >= 2, melhorTxt = (tr: TreinoMusculo | null) => (tr?.melhor ? `${kg(tr.melhor.kg)} × ${tr.melhor.reps}` : "—");
  return <>
    {chave && <CartaoGrafico titulo={nome} valor={`${fmt(chave.atual, 1)} kg`} sub="e1RM desta semana" nome={`o e1RM de ${nome}`} ordem={ordem}
      antes={<Dica estado={estadoTend(tend)} as="span">{tend.texto}</Dica>}
      tabela={{ legenda: `${nome}: e1RM por semana`, colunas: ["Semana", "e1RM", "Recorde"], linhas: serie.map((x, i) => [longos[i], x == null ? "sem registro" : `${fmt(x, 1)} kg`, rec[i] ? "recorde" : ""]) }}
      depois={<p class="gr-leg tiny"><span><svg class="gr-lg-rec" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" /></svg>recorde de e1RM</span><span>e1RM = carga máxima estimada para 1 repetição (Epley)</span></p>}>
      <Linha values={serie} rotulos={rot} rotulosLongos={longos} nome={`${nome}, e1RM`} unit=" kg" recordes={rec} />
    </CartaoGrafico>}
    {chave && comCarga && <CartaoGrafico titulo={`Carga da melhor série · ${nome}`} valor={melhorTxt(t.ultimo)} sub="no último treino" nome={`a carga da melhor série de ${nome}`} ordem={ordem + 1}
      tabela={{ legenda: `${nome}: carga da melhor série por semana`, colunas: ["Semana", "Melhor série"], linhas: carga.flatMap((c, i) => (c == null ? [] : [[longos[i], kg(c)]])) }}>
      <Linha values={carga} rotulos={rot} rotulosLongos={longos} nome={`${nome}, carga da melhor série`} unit=" kg" />
    </CartaoGrafico>}
    <UltimoTreino nome={nome} t={t} />
  </>;
}

function UltimoTreino({ nome, t }: { nome: string; t: ReturnType<typeof ultimosTreinos> }) {
  if (!t.ultimo) return <Cartao tag="article" cls="mu-ult"><p class="kicker">Último treino · {nome}</p>
    <p class="small sub" role="status">{t.origem === "outra" ? `${C.AVISO_OUTRA_ACADEMIA}. As cargas de outra academia não entram aqui.` : "Sem treino registrado deste exercício ainda."}</p></Cartao>;
  const { ultimo, anterior } = t, linhas = Math.max(ultimo.sets.length, anterior?.sets.length ?? 0);
  return <Cartao tag="article" cls="mu-ult"><p class="kicker">Último treino · {nome}</p>
    <p class="small sub" style="margin-top:2px">{nomeLugar(ultimo.gymId)}{ultimo.dia ? ` · ${diaMes(ultimo.dia)}` : ""}</p>
    <table class="gr-tab mu-tab"><caption class="sr">{nome}: séries do último treino e do anterior</caption>
      <thead><tr><th scope="col">Série</th><th scope="col">Último{ultimo.dia ? ` (${diaMes(ultimo.dia)})` : ""}</th>{anterior && <th scope="col">Antes{anterior.dia ? ` (${diaMes(anterior.dia)})` : ""}</th>}</tr></thead>
      <tbody>{Array.from({ length: linhas }, (_, i) => { const a = ultimo.sets[i], b = anterior?.sets[i];
        return <tr key={i}><th scope="row">{i + 1}</th>
          <td class="mu-ultimo">{a ? <>{kg(a.kg)} × {a.reps}{a.recorde && <b class="badge ok mu-rec">recorde</b>}</> : "—"}</td>
          {anterior && <td class="mu-antes">{b ? `${kg(b.kg)} × ${b.reps}` : "—"}</td>}</tr>; })}</tbody></table>
    {ultimo.melhor && <p class="tiny sub">{`Melhor série: ${kg(ultimo.melhor.kg)} × ${ultimo.melhor.reps}${ultimo.melhor.e1rm != null ? ` (e1RM ${fmt(ultimo.melhor.e1rm, 1)} kg)` : ""}.`}</p>}
  </Cartao>;
}

