// #419 Gráficos "Sólido arredondado" (D-02 §3.1): CartaoGrafico (valor, "repetir" e "tabela"), Linha, Colunas, ColunasEmpilhadas,
// BarrasDuasVezes e Anel. A conta (geometria, mola escalonada, índice do toque, balão) está em packages/core/src/grafico.ts (testada);
// aqui só pinta. Todo texto passa pelo JSX (escapado); sem HTML solto. Só as telas lazy (Evolução, resumo do treino) importam este arquivo.
import { createContext } from "preact";
import type { ComponentChildren } from "preact";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { EtapaSubida } from "@ciclo/core/grafico";
import { caminhoColuna, caminhoLinha, eixoNice, indiceDoToque, moveIndice, posicaoBalao, rotuloVisivel, subida, xDoIndice } from "@ciclo/core/grafico";
import { fmt } from "../util.ts";
import { Chip } from "../ui/index.tsx";
import { definirTabelasNoLugar, useTabelasNoLugar } from "./preferencia.ts";
import "./grafico.css";
import { BotaoIcone } from "../ui/botao.tsx";
import { Cartao } from "../ui/cartao.tsx";

const W = 326;
let contador = 0;
const useUid = () => { const r = useRef(0); if (!r.current) r.current = ++contador; return `gr${r.current}`; };
const nivel = () => (document.documentElement.getAttribute("data-graf") === "eco" ? "eco" : "alto") as "eco" | "alto";
const Ordem = createContext(0);
/** Atraso da subida da barra `i` do cartão atual (o core cala o escalonamento no Econômico e limita o Alto a 900 ms no total). */
const useAtraso = () => {
  const ordem = useContext(Ordem);
  return (i: number, etapa: EtapaSubida = "barra") => { const s = subida({ nivel: nivel(), reduzir: false, indice: i, cartao: ordem, etapa }); return `--d:${s.atrasoMs}ms;--t:${s.duracaoMs}ms`; };
};
const fmtTick = (t: number) => fmt(t, Number.isInteger(t) ? 0 : 1);

// ---------- balão ao toque ----------
interface Dica { txt: string; sub: string; x: number; y: number; i?: number }
/** Balão de vidro (texto escapado pelo JSX). Some ao tocar fora, com Esc e quando o gráfico troca por tabela. */
function useBalao() {
  const [tip, setTip] = useState<Dica | null>(null);
  const fig = useRef<HTMLDivElement>(null), balao = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const b = balao.current, pai = b?.parentElement;
    if (!tip || !b || !pai) return;
    const p = posicaoBalao({ x: tip.x, y: tip.y, largura: pai.clientWidth, balaoL: b.offsetWidth, balaoA: b.offsetHeight });
    b.style.setProperty("--tx", `${p.x}px`); b.style.setProperty("--ty", `${p.y}px`);
  }, [tip]);
  const aberto = tip != null;
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!fig.current?.contains(e.target as Node)) setTip(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setTip(null); };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const vista = <div ref={balao} class="gr-tip vidro" role="status" aria-live="polite" hidden={!tip}><b class="num">{tip?.txt}</b><span>{tip?.sub}</span></div>;
  return { tip, mostrar: setTip, esconder: () => setTip(null), vista, fig };
}

/** Posição de um elemento filho dentro da figura, para ancorar o balão. */
const ancora = (fig: HTMLElement, el: Element) => { const r = el.getBoundingClientRect(), f = fig.getBoundingClientRect(); return { x: r.left - f.left + r.width / 2, y: r.top - f.top }; };

// ---------- régua: toque, arraste e setas ----------
interface ReguaProps { n: number; l: number; r: number; faixa: boolean; cx: (i: number) => number; valorEm: (i: number) => [string, string]; rotulo: string; children: (ativo: number | null) => ComponentChildren }
function Regua({ n, l, r, faixa, cx, valorEm, rotulo, children }: ReguaProps) {
  const b = useBalao(), ativo = b.tip?.i ?? null;
  const puxando = useRef(false);
  const em = (i: number) => {
    const svg = b.fig.current?.querySelector("svg"), f = b.fig.current;
    if (!svg || !f) return;
    const sr = svg.getBoundingClientRect(), esc = sr.width / W, [txt, sub] = valorEm(i);
    b.mostrar({ txt, sub, x: cx(i) * esc + (sr.left - f.getBoundingClientRect().left), y: 24, i });
  };
  const noX = (clientX: number) => {
    const svg = b.fig.current?.querySelector("svg"); if (!svg) return;
    const sr = svg.getBoundingClientRect();
    em(indiceDoToque(((clientX - sr.left) / sr.width) * W, { n, l, r, w: W, faixa }));
  };
  return <div ref={b.fig} class="gr-fig gr-scrub" tabIndex={0} role="group" aria-label={`${rotulo}. Toque ou arraste, ou use as setas, para ver cada valor.`}
    onPointerDown={(e) => { puxando.current = true; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* sem captura */ } noX(e.clientX); }}
    onPointerMove={(e) => { if (puxando.current) noX(e.clientX); }}
    onPointerUp={() => { puxando.current = false; }} onPointerCancel={() => { puxando.current = false; }}
    onKeyDown={(e) => { const i = moveIndice(ativo, n, e.key); if (i == null) return; e.preventDefault(); em(i); }}>
    {children(ativo)}{b.vista}
  </div>;
}

// ---------- cartão: valor grande, "repetir" e "tabela" ----------
export interface TabelaGrafico { legenda: string; colunas: string[]; linhas: string[][] }
const partirValor = (v: string): [string, string] => { const m = /^(\S+)\s+(.+)$/.exec(v); return m ? [m[1], m[2]] : [v, ""]; };
const Icone = ({ children }: { children: ComponentChildren }) =>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">{children}</svg>;

export function CartaoGrafico({ titulo, valor, sub, nome, ordem = 0, tabela, soTabela = false, tabelaPadrao = false, semRepetir = false, antes, depois, cls = "", children }: {
  /** #545 cartão pequeno (mini semana da Comida): um botão só no cabeçalho, o da tabela; a animação se repete ao reabrir a tela */ semRepetir?: boolean;
  /** #424 abre na tabela (o gráfico fica a um toque), para o cartão cujo dado é a própria tabela */ tabelaPadrao?: boolean;
  titulo: string; valor?: string; sub?: ComponentChildren; nome: string; ordem?: number; tabela?: TabelaGrafico; /** sem gráfico para este período: só a tabela, sem os botões */ soTabela?: boolean;
  /** entre o cabeçalho e o gráfico */ antes?: ComponentChildren; /** abaixo do gráfico ou da tabela */ depois?: ComponentChildren; cls?: string; children: ComponentChildren;
}) {
  const pref = useTabelasNoLugar();
  const [local, setLocal] = useState<boolean | null>(null), [ciclo, setCiclo] = useState(0);
  const prefAnt = useRef(pref);
  useEffect(() => { if (prefAnt.current !== pref) { prefAnt.current = pref; setLocal(null); } }, [pref]);
  const emTabela = soTabela || (local ?? (pref || tabelaPadrao)), [num, un] = valor ? partirValor(valor) : ["", ""];
  return <Cartao tag="article" cls={`gr-card ${cls}`.trim()}>
    <header class="gr-cab"><div class="gr-tit"><p class="kicker">{titulo}</p>
      {valor && <p class="gr-val"><b class="num">{num}</b>{un && <> <span>{un}</span></>}</p>}
      {sub && <p class="sub small">{sub}</p>}</div>
      {tabela && !soTabela && <div class="gr-bts">
        {!semRepetir && <BotaoIcone rotulo={`Repetir a animação: ${nome}`} onClick={() => { setLocal(false); setCiclo((c) => c + 1); }}>
          <Icone><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></Icone></BotaoIcone>}
        <BotaoIcone rotulo={`Ver ${nome} como tabela`} aria-pressed={emTabela} onClick={() => setLocal(!emTabela)}>
          <Icone><path d="M12 3v18" /><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M3 9h18" /><path d="M3 15h18" /></Icone></BotaoIcone>
      </div>}</header>
    {antes}
    {emTabela && tabela
      ? <table class="gr-tab"><caption class="sr">{tabela.legenda}</caption>
        <thead><tr>{tabela.colunas.map((c, k) => <th key={k} scope="col">{c}</th>)}</tr></thead>
        <tbody>{tabela.linhas.map((l, k) => <tr key={k}>{l.map((c, j) => j ? <td key={j}>{c}</td> : <th key={j} scope="row">{c}</th>)}</tr>)}</tbody></table>
      : <Ordem.Provider value={ordem}><div key={ciclo} style="display:contents">{children}</div></Ordem.Provider>}
    {depois}
  </Cartao>;
}

/** Chip "Tabelas no lugar dos gráficos" (preferência deste aparelho). */
export function PreferenciaTabelas() {
  const on = useTabelasNoLugar();
  return <div class="gr-pref"><Chip on={on} onClick={() => definirTabelasNoLugar(!on)}>Tabelas no lugar dos gráficos</Chip></div>;
}

// ---------- colunas (e empilhadas) ----------
export interface SerieColunas { nome: string; values: (number | null)[] }
interface PropsColunas {
  rotulos: string[]; /** texto longo de cada coluna (balão, aria) */ rotulosLongos?: string[]; nome: string; unit?: string; casas?: number;
  meta?: number; metaTxt?: string; max?: number; /** a última coluna está em andamento (hachurada) */ atual?: boolean; atualTxt?: string;
  /** #528 o total escrito na última coluna (e não na mais alta), como no preview */ totalNaUltima?: boolean;
  /** linha embaixo do eixo (ex.: dias registrados) */ cobertura?: string[]; cobTxt?: string; formato?: (v: number) => string; semRegistroTxt?: string;
  /** #527 marcas do eixo escolhidas pela tela (ex.: 0h · 4h · 8h) e o texto de cada uma, no lugar do eixo automático */ eixo?: { ticks: number[]; formato?: (t: number) => string };
  /** #527 mostra o rótulo de todas as colunas (as 7 noites em 3 letras), não só de uma sim, outra não */ rotulosTodos?: boolean;
  /** #527 meta em linha contínua (a palavra "meta" já a nomeia) */ metaSolida?: boolean;
  /** #527 sem a legenda embaixo do gráfico (o eixo e o rótulo "meta" já dizem) */ semLegenda?: boolean;
}
function ColunasBase({ series, ...p }: PropsColunas & { series: SerieColunas[] }) {
  const id = useUid(), atraso = useAtraso(), { rotulos, unit = "", casas = 0, meta, max } = p;
  const n = rotulos.length, longos = p.rotulosLongos ?? rotulos, empilha = series.length > 1;
  const f = p.formato ?? ((v: number) => `${fmt(v, casas)}${unit}`);
  const tot = (i: number): number | null => { const vs = series.map((s) => s.values[i]).filter((v): v is number => v != null); return vs.length ? vs.reduce((a, b) => a + b, 0) : null; };
  const totais = Array.from({ length: n }, (_, i) => tot(i)), nums = totais.filter((v): v is number => v != null);
  const topo = Math.max(1, max ?? 0, meta ?? 0, ...nums), fmtT = p.eixo?.formato ?? fmtTick;
  const eixo = p.eixo ? { lo: 0, hi: Math.max(topo, ...p.eixo.ticks), ticks: p.eixo.ticks } : eixoNice(0, topo, { zero: true, passoMin: casas > 0 ? 0.5 : 1, inteiro: casas === 0 });
  const L = 10 + Math.max(...eixo.ticks.map((t) => fmtT(t).length)) * 6.6, R = meta != null ? 38 : 8, T = 16;
  const cobOk = !!p.cobertura && Math.max(...p.cobertura.map((c) => c.length)) * 5.6 <= (W - L - R) / Math.max(1, n);
  const H = 140, B = cobOk ? 36 : 22, base = H - B, band = (W - L - R) / Math.max(1, n), w = Math.max(3, Math.min(24, band * 0.56));
  const y = (v: number) => T + (1 - v / eixo.hi) * (base - T), cx = (i: number) => L + band * i + band / 2;
  const iMax = !nums.length ? -1 : p.totalNaUltima ? totais.map((v) => v != null).lastIndexOf(true) : totais.indexOf(Math.max(...nums)), hachura = !!p.atual && !empilha;
  const aria = `${p.nome}: ${totais.map((v, i) => `${longos[i]} ${v == null ? (p.semRegistroTxt ?? "sem registro") : f(v)}`).join(", ")}${meta != null ? `; meta ${f(meta)}` : ""}`;
  const valorEm = (i: number): [string, string] => {
    const v = totais[i];
    const det = empilha && v != null ? ` · ${series.map((s) => `${s.nome} ${s.values[i] == null ? "—" : f(s.values[i]!)}`).join(", ")}` : "";
    return [v == null ? (p.semRegistroTxt ?? "sem registro") : f(v), `${longos[i]}${det}${meta != null ? ` · meta ${f(meta)}` : ""}`];
  };
  return <>
    <Regua n={n} l={L} r={R} faixa cx={cx} valorEm={valorEm} rotulo={p.nome}>{(ativo) =>
      <svg class="gr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria}>
        {hachura && <defs><pattern id={`${id}h`} patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
          <rect width="8" height="8" style="fill:var(--g1)" /><rect width="4" height="8" style="fill:var(--hatch)" /></pattern></defs>}
        {eixo.ticks.map((t) => <g key={t}><line class="gr-grade" x1={L} x2={W - R + 4} y1={y(t)} y2={y(t)} /><text class="gr-eixo" x={L - 6} y={y(t) + 4} text-anchor="end">{fmtT(t)}</text></g>)}
        {totais.map((v, i) => {
          if (v == null) return <line key={i} class="gr-nulo" x1={cx(i)} x2={cx(i)} y1={base - 1} y2={base - 1} />;
          const ult = i === n - 1 && hachura;
          let baixo = base; const segs = series.map((s, k) => ({ k, v: s.values[i] ?? 0 })).filter((s) => s.v > 0);
          return <g key={i} class={`gr-y${ativo === i ? " gr-ativo" : ""}`} style={atraso(i)}>
            {v === 0 && <path class="gr-col" d={caminhoColuna(cx(i) - w / 2, base - 2, w, 2, 1)} />}
            {segs.map((s, q) => {
              const h = Math.max(q === segs.length - 1 && segs.length === 1 ? 3 : 2, (s.v / eixo.hi) * (base - T) - (q ? 2 : 0));
              const topo = baixo - h, d = caminhoColuna(cx(i) - w / 2, topo, w, h, q === segs.length - 1 ? 4 : 0);
              baixo = topo - 2;
              return <path key={s.k} class={`gr-col${s.k ? " s2" : ""}${ult ? " atual" : ""}`} d={d} style={ult ? `fill:url(#${id}h)` : undefined} />;
            })}</g>;
        })}
        {meta != null && <><line class={`gr-metal${p.metaSolida ? " solida" : ""}`} x1={L} x2={W - R + 4} y1={y(meta)} y2={y(meta)} /><text class="gr-eixo" x={W - R + 8} y={y(meta) + 4}>meta</text></>}
        {iMax >= 0 && <text class="gr-rot gr-fade" style={atraso(0, "rotulo")} x={cx(iMax)} y={y(totais[iMax]!) - 6} text-anchor="middle">{f(totais[iMax]!)}</text>}
        {ativo != null && <line class="gr-mira" x1={cx(ativo)} x2={cx(ativo)} y1={T - 6} y2={base} />}
        {rotulos.map((s, i) => (p.rotulosTodos || rotuloVisivel(i, n)) && <text key={i} class="gr-eixo" x={cx(i)} y={cobOk ? H - 20 : H - 6} text-anchor="middle">{s}</text>)}
        {cobOk && p.cobertura!.map((s, i) => rotuloVisivel(i, n) && <text key={i} class="gr-eixo" x={cx(i)} y={H - 6} text-anchor="middle">{s}</text>)}
      </svg>}</Regua>
    {!p.semLegenda && <p class="gr-leg tiny">
      {empilha && series.map((s, k) => <span key={s.nome}><i class={`gr-lg s${k + 1}`} aria-hidden="true" />{s.nome}</span>)}
      {meta != null && <span><i class="gr-lg meta" aria-hidden="true" />tracejado: {p.metaTxt ?? `meta de ${f(meta)}`}</span>}
      {hachura && <span><i class="gr-lg atual" aria-hidden="true" />hachurado: {p.atualTxt ?? "em andamento"}</span>}
      {totais.some((v) => v == null) && <span>pontinhos = sem registro</span>}
      {cobOk && p.cobTxt && <span>embaixo: {p.cobTxt}</span>}
    </p>}
  </>;
}
/** Colunas de uma série; meta tracejada, rótulo só no extremo, a última pode estar em andamento (hachurada). */
export const Colunas = ({ values, ...p }: PropsColunas & { values: (number | null)[] }) => <ColunasBase series={[{ nome: p.nome, values }]} {...p} />;
/** Colunas empilhadas (2 partes, separadas por 2 px de fundo). */
export const ColunasEmpilhadas = (p: PropsColunas & { series: [SerieColunas, SerieColunas] }) => <ColunasBase {...p} />;

// ---------- linha ----------
/** Linha de uma série com buracos (null): área a 10%, o último valor escrito no fim, balão e régua ao toque. */
export function Linha({ values, rotulos, rotulosLongos, nome, unit = "", casas = 1, recordes, semArea }: { /** #528 linha de 2 px sem o degradê embaixo (preview do detalhe do músculo) */ semArea?: boolean; values: (number | null)[]; rotulos: string[]; rotulosLongos?: string[]; nome: string; unit?: string; casas?: number;
  /** #424 pontos que passaram o recorde: anel vazado em volta (a legenda diz "recorde") */ recordes?: boolean[] }) {
  const id = useUid(), atraso = useAtraso(), n = values.length, longos = rotulosLongos ?? rotulos;
  const nums = values.filter((v): v is number => v != null);
  if (!nums.length) return null;
  const eixo = eixoNice(Math.min(...nums), Math.max(...nums), { passoMin: casas > 0 ? 0.5 : 1 });
  const H = 150, L = 10 + Math.max(...eixo.ticks.map((t) => fmtTick(t).length)) * 6.6, R = 46, T = 14, B = 24;
  const g = caminhoLinha(values, { w: W, h: H, l: L, r: R, t: T, b: B, min: eixo.lo, max: eixo.hi });
  const y = (v: number) => T + ((eixo.hi - v) / (eixo.hi - eixo.lo)) * (H - B - T), cx = (i: number) => xDoIndice(i, n, L, R, W);
  const ult = g.pontos[g.pontos.length - 1], vizinho = (i: number) => values[i - 1] != null || values[i + 1] != null;
  const marcas = n <= 2 ? Array.from({ length: n }, (_, i) => i) : [0, Math.round((n - 1) / 2), n - 1];
  const f = (v: number) => `${fmt(v, casas)}${unit}`;
  const aria = `${nome}: ${g.pontos.map((p) => `${longos[p.i]} ${f(p.v)}`).join(", ")}`;
  const valorEm = (i: number): [string, string] => [values[i] == null ? "sem registro" : f(values[i]!), longos[i]];
  return <Regua n={n} l={L} r={R} faixa={false} cx={cx} valorEm={valorEm} rotulo={nome}>{(ativo) =>
    <svg class="gr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria}>
      <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--g1);stop-opacity:.10" /><stop offset="1" style="stop-color:var(--g1);stop-opacity:0" /></linearGradient></defs>
      {eixo.ticks.map((t) => <g key={t}><line class="gr-grade" x1={L} x2={W - 8} y1={y(t)} y2={y(t)} /><text class="gr-eixo" x={L - 6} y={y(t) + 4} text-anchor="end">{fmtTick(t)}</text></g>)}
      {marcas.map((i, k) => <text key={i} class="gr-eixo" x={cx(i)} y={H - 6} text-anchor={k === 0 ? "start" : k === marcas.length - 1 ? "end" : "middle"}>{rotulos[i]}</text>)}
      {g.area && !semArea && <path class="gr-fade" style={`${atraso(0, "rotulo")};fill:url(#${id}a)`} d={g.area} />}
      <path class="gr-linha gr-tr" style={atraso(0, "traco")} d={g.d} pathLength={1} />
      {g.pontos.map((p) => (p.i === ult.i || !vizinho(p.i) || p.i === ativo) && <circle key={p.i} class="gr-ponto gr-pop" style={atraso(p.i, "ponto")} cx={p.x} cy={p.y} r={p.i === ativo ? 5 : 4} />)}
      {recordes && g.pontos.map((p) => recordes[p.i] && <circle key={`r${p.i}`} class="gr-rec gr-pop" style={atraso(p.i, "ponto")} cx={p.x} cy={p.y} r="8" />)}
      <text class="gr-rot gr-fade" style={atraso(0, "rotulo")} x={ult.x + 8} y={ult.y + 4}>{fmt(ult.v, casas)}</text>
      {ativo != null && <line class="gr-mira" x1={cx(ativo)} x2={cx(ativo)} y1={T - 6} y2={H - B} />}
    </svg>}</Regua>;
}

/** #424 Barra de 1ª e 2ª vez de UM músculo (separadas por 2 px de fundo), com a meta como marca. Vai dentro de um cartão; o total vem escrito por quem chama. */
export function BarraDuasVezes({ primeira, segunda, meta, topo }: { primeira: number; segunda: number; meta: number; topo?: number }) {
  const atraso = useAtraso(), t = Math.max(1, meta, topo ?? 0, primeira + segunda), pc = (v: number) => Math.round((v / t) * 1000) / 10;
  return <span class={`gr-v-tri gr-v-um${meta > 0 ? "" : " sem-meta"}`} style={`--meta:${pc(meta)}%`} aria-hidden="true">
    <span class={`gr-v-s gr-x${segunda ? "" : " so"}`} style={`--p:${pc(primeira)}%;${atraso(0)}`} />
    {segunda > 0 && <span class="gr-v-s s2 gr-x" style={`--p:${pc(segunda)}%;--x:${pc(primeira)}%;${atraso(1)}`} />}</span>;
}

// ---------- barras horizontais: 1ª e 2ª vez ----------
export interface LinhaVez { nome: string; primeira: number; segunda: number; /** meta deste músculo (se não vier, vale a `meta` do gráfico) */ meta?: number; /** músculo sem meta (#692): sem marca e sem cobrar a 2ª vez */ semMeta?: boolean }
/** Barras de 1ª e 2ª vez na semana (separadas por 2 px de fundo), meta como marca e o total na ponta. Cada linha é um botão de 44 px. */
export function BarrasDuasVezes({ linhas, meta, nome, unit = "séries" }: { linhas: LinhaVez[]; meta: number; nome: string; unit?: string }) {
  const atraso = useAtraso(), b = useBalao();
  const topo = Math.max(1, meta, ...linhas.map((l) => Math.max(l.meta ?? 0, l.primeira + l.segunda))), pc = (v: number) => Math.round((v / topo) * 1000) / 10;
  const nm = Math.min(112, Math.max(60, Math.max(...linhas.map((l) => l.nome.length)) * 8 + 4));
  return <div ref={b.fig} class="gr-fig" role="group" aria-label={nome}>
    <p class="gr-leg tiny" style="margin-bottom:6px"><span><i class="gr-lg s1" aria-hidden="true" />1ª vez</span><span><i class="gr-lg s2" aria-hidden="true" />2ª vez</span><span><i class="gr-lg meta" aria-hidden="true" />{linhas.some((l) => l.meta != null) ? "meta de cada músculo" : `meta ${meta}`}</span></p>
    <ul class="gr-v-lista" style={`--meta:${pc(meta)}%;--nm:${nm}px`}>{linhas.map((l, i) => {
      const t = l.primeira + l.segunda, falta = !l.semMeta && l.segunda === 0 && l.primeira > 0;
      return <li key={l.nome} style={`--meta:${pc(l.meta ?? meta)}%`}><button type="button" class={`gr-v-lin${b.tip?.i === i ? " gr-ativo" : ""}`}
        aria-label={`${l.nome}: ${t} ${unit}, ${l.primeira} na 1ª vez e ${l.segunda} na 2ª${l.semMeta ? ", sem meta" : l.meta != null ? `, meta ${l.meta}` : ""}`}
        onClick={(e) => { const a = ancora(b.fig.current!, e.currentTarget); b.mostrar({ txt: `${t} ${unit}`, sub: `${l.nome}: ${l.primeira} na 1ª vez + ${l.segunda} na 2ª${falta ? " (falta a 2ª vez)" : ""}`, ...a, i }); }}>
        <span class="gr-v-nm">{l.nome}</span>
        <span class={`gr-v-tri${l.semMeta ? " sem-meta" : ""}`}><span class={`gr-v-s gr-x${l.segunda ? "" : " so"}`} style={`--p:${pc(l.primeira)}%;${atraso(i)}`} />
          {l.segunda > 0 && <span class="gr-v-s s2 gr-x" style={`--p:${pc(l.segunda)}%;--x:${pc(l.primeira)}%;${atraso(i + 2)}`} />}</span>
        <b class="num gr-v-tot">{t}</b></button></li>;
    })}</ul>{b.vista}
  </div>;
}

// ---------- anel + partes ----------
/** Anel do que foi feito contra a meta, com as partes (refeições) em barras ao lado. O anel é um botão de 132 px. */
export function Anel({ valor, meta, unit = "g", nome, partes = [], parteMax }: { valor: number; meta: number; unit?: string; nome: string; partes?: [string, number][]; parteMax?: number }) {
  const atraso = useAtraso(), b = useBalao(), pct = meta > 0 ? Math.round((valor / meta) * 100) : 0, topo = parteMax ?? Math.max(1, ...partes.map(([, v]) => v));
  const sw = 12, r = 50 - sw / 2 - 2, falta = Math.max(0, meta - valor), sub = `${fmt(valor)} de ${fmt(meta)} ${unit}${falta ? ` · faltam ${fmt(falta)} ${unit}` : " · meta batida"}`;
  return <div ref={b.fig} class="gr-fig gr-p-fig">
    <button type="button" class={`gr-p-anel${b.tip ? " gr-ativo" : ""}`} aria-label={`${nome}: ${fmt(valor)} de ${fmt(meta)} ${unit}, ${pct}% da meta`}
      onClick={(e) => b.mostrar({ txt: `${pct}% da meta`, sub, ...ancora(b.fig.current!, e.currentTarget), i: 0 })}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="gr-trilho" cx="50" cy="50" r={r} stroke-width={sw} />
        <circle class="gr-anel gr-an" style={atraso(0, "anel")} cx="50" cy="50" r={r} stroke-width={sw} pathLength={100} stroke-dasharray={`${Math.min(100, Math.max(0, pct))} 100`} transform="rotate(-90 50 50)" /></svg>
      <span class="gr-p-n"><b class="num">{pct}%</b><span class="sub small">da meta</span></span></button>
    {partes.length > 0 && <ul class="gr-p-partes">{partes.map(([nm, v], i) => <li key={nm}><span class="sub">{nm}</span><b class="num">{fmt(v)} {unit}</b>
      <span class="gr-p-tri"><span class="gr-v-s gr-x" style={`--p:${Math.round((v / topo) * 100)}%;${atraso(i + 3)}`} /></span></li>)}</ul>}
    {b.vista}
  </div>;
}
