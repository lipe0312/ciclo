// Checkout da noite, em TODOS os dias (com ou sem academia): treinou, cardio/passos, água, álcool, fumo, cafeína tarde, humor e nota.
// #124 "Treinou? → Não" abre a justificativa opcional (stress, afazeres…), que a IA lê como dado na revisão da semana.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { C, S, commit, today } from "../../lib/store/index.ts";
import { assinatura, valoresDoRascunho } from "@ciclo/core";
import { apagarDepoisDeEnviar, apagarRascunho, camposDe, descarregar, gravarSeMexeu, lerRascunho, mexerCampos } from "../../lib/store/rascunhos.ts";
import { aoSair } from "../../lib/ciclo-vida/index.ts";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { CampoNumero, conferirCampos } from "../../lib/ui/campo-numero.tsx";
import { openSheet, closeSheet, isSheetOpen, SheetHead } from "../../lib/folha/index.tsx";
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
type FolhaGuardada = { de: string; c: Cardio; passos: string };
function FolhaCardio({ id: chave, inicial, aoSalvar }: { id: string; inicial: Checkout["cardio"]; aoSalvar: (c: Cardio | null) => void }) {
  // #739 a folha aberta volta com o que estava nela, enquanto o cardio do checkout for o mesmo de quando ela abriu
  const de = useRef(assinatura(inicial)).current;
  const guardada = useMemo(() => { const g = lerRascunho<FolhaGuardada>(chave); return g?.de === de ? g : null; }, []);
  const [c, setC] = useState<Cardio>(guardada?.c ?? inicial ?? {});
  const [passos, setPassos] = useState(guardada?.passos ?? (inicial?.steps != null ? String(inicial.steps) : ""));
  const atual = useRef(c); atual.current = c; // o "Pronto" lê o que o campo acabou de gravar
  const passosAgora = useRef(passos); passosAgora.current = passos;
  const guardar = () => { if (isSheetOpen()) gravarSeMexeu(chave, { de, c: atual.current, passos: passosAgora.current }, // abrir não guarda
    assinatura(atual.current) === assinatura(inicial ?? {}) && passosAgora.current === (inicial?.steps != null ? String(inicial.steps) : "")); };
  const muda = (novo: Cardio) => { atual.current = novo; setC(novo); guardar(); };
  const tipo = (id: string) => muda({ ...atual.current, type: id || undefined, minutes: id ? atual.current.minutes ?? 20 : undefined });
  function pronto() {
    const ruim = conferirCampos(true);
    if (ruim) return toast(ruim, "erro");
    const c = atual.current;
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
      <CampoNumero tipo="cardio" rotulo="Minutos de cardio" valor={c.minutes ?? 20} onMuda={(v) => muda({ ...atual.current, minutes: v })} /></div>
      : <p class="small sub">Sem cardio hoje. O treino do dia já entra sozinho.</p>}
    <div class="dia-ckl dia-ckl-h"><label class="dia-rot" for="coSteps">Passos <span class="sub">(opcional)</span></label>
      <input class="input num dia-in-c" id="coSteps" inputMode="numeric" placeholder="ex.: 7400" value={passos} onInput={(e) => { passosAgora.current = e.currentTarget.value; setPassos(passosAgora.current); guardar(); }} /></div>
    <div class="dia-folha-rodape"><Botao v="pri" grande cheio onClick={pronto}><Icon id="check" />Pronto</Botao></div>
  </div>;
}

// o que o formulário mostra sem rascunho: o salvo, com o "Treinou?" da presença do dia (#199)
export function salvoCheckout(d: string): Checkout {
  const base = D.checkouts[d] ?? emptyCheckout(d), treinouDia = D.dias[d]?.treinou;
  // o servidor devolve o cardio com a intensidade padrão: o mesmo salvo antes e depois de recarregar, senão o rascunho se perde
  const cardio = base.cardio?.type ? { ...base.cardio, intensity: base.cardio.intensity ?? "moderado" as const } : base.cardio;
  return { ...base, cardio, ...(treinouDia != null ? { trained: treinouDia } : {}) };
}

/** A base do rascunho: o salvo e se o registro existe (apagado em outro aparelho não volta por um rascunho). */
export const baseCheckout = (d: string) => ({ ...salvoCheckout(d), _registro: !!D.checkouts[d] });

export function CheckoutCard() {
  const d = D.sel, id = `co:${d}`, idFolha = `cardio:${d}`;
  const saved = D.checkouts[d];
  const [, redesenha] = useState(0);
  // #739 só o que a pessoa mexeu vai para o rascunho; o resto é sempre o salvo de agora (apagado ou mudado em outro lugar não volta)
  const salvo = salvoCheckout(d), campos = camposDe(id, baseCheckout(d)), pendente = Object.keys(campos).length > 0;
  const havia = useMemo(() => pendente, [d]);
  const c: Checkout = { ...salvo, ...valoresDoRascunho(campos) };
  const atual = useRef(c); atual.current = c; // a folha do cardio fica aberta com o `set` de quando abriu: sempre sobre o rascunho de agora (uma nota ditada nesse meio-tempo não se perde)
  const set = (p: Partial<Checkout>) => { atual.current = { ...salvoCheckout(d), ...valoresDoRascunho(mexerCampos(id, baseCheckout(d), p)) }; redesenha((x) => x + 1); };
  const abrirCardio = (de?: Element) => { const inicial = atual.current.cardio; openSheet(() => <FolhaCardio id={idFolha} inicial={inicial} aoSalvar={(n) => set({ cardio: n })} />, () => apagarRascunho(idFolha), { de }); };
  const idBebida = `beb:diario:${d}`;
  const abrirBebidaDoDia = () => abrirBebida({ dia: d, chave: idBebida, onSave: (text, m) => {
    if (m) { adicionarBebida(d, text, m); toast("Bebida registrada na Comida"); commit(); }
  } });
  // #739 recarregou com uma folha aberta (cardio ou bebida): ela volta. No passo seguinte: a casca fecha folhas ao trocar de tela
  useEffect(() => {
    const t = setTimeout(() => {
      if (isSheetOpen()) return;
      const g = lerRascunho<FolhaGuardada>(idFolha);
      if (g?.de === assinatura(atual.current.cardio)) abrirCardio();
      else if (g) apagarRascunho(idFolha);
      else if (lerRascunho(idBebida) !== undefined) abrirBebidaDoDia();
    });
    return () => clearTimeout(t);
  }, [d]);
  // #739 ao esconder, o número ainda aberto (água, minutos) é fechado e vai para o rascunho
  useEffect(() => aoSair(() => { conferirCampos(); descarregar(); }), []);
  const ses = S.week.sessions.find((s: any) => s.date === d);
  const trained = ses ? true : c.trained;
  function save() {
    const ruim = conferirCampos();
    if (ruim) return toast(ruim, "erro");
    const c = atual.current; // com o que o campo acabou de gravar
    if (c.cardio?.type && !c.cardio.minutes) return toast("Diga os minutos do cardio");
    apagarDepoisDeEnviar(id, saveCheckout({ ...c, trained, cardio: c.cardio?.type ? { ...c.cardio, minutes: c.cardio.minutes ?? 20 } : c.cardio }));
    redesenha((x) => x + 1);
    toast(c.cardio?.type ? "Checkout salvo · cardio somado na semana" : "Checkout salvo");
  }
  // #198 sem água registrada no dia: mostra a média dos 7 dias como sugestão (#527 nunca grava sozinha: só com "Usar a média" ou ao ajustar)
  const sugMl = c.waterMl == null ? C.aguaSugerida(Object.values(D.checkouts), d) : 0;
  const sugerida = c.waterMl == null && sugMl > 0;
  const water = (c.waterMl ?? sugMl) / 1000;
  const setWater = (l: number) => set({ waterMl: Math.round(C.limitarCampo("litros", l) * 1000) });
  const alcool = alcoolNoDia(d);
  const escolheu = "alcohol" in campos || "alcoholReported" in campos;
  const bebeu = escolheu || !alcool ? c.alcohol : alcool.alcohol;
  const medida = alcool && detalheBebida(alcool);
  const bebidaNaComida = alcool?.alcohol && (medida || saved?.alcoholReported !== true);
  const alcoolMedida = medida ? <Linha icone={<Ico nome="copo" tam={22} />} titulo="Registrado na Comida" sub={medida} cls="dia-lin" /> : null;
  return <Cartao id="checkout" cls="dia-co">
    <div class="dia-ck-cab"><EstadoIco feito={!!saved} rotulo={saved ? "Checkout feito" : "Checkout pendente"} />
      <div class="dia-ck-t"><p class="kicker">Checkout da noite · {d === today ? "hoje" : longDate(d)}</p><h2 class="dia-tit">Como foi o dia?</h2></div></div>
    {saved?.source === "claude" && <Dica estado="atencao" texto role="note" cls="dia-topo">Preenchido pelo Chat a partir do seu relato · confira</Dica>}
    {havia && pendente && <AvisoRascunho oQue="rascunho do checkout" onDescartar={() => { apagarRascunho(id); apagarRascunho(idFolha); redesenha((x) => x + 1); }} />}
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
          onClick={(e) => abrirCardio(e.currentTarget)} />
        <div class="dia-ckl dia-ckl-h"><Rot ic="agua">Água</Rot>
          {/* o campo aberto do dia anterior some depois da troca: não grava no dia novo */}
          <CampoNumero key={`ag-${d}`} tipo="litros" rotulo="Água" valor={c.waterMl == null ? null : water} base={water} onMuda={(v) => { if (atual.current.date === d) setWater(v); }} /></div>
        {sugerida && <Botao v="texto" cls="dia-link agua-usar" onClick={() => setWater(water)}>Usar a média · {C.textoCampo("litros", water)}</Botao>}
      </section>
      <section class="dia-grupo"><h3 class="dia-g-t">Hábitos</h3>
        <div class="dia-ckl"><Rot ic="bebida">Álcool</Rot><Seg opts={SIMNAO} value={bebeu} label="Bebeu álcool?" onPick={(v) => set({ alcohol: v, alcoholReported: v })} /></div>
        {escolheu && bebeu === false && bebidaNaComida && <p class="tiny sub">Bebidas registradas na Comida também contam neste dia.</p>}
        {bebeu === true && <>{alcoolMedida}
          <Botao v="texto" cls="dia-link" onClick={abrirBebidaDoDia}><Ico nome="mais1" />{medida ? "Adicionar outra bebida" : "Registrar quantidade (opcional)"}</Botao></>}
        <div class="dia-ckl"><Rot ic="fumo">Fumo / vape</Rot><Seg opts={SIMNAO} value={c.smoke} label="Fumo ou vape" onPick={(v) => set({ smoke: v, smokeQty: v ? c.smokeQty ?? 1 : null })} /></div>
        {c.smoke && <div class="dia-ckl dia-ckl-h"><p class="dia-rot dia-rot-2">Quantos? <span class="sub">(opcional)</span></p>
          <CampoNumero key={`fu-${d}`} tipo="quantidade" rotulo="Quantos" valor={c.smokeQty ?? 1} onMuda={(v) => { if (atual.current.date === d && atual.current.smoke) set({ smokeQty: v }); }} /></div>}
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
