// Saúde da semana: sono, álcool, fumo, cafeína, água e cardio (médias do core) + a regra de manutenção por saúde.
// #527 fiel ao preview d04: gráfico do sono com unidade (0h/4h/8h, "7h02 de média") e linhas Linha com ícone, título, apoio e valor.
import { C, S, calc, dates } from "../../lib/store/index.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { Ico, type NomeIco } from "./icones.tsx";
import { diasAlcool } from "../../lib/store/regras.ts";
import { detalheBebida } from "../comida/bebida.tsx";
import { fmt, DOW_NM, dowIdx } from "../../lib/util.ts";
import { CartaoGrafico, Colunas } from "../../lib/grafico/solido.tsx";
import { Estado } from "../../lib/aviso/index.tsx";
import { href } from "../../lib/roteador/index.ts";
import { D, checkinOf } from "../../lib/diario/estado.ts";
import type { Checkout } from "../../lib/diario/estado.ts";
import { Linha } from "../../lib/ui/linha.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const lite = (c: Checkout): C.CheckoutLite => ({ date: c.date, alcohol: c.alcohol, smoke: c.smoke, smokeQty: c.smokeQty, caffeineLate: c.caffeineLate, waterMl: c.waterMl, cardioMin: c.cardio?.minutes ?? null, steps: c.cardio?.steps ?? null, mood: c.mood });

export function semanaSaude() {
  const ci = dates.map((d) => ({ date: d, ck: checkinOf(d) })).filter((x) => x.ck).map((x) => ({ date: x.date, sleepH: x.ck!.sleepH }));
  const cardio = C.cardioWeekSummary(S.week.cardio, dates[0], dates[6], calc().weightKg).minutes;
  const alcool = diasAlcool().filter(d => dates.includes(d.date));
  const h = C.healthWeek(dates, ci, Object.values(D.checkouts).map(lite), cardio, alcool);
  return { h, estimado: alcool.some(d => d.estimado), m: C.healthMaintenance(h) };
}

const LIMITE_ABAIXO = 6.5; // o apoio do gráfico conta as noites abaixo de 6h30 (só leitura; a regra de manutenção do core usa a média < 6 h)

export function Saude() {
  const { h, m, estimado } = semanaSaude();
  const stats: [NomeIco, string, string, string][] = [
    ["bebida", "Álcool", `${h.alcoolDias} ${h.alcoolDias === 1 ? "dia" : "dias"}`, detalheBebida({ ml: h.alcoolMl, kcal: h.alcoolKcal, estimado }) || "na semana"],
    ["fumo", "Fumo / vape", `${h.smokeDays} ${h.smokeDays === 1 ? "dia" : "dias"}`, h.smokeQty ? `${h.smokeQty} no total` : "na semana"],
    ["atividade", "Cardio", `${h.cardioMin} min`, "treino + checkout"],
    ["agua", "Água", h.waterAvgMl == null ? "—" : `${fmt(h.waterAvgMl / 1000, 1)} L`, "por dia"],
    ["cafe", "Cafeína após 16h", `${h.caffeineLateDays} ${h.caffeineLateDays === 1 ? "dia" : "dias"}`, "na semana"],
  ];
  const noites = dates.map((d) => checkinOf(d)?.sleepH ?? null);
  const abaixo = noites.filter((v) => v != null && v < LIMITE_ABAIXO).length;
  const subSono = [`meta de 8h`, abaixo ? `${abaixo} ${abaixo === 1 ? "noite abaixo" : "noites abaixo"} de 6h30` : "nenhuma noite abaixo de 6h30", h.sleepNights < 7 ? `${h.sleepNights} de 7 registradas` : ""].filter(Boolean).join(" · ");
  const sono = h.sleepNights ? <CartaoGrafico titulo="Sono · 7 noites" valor={`${C.horasHM(C.mediaHoras(noites) ?? 0)} de média`} sub={subSono} nome="Sono da semana" ordem={0}
      tabela={{ legenda: "Horas de sono por noite", colunas: ["Noite", "Sono"], linhas: dates.map((d, i) => [`${DOW_NM[dowIdx(d)]} ${d.slice(8)}`, noites[i] == null ? "sem registro" : C.horasHM(noites[i]!)]) }}>
      <Colunas values={noites} rotulos={dates.map((d) => DOW_NM[dowIdx(d)])} rotulosLongos={dates.map((d) => `${DOW_NM[dowIdx(d)]} ${d.slice(8)}`)} nome="Sono" formato={C.horasHM} meta={8} max={10}
        eixo={{ ticks: [0, 4, 8], formato: (t) => `${t}h` }} rotulosTodos metaSolida semLegenda semRegistroTxt="sem registro" />
    </CartaoGrafico>
    : <Cartao><Estado tipo="vazio" titulo="Sem noites registradas ainda" acao={{ label: "Fazer o check-in", onClick: () => document.getElementById("checkin")?.scrollIntoView({ block: "start" }) }}>O sono aparece aqui depois do primeiro check-in.</Estado></Cartao>;
  return <>{sono}<Cartao cls="dia-saude">
    <div class="row between wrapx dia-cab-saude"><div><p class="kicker">Saúde da semana · {C.faixaDaSemana(dates)}</p><h2 class="dia-tit">Hábitos</h2></div><span class="small sub num">{h.checkouts} de 7 checkouts</span></div>
    <div class="dia-linhas">{stats.map(([ic, k, v, s]) => <Linha key={k} icone={<Ico nome={ic} tam={22} />} titulo={k} sub={s} valor={v} cls="dia-lin" />)}</div>
    {m.suggest && <Dica estado="atencao" texto role="status" cls="dia-aviso">Semana de manutenção sugerida: {m.reasons.join(", ")}. O Chat considera isso na revisão.</Dica>}
    <p class="tiny sub dia-nota-rodape">Essas médias entram no resumo que o Chat lê e na revisão de domingo.</p>
    <Linha cls="dia-exames dia-lin" icone={<Ico nome="laudo" tam={22} />} titulo="Exames" sub={C.resumoExames(D.exams)} href={href("diario", ["exames"])} />
  </Cartao></>;
}
