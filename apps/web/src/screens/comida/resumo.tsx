// #426 Resumo do dia (D-03 §1.4, §2.2 A, §2.4 A): anel da proteína, linha das calorias, "Faltam X g", e "Por refeição" em 5 colunas
// (valor em cima, nome embaixo; "Proteína | Calorias" troca a métrica; tocar numa coluna rola a conversa até o cartão; ≈ listrado).
// Quando o resumo sai da tela, uma faixa compacta de vidro (70/150 g · 892/2.600 kcal) aparece no topo e leva de volta num toque.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Ref } from "preact";
import { MEAL_NM } from "@ciclo/core";
import type { Meal } from "@ciclo/core";
import { calc, today } from "../../lib/store/index.ts";
import { foodTotals } from "../../lib/store/regras.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Barra } from "../../lib/ui/barra.tsx";
import { Seg } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { fmt, longDate } from "../../lib/util.ts";
import { colunasDoDia, preferenciasResumo } from "./medias.ts";
import { AnelProporcao } from "./cartao-refeicao.tsx";
import { faltaDoDia } from "./registro.tsx";
import { Colunas } from "./painel.tsx";
import { foodPanel } from "./medias.ts";

type Metrica = "prot" | "kcal";
const reduz = () => !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
const hhmm = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const pct = (v: number, meta: number) => (meta > 0 ? Math.min(100, Math.round((v / meta) * 100)) : 0);

/** Rola a conversa até o 1º cartão da refeição; refeição sem registro explica o que fazer (o toque nunca morre calado). */
function irParaRefeicao(m: Meal) {
  const cartao = document.querySelector<HTMLElement>(`.cm-thread [data-meal="${m}"]`);
  if (!cartao) return toast(`${MEAL_NM[m]}: sem registro. Escreva o que comeu na conversa.`);
  cartao.scrollIntoView({ block: "center", behavior: reduz() ? "auto" : "smooth" });
}

function PorRefeicao({ dia }: { dia: string }) {
  const [metrica, setMetrica] = useState<Metrica>("prot");
  const d = calc().diet, meta = metrica === "prot" ? d.protein : d.kcal, un = metrica === "prot" ? "g" : "kcal";
  const cols = colunasDoDia(dia, metrica, meta);
  const escala = Math.max(meta * 0.45, ...cols.map((c) => c.valor)) || 1;
  return <div class="cm-pref">
    <div class="cm-pref-cab"><h3 class="cm-h">Por refeição</h3>
      <Seg<Metrica> opts={[["prot", "Proteína"], ["kcal", "Calorias"]]} value={metrica} onPick={setMetrica} label="Métrica por refeição" cls="cm-pref-seg" /></div>
    <ul class="cm-cols">{cols.map((c) => {
      const rot = c.naoComi ? `${MEAL_NM[c.meal]}: não comi, conta 0` : c.vazia ? `${MEAL_NM[c.meal]}: sem registro`
        : `${MEAL_NM[c.meal]}: ${c.estimada ? "cerca de " : ""}${fmt(c.valor)} ${un}, ${c.pct}% da meta do dia${c.estimada ? ", completado pela média da refeição" : ""}`;
      return <li key={c.meal}><button type="button" class={`cm-col${c.vazia ? " vazio" : ""}${c.estimada ? " est" : ""}${c.naoComi ? " nao" : ""}`} aria-label={rot} onClick={() => irParaRefeicao(c.meal)}>
        <b class="cm-col-v num" aria-hidden="true">{c.naoComi ? "0" : c.vazia ? "—" : `${c.estimada ? "≈" : ""}${fmt(c.valor)}`}</b>
        <span class="cm-col-tri" aria-hidden="true"><i style={`height:${c.vazia || c.naoComi ? 0 : Math.max(8, Math.round((c.valor / escala) * 100))}%`} /></span>
        <span class="cm-col-n" aria-hidden="true">{MEAL_NM[c.meal]}</span></button></li>;
    })}</ul>
  </div>;
}

/** O cartão do resumo. `refEl` deixa a faixa compacta saber quando ele saiu da tela. */
export function ResumoDia({ dia, refEl, desliza }: { dia: string; refEl: Ref<HTMLElement>; desliza?: "esq" | "dir" }) {
  const d = calc().diet, t = foodTotals(dia), mostrar = preferenciasResumo();
  const { f } = faltaDoDia(dia);
  const batida = !f.sugestoes.length;
  return <Cartao tag="section" cls="cm-resumo" refEl={refEl} aria-label="Resumo do dia" data-desliza={desliza}>
    <div class="cm-res-top">
      <AnelProporcao pct={pct(t.prot, d.protein)} px={120} centro={[fmt(t.prot), `de ${fmt(d.protein)} g`]} rotulo={`Proteína ${dia === today ? "de hoje" : `de ${longDate(dia)}`}: ${fmt(t.prot)} de ${fmt(d.protein)} gramas`} />
      <div class="cm-res-d">
        <p class="kicker">{dia === today ? `Hoje até ${hhmm()}` : longDate(dia)}</p>
        <p class="cm-res-l"><span class="sub">Proteína</span> <b class="num">{fmt(t.prot)}</b> <span class="sub num">de {fmt(d.protein)} g</span></p>
        {mostrar.kcal && <div class="cm-res-k"><p class="cm-res-l"><span class="sub">Calorias</span> <b class="num">{fmt(t.kcal)}</b> <span class="sub num">de {fmt(d.kcal)}</span></p>
          <Barra pct={pct(t.kcal, d.kcal)} rotulo="Calorias do dia" /></div>}
        <Dica estado={batida ? "feito" : "falta"} texto cls="cm-res-falta">
          {batida ? <>Proteína batida{f.kcal ? `; faltam ~${fmt(f.kcal)} kcal para a meta` : ""}. O resto é livre.</>
            : <>Faltam {fmt(f.prot)} g de proteína{f.kcal ? ` e ~${fmt(f.kcal)} kcal` : ""}.</>}
        </Dica>
      </div>
    </div>
    {mostrar.porRef && <PorRefeicao dia={dia} />}
  </Cartao>;
}

/** Faixa compacta: aparece quando o resumo sai da tela e volta a ele num toque. Sem IntersectionObserver (testes) não aparece. */
export function FaixaResumo({ dia, alvo }: { dia: string; alvo: { current: HTMLElement | null } }) {
  const [fora, setFora] = useState(false);
  useEffect(() => {
    const el = alvo.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver(([e]) => setFora(!e.isIntersecting), { threshold: 0 });
    io.observe(el); return () => io.disconnect();
  }, [alvo, dia]);
  if (!fora) return null;
  const d = calc().diet, t = foodTotals(dia);
  return <button type="button" class="cm-fixo vidro" aria-label={`Voltar ao resumo: proteína ${fmt(t.prot)} de ${fmt(d.protein)} g, calorias ${fmt(t.kcal)} de ${fmt(d.kcal)}`}
    onClick={() => alvo.current?.scrollIntoView({ block: "start", behavior: reduz() ? "auto" : "smooth" })}>
    <AnelProporcao pct={pct(t.prot, d.protein)} px={28} rotulo="" /><span class="num"><b>{fmt(t.prot)}</b>/{fmt(d.protein)} g</span>
    <span class="num"><b>{fmt(t.kcal)}</b>/{fmt(d.kcal)} kcal</span><Lucide nome="chevron-up" tam={20} />
  </button>;
}

/** Computador: a semana de proteína ao lado do resumo (a completa fica na aba Semana). Escondida no celular por CSS. */
export function MiniSemana() {
  const { cur, targets } = foodPanel();
  if (cur.daysLogged === 0) return null;
  const est = (x: { estimadas: unknown[] }) => x.estimadas.length > 0;
  return <Cartao tag="section" cls="cm-mini" aria-label="Proteína nos últimos 7 dias">
    <div class="cm-mini-cab"><h3 class="cm-h">Proteína · 7 dias</h3><p class="small num"><b>{fmt(cur.avgProt!)} g</b> <span class="sub">média · meta {fmt(targets.protein)} g</span></p></div>
    <Colunas dias={cur.days.map((x) => ({ date: x.date, v: x.prot, logged: x.conta, est: est(x) }))} meta={targets.protein} unit="g de proteína" bate={(v) => v >= targets.protein * 0.95} />
  </Cartao>;
}
