// #431 Folha de uma métrica da Hoje (baixa no 1º toque numa caixa ou numa linha das Médias). Abre SEMPRE, com ou sem dado do dia:
// número de hoje, o mesmo preenchimento maior, a dica, o registro rápido ali mesmo e os 7 dias. A tela inteira fica como ação secundária.
// Registro: proteína e kcal pelo texto da Comida (addFood); água +250 ml no checkout do dia do Diário (relido antes, só a água muda,
// até 10 L; regras em ./registro.ts); sono pelas horas do check-in do dia (sem check-in, o check-in de 5 toques ali mesmo). Dados da
// pessoa só como texto (nunca HTML).
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { today } from "../../lib/store/index.ts";
import { addFood } from "../../lib/store/regras.ts";
import { SERVER } from "../../lib/api/index.ts";
import { D, bootDiario, checkinOf, emptyCheckout, hojeDiario, loadDiario, saveCheckin, saveCheckout } from "../../lib/diario/estado.ts";
import { alcoolNoDia, respostaAlcool } from "../../lib/store/regras.ts";
import { CK } from "../diario/checkin.tsx";
import { aguaNoCheckout, cabeAgua, sonoNoCheckin } from "./registro.ts";
import { SheetHead, closeSheet } from "../../lib/folha/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { useProgresso } from "../../lib/ui/progresso.ts";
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

/** Garante o Diário carregado (a folha pode abrir antes de a faixa ou a tela do Diário pedir). */
function useDiario() { useEffect(() => { if (!D.loaded) void (SERVER ? loadDiario() : bootDiario()); }, []); }
/** Relê o Diário antes de gravar (o checkout e o check-in podem ter mudado em outro aparelho): false = não deu para conferir. */
async function releDiario() { if (!SERVER) return true; await loadDiario(); return !D.failed; }

/** Água: +250 ml no checkout do dia do Diário (vira às 07:00), relido antes de gravar; só a água muda e o limite é 10 L. */
function Agua250() {
  useDiario();
  const [gravando, set] = useState(false), feito = useProgresso(); // #517 gravou: "Pronto" no botão por 1,2 s, sem mudar de tamanho
  const dia = hojeDiario();
  const somar = async () => {
    set(true); const ok = await releDiario();
    if (!ok) { set(false); toast("Não deu para conferir o Diário agora. Confira a conexão e tente de novo.", "erro"); return; }
    const antes = D.checkouts[dia];
    const novo = aguaNoCheckout(antes, emptyCheckout(dia), { resposta: respostaAlcool(dia), dia: alcoolNoDia(dia)?.alcohol });
    if (!novo) { set(false); toast(LIMITE); return; }
    const gravou = saveCheckout(novo);
    ajustarHoje({ media: { id: "agua", v: (novo.waterMl ?? 0) / 1000, date: dia } }); // o tubo sobe na hora (o servidor confirma em seguida)
    const r = await gravou; set(false);
    // #517 o "Pronto" no botão é a confirmação (sem toast por cima do gráfico), e só depois do PUT ok
    if (r === "ok") void feito.pronto();
    else if (r === "fila") toast(`Água de hoje: ${fmt((novo.waterMl ?? 0) / 1000, 2)} L, salva no aparelho. Sobe quando a conexão voltar.`);
    else { await loadDiario(); ajustarHoje({ media: { id: "agua", v: (D.checkouts[dia]?.waterMl ?? antes?.waterMl ?? 0) / 1000, date: dia } }); } // recusou: o erro já saiu no toast; volta ao que o servidor tem
  };
  return <div class="met-det-reg">
    <Botao v="pri" cheio onClick={() => void somar()} carregando={gravando || (!D.loaded && !D.failed)} progresso={feito.valor}
      motivo={D.loaded && !cabeAgua(D.checkouts[dia]) ? LIMITE : !D.loaded && D.failed && "O Diário não carregou. Abra o checkout para registrar a água."}>Registrar 250 ml</Botao>
  </div>;
}
const LIMITE = "O limite é 10 L de água por dia.";

/** Sono com check-in no dia: as horas, gravadas por cima do check-in relido do Diário (a nota e o resto ficam). */
function Sono() {
  useDiario();
  const dia = hojeDiario(), ci = checkinOf(dia);
  if (!ci) return <CheckinRapido dia={dia} />;
  if (!D.loaded) return <p class="small sub" role="status">{D.failed ? "O check-in não carregou. Abra o Diário para trocar o sono." : "Carregando o check-in…"}</p>;
  const pick = async (h: number) => {
    if (!(await releDiario())) { toast("Não deu para conferir o check-in agora. Tente de novo.", "erro"); return; }
    const novo = sonoNoCheckin(D.checkins[dia] ?? (SERVER ? undefined : checkinOf(dia)), h);
    if (!novo) { toast("Não deu para conferir o check-in agora. Abra o Diário para trocar o sono.", "erro"); return; }
    saveCheckin(dia, novo); ajustarHoje({ media: { id: "sono", v: h, date: dia } }); toast(`Sono de hoje: ${h} h`);
  };
  return <div class="met-det-reg"><p class="small">Quantas horas você dormiu?</p>
    <Seg<number> label="Horas de sono" value={ci.sleepH} onPick={(h) => void pick(h)} opts={CK.sleepH.opts} /></div>;
}

/** Sono sem check-in no dia: o check-in da manhã ali mesmo (as 5 respostas de 1 toque; o banco não guarda o sono sozinho e nada é inventado). */
function CheckinRapido({ dia }: { dia: string }) {
  const [v, set] = useState<Record<string, number>>({});
  const falta = Object.keys(CK).filter((k) => v[k] == null);
  const salvar = () => {
    saveCheckin(dia, { sleepH: v.sleepH, energy: v.energy, soreness: v.soreness, stress: v.stress, food: v.food, weightKg: null, note: null });
    ajustarHoje({ media: { id: "sono", v: v.sleepH, date: dia } }); toast("Check-in salvo");
  };
  return <div class="met-det-reg met-ck"><p class="small sub">O sono entra pelo check-in da manhã: 5 toques e pronto.</p>
    {Object.entries(CK).map(([k, c]) => <div class="met-ck-l" key={k}><span class="small">{c.nm}</span>
      <Seg<number> label={c.nm} value={v[k] ?? null} opts={c.opts} onPick={(x) => set({ ...v, [k]: x })} /></div>)}
    <Botao v="pri" cheio onClick={salvar} motivo={!D.loaded ? (D.failed ? "O Diário não carregou. Abra o check-in no Diário." : "Carregando o Diário…")
      : falta.length ? `Falta: ${falta.map((k) => CK[k].nm.toLowerCase()).join(", ")}` : false}>Salvar check-in</Botao></div>;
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
  const semCheckin = id === "sono" && !checkinOf(hojeDiario());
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
