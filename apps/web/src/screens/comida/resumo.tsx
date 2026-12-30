// #426 Resumo do dia (D-03 §1.4, §2.2 A, §2.4 A): anel da proteína, linha das calorias, "Faltam X g", e "Por refeição" (#609: 5 linhas,
// ícone, nome, marca fina e valor; "Proteína | Calorias" troca a métrica; tocar numa coluna rola a conversa até o cartão; ≈ listrado).
// Quando o resumo sai da tela, uma faixa compacta de vidro (70/150 g · 892/2.600 kcal) aparece no topo e leva de volta num toque.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Ref } from "preact";
import { MEAL_NM, somarMacros } from "@ciclo/core";
import type { Meal } from "@ciclo/core";
import { calc, today } from "../../lib/store/index.ts";
import { foodDoDia, foodTotals } from "../../lib/store/regras.ts";
import { LinhaMacros } from "./macros.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Barra } from "../../lib/ui/barra.tsx";
import { Seg } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import type { NomeLucide } from "../../lib/ui/lucide/index.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { fmt, longDate } from "../../lib/util.ts";
import { colunasDoDia, preferenciasResumo, regras } from "./medias.ts";
import { AguaDoDia, JejumDoDia } from "./agua-jejum.tsx";
import { AnelProporcao } from "./cartao-refeicao.tsx";
import { Anel } from "../../lib/grafico/solido.tsx";
import { faltaDoDia } from "./registro.tsx";
import { pararRolagemAoFim } from "./rolagem.ts";
import { GraficoDias } from "./painel.tsx";
import { foodPanel } from "./medias.ts";

type Metrica = "prot" | "kcal";
const reduz = () => !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
const hhmm = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const pct = (v: number, meta: number) => (meta > 0 ? Math.min(100, Math.round((v / meta) * 100)) : 0);

/** Rola a conversa até o 1º cartão da refeição; refeição sem registro explica o que fazer (o toque nunca morre calado). */
function irParaRefeicao(m: Meal) {
  const cartao = document.querySelector<HTMLElement>(`.cm-thread [data-meal="${m}"]`);
  if (!cartao) return toast(`${MEAL_NM[m]}: sem registro. Escreva o que comeu na conversa.`);
  pararRolagemAoFim();
  cartao.scrollIntoView({ block: "center", behavior: reduz() ? "auto" : "smooth" });
}

/** #609 O ícone de cada refeição (Lucide solto, sem caixinha): café, almoço, lanche, jantar e ceia. */
export const ICONE_REFEICAO: Record<Meal, NomeLucide> = { cafe: "coffee", almoco: "utensils", lanche: "apple", jantar: "soup", ceia: "moon" };

/** #609 "Por refeição": uma linha por refeição (ícone, nome, marca fina de proporção, valor). Refeição sem registro: traço discreto, sem barra. */
export function PorRefeicao({ dia }: { dia: string }) {
  const [metrica, setMetrica] = useState<Metrica>("prot");
  const [trocou, setTrocou] = useState(false); // a cascata dos valores é da troca do Seg, não da 1ª entrada
  const d = calc().diet, meta = metrica === "prot" ? d.protein : d.kcal, un = metrica === "prot" ? "g" : "kcal";
  const cols = colunasDoDia(dia, metrica, meta);
  return <div class="cm-pref">
    <div class="cm-pref-cab"><h3 class="cm-h">Por refeição</h3>
      <Seg<Metrica> opts={[["prot", "Proteína"], ["kcal", "Calorias"]]} value={metrica} onPick={(m) => { setTrocou(true); setMetrica(m); }} label="Métrica por refeição" cls="cm-pref-seg" desliza /></div>
    <ul class="cm-refs" key={metrica} data-troca={trocou ? "1" : undefined}>{cols.map((c, i) => {
      const rot = c.naoComi ? `${MEAL_NM[c.meal]}: não comi, conta 0` : c.vazia ? `${MEAL_NM[c.meal]}: sem registro`
        : `${MEAL_NM[c.meal]}: ${c.estimada ? "cerca de " : ""}${fmt(c.valor)} ${un}, ${c.pct}% da meta do dia${c.estimada ? ", completado pela média da refeição" : ""}`;
      const marca = c.valor > 0 && !c.vazia && !c.naoComi;
      return <li key={c.meal} style={`--i:${i}`}><button type="button" class={`cm-ref${c.vazia ? " vazio" : ""}${c.estimada ? " est" : ""}${c.naoComi ? " nao" : ""}`} aria-label={rot} onClick={() => irParaRefeicao(c.meal)}>
        <Lucide nome={ICONE_REFEICAO[c.meal]} tam={20} cls="cm-ref-i" />
        <span class="cm-ref-n" aria-hidden="true">{MEAL_NM[c.meal]}</span>
        <span class="cm-ref-marca" aria-hidden="true">{marca && <i style={`width:${Math.min(100, Math.max(4, c.pct))}%`} />}</span>
        <b class="cm-ref-v num" aria-hidden="true">{c.naoComi ? "não comi" : c.vazia ? "—" : <>{c.estimada ? "≈" : ""}{fmt(c.valor)}<small>{un}</small></>}</b></button></li>;
    })}</ul>
  </div>;
}

/** #573 carboidrato e gordura do dia em linha discreta (com a meta personalizada, se a pessoa ligou); kcal não muda. */
function macrosDoDia(dia: string) {
  const m = somarMacros(foodDoDia(dia));
  return <LinhaMacros carb={m.carb} gord={m.gord} parcial={m.parcial} comMeta cls="cm-res-mac" />;
}

/** O cartão do resumo. `refEl` deixa a faixa compacta saber quando ele saiu da tela. */
export function ResumoDia({ dia, refEl }: { dia: string; refEl: Ref<HTMLElement> }) {
  const d = calc().diet, t = foodTotals(dia), mostrar = preferenciasResumo(), jejum = regras().jejum;
  const { f } = faltaDoDia(dia);
  const batida = !f.sugestoes.length;
  // #529 troca seca: o resumo não remonta (o anel não enche de novo), então o balão aberto do anel/colunas fecha sozinho com o dia, também por teclado
  // (o balão fecha com um toque fora dele: o evento é o mesmo que ele já escuta)
  const primeiro = useRef(true);
  useEffect(() => {
    if (primeiro.current) { primeiro.current = false; return; }
    if (typeof PointerEvent === "function") document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  }, [dia]);
  return <Cartao tag="section" cls="cm-resumo" refEl={refEl} aria-label="Resumo do dia">
    <div class="cm-res-top">
      <Anel valor={t.prot} meta={d.protein} unit="g" nome={`Proteína ${dia === today ? "de hoje" : `de ${longDate(dia)}`}`} />
      <div class="cm-res-d">
        <p class="kicker">{dia === today ? `Hoje até ${hhmm()}` : longDate(dia)}</p>
        <p class="cm-res-l"><span class="sub">Proteína</span> <b class="num">{fmt(t.prot)}</b> <span class="sub num">de {fmt(d.protein)} g</span></p>
        {mostrar.kcal && <div class="cm-res-k"><p class="cm-res-l"><span class="sub">Calorias</span> <b class="num">{fmt(t.kcal)}</b> <span class="sub num">de {fmt(d.kcal)}</span></p>
          <Barra pct={pct(t.kcal, d.kcal)} rotulo="Calorias do dia" /></div>}
        {mostrar.macros && macrosDoDia(dia)}
        <Dica estado={batida ? "feito" : "falta"} texto cls="cm-res-falta">
          {batida ? <>Proteína batida{f.kcal ? `; faltam ~${fmt(f.kcal)} kcal para a meta` : ""}. O resto é livre.</>
            : <>Faltam {fmt(f.prot)} g de proteína{f.kcal ? ` e ~${fmt(f.kcal)} kcal` : ""}.</>}
        </Dica>
        {dia === today && mostrar.agua && <AguaDoDia />}
        {dia === today && jejum?.ativo && <JejumDoDia jejum={jejum} />}
      </div>
    </div>
    {mostrar.porRef && <PorRefeicao dia={dia} />}
  </Cartao>;
}

/** Faixa compacta: aparece quando o resumo sai da tela e volta a ele num toque. Sem IntersectionObserver (testes) não aparece. */
export function FaixaResumo({ dia, alvo, ativa }: { dia: string; alvo: { current: HTMLElement | null }; ativa: boolean }) {
  const [fora, setFora] = useState(false);
  useEffect(() => {
    const el = alvo.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver(([e]) => setFora(!e.isIntersecting), { threshold: 0 });
    io.observe(el); return () => io.disconnect();
  }, [alvo, dia]);
  if (!fora || !ativa) return null;
  const d = calc().diet, t = foodTotals(dia);
  return <button type="button" class="cm-fixo vidro" aria-label={`Voltar ao resumo: proteína ${fmt(t.prot)} de ${fmt(d.protein)} g, calorias ${fmt(t.kcal)} de ${fmt(d.kcal)}`}
    onClick={() => { pararRolagemAoFim(); alvo.current?.scrollIntoView({ block: "start", behavior: reduz() ? "auto" : "smooth" }); }}>
    <AnelProporcao pct={pct(t.prot, d.protein)} px={28} rotulo={`${pct(t.prot, d.protein)}% da meta de proteína`} /><span class="num"><b>{fmt(t.prot)}</b>/{fmt(d.protein)} g</span>
    <span class="num"><b>{fmt(t.kcal)}</b>/{fmt(d.kcal)} kcal</span><Lucide nome="chevron-up" tam={20} />
  </button>;
}

/** Computador: a semana ao lado do resumo, proteína e calorias lado a lado (a completa fica na aba Semana). Escondida no celular por CSS. */
export function MiniSemana() {
  const { cur, targets } = foodPanel();
  if (cur.daysLogged === 0) return null;
  const dias = (k: "prot" | "kcal") => cur.days.map((x) => ({ date: x.date, v: x[k], logged: x.conta, est: x.estimadas.length > 0 }));
  return <div class="cm-mini">
    <GraficoDias semRepetir titulo="Proteína · 7 dias" nome="Proteína por dia" unit=" g" meta={targets.protein} ordem={2}
      valor={`${fmt(cur.avgProt!)} g`} sub={`meta ${fmt(targets.protein)} g · ${cur.protPct}%`} dias={dias("prot")} />
    <GraficoDias semRepetir titulo="Calorias · 7 dias" nome="Calorias por dia" unit=" kcal" meta={targets.kcal} ordem={3}
      valor={`${fmt(cur.avgKcal!)} kcal`} sub={`meta ${fmt(targets.kcal)} kcal · ${cur.kcalPct}%`} dias={dias("kcal")} />
  </div>;
}
