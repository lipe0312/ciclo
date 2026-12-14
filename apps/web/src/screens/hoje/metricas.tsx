// #404 Boxes de métrica da Hoje (D-01 §3.4e/§3.4f, D-02 §2.8): proteína, água e sono em 7 dias como boxes de vidro com lente sob o dedo,
// preenchimento com mola e, ao tocar, o detalhe cresce do mesmo box (a folha da #402 nasce do elemento tocado). Regra do que encher e da
// dica de estado no core (boxDaMedia); aqui só desenha. Ícone Lucide solto ao lado do rótulo, sem caixinha (§2.8). Sem :hover.
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { today } from "../../lib/store/index.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { Lucide, type NomeLucide } from "../../lib/ui/lucide/index.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { DOW_NM, dowIdx, fmt } from "../../lib/util.ts";
import { Agua, Anel, BarrasSemana } from "./met-grafico.tsx";
import { Barra } from "../../lib/ui/barra.tsx";
import { lenteAoToque } from "./met-lente.ts";
import { rotuloDoBox } from "./met-texto.ts";
import "./metricas.css";
import { Botao } from "../../lib/ui/botao.tsx";

const ICONE: Record<C.MediaId, NomeLucide> = { prot: "egg", agua: "droplet", sono: "moon", kcal: "info" };
const FILL: Record<C.MediaId, "barra" | "agua" | "anel"> = { prot: "barra", agua: "agua", sono: "anel", kcal: "anel" };
const CASAS: Record<C.MediaId, number> = { prot: 0, agua: 1, sono: 1, kcal: 0 };
const UN: Record<C.MediaId, string> = { prot: "g", agua: "L", sono: "h", kcal: "kcal" };
const val = (m: C.MediaCard, n: number) => fmt(n, CASAS[m.id]);
const diaCurto = (iso: string) => `${DOW_NM[dowIdx(iso)]} ${Number(iso.slice(8, 10))}`;

/** Adiciona `.vis` quando o grupo entra na tela: o preenchimento e a entrada em cascata começam aí (sem observador, já entra visível). */
function useVisivel<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [vis, set] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== "function") { set(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { set(true); io.disconnect(); } }, { threshold: 0.05 });
    io.observe(el); return () => io.disconnect();
  }, []);
  return [ref, vis] as const;
}

const Enche = ({ m, b, grande }: { m: C.MediaCard; b: C.BoxMedia; grande?: boolean }) => {
  const pct = b.pct, rotulo = `${m.nome}: ${pct}% ${b.escala === "meta" ? "da meta" : "do melhor dia dos 7"}`, f = FILL[m.id];
  return f === "anel" ? <Anel pct={pct} rotulo={rotulo} grande={grande} /> : f === "agua" ? <Agua pct={pct} rotulo={rotulo} grande={grande} /> : <Barra pct={pct} rotulo={rotulo} />;
};

const metaTxt = (m: C.MediaCard) => m.meta != null ? `meta ${val(m, m.meta)} ${UN[m.id]}` : null;

/** O que mudou desde a semana passada, em palavras (a seta sozinha não vale: estado nunca só por símbolo). */
function Variacao({ m }: { m: C.MediaCard }) {
  if (m.variacao == null || m.anterior == null || m.media == null) return <p class="small sub">Sem dado da semana passada.</p>;
  const dif = Math.abs(m.media - m.anterior);
  return <p class="small sub num">{m.variacao === "igual" ? "Igual à semana passada." : `${m.variacao === "sobe" ? "Subiu" : "Caiu"} ${val(m, dif)} ${UN[m.id]} em relação à semana passada.`}</p>;
}

/** O detalhe que cresce do box: número grande, o mesmo preenchimento maior, as 7 barras e o atalho para registrar. */
function Detalhe({ m }: { m: C.MediaCard }) {
  const b = C.boxDaMedia(m)!, vals = m.dias.map((d) => d.v ?? 0), teto = Math.max(m.meta ?? 0, ...vals) || 1;
  const dias = m.dias.map((d) => ({ rotulo: DOW_NM[dowIdx(d.date)], valor: d.v == null ? "" : val(m, d.v), vazio: d.v == null, hoje: d.date === today,
    pct: d.v == null ? 4 : Math.max(6, Math.round((d.v / teto) * 100)) }));
  const desc = m.dias.map((d) => `${diaCurto(d.date)}: ${d.v == null ? "sem registro" : `${val(m, d.v)} ${UN[m.id]}`}`).join(", ");
  return <div class="met-det">
    <SheetHead kicker="Média dos últimos 7 dias" title={m.nome} />
    <div class="met-det-topo">
      <span class="met-v"><span class="met-top"><Lucide nome={ICONE[m.id]} tam={20} cls="met-ic" /><span class="kicker">{m.unidade}</span></span>
        <b class="num">{val(m, m.media!)}</b>{metaTxt(m) && <span class="sub small num">{metaTxt(m)}</span>}</span>
      {FILL[m.id] !== "barra" && <Enche m={m} b={b} grande />}
    </div>
    {FILL[m.id] === "barra" && <Enche m={m} b={b} />}
    <Dica estado={b.dica.estado} texto role="note">{b.dica.texto}</Dica>
    <BarrasSemana dias={dias} metaPct={m.meta != null ? Math.round((m.meta / teto) * 100) : null} rotulo={`${m.nome} nos últimos 7 dias. ${desc}`} />
    <Variacao m={m} />
    <Botao v="pri" cheio href={m.vazio.href} onClick={() => closeSheet()}>{m.vazio.cta}</Botao>
  </div>;
}

function Box({ m, k }: { m: C.MediaCard; k: number }) {
  const b = C.boxDaMedia(m);
  if (!b || m.media == null) return <div class="met-vazio" style={`--k:${k}`}>
    <span class="met-top"><Lucide nome={ICONE[m.id]} tam={20} cls="met-ic" /><span class="kicker">{m.nome}</span></span>
    <p class="small sub">{m.vazio.texto}</p>
    <Botao href={m.vazio.href}>{m.vazio.cta}</Botao></div>;
  const meta = metaTxt(m), v = val(m, m.media);
  const aria = rotuloDoBox(m.nome, v, m.unidade, meta, b.dica.texto);
  return <button type="button" class="met" style={`--k:${k}`} aria-label={aria} aria-haspopup="dialog" onPointerDown={lenteAoToque}
    onClick={(e) => openSheet(() => <Detalhe m={m} />, undefined, { de: e.currentTarget })}>
    <span class="met-luz" aria-hidden="true" />
    <span class="met-top"><Lucide nome={ICONE[m.id]} tam={20} cls="met-ic" /><span class="kicker">{m.nome}</span></span>
    <span class="met-v"><b class="num">{v}</b><span class="sub small num">{m.unidade}{meta ? ` · ${meta}` : ""}</span></span>
    <Enche m={m} b={b} />
    <Dica as="span" estado={b.dica.estado}>{b.dica.texto}</Dica>
  </button>;
}

/** Proteína, água e sono: média de 7 dias em boxes de vidro (2 colunas no celular; no largo, os três lado a lado). */
export function Medias({ medias }: { medias: C.MediaCard[] }) {
  const [ref, vis] = useVisivel<HTMLDivElement>();
  return <section class="hm-medias-s" aria-labelledby="hm-medias-t">
    <div class="row between wrapx" style="gap:8px;margin-bottom:8px"><h2 id="hm-medias-t">Médias da semana</h2><span class="small sub">últimos 7 dias</span></div>
    <div ref={ref} class={`mets${vis ? " vis" : ""}`} role="group" aria-label="Proteína, água e sono">
      {medias.map((m, k) => <Box key={m.id} m={m} k={k} />)}</div>
  </section>;
}
