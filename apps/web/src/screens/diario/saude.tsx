// Saúde da semana: sono, álcool, fumo, cafeína, água e cardio (médias do core) + a regra de manutenção por saúde.
import { C, S, calc, dates } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { diasAlcool } from "../../lib/store/regras.ts";
import { detalheBebida } from "../comida/bebida.tsx";
import { fmt } from "../../lib/util.ts";
import { href } from "../../lib/roteador/index.ts";
import { D, checkinOf } from "../../lib/diario/estado.ts";
import type { Checkout } from "../../lib/diario/estado.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const lite = (c: Checkout): C.CheckoutLite => ({ date: c.date, alcohol: c.alcohol, smoke: c.smoke, smokeQty: c.smokeQty, caffeineLate: c.caffeineLate, waterMl: c.waterMl, cardioMin: c.cardio?.minutes ?? null, steps: c.cardio?.steps ?? null, mood: c.mood });

export function semanaSaude() {
  const ci = dates.map((d) => ({ date: d, ck: checkinOf(d) })).filter((x) => x.ck).map((x) => ({ date: x.date, sleepH: x.ck!.sleepH }));
  const cardio = C.cardioWeekSummary(S.week.cardio, dates[0], dates[6], calc().weightKg).minutes;
  const alcool = diasAlcool().filter(d => dates.includes(d.date));
  const h = C.healthWeek(dates, ci, Object.values(D.checkouts).map(lite), cardio, alcool);
  return { h, estimado: alcool.some(d => d.estimado), m: C.healthMaintenance(h) };
}

export function Saude() {
  const { h, m, estimado } = semanaSaude();
  const n = (v: number | null, d = 1) => (v == null ? "—" : fmt(v, d));
  const stats: [string, string, string][] = [
    ["Sono médio", `${n(h.sleepAvg)} h`, `${h.sleepNights} noites`],
    ["Álcool", `${h.alcoolDias} ${h.alcoolDias === 1 ? "dia" : "dias"}`, detalheBebida({ ml: h.alcoolMl, kcal: h.alcoolKcal, estimado }) || "na semana"],
    ["Fumo / vape", `${h.smokeDays} dias`, h.smokeQty ? `${h.smokeQty} no total` : "na semana"],
    ["Cardio", `${h.cardioMin} min`, "treino + checkout"],
    ["Água", h.waterAvgMl == null ? "—" : `${fmt(h.waterAvgMl / 1000, 1)} L`, "por dia"],
    ["Cafeína após 16h", `${h.caffeineLateDays} dias`, "na semana"],
  ];
  return <Cartao>
    <div class="row between wrapx"><h2>Saúde da semana</h2><span class="badge num">{h.checkouts} checkouts</span></div>
    <div class="dia-stats">{stats.map(([k, v, s]) => <div key={k}><p class="tiny sub">{k}</p><p class="num dia-stat">{v}</p><p class="tiny sub">{s}</p></div>)}</div>
    {m.suggest && <Dica estado="atencao" texto role="status" cls="dia-aviso">Semana de manutenção sugerida: {m.reasons.join(", ")}. O Chat considera isso na revisão.</Dica>}
    <p class="tiny sub" style="margin-top:10px">Essas médias entram no resumo que o Chat lê (ciclo_estado) e na revisão de domingo.</p>
    <Botao cheio style="margin-top:12px" href={href("diario", ["exames"])}><Icon id="info" />Exames</Botao>
  </Cartao>;
}
