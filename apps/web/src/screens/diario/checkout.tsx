// Checkout da noite, em TODOS os dias (com ou sem academia): treinou, cardio/passos, água, álcool, fumo, cafeína tarde, humor e nota.
// #124 "Treinou? → Não" abre a justificativa opcional (stress, afazeres…), que a IA lê como dado na revisão da semana.
import { useEffect, useRef, useState } from "preact/hooks";
import { C, S, commit, today } from "../../lib/store/index.ts";
import { Icon, Seg, Stepper, toast } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { StepperDigitar } from "../../lib/ui/stepper-digitar.tsx";
import { Mic } from "../../lib/voz/index.tsx";
import { fmt, longDate } from "../../lib/util.ts";
import { fmtLitros } from "../../lib/ui/litros.ts";
import { D, checkinOf, emptyCheckout, saveCheckout } from "../../lib/diario/estado.ts";
import { adicionarBebida, alcoolNoDia } from "../../lib/store/regras.ts";
import { abrirBebida, detalheBebida } from "../comida/bebida.tsx";
import type { Checkout } from "../../lib/diario/estado.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const SIMNAO: [boolean, string][] = [[false, "não"], [true, "sim"]];
const HUMOR: [number, string][] = [[1, "ruim"], [2, "baixo"], [3, "ok"], [4, "bom"], [5, "ótimo"]];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function CheckoutCard() {
  const d = D.sel;
  const saved = D.checkouts[d];
  const [draft, setDraft] = useState<Checkout | null>(null); // null = sem edição: mostra o salvo
  const base = saved ?? emptyCheckout(d), treinouDia = D.dias[d]?.treinou; // #199 o "Treinou?" é a presença do dia (com ou sem checkout)
  const c = draft?.date === d ? draft : treinouDia != null ? { ...base, trained: treinouDia } : base; // trocou o dia no calendário → descarta o rascunho
  const set = (p: Partial<Checkout>) => setDraft({ ...c, ...p });
  const setCardio = (p: Partial<NonNullable<Checkout["cardio"]>>) => { const n = { ...(c.cardio ?? {}), ...p }; set({ cardio: n.type || n.steps != null ? n : null }); };
  const ses = S.week.sessions.find((s: any) => s.date === d);
  const trained = ses ? true : c.trained;
  const aguaInvalida = useRef(false); // campo de água aberto com valor inválido: salvar não passa por cima
  useEffect(() => { aguaInvalida.current = false; }, [d]); // #254 trocou o dia: o campo some, o bloqueio também (efeito, não render)
  function save() {
    if (aguaInvalida.current) return toast("Água: use de 0 a 10 L");
    if (c.cardio?.type && !c.cardio.minutes) return toast("Diga os minutos do cardio");
    saveCheckout({ ...c, waterMl: c.waterMl ?? (sugMl > 0 ? sugMl : null), trained, cardio: c.cardio?.type ? { ...c.cardio, minutes: c.cardio.minutes ?? 20 } : c.cardio });
    setDraft(null);
    toast(c.cardio?.type ? "Checkout salvo · cardio somado na semana" : "Checkout salvo");
  }
  // #198 sem água registrada no dia: mostra a média dos 7 dias como sugestão (nunca grava sozinha)
  const sugMl = c.waterMl == null ? C.aguaSugerida(Object.values(D.checkouts), d) : 0;
  const sugerida = c.waterMl == null && sugMl > 0;
  const water = (c.waterMl ?? sugMl) / 1000;
  const setWater = (l: number) => set({ waterMl: Math.round(clamp(l, 0, 10) * 1000) });
  const alcool = alcoolNoDia(d);
  const escolheu = draft?.date === d && (c.alcoholReported !== saved?.alcoholReported || c.alcohol !== (saved?.alcohol ?? null));
  const bebeu = escolheu || !alcool ? c.alcohol : alcool.alcohol;
  const medida = alcool && detalheBebida(alcool);
  const bebidaNaComida = alcool?.alcohol && (medida || saved?.alcoholReported !== true);
  return <Cartao id="checkout">
    <div class="row between wrapx"><div><p class="kicker">Checkout da noite · {d === today ? "hoje" : longDate(d)}</p><h2 class="dia-tit">Como foi o dia?</h2></div>
      {saved && <Dica estado="feito">feito</Dica>}</div>
    {saved?.source === "claude" && <Dica estado="atencao" texto role="note" cls="dia-topo">Preenchido pelo Chat a partir do seu relato · confira</Dica>}
    <div class="dia-campos">
      <p class="dia-gr">Corpo</p>
      <div class="ckrow"><span class="small">Treinou?</span>{ses ? <span class="small"><b>{ses.name ?? "treino"}</b> <span class="sub">· sessão do dia</span></span>
        : <Seg opts={SIMNAO} value={c.trained} label="Treinou?" onPick={(v) => set({ trained: v })} />}</div>
      {trained === false && <div class="dia-motivo"><label class="f" for="coMotivo">Por que não deu? <span class="sub">(opcional)</span></label>
        <div class="row start dia-nota"><textarea class="input" id="coMotivo" key={`mf-${d}`} rows={2} maxLength={C.MOTIVO_FALTA_MAX} aria-describedby="coMotivoAjuda"
          placeholder="ex.: stress, afazeres, reunião até tarde" value={c.motivoFalta ?? ""} onInput={(e) => set({ motivoFalta: e.currentTarget.value || null })} />
          <Mic value={c.motivoFalta ?? ""} onChange={(v) => set({ motivoFalta: v.slice(0, C.MOTIVO_FALTA_MAX) || null })} label="Ditar o motivo" /></div>
        <p class="tiny sub ex-mt4" id="coMotivoAjuda">Fica só na sua conta. O Chat usa para achar padrões na revisão da semana.
          {" "}<span class="num" aria-live="polite">{(c.motivoFalta ?? "").length}/{C.MOTIVO_FALTA_MAX}</span></p></div>}
      <div><span class="f">Cardio ou atividade</span>
        <div class="row wrapx dia-nota">
          <select class="input dia-sel" aria-label="Tipo de cardio" value={c.cardio?.type ?? ""} onChange={(e) => setCardio({ type: e.currentTarget.value || undefined })}>
            <option value="">nenhum</option>{C.CARDIO.map((x) => <option key={x.id} value={x.id}>{x.nm}</option>)}</select>
          {c.cardio?.type && <Stepper value={c.cardio.minutes ?? 20} step={5} unit=" min" onStep={(s) => setCardio({ minutes: clamp((c.cardio?.minutes ?? 20) + s, 5, 300) })} />}</div>
        <label class="f ex-mt8" for="coSteps">Passos (opcional)</label>
        <input class="input num dia-peso" id="coSteps" key={`st-${d}`} inputMode="numeric" placeholder="ex.: 8000" defaultValue={c.cardio?.steps ?? ""}
          onChange={(e) => { const n = parseInt(e.currentTarget.value.replace(/\D/g, ""), 10); setCardio({ steps: Number.isFinite(n) ? clamp(n, 0, 100000) : undefined }); }} /></div>
      <div class="ckrow"><span class="small">Água</span><span class="row agua-bloco dia-nota"><StepperDigitar key={`ag-${d}`} value={water} step={0.25} sugerido={sugerida} semValor={c.waterMl == null} onStep={(s) => setWater(water + s)}
          digitar={{ label: "Água em litros", min: 0, max: C.CHECKOUT_LIMITS.waterMl / 1000, onSet: setWater, onInvalido: (b) => { aguaInvalida.current = b; } }} />
        {sugerida ? <span class="tiny sub agua-sug">{fmtLitros(water)} L · média da semana <Botao v="texto" cls="agua-usar" onClick={() => setWater(water)}>Usar média</Botao></span>
          : <span class="tiny sub num">{fmt(Math.round(water / 0.25))} copos</span>}</span></div>
      <p class="dia-gr">Hábitos</p>
      <div>
        <div class="ckrow"><span class="small">Álcool</span><Seg opts={SIMNAO} value={bebeu} label="Bebeu álcool?" onPick={v => set({ alcohol: v, alcoholReported: v })} /></div>
        {escolheu && bebeu === false && bebidaNaComida && <p class="tiny sub">Bebidas registradas na Comida também contam neste dia.</p>}
        {bebeu === true && <div class="row wrapx dia-nota">
          <Botao v="texto" onClick={() => abrirBebida({ dia: d, onSave: (text, m) => {
            if (m) { adicionarBebida(d, text, m); toast("Bebida registrada na Comida"); commit(); }
          } })}>Registrar quantidade (opcional)</Botao>
          {medida && <span class="small sub num">{medida}</span>}
        </div>}
      </div>
      <div class="ckrow"><span class="small">Fumo / vape</span><Seg opts={SIMNAO} value={c.smoke} label="Fumo ou vape" onPick={(v) => set({ smoke: v, smokeQty: v ? c.smokeQty ?? 1 : null })} /></div>
      {c.smoke && <div class="ckrow"><span class="small">Quantos?</span><Stepper value={c.smokeQty ?? 1} step={1} onStep={(s) => set({ smokeQty: clamp((c.smokeQty ?? 1) + s, 1, 100) })} /></div>}
      <div class="ckrow"><span class="small">Cafeína após 16h</span><Seg opts={SIMNAO} value={c.caffeineLate} label="Cafeína depois das 16h" onPick={(v) => set({ caffeineLate: v })} /></div>
      <p class="dia-gr">Como foi</p>
      <div><span class="f" id="coHumor">Humor</span><Seg cls="dia-humor" opts={HUMOR} value={c.mood} label="Humor" onPick={(v) => set({ mood: v })} /></div>
      <div><label class="f" for="coNote">Nota livre</label>
        <div class="row start dia-nota"><textarea class="input" id="coNote" maxLength={1000} placeholder="Algo diferente hoje? (texto ou voz)" value={c.note ?? ""} onInput={(e) => set({ note: e.currentTarget.value || null })} />
          <Mic value={c.note ?? ""} onChange={(v) => set({ note: v.slice(0, 1000) || null })} label="Ditar nota" /></div></div>
    </div>
    <Botao v={checkinOf(d) || d !== today ? "pri" : undefined} grande cheio cls="dia-acao" onClick={save}><Icon id="check" />{saved ? "Atualizar checkout" : "Salvar checkout"}</Botao>
  </Cartao>;
}
