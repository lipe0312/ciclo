// Calendário (preview D-04 §2.1 A): faixa de 7 dias sempre visível no topo e os 30 dias numa folha que cresce do ícone.
// Cada dia tem 2 bolinhas (manhã = check-in, noite = checkout); tracejado neutro = em branco; "C" = o Chat preencheu. Tocar o dia troca o check-in e o checkout.
// #527 o período do calendário (folha e coluna do computador) é o segmento "7 dias | 30 dias".
import { useState } from "preact/hooks";
import { C, commit, today } from "../../lib/store/index.ts";
import { DOW_NM, dowIdx } from "../../lib/util.ts";
import { D, checkinOf } from "../../lib/diario/estado.ts";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Seg } from "../../lib/ui/index.tsx";
import { closeSheet, SheetHead } from "../../lib/folha/index.tsx";

const cobertura = (n: number) => {
  const days = C.lastDays(today, n);
  return { days, cov: C.diaryCoverage(days, days.filter((d) => checkinOf(d)), Object.keys(D.checkouts), today) };
};
const pick = (d: string) => {
  D.sel = d; commit();
  document.getElementById("checkin")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
};
type Dia = ReturnType<typeof cobertura>["cov"]["days"][number];
const rotulo = (x: Dia, claude: boolean) => `${x.date.slice(8)}/${x.date.slice(5, 7)}: check-in ${x.checkin ? "feito" : "pendente"}, checkout ${x.checkout ? "feito" : "pendente"}${claude ? ", preenchido pelo Chat, confira" : ""}`;

function DiaBotao({ x, aoTocar, semana }: { x: Dia; aoTocar: (d: string) => void; semana?: boolean }) {
  const claude = D.checkouts[x.date]?.source === "claude";
  return <button type="button" class={`cal-dia st-${x.state}${x.date === D.sel ? " sel" : ""}${x.date === today ? " hoje" : ""}`} onClick={() => aoTocar(x.date)} aria-label={rotulo(x, claude)} aria-pressed={x.date === D.sel}>
    {semana && <span class="cal-dw" aria-hidden="true">{DOW_NM[dowIdx(x.date)]}</span>}
    <b class="num">{Number(x.date.slice(8))}</b>
    <span class="cal-marcas" aria-hidden="true"><i class={x.checkin ? "on" : ""} /><i class={x.checkout ? "on" : ""} /></span>
    {claude && <span class="cal-claude" aria-hidden="true">C</span>}
  </button>;
}

/** Faixa dos últimos 7 dias, sempre no topo (no computador sobe para o cabeçalho, à direita do título). */
export function Faixa() {
  const { cov } = cobertura(7);
  return <div class="cal-faixa" role="group" aria-label="Últimos 7 dias">{cov.days.map((x) => <DiaBotao key={x.date} x={x} semana aoTocar={pick} />)}</div>;
}

/** Corpo do calendário: segmento 7 dias | 30 dias, cobertura e grade. Na folha (celular) e fixo na coluna da direita (computador). */
export function Cal30({ aoTocar, titulo, inicial = 30 }: { aoTocar: (d: string) => void; titulo?: string; inicial?: 7 | 30 }) {
  const [n, setN] = useState<number>(inicial);
  const { days, cov } = cobertura(n);
  return <div class="dia-cal30">
    <div class="dia-cal-top">{titulo && <h2 class="dia-tit">{titulo}</h2>}
      <Seg opts={[[7, "7 dias"], [30, "30 dias"]]} value={n} label="Período do calendário" cls="dia-seg-p" desliza onPick={setN} /></div>
    <p class="small sub num">{cov.checkins}/{cov.due} check-ins · {cov.checkouts}/{cov.due} checkouts{cov.empty.length ? ` · ${cov.empty.length} ${cov.empty.length === 1 ? "dia" : "dias"} em branco` : ""}</p>
    <div class="cal-grid">
      {DOW_NM.map((w) => <span key={w} class="cal-dow" aria-hidden="true">{w}</span>)}
      {Array.from({ length: dowIdx(days[0]) }, (_, i) => <span key={`v${i}`} />)}
      {cov.days.map((x) => <DiaBotao key={x.date} x={x} aoTocar={aoTocar} />)}
    </div>
    <p class="tiny sub dia-leg"><span class="dia-leg-m" aria-hidden="true"><i class="on" /><i /></span>1ª marca = check-in, 2ª = checkout · tracejado = dia em branco · “C” = o Chat preencheu, confira. Toque num dia para preencher depois.</p>
  </div>;
}

/** Conteúdo da folha de 30 dias (função: re-renderiza com o estado). */
export function Folha30() {
  return <div class="dia-cal30-folha"><SheetHead kicker="" title="Calendário" /><Cal30 aoTocar={(d) => { closeSheet(); pick(d); }} /></div>;
}

/** Computador: o calendário fica sempre aberto (preview D-04 §1.9). */
export const CalendarioFixo = () => <Cartao cls="dia-cal-fixo"><Cal30 titulo="Calendário" aoTocar={pick} /></Cartao>;
