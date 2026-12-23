// #147 Evolução (#evolucao/<aba>?p=<período>[&de=AAAA-MM&ate=AAAA-MM]): Músculos · Treino · Comida · Saúde · Corpo, o mesmo filtro de
// período nas 5 (Semana · Mês · 3 meses · 6 meses · 1 ano · Tudo · Personalizado de 2 a 12 meses). #424 A aba Músculos
// (#evolucao/musculo[/<músculo>]) mora em ./musculo.tsx, #528 é a que abre primeiro e #610 segue o período como as outras. As visões (#557) são o título seletor, de
// uma linha; o período é um botão que abre a folha. Cada número vem escrito, com a diferença em palavras contra o período anterior e
// contra o começo, e com quantos dias foram registrados (a queda foi real ou foi esquecimento?). Os gráficos são os mesmos do detalhe
// do treino (#159). Baixa sob demanda.
import { useEffect, useState } from "preact/hooks";
import { CUSTOM_MESES, PERIODOS_EVO, PERIODO_NM, mesDe, somaMeses } from "@ciclo/core/evolucao";
import type { Aba, Cob, EvolucaoView, PeriodoEvo, SerieEvo } from "@ciclo/core/evolucao";
import { C, S, today } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { TituloSeletor } from "../../lib/ui/titulo-seletor.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { href, replace } from "../../lib/roteador/index.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { fmt } from "../../lib/util.ts";
import { carregarEvolucao, marcarVistas, nomeExercicio } from "./estado.ts";
import type { Resultado } from "./estado.ts";
import "./evolucao.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { LimiteErro } from "./limite.tsx";
import { GRUPO_NM, Metrica, diasDe, dm, faixa, pl, reiniciarOrdem, resumoDias, val } from "./metrica.tsx";
import Musculos from "./musculo.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { VazioGrafico } from "./vazio.tsx";

type AbaTela = Aba | "musculo";
const ABAS: [AbaTela, string][] = [["musculo", "Músculos"], ["treino", "Treino"], ["comida", "Comida"], ["saude", "Saúde"], ["corpo", "Corpo"]];
const ABA_NM = Object.fromEntries(ABAS) as Record<AbaTela, string>;
const PADRAO: PeriodoEvo = "3m";
/** #610 O que cada aba mostra, numa frase (Treino é a constância; Músculos é tudo por músculo). */
const SUB: Record<AbaTela, string> = {
  musculo: "Séries de cada músculo no período. A meta aparece na Semana.",
  treino: "Constância: dias treinados, músculos treinados 2× na semana, força por exercício e cardio.",
  comida: "Calorias, proteína e bebida: a média por dia contra o período anterior.",
  saude: "Água, sono e álcool, só dos dias registrados.",
  corpo: "Peso e medidas: o último valor de cada período.",
};
/** #587 A aba sem nenhum dado: título, convite, ação (e a meta que o gráfico fantasma já desenha). */
const VAZIO: Record<Aba, [string, string, string, string]> = {
  treino: ["Sua evolução de treino começa aqui", "Faça o 1º treino ou marque presença: os dias treinados e a curva da força aparecem aqui.", "Ver o Treino de hoje", "#treino"],
  comida: ["A média de comida começa aqui", "Registre o 1º dia de comida e a média de calorias e proteína aparece aqui.", "Registrar comida", "#comida"],
  saude: ["Água e sono começam aqui", "Faça o check-in e o checkout do Diário (e registre álcool, na Comida): as médias aparecem aqui.", "Abrir o Diário", "#diario"],
  corpo: ["Sua linha de corpo começa aqui", "Registre o peso no check-in ou as medidas de braço, cintura e ombro para a linha sair do lugar.", "Medir agora", "#corpo"],
};

/** A visão aberta; sem nada na rota (`#evolucao`) é Por músculo. */
const abaDe = (route: Route) => (ABAS.some(([a]) => a === route.parts[0]) ? route.parts[0] : "musculo") as AbaTela;

function EvolucaoTela({ route }: { route: Route }) {
  const abaT = abaDe(route), musculo = abaT === "musculo", aba = (musculo ? "treino" : abaT) as Aba, idMusculo = musculo ? route.parts[1] : undefined;
  const q = route.query, p = ((PERIODOS_EVO as readonly string[]).includes(q.p) ? q.p : PADRAO) as PeriodoEvo;
  const mesHoje = mesDe(today), de = q.de ?? somaMeses(mesHoje, -2), ate = q.ate ?? mesHoje;
  const key = p === "custom" ? `${p}|${de}|${ate}` : p;
  const [res, setRes] = useState<{ key: string; r: Resultado } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let vivo = true;
    void carregarEvolucao(p, p === "custom" ? { de, ate } : {}).then((r) => { if (vivo) setRes({ key, r }); });
    return () => { vivo = false; };
  }, [key, tick]);
  const r = res?.key === key ? res.r : null, v = r?.ok ? r.view : null;
  // só vira "vista" a conquista que a aba mostra: Músculos não mostra nenhuma, então não marca (a Home continua destacando)
  useEffect(() => { if (!musculo && v?.conquistas.length) marcarVistas(v.conquistas.map((c) => c.id)); }, [v, musculo]);
  const rota = (o: { aba?: AbaTela; p?: PeriodoEvo; de?: string; ate?: string }) => {
    const pp = o.p ?? p, ab = o.aba ?? abaT;
    // #610 trocar o período dentro do detalhe de um músculo mantém o músculo
    return href("evolucao", ab === "musculo" && !o.aba && idMusculo ? [ab, idMusculo] : [ab], { p: pp === PADRAO ? null : pp, de: pp === "custom" ? o.de ?? de : null, ate: pp === "custom" ? o.ate ?? ate : null });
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
  // #610 o seletor de Período também vive no detalhe do músculo (em 390 a lista some e o cabeçalho com ela): `sufixo` evita id repetido
  const filtros = (sufixo = "") => <div class={`evo-filtros${sufixo ? " evo-filtros-det" : ""}`}>
      <Botao cls="evo-per-bt" aria-haspopup="dialog" onClick={abrirPeriodo}><Icon id="cal" />Período: {PERIODO_NM[p]}</Botao>
      {p === "custom" && <Personalizado de={de} ate={ate} idp={`evo${sufixo}`} onPick={(d, a) => ir({ p: "custom", de: d, ate: a })} erro={r && !r.ok && !r.rede && !r.interno ? r.erro : null} />}
    </div>;
  const cab = <header class="evo-top">{visoes}
    <p class="small sub evo-sub">{SUB[abaT]}</p>
    {filtros()}</header>;
  if (!r) return <>{cab}<Esqueleto linhas={4} /></>;
  if (!r.ok) return <>{cab}{(r.rede || r.interno) && <Estado tipo={r.interno || navigator.onLine ? "erro" : "offline"} acao={{ label: "Tentar de novo", onClick: () => setTick((t) => t + 1) }}>{r.erro}</Estado>}</>;
  const j = v!.janela;
  const semHistorico = !j.primeiro && !v!.baldes.length;
  // #587 sem registro nenhum não há "de quando a quando" a dizer; com histórico mais curto que o período, diz desde quando há dado
  const notaDesde = j.recortada && j.primeiro ? `Há dados desde ${dm(j.primeiro)}; ${PERIODO_NM[j.periodo]} começa aí.` : "";
  // Músculos: base = há série registrada no período de comparação (datas existirem não basta)
  const semBase = (musculo ? !v!.musculos.comBase : !j.anterior && !(j.periodo === "tudo" && j.comeco)) ? "Ainda sem base para comparar com um período anterior." : "";
  const periodo = semHistorico ? null : <>{!musculo && <p class="small sub num evo-per" role="status">{faixa(j.inicio, j.ate)} · {GRUPO_NM[j.grupo]}
    {j.anterior ? ` · comparado com ${faixa(j.anterior.inicio, j.anterior.fim)}` : j.periodo === "tudo" && j.comeco ? " · o mês atual comparado com o primeiro" : ""}</p>}
    {(notaDesde || semBase) && <p class="small sub evo-per evo-desde">{notaDesde}{notaDesde && semBase ? " " : ""}{semBase}</p>}</>;
  reiniciarOrdem();
  if (musculo) return <Musculos id={idMusculo} v={v!} cab={cab} notas={periodo} filtrosDetalhe={filtros("Det")} periodo={PERIODO_NM[p]} rotaMusculo={(m) => href("evolucao", ["musculo", m], { p: p === PADRAO ? null : p, de: p === "custom" ? de : null, ate: p === "custom" ? ate : null })} />;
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

function Personalizado({ de, ate, onPick, erro, idp = "evo" }: { de: string; ate: string; idp?: string; onPick: (de: string, ate: string) => void; erro: string | null }) {
  const max = mesDe(today), min = somaMeses(max, -59);
  const muda = (campo: "de" | "ate") => (e: Event) => { const x = (e.currentTarget as HTMLInputElement).value; if (x) onPick(campo === "de" ? x : de, campo === "ate" ? x : ate); };
  return <div class="evo-custom">
    <div class="evo-meses"><div><label class="f" for={`${idp}De`}>De (mês)</label><input class="input num" id={`${idp}De`} type="month" min={min} max={max} value={de} onChange={muda("de")} /></div>
      <div><label class="f" for={`${idp}Ate`}>Até (mês)</label><input class="input num" id={`${idp}Ate`} type="month" min={min} max={max} value={ate} onChange={muda("ate")} /></div></div>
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

// ---------- abas ----------
function AbaTreino({ v }: { v: EvolucaoView }) {
  const t = v.treino, j = v.janela, meta = C.ctxDoPerfil(S.profile).diasMeta, semanal = j.grupo === "semana", porDia = j.grupo === "dia";
  const resumoT = resumoDias(t.dias, "(treino feito ou presença marcada, inclusive \"não fui\")");
  return <>
    <Metrica v={v} titulo="Dias treinados" valor={`${t.dias.valor ?? 0} ${pl(t.dias.valor, "dia", "dias")}`} s={t.dias} un={["dia", "dias"]} unit=" dias"
      grafico={porDia ? null : "colunas"} meta={semanal ? meta : undefined} metaTxt={`meta de ${meta} ${pl(meta, "dia", "dias")} por semana`}
      cob={diasDe} cobNaBarra={false} cobLeg="dias com registro / dias" resumo={resumoT} convite="Treine ou marque presença e os dias treinados aparecem aqui."
      extra={t.semanasSeguidas >= 2 ? <p class="small evo-mt"><b class="num">{t.semanasSeguidas}</b> semanas seguidas na meta de {meta} {pl(meta, "dia", "dias")}</p> : null} />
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
