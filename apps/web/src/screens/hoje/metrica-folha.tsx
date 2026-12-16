// #431 Folha de uma métrica da Hoje (baixa no 1º toque numa caixa ou numa linha das Médias). Abre SEMPRE, com ou sem dado do dia:
// número de hoje, o mesmo preenchimento maior, a dica, o registro rápido ali mesmo e os 7 dias. A tela inteira fica como ação secundária.
// Registro: proteína e kcal pelo texto da Comida (addFood); água +250 ml no checkout de hoje (só depois de o Diário carregar, para não
// sobrescrever o checkout); sono pelas horas do check-in de hoje (sem check-in, leva a ele). Dados da pessoa só como texto (nunca HTML).
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { today } from "../../lib/store/index.ts";
import { addFood } from "../../lib/store/regras.ts";
import { SERVER } from "../../lib/api/index.ts";
import { D, bootDiario, checkinOf, emptyCheckout, loadDiario, saveCheckin, saveCheckout } from "../../lib/diario/estado.ts";
import { SheetHead, closeSheet } from "../../lib/folha/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Seg } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { BarrasSemana } from "../../lib/grafico/index.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { DOW_NM, dowIdx, fmt } from "../../lib/util.ts";
import { Enche, FILL, num, subDia, valorDia } from "./metricas.tsx";
import { H, ajustarHoje } from "./estado.ts";

const TELA: Record<C.MetricaId, string> = { prot: "Abrir a Comida", kcal: "Abrir a Comida", agua: "Abrir o checkout", sono: "Abrir o check-in" };
const diaCurto = (iso: string) => `${DOW_NM[dowIdx(iso)]} ${Number(iso.slice(8, 10))}`;

/** O que mudou desde a semana passada, em palavras (a seta sozinha não vale: estado nunca só por símbolo). */
function Variacao({ m, un }: { m: C.MediaCard; un: string }) {
  if (m.variacao == null || m.anterior == null || m.media == null) return <p class="small sub">Sem dado da semana passada.</p>;
  const dif = Math.abs(m.media - m.anterior);
  return <p class="small sub num">{m.variacao === "igual" ? "Igual à semana passada." : `${m.variacao === "sobe" ? "Subiu" : "Caiu"} ${num(m.id, dif)} ${un} em relação à semana passada.`}</p>;
}

/** Proteína e kcal: o mesmo texto livre da Comida ("2 ovos e uma banana"); a estimativa entra na hora e o servidor confere. */
function Comer() {
  const [t, set] = useState("");
  const texto = t.trim().slice(0, 300);
  const enviar = (e: Event) => {
    e.preventDefault();
    if (!texto) return;
    const r = addFood(texto);
    ajustarHoje({ comida: { kcal: r.kcal ?? 0, prot: r.prot ?? 0 } });
    set(""); toast(r.kcal ? `Registrado na Comida: cerca de ${fmt(r.kcal)} kcal e ${fmt(r.prot ?? 0)} g de proteína` : "Registrado na Comida");
  };
  return <form class="met-det-reg" onSubmit={enviar}>
    <label>O que você comeu?<input type="text" value={t} maxLength={300} placeholder="Ex.: 2 ovos e uma banana" enterKeyHint="send" autoComplete="off"
      onInput={(e) => set((e.currentTarget as HTMLInputElement).value)} /></label>
    <Botao v="pri" cheio type="submit" motivo={!texto && "Escreva o que você comeu para registrar."}>Registrar</Botao>
  </form>;
}

/** Água: +250 ml no checkout de hoje. Travado até o Diário carregar (o checkout salvo inteiro, sem apagar o resto). */
function Agua250() {
  useEffect(() => { if (!D.loaded) void (SERVER ? loadDiario() : bootDiario()); }, []);
  const somar = () => {
    const co = D.checkouts[today] ?? emptyCheckout(today), ml = (co.waterMl ?? 0) + 250;
    saveCheckout({ ...co, waterMl: ml });
    ajustarHoje({ media: { id: "agua", v: ml / 1000 } });
    toast(`Água de hoje: ${fmt(ml / 1000, 2)} L`);
  };
  return <div class="met-det-reg">
    <Botao v="pri" cheio onClick={somar} carregando={!D.loaded && !D.failed}
      motivo={D.failed && "O Diário não carregou. Abra o checkout para registrar a água."}>Registrar 250 ml</Botao>
  </div>;
}

/** Sono: as horas do check-in de hoje; sem check-in, o caminho é fazê-lo (as outras respostas moram lá). */
function Sono() {
  const ci = checkinOf(today);
  if (!ci) return <div class="met-det-reg"><p class="small sub">O sono entra pelo check-in da manhã, junto com energia e dor.</p>
    <Botao v="pri" cheio href="#diario" onClick={() => closeSheet()}>Fazer o check-in</Botao></div>;
  const pick = (h: number) => { saveCheckin(today, { ...ci, sleepH: h }); ajustarHoje({ media: { id: "sono", v: h } }); toast(`Sono de hoje: ${h} h`); };
  return <div class="met-det-reg"><p class="small">Quantas horas você dormiu?</p>
    <Seg<number> label="Horas de sono" value={ci.sleepH} onPick={pick} opts={[5, 6, 7, 8, 9].map((h) => [h, `${h} h`])} /></div>;
}

export function Folha({ id }: { id: C.MetricaId }) {
  const v = H.view;
  if (!v) return null;
  const m = C.metricasDoDia({ hoje: today, medias: v.medias, comida: v.comida }).find((x) => x.id === id);
  if (!m) return null;
  const s = m.semana, vals = s.dias.map((d) => d.v ?? 0), teto = Math.max(s.meta ?? 0, ...vals) || 1;
  const dias = s.dias.map((d) => ({ rotulo: DOW_NM[dowIdx(d.date)], valor: d.v == null ? "" : num(id, d.v), vazio: d.v == null, hoje: d.date === today,
    pct: d.v == null ? 4 : Math.max(6, Math.round((d.v / teto) * 100)) }));
  const desc = s.dias.map((d) => `${diaCurto(d.date)}: ${d.v == null ? "sem registro" : `${num(id, d.v)} ${m.un}`}`).join(", ");
  const semCheckin = id === "sono" && !checkinOf(today);
  return <div class="met-det">
    <SheetHead kicker="Hoje" title={m.nome} />
    <div class="met-det-topo">
      <span class="met-v"><b class="num">{valorDia(id, m.hoje) ?? "—"}</b><span class="sub small num">{m.hoje == null ? "sem registro hoje" : subDia(m)}</span></span>
      {FILL[id] !== "barra" && <Enche m={m} grande />}
    </div>
    {FILL[id] === "barra" && <Enche m={m} />}
    <Dica estado={m.dica.estado} texto role="note">{m.dica.texto}</Dica>
    {id === "prot" || id === "kcal" ? <Comer /> : id === "agua" ? <Agua250 /> : <Sono />}
    <BarrasSemana dias={dias} metaPct={s.meta != null ? Math.round((s.meta / teto) * 100) : null} rotulo={`${m.nome} nos últimos 7 dias. ${desc}`} />
    <p class="small num">{s.media != null ? `Média dos últimos 7 dias: ${num(id, s.media)} ${m.un}.` : "Sem média dos últimos 7 dias ainda."}</p>
    <Variacao m={s} un={m.un} />
    {!semCheckin && <Botao v="texto" cheio href={s.vazio.href} onClick={() => closeSheet()}>{TELA[id]}</Botao>}
  </div>;
}
