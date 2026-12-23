// Cardio por modalidade (#44): lista com ícone (esporte → qual?), duração, intensidade leve/moderado/forte e distância opcional.
// A kcal vem da estimativa por MET (Compendium) e entra no gasto do dia; conta no resumo da semana, no Histórico e na Home.
// #430 Layout novo: modalidade em chips com ícone, campo − +, a semana em colunas Sólidas (lib/grafico, minutos por dia) e apagar com
// "Desfazer" por 5 s (decisao-comida §2.6): apaga na hora e o Desfazer registra a mesma sessão de novo.
import { useRef, useState } from "preact/hooks";
import { C, S, calc, commit, dates, today } from "../../lib/store/index.ts";
import { HttpError, send } from "../../lib/api/index.ts";
import { Chip, Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { CampoNumero, conferirCampos } from "../../lib/ui/campo-numero.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { avisarErro, comDesfazer } from "../../lib/aviso/index.tsx";
import { pulsa } from "../../lib/dicas/index.ts";
import { fmt, longDate, uid } from "../../lib/util.ts";
import { cardioMinutosPorDia } from "@ciclo/core/treino-abas";
import { CartaoGrafico, Colunas } from "../../lib/grafico/solido.tsx";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { cardioLine, cardioName } from "./cardio-texto.ts";
import "./abas.css";

export { cardioLine, cardioName };

const LETRA = ["S", "T", "Q", "Q", "S", "S", "D"];
/** Esporte (futsal, tênis…) abre a pergunta "qual?"; o resto é a própria modalidade. */
const modOf = (type: string) => C.isEsporte(type) ? C.MODALIDADES.find((m) => m.esporte)!.id : C.MODALIDADES.some((m) => m.id === type) ? type : C.MODALIDADES[0].id;
const iconeDe = (type: string) => C.MODALIDADES.find((m) => m.id === modOf(type))?.icon ?? "run";

// #430 Fila por sessão: o POST de cada registro fica guardado; apagar espera ele (com o id do servidor), e o Desfazer só reposta
// se o DELETE deu certo. Erro do servidor tira o registro da tela (o toast do erro já sai pelo `send`); nada é engolido calado.
const posts = new WeakMap<C.CardioEntry, Promise<string | null>>();
const tirar = (e: C.CardioEntry) => { S.week.cardio = S.week.cardio.filter((x) => x !== e); commit(); };
function postar(e: C.CardioEntry) {
  const p = send<{ id: string }>("POST", "/api/cardio", { date: e.date, type: e.type, minutes: e.minutes, intensity: e.intensity, distanceKm: e.distanceKm })
    .then((r) => { if (r?.id) { e.id = r.id; commit(); return r.id; } return null; }) // null: sem rede, foi para a fila e sai quando voltar
    .catch(() => { tirar(e); avisarErro("O cardio não foi salvo. Confira os valores e registre de novo."); return null; });
  posts.set(e, p);
  return p;
}
/** Apaga no servidor depois do POST pendente. true = apagado (ou na fila com o id certo); false = ficou como estava. */
async function apagar(e: C.CardioEntry): Promise<boolean> {
  const pend = posts.get(e);
  const sid = pend ? await pend : e.id;
  if (!sid) { // o registro ainda está na fila offline: sem o id do servidor não dá para apagar agora
    if (pend) avisarErro("Sem conexão: este cardio ainda não chegou ao servidor. Apague quando o sinal voltar.");
    return false;
  }
  try { await send("DELETE", `/api/cardio/${encodeURIComponent(sid)}`); return true; }
  catch (x) { return x instanceof HttpError && x.status === 404; } // já não existia = apagado; outro erro já avisou pelo `send`
}
const numeroKm = (s: string) => (/^\s*\d+(?:[.,]\d+)?\s*$/.test(s) ? parseFloat(s.replace(",", ".")) : NaN);

export function Cardio() {
  const [type, setType] = useState(C.MODALIDADES[0].id), [minutes, setMinutes] = useState(C.TIPOS_CAMPO.cardio.inicio), [intensity, setIntensity] = useState<C.Intensity>("zona2"), [km, setKm] = useState("");
  const c = C.CARDIO_BY_ID[type], hasKm = c.units.includes("km"), mod = modOf(type), esporte = !!C.MODALIDADES.find((m) => m.id === mod)?.esporte;
  const pick = (id: string) => { setType(id); if (!C.CARDIO_BY_ID[id].units.includes("km")) setKm(""); if (C.isEsporte(id) && intensity === "zona2") setIntensity("moderado"); };
  const kmNum = numeroKm(km);
  const draft = { type, minutes, intensity, distanceKm: hasKm && km.trim() && Number.isFinite(kmNum) ? kmNum : null };
  const err = C.checkCardio(draft) ?? (km.trim() && hasKm && !Number.isFinite(kmNum) ? "Distância só com números, como 4,2 (sem letras)." : null);
  const kg = calc().weightKg;
  const w = C.cardioWeekSummary(S.week.cardio, dates[0], dates[6], kg);
  const minAgora = useRef(minutes); minAgora.current = minutes; // o "Registrar" lê o que o campo acabou de gravar
  const save = (ev: Event) => {
    const ruim = conferirCampos();
    if (ruim) return toast(ruim, "erro");
    if (err) return toast(err);
    const e: C.CardioEntry = { id: uid(), date: today, ...draft, minutes: minAgora.current };
    S.week.cardio = [...S.week.cardio, e]; commit(); void postar(e);
    pulsa(ev.currentTarget as Element);
    setKm(""); toast("Cardio registrado · conta na semana");
  };
  const del = (e: C.CardioEntry) => {
    tirar(e);
    const apagou = apagar(e).then((ok) => { if (!ok && !S.week.cardio.includes(e)) { S.week.cardio = [...S.week.cardio, e]; commit(); } return ok; });
    comDesfazer(`${cardioName(e.type)} de ${longDate(e.date)} apagado`, () => {
      void apagou.then((ok) => { // só reposta o que de fato saiu do servidor: nunca duplica
        if (!ok) return;
        const volta: C.CardioEntry = { ...e, id: uid() };
        S.week.cardio = [...S.week.cardio, volta]; commit(); void postar(volta);
      });
    });
  };
  const porDia = cardioMinutosPorDia(S.week.cardio, dates, today), longos = dates.map((d) => longDate(d));
  const hojeKcal = C.cardioDayKcal(S.week.cardio, today, kg);
  const registros = [...S.week.cardio].sort((a, b) => (a.date < b.date ? 1 : -1));
  return <>
    <h2 class="ab-tit">Cardio</h2>
    <div class="grid dash"><div class="stack">
      <Cartao cls="cardio-form"><h2>Registrar sessão</h2>
        <span class="f cd-f" id="cTipo">Modalidade</span>
        <div class="chips cd-chips" role="group" aria-labelledby="cTipo">{C.MODALIDADES.map((x) => <Chip key={x.id} on={mod === x.id} onClick={() => pick(x.id)}><Icon id={x.icon} />{x.nm}</Chip>)}</div>
        {esporte && <><span class="f cd-f" id="cEsp">Qual esporte?</span>
          <div class="chips cd-chips" role="group" aria-labelledby="cEsp">{C.CARDIO_ESPORTES.map((x) => <Chip key={x.id} on={type === x.id} onClick={() => pick(x.id)}>{x.nm}</Chip>)}</div></>}
        <div class="cd-campos"><div><span class="f">Minutos</span><CampoNumero tipo="cardio" rotulo="Minutos" valor={minutes} onMuda={(v) => { minAgora.current = v; setMinutes(v); }} /></div>
          {hasKm && <div class="cd-km"><label class="f" for="cKm">Distância (km, opcional)</label><input class="input" id="cKm" inputMode="decimal" placeholder="ex.: 4,2" value={km} onInput={(e) => setKm(e.currentTarget.value)} /></div>}</div>
        <span class="f cd-f">Intensidade</span>
        <Seg opts={(Object.keys(C.INTENSITIES) as C.Intensity[]).map((k) => [k, C.INTENSITIES[k].nm] as [C.Intensity, string])} value={intensity} onPick={setIntensity} label="Intensidade" />
        <p class="tiny sub cd-desc">{C.INTENSITIES[intensity].desc}</p>
        <p class="small num cd-kcal">≈ {fmt(C.cardioKcalOf({ type, intensity, minutes }, kg))} kcal <span class="sub">(estimativa: MET × peso × tempo, Compendium of Physical Activities)</span></p>
        {err && <Dica estado="atencao" role="alert" cls="cd-erro">{err}</Dica>}
        <Botao v="pri" grande cheio cls="cd-go" onClick={save} motivo={err}><Icon id="check" />Registrar</Botao></Cartao></div>
      <div class="stack">
        <CartaoGrafico titulo="Cardio da semana" valor={`${w.minutes} min`} nome="o cardio da semana"
          sub={<span class="num">{w.sessions} {w.sessions === 1 ? "sessão" : "sessões"}{w.km ? ` · ${fmt(w.km, 1)} km` : ""} · ≈ {fmt(w.kcal)} kcal</span>}
          tabela={{ legenda: "Minutos de cardio por dia da semana", colunas: ["Dia", "Minutos"], linhas: dates.map((d, i) => [longos[i], porDia[i] == null ? "ainda não chegou" : `${porDia[i]} min`]) }}
          depois={hojeKcal > 0 ? <p class="small num">Gasto do cardio hoje: <b>≈ {fmt(hojeKcal)} kcal</b> <span class="sub">(soma no gasto do dia)</span></p> : <p class="small sub">Nenhum cardio hoje.</p>}>
          <Colunas values={porDia} rotulos={LETRA} rotulosLongos={longos} nome="Minutos de cardio por dia" unit=" min" rotulosTodos semRegistroTxt="ainda não chegou" />
        </CartaoGrafico>
        <Cartao cls="linhas cd-regs"><h2 class="cd-h">Registros da semana</h2>{registros.length ? registros.map((e) =>
          <div class="cd-reg" key={e.id}><Linha icone={iconeDe(e.type)} titulo={cardioName(e.type)} sub={`${longDate(e.date)} · ${cardioLine(e)} · ≈ ${fmt(C.cardioKcalOf(e, kg))} kcal`} />
            <BotaoIcone rotulo={`Apagar ${cardioName(e.type)} de ${longDate(e.date)}`} icone="x" onClick={() => del(e)} /></div>)
          : <p class="small sub">Nenhum cardio nesta semana. O que você registrar aparece aqui e soma no gasto do dia.</p>}</Cartao>
      </div></div></>;
}
