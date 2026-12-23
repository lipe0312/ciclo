import { useRef, useState } from "preact/hooks";
import { kcalBebida } from "@ciclo/core";
import type { AlcoolDia, MedidaBebida } from "@ciclo/core";
import { closeSheet, openSheet, SheetHead } from "../../lib/folha/index.tsx";
import { BotaoPerigo } from "../conta/dois-toques.tsx";
import { Chip, Icon } from "../../lib/ui/index.tsx";
import { CampoNumero, conferirCampos } from "../../lib/ui/campo-numero.tsx";
import { fmt, longDate } from "../../lib/util.ts";
import { PRESETS, medidaBebida, sugerirBebida } from "./bebida-regras.ts";
import type { Preset } from "./bebida-regras.ts";
import { Botao } from "../../lib/ui/botao.tsx";

type RegistroBebida = { text: string; ml?: number | null; teor?: number | null; estimado?: boolean };
type Opcoes = { dia: string; onSave: (text: string, medida?: MedidaBebida) => void; editando?: RegistroBebida; texto?: string; apenasSugestao?: boolean; onComum?: () => void; /** só na edição: apagar o registro (2 toques) */ onApagar?: () => void };
const PRESET_IDS = Object.keys(PRESETS) as Preset[];

export function detalheBebida(b: Pick<AlcoolDia, "ml" | "kcal" | "estimado">) {
  const partes = [b.ml != null ? `${b.ml.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ml` : "", b.kcal != null ? `${fmt(b.kcal)} kcal` : ""].filter(Boolean);
  return partes.length ? `${partes.join(" · ")}${b.estimado ? " · estimativa" : ""}` : "";
}

export function abrirBebida(opcoes: Opcoes) {
  openSheet(() => <BebidaForm {...opcoes} />);
}

function BebidaForm({ dia, onSave, editando, texto, apenasSugestao, onComum, onApagar }: Opcoes) {
  const inicial = editando?.text ?? texto ?? "";
  const sugestaoInicial = editando ? null : sugerirBebida(inicial);
  const [text, setText] = useState(inicial);
  const [preset, setPreset] = useState(sugestaoInicial);
  const [ml, setMl] = useState(String(editando?.ml ?? (sugestaoInicial && PRESETS[sugestaoInicial].ml) ?? ""));
  const [teor, setTeor] = useState(String(editando?.teor ?? (sugestaoInicial && PRESETS[sugestaoInicial].teor) ?? ""));
  const [vezes, setVezes] = useState(1);
  const [mudouMedida, setMudouMedida] = useState(false);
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
