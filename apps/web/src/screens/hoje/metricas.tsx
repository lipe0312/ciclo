// #404/#431 Caixas de métrica da Hoje (preview d01): sono, proteína, água e kcal de HOJE numa grade 2×2 de Cartao vidro (#504), com lente
// sob o dedo, preenchimento com mola e, ao tocar, a folha que cresce da caixa (#402) SEMPRE, com ou sem dado: o registro rápido mora
// nela (./metrica-folha.tsx, baixa no 1º toque). As "Médias da semana" viram um cartão de vidro com uma linha por média, que abre a
// mesma folha. Regra do que encher e da dica no core (metricasDoDia, boxDaMedia); aqui só desenha. Ícone Lucide solto, sem caixinha (§2.8).
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { today } from "../../lib/store/index.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { Lucide, type NomeLucide } from "../../lib/ui/lucide/index.tsx";
import { Barra } from "../../lib/ui/barra.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { openSheet } from "../../lib/folha/index.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { AnelMedidor } from "../../lib/aneis/index.tsx";
import { Agua } from "../../lib/grafico/index.tsx";
import { fmt } from "../../lib/util.ts";
import { lenteAoToque } from "./met-lente.ts";
import { rotuloDoDia } from "./met-texto.ts";
import "./metricas.css";

export const ICONE: Record<C.MediaId, NomeLucide> = { prot: "egg", agua: "droplet", sono: "moon", kcal: "info" };
export const FILL: Record<C.MediaId, "barra" | "agua" | "anel"> = { prot: "barra", agua: "agua", sono: "anel", kcal: "anel" };
const CASAS: Record<C.MediaId, number> = { prot: 0, agua: 1, sono: 1, kcal: 0 };
export const num = (id: C.MediaId, n: number) => fmt(n, CASAS[id]);
/** "7h12" (sono), "96 g", "1,6 L", "1.310" (kcal: a unidade vai na linha de baixo, como no preview) */
export function valorDia(id: C.MediaId, n: number | null) {
  if (n == null) return null;
  if (id === "sono") { const h = Math.floor(n), m = Math.round((n - h) * 60); return m === 60 ? `${h + 1}h` : `${h}h${String(m).padStart(2, "0")}`; }
  return `${num(id, n)}${id === "prot" ? " g" : id === "agua" ? " L" : ""}`;
}
const metaDia = (m: C.MetricaDia) => (m.meta != null ? `de ${num(m.id, m.meta)} ${m.un}` : null);
export const subDia = (m: C.MetricaDia) => m.hoje == null ? "toque para registrar" : metaDia(m) ?? "hoje"; // sem meta, a dica já compara com a média da semana

/** O preenchimento da caixa: anel (sono, kcal), tubo (água) ou barra (proteína). O rótulo diz a porcentagem e a escala. */
export const Enche = ({ m, grande }: { m: C.MetricaDia; grande?: boolean }) => {
  const rotulo = `${m.nome}: ${m.pct}% ${m.meta != null ? "da meta" : "do melhor dia dos 7"}`, f = FILL[m.id];
  return f === "anel" ? <AnelMedidor pct={m.pct} rotulo={rotulo} grande={grande} /> : f === "agua" ? <Agua pct={m.pct} rotulo={rotulo} grande={grande} /> : <Barra pct={m.pct} rotulo={rotulo} />;
};

/** Abre a folha da métrica a partir do elemento tocado; o módulo baixa no 1º toque (fora do JS inicial). */
export function abrirMetrica(id: C.MetricaId, de: Element | null) {
  import("./metrica-folha.tsx").then((f) => openSheet(() => <f.Folha id={id} />, undefined, { de }),
    () => toast("Não deu para abrir agora. Confira a conexão e toque de novo.", "erro"));
}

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

function Caixa({ m, k }: { m: C.MetricaDia; k: number }) {
  const v = m.hoje == null ? null : num(m.id, m.hoje), meta = metaDia(m);
  const aria = rotuloDoDia(m.nome, v, m.un, meta, m.dica.texto);
  return <Cartao vidro cls="met" style={`--k:${k}`} aria-label={aria} aria-haspopup="dialog" onPointerDown={lenteAoToque as never}
    onClick={(e) => abrirMetrica(m.id, e.currentTarget)}>
    <span class="met-luz" aria-hidden="true" />
    <span class="met-top"><Lucide nome={ICONE[m.id]} tam={20} cls="met-ic" /><span class="kicker">{m.nome}</span></span>
    <span class="met-v"><b class="num">{valorDia(m.id, m.hoje) ?? "—"}</b><span class="sub small num">{subDia(m)}</span></span>
    <Enche m={m} />
    <Dica as="span" estado={m.dica.estado}>{m.dica.texto}</Dica>
  </Cartao>;
}

/** Sono, proteína, água e kcal de hoje (2×2 no celular; com espaço, as 4 lado a lado). */
export function Metricas({ view }: { view: C.HomeView }) {
  const [ref, vis] = useVisivel<HTMLDivElement>();
  const ms = C.metricasDoDia({ hoje: today, medias: view.medias, comida: view.comida });
  return <section class="hm-mets-s" aria-label="Métricas de hoje">
    <div ref={ref} class={`mets${vis ? " vis" : ""}`} role="group" aria-label="Sono, proteína, água e kcal de hoje">
      {ms.map((m, k) => <Caixa key={m.id} m={m} k={k} />)}</div>
  </section>;
}

/** Médias de 7 dias (proteína, água, sono) num cartão de vidro: uma linha por média, com a dica de estado; o toque abre a folha. */
export function Medias({ medias }: { medias: C.MediaCard[] }) {
  return <Cartao vidro tag="section" cls="hm-medias" aria-labelledby="hm-medias-t">
    <div class="row between wrapx" style="gap:8px"><h2 id="hm-medias-t">Médias da semana</h2><span class="small sub">últimos 7 dias</span></div>
    {medias.map((m) => {
      const b = C.boxDaMedia(m);
      return <Linha key={m.id} icone={<Lucide nome={ICONE[m.id]} tam={20} cls="met-ic lin-ic" />} titulo={m.nome}
        valor={m.media == null ? "—" : `${num(m.id, m.media)} ${m.unidade}`} onClick={(e) => abrirMetrica(m.id, e.currentTarget)}>
        {b && m.media != null ? <Dica as="span" estado={b.dica.estado}>{b.dica.texto}</Dica> : <small class="sub">{m.vazio.texto}</small>}
      </Linha>;
    })}
  </Cartao>;
}
