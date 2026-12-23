// Checkout da noite, em TODOS os dias (com ou sem academia): treinou, cardio/passos, água, álcool, fumo, cafeína tarde, humor e nota.
// #124 "Treinou? → Não" abre a justificativa opcional (stress, afazeres…), que a IA lê como dado na revisão da semana.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { C, S, commit, today } from "../../lib/store/index.ts";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { CampoNumero } from "../../lib/ui/campo-numero.tsx";
import { openSheet, closeSheet, SheetHead } from "../../lib/folha/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { fmt, longDate } from "../../lib/util.ts";
import { D, checkinOf, emptyCheckout, saveCheckout } from "../../lib/diario/estado.ts";
import { adicionarBebida, alcoolNoDia } from "../../lib/store/regras.ts";
import { abrirBebida, detalheBebida } from "../comida/bebida.tsx";
import type { Checkout } from "../../lib/diario/estado.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Ico, EstadoIco, type NomeIco } from "./icones.tsx";
import { NotaVoz } from "./nota.tsx";

const SIMNAO: [boolean, string][] = [[false, "não"], [true, "sim"]];
const HUMOR: [number, string][] = [[1, "ruim"], [2, "baixo"], [3, "ok"], [4, "bom"], [5, "ótimo"]];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
type Cardio = NonNullable<Checkout["cardio"]>; // { type?, minutes?, steps?, intensity? }
/** Rótulos curtos dos chips da folha (o nome longo da regra fica no dado e no resumo do Chat). */
const CURTO: Record<string, string> = { Running_Treadmill: "Esteira", Walking_Treadmill: "Esteira inclinada", Bicycling_Stationary: "Bicicleta", Recumbent_Bike: "Bike horizontal", Elliptical_Trainer: "Elíptico",
  Stairmaster: "Escada", Rowing_Stationary: "Remo", Trail_Running_Walking: "Corrida na rua", Rope_Jumping: "Pular corda", HIIT: "HIIT" };
const nomeCardio = (id: string, nm: string) => CURTO[id] ?? nm;
/** Apoio da linha de cardio: "nenhum" ou "Esteira · corrida · 25 min · 7.400 passos". */
const resumoCardio = (c: Checkout["cardio"]) => {
  if (!c || (!c.type && c.steps == null)) return "nenhum";
  const nm = c.type ? nomeCardio(c.type, C.CARDIO.find((x) => x.id === c.type)?.nm ?? "Cardio") : "";
  return [nm, c.type ? `${c.minutes ?? 20} min` : "", c.steps != null ? `${fmt(c.steps)} passos` : ""].filter(Boolean).join(" · ");
};
/** Rótulo de linha do checkout: ícone solto + nome em cima; o controle vai embaixo, em largura total (preview D-04). */
const Rot = ({ ic, children, id }: { ic?: NomeIco; children: ComponentChildren; id?: string }) => <p class="dia-rot" id={id}>{ic && <Ico nome={ic} cls="dia-ri" />}{children}</p>;

/** Folha do cardio (preview D-04): tipo em chips, minutos no campo − + e passos; "Pronto" devolve o conjunto ao checkout. */
function FolhaCardio({ inicial, aoSalvar }: { inicial: Checkout["cardio"]; aoSalvar: (c: Cardio | null) => void }) {
  const [c, setC] = useState<Cardio>(inicial ?? {});
  const [passos, setPassos] = useState(inicial?.steps != null ? String(inicial.steps) : "");
  const minRuim = useRef(false);
  const tipo = (id: string) => setC((x) => ({ ...x, type: id || undefined, minutes: id ? x.minutes ?? 20 : undefined }));
  function pronto() {
    if (minRuim.current) return toast(`Minutos: ${C.faixaCampo("cardio").toLowerCase()}`, "erro");
    const n = parseInt(passos.replace(/\D/g, ""), 10), steps = Number.isFinite(n) ? clamp(n, 0, 100000) : undefined;
    const { steps: _antigo, ...resto } = c.type ? { ...c, minutes: c.minutes ?? 20 } : ({} as Cardio); // sem tipo some também a intensidade
    const novo: Cardio = { ...resto, ...(steps != null ? { steps } : {}) };
    aoSalvar(novo.type || novo.steps != null ? novo : null);
    closeSheet();
  }
  return <div class="dia-folha-cardio"><SheetHead kicker="Checkout" title="Cardio ou atividade" />
    <div class="dia-chips" role="group" aria-label="Tipo de cardio">
      {[{ id: "", nm: "Nenhum" }, ...C.CARDIO].map((x) => <button type="button" key={x.id} class="dia-chip" aria-pressed={(c.type ?? "") === x.id} onClick={() => tipo(x.id)}>{x.id ? nomeCardio(x.id, x.nm) : x.nm}</button>)}</div>
    {c.type ? <div class="dia-ckl dia-ckl-h"><Rot>Minutos</Rot>
      <CampoNumero tipo="cardio" rotulo="Minutos de cardio" valor={c.minutes ?? 20} onInvalido={(b) => { minRuim.current = b; }} onMuda={(v) => setC((x) => ({ ...x, minutes: v }))} /></div>
      : <p class="small sub">Sem cardio hoje. O treino do dia já entra sozinho.</p>}
    <div class="dia-ckl dia-ckl-h"><label class="dia-rot" for="coSteps">Passos <span class="sub">(opcional)</span></label>
      <input class="input num dia-in-c" id="coSteps" inputMode="numeric" placeholder="ex.: 7400" value={passos} onInput={(e) => setPassos(e.currentTarget.value)} /></div>
    <div class="dia-folha-rodape"><Botao v="pri" grande cheio onClick={pronto}><Icon id="check" />Pronto</Botao></div>
  </div>;
}

export function CheckoutCard() {
  const d = D.sel;
  const saved = D.checkouts[d];
  const [draft, setDraft] = useState<Checkout | null>(null); // null = sem edição: mostra o salvo
  const base = saved ?? emptyCheckout(d), treinouDia = D.dias[d]?.treinou; // #199 o "Treinou?" é a presença do dia (com ou sem checkout)
  const c = draft?.date === d ? draft : treinouDia != null ? { ...base, trained: treinouDia } : base; // trocou o dia no calendário → descarta o rascunho
  const atual = useRef(c); atual.current = c; // a folha do cardio fica aberta com o `set` de quando abriu: sempre sobre o rascunho de agora (uma nota ditada nesse meio-tempo não se perde)
  const set = (p: Partial<Checkout>) => setDraft({ ...atual.current, ...p });
  const ses = S.week.sessions.find((s: any) => s.date === d);
  const trained = ses ? true : c.trained;
  const aguaInvalida = useRef(false), fumoInvalido = useRef(false); // campo aberto com valor inválido: salvar não passa por cima
  function save() {
    if (aguaInvalida.current) return toast(`Água: ${C.faixaCampo("litros").toLowerCase()}`, "erro");
    if (fumoInvalido.current && c.smoke) return toast(`Quantos: ${C.faixaCampo("quantidade").toLowerCase()}`, "erro");
    if (c.cardio?.type && !c.cardio.minutes) return toast("Diga os minutos do cardio");
    saveCheckout({ ...c, trained, cardio: c.cardio?.type ? { ...c.cardio, minutes: c.cardio.minutes ?? 20 } : c.cardio });
    setDraft(null);
    toast(c.cardio?.type ? "Checkout salvo · cardio somado na semana" : "Checkout salvo");
  }
  // #198 sem água registrada no dia: mostra a média dos 7 dias como sugestão (#527 nunca grava sozinha: só com "Usar a média" ou ao ajustar)
  const sugMl = c.waterMl == null ? C.aguaSugerida(Object.values(D.checkouts), d) : 0;
  const sugerida = c.waterMl == null && sugMl > 0;
  const water = (c.waterMl ?? sugMl) / 1000;
  const setWater = (l: number) => set({ waterMl: Math.round(C.limitarCampo("litros", l) * 1000) });
  const alcool = alcoolNoDia(d);
  const escolheu = draft?.date === d && (c.alcoholReported !== saved?.alcoholReported || c.alcohol !== (saved?.alcohol ?? null));
  const bebeu = escolheu || !alcool ? c.alcohol : alcool.alcohol;
  const medida = alcool && detalheBebida(alcool);
  const bebidaNaComida = alcool?.alcohol && (medida || saved?.alcoholReported !== true);
  const alcoolMedida = medida ? <Linha icone={<Ico nome="copo" tam={22} />} titulo="Registrado na Comida" sub={medida} cls="dia-lin" /> : null;
  return <Cartao id="checkout" cls="dia-co">
    <div class="dia-ck-cab"><EstadoIco feito={!!saved} rotulo={saved ? "Checkout feito" : "Checkout pendente"} />
      <div class="dia-ck-t"><p class="kicker">Checkout da noite · {d === today ? "hoje" : longDate(d)}</p><h2 class="dia-tit">Como foi o dia?</h2></div></div>
    {saved?.source === "claude" && <Dica estado="atencao" texto role="note" cls="dia-topo">Preenchido pelo Chat a partir do seu relato · confira</Dica>}
    <div class="dia-campos">
      <section class="dia-grupo"><h3 class="dia-g-t">Corpo</h3>
        <div class="dia-ckl"><Rot ic="halter">Treinou?</Rot>
          {ses ? <Dica estado="feito">Sessão do dia: {ses.name ?? "treino"}</Dica> : <Seg opts={SIMNAO} value={c.trained} label="Treinou?" onPick={(v) => set({ trained: v })} />}</div>
        {trained === false && <div class="dia-motivo">
          <NotaVoz id="coMotivo" chave={`mf-${d}`} rotulo="Por que não deu?" placeholder="ex.: stress, afazeres, reunião até tarde" value={c.motivoFalta ?? ""} max={C.MOTIVO_FALTA_MAX} rotuloMic="Ditar o motivo" descritoPor="coMotivoAjuda"
            onChange={(v) => set({ motivoFalta: v || null })} />
          <p class="tiny sub ex-mt4" id="coMotivoAjuda">Fica só na sua conta. O Chat usa para achar padrões na revisão da semana.
            {" "}<span class="num" aria-live="polite">{(c.motivoFalta ?? "").length}/{C.MOTIVO_FALTA_MAX}</span></p></div>}
        <Linha icone={<Ico nome="atividade" tam={22} />} titulo="Cardio ou atividade" sub={resumoCardio(c.cardio)} cls="dia-lin dia-lin-cardio"
          onClick={(e) => { const de = e.currentTarget; openSheet(() => <FolhaCardio inicial={c.cardio} aoSalvar={(n) => set({ cardio: n })} />, undefined, { de }); }} />
        <div class="dia-ckl dia-ckl-h"><Rot ic="agua">Água</Rot>
          <CampoNumero key={`ag-${d}`} tipo="litros" rotulo="Água" valor={c.waterMl == null ? null : water} base={water} onMuda={setWater}
            onInvalido={(b) => { aguaInvalida.current = b; }} /></div>
        {sugerida && <Botao v="texto" cls="dia-link agua-usar" onClick={() => setWater(water)}>Usar a média · {C.textoCampo("litros", water)}</Botao>}
      </section>
      <section class="dia-grupo"><h3 class="dia-g-t">Hábitos</h3>
        <div class="dia-ckl"><Rot ic="bebida">Álcool</Rot><Seg opts={SIMNAO} value={bebeu} label="Bebeu álcool?" onPick={(v) => set({ alcohol: v, alcoholReported: v })} /></div>
        {escolheu && bebeu === false && bebidaNaComida && <p class="tiny sub">Bebidas registradas na Comida também contam neste dia.</p>}
        {bebeu === true && <>{alcoolMedida}
          <Botao v="texto" cls="dia-link" onClick={() => abrirBebida({ dia: d, onSave: (text, m) => {
            if (m) { adicionarBebida(d, text, m); toast("Bebida registrada na Comida"); commit(); }
          } })}><Ico nome="mais1" />{medida ? "Adicionar outra bebida" : "Registrar quantidade (opcional)"}</Botao></>}
        <div class="dia-ckl"><Rot ic="fumo">Fumo / vape</Rot><Seg opts={SIMNAO} value={c.smoke} label="Fumo ou vape" onPick={(v) => set({ smoke: v, smokeQty: v ? c.smokeQty ?? 1 : null })} /></div>
        {c.smoke && <div class="dia-ckl dia-ckl-h"><p class="dia-rot dia-rot-2">Quantos? <span class="sub">(opcional)</span></p>
          <CampoNumero key={`fu-${d}`} tipo="quantidade" rotulo="Quantos" valor={c.smokeQty ?? 1} onInvalido={(b) => { fumoInvalido.current = b; }} onMuda={(v) => set({ smokeQty: v })} /></div>}
        <div class="dia-ckl"><Rot ic="cafe">Cafeína depois das 16h</Rot><Seg opts={SIMNAO} value={c.caffeineLate} label="Cafeína depois das 16h" onPick={(v) => set({ caffeineLate: v })} /></div>
      </section>
      <section class="dia-grupo"><h3 class="dia-g-t">Como foi</h3>
        <div class="dia-ckl"><Rot id="coHumor">Humor</Rot><Seg cls="dia-humor" opts={HUMOR} value={c.mood} label="Humor" onPick={(v) => set({ mood: v })} /></div>
        <NotaVoz id="coNote" rotulo="Nota livre" placeholder="Algo diferente hoje? (texto ou voz)" value={c.note ?? ""} max={1000} rows={2} rotuloMic="Ditar nota" onChange={(v) => set({ note: v || null })} />
      </section>
    </div>
    <Botao v={checkinOf(d) || d !== today ? "pri" : undefined} grande cheio cls="dia-acao" onClick={save}><Icon id="check" />{saved ? "Atualizar checkout" : "Salvar checkout"}</Botao>
  </Cartao>;
}
