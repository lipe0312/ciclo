import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { assinatura, kcalBebida } from "@ciclo/core";
import type { AlcoolDia, MedidaBebida } from "@ciclo/core";
import { closeSheet, openSheet, SheetHead } from "../../lib/folha/index.tsx";
import { apagarRascunho, gravarSeMexeu, lerRascunho } from "../../lib/store/rascunhos.ts";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { BotaoPerigo } from "../conta/dois-toques.tsx";
import { Chip, Icon } from "../../lib/ui/index.tsx";
import { CampoNumero, conferirCampos } from "../../lib/ui/campo-numero.tsx";
import { fmt, longDate } from "../../lib/util.ts";
import { PRESETS, medidaBebida, sugerirBebida } from "./bebida-regras.ts";
import type { Preset } from "./bebida-regras.ts";
import { Botao } from "../../lib/ui/botao.tsx";

type RegistroBebida = { text: string; ml?: number | null; teor?: number | null; estimado?: boolean };
type Opcoes = { dia: string; onSave: (text: string, medida?: MedidaBebida) => void; editando?: RegistroBebida; texto?: string; apenasSugestao?: boolean; onComum?: () => void; /** só na edição: apagar o registro (2 toques) */ onApagar?: () => void; /** #739 chave do rascunho: a folha volta preenchida depois de recarregar */ chave?: string };
const PRESET_IDS = Object.keys(PRESETS) as Preset[];

export function detalheBebida(b: Pick<AlcoolDia, "ml" | "kcal" | "estimado">) {
  const partes = [b.ml != null ? `${b.ml.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ml` : "", b.kcal != null ? `${fmt(b.kcal)} kcal` : ""].filter(Boolean);
  return partes.length ? `${partes.join(" · ")}${b.estimado ? " · estimativa" : ""}` : "";
}

type Guardada = { de: string; text: string; preset: Preset | null; ml: string; teor: string; vezes: number; mudouMedida: boolean };

export function abrirBebida(opcoes: Opcoes) {
  const { chave } = opcoes;
  openSheet(() => <BebidaForm {...opcoes} />, chave ? () => apagarRascunho(chave) : undefined);
}

function BebidaForm({ dia, onSave, editando, texto, apenasSugestao, onComum, onApagar, chave }: Opcoes) {
  // #739 vale enquanto o registro em edição for o mesmo de quando a folha abriu (o `texto` sugerido não muda o rascunho)
  const de = assinatura([editando?.text, editando?.ml, editando?.teor]);
  const [g] = useState(() => { const g = chave ? lerRascunho<Guardada>(chave) : undefined; return g?.de === de ? g : undefined; });
  const inicial = g?.text ?? editando?.text ?? texto ?? "";
  const sugestaoInicial = editando ? null : sugerirBebida(inicial);
  // como a folha abre sem rascunho: igual a isto, nada vai para o aparelho
  const texto0 = editando?.text ?? texto ?? "", preset0 = editando ? null : sugerirBebida(texto0);
  const ml0 = String(editando?.ml ?? (preset0 && PRESETS[preset0].ml) ?? ""), teor0 = String(editando?.teor ?? (preset0 && PRESETS[preset0].teor) ?? "");
  const [text, setText] = useState(inicial);
  const [preset, setPreset] = useState(g ? g.preset : sugestaoInicial);
  const [ml, setMl] = useState(g?.ml ?? String(editando?.ml ?? (sugestaoInicial && PRESETS[sugestaoInicial].ml) ?? ""));
  const [teor, setTeor] = useState(g?.teor ?? String(editando?.teor ?? (sugestaoInicial && PRESETS[sugestaoInicial].teor) ?? ""));
  const [vezes, setVezes] = useState(g?.vezes ?? 1);
  const [mudouMedida, setMudouMedida] = useState(g?.mudouMedida ?? false);
  useLayoutEffect(() => {
    if (chave) gravarSeMexeu(chave, { de, text, preset, ml, teor, vezes, mudouMedida }, text === texto0 && preset === preset0 && ml === ml0 && teor === teor0 && vezes === 1 && !mudouMedida);
  }, [text, preset, ml, teor, vezes, mudouMedida]);
  const [erro, setErro] = useState("");
  const vezesAgora = useRef(vezes); vezesAgora.current = vezes; // o salvar lê o que o campo acabou de gravar
  const sugestao = sugerirBebida(text);
  const medida = medidaBebida(ml, teor, vezes);
  function escolher(p: Preset) {
    setPreset(p); setMl(String(PRESETS[p].ml ?? "")); setTeor(String(PRESETS[p].teor ?? "")); setMudouMedida(true); setErro("");
  }
  function salvar(e: Event) {
    e.preventDefault();
    const ruim = conferirCampos(true);
    if (ruim) return setErro(`${ruim}.`);
    const final = medidaBebida(ml, teor, vezesAgora.current), mudou = mudouMedida || vezesAgora.current !== vezes;
    if ((!editando || mudou) && !final) {
      return setErro("Informe o volume total entre 0,01 e 10.000 ml. Confira o teor, se preenchido.");
    }
    onSave(text.trim() || (preset && preset !== "outra" ? PRESETS[preset].nome : "Bebida"), editando && !mudou ? undefined : final ?? undefined);
    closeSheet();
  }
  return <>
    <SheetHead kicker={longDate(dia)} title={editando ? "Editar bebida alcoólica" : "Registrar bebida alcoólica"} />
    {g && (g.mudouMedida || g.vezes !== 1 || g.text !== (editando?.text ?? texto ?? "")) && <AvisoRascunho oQue="mudanças" onDescartar={closeSheet} />}
    <form onSubmit={salvar} style="display:grid;gap:var(--sp-3);margin-top:var(--sp-3)">
      <div><label class="f" for="bebida-texto">{apenasSugestao ? "Tipo de bebida para sugerir medidas" : "O que bebeu"} (opcional)</label>
        <input id="bebida-texto" class="input" maxLength={2000} value={text} placeholder="Ex.: cerveja"
          onInput={e => {
            const t = e.currentTarget.value, p = sugerirBebida(t);
            setText(t);
            if (!editando && !mudouMedida && p !== preset) {
              setPreset(p); setMl(String(p ? PRESETS[p].ml ?? "" : "")); setTeor(String(p ? PRESETS[p].teor ?? "" : ""));
            }
          }} /></div>
      <div class="chips" role="group" aria-label="Tipos de bebida">{PRESET_IDS.map(p => <Chip key={p} on={preset === p} onClick={() => escolher(p)}>
        {PRESETS[p].nome}
      </Chip>)}</div>
      {sugestao && sugestao !== preset && <p class="tiny sub">Sugestão pelo texto: {PRESETS[sugestao].nome}.</p>}
      <div class="grid g2" style="gap:var(--sp-2)">
        <div><label class="f" for="bebida-ml">Volume (ml)</label><input id="bebida-ml" class="input num" inputMode="decimal" value={ml}
          onInput={e => { setMl(e.currentTarget.value); setMudouMedida(true); setErro(""); }} /></div>
        <div><label class="f" for="bebida-teor">Teor (%)</label><input id="bebida-teor" class="input num" inputMode="decimal" placeholder="Opcional" value={teor}
          onInput={e => { setTeor(e.currentTarget.value); setMudouMedida(true); setErro(""); }} /></div>
      </div>
      <div class="row between wrapx"><span class="small">Multiplicador</span><CampoNumero tipo="vezes" rotulo="Multiplicador" valor={vezes} onMuda={v => {
        vezesAgora.current = v; setVezes(v); setMudouMedida(true); setErro("");
      }} /></div>
      {medida && <p class="small sub num" aria-live="polite">{detalheBebida({ ...medida, kcal: kcalBebida(medida.ml, medida.teor), estimado: !!editando?.estimado && !mudouMedida })}</p>}
      {erro && <p class="small" role="alert">{erro}</p>}
      <div class="row wrapx" style="gap:var(--sp-2)">
        <Botao v="pri" type="submit"><Icon id="check" />{editando ? "Salvar bebida" : "Registrar bebida"}</Botao>
        {onComum && <Botao onClick={() => { closeSheet(); onComum(); }}>Registrar como comida</Botao>}
        <Botao onClick={closeSheet}>Cancelar</Botao>
        {editando && onApagar && <BotaoPerigo rotulo={<>Apagar</>} armado="Toque de novo para apagar" aviso="Apagar esta bebida do dia?" nome="Apagar esta bebida" onConfirmar={() => { closeSheet(); onApagar(); }} />}
      </div>
    </form>
  </>;
}
