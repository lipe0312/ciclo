// Nota livre com microfone (preview D-04): rótulo com "(opcional)", caixa de texto e o microfone de 48 px na linha, sem legenda.
// O estado da voz (ouvindo, erro) só aparece escrito quando sai do "parado": a legenda fixa "Toque para falar" sai.
import { useState } from "preact/hooks";
import { Mic } from "../../lib/voz/index.tsx";

export function NotaVoz({ id, rotulo, opcional = true, placeholder, value, max, rows = 2, onChange, rotuloMic, chave, descritoPor }: {
  id: string; rotulo: string; opcional?: boolean; placeholder: string; value: string; max: number; rows?: number; onChange: (v: string) => void; rotuloMic: string; chave?: string; /** id do texto de apoio (ex.: privacidade) lido junto com o campo */ descritoPor?: string;
}) {
  const [voz, setVoz] = useState("");
  return <div class="dia-nota">
    <label class="dia-rot" for={id}>{rotulo}{opcional && <> <span class="sub">(opcional)</span></>}</label>
    <div class="row start dia-nota-l"><textarea class="input" id={id} key={chave} rows={rows} maxLength={max} placeholder={placeholder} value={value} aria-describedby={descritoPor} onInput={(e) => onChange(e.currentTarget.value)} />
      <span class="dia-mic"><Mic value={value} onChange={(v) => onChange(v.slice(0, max))} label={rotuloMic} onStatus={(s) => setVoz(s === "Toque para falar" ? "" : s)} /></span></div>
    {voz && <p class="tiny sub" role="status" aria-live="polite">{voz}</p>}
  </div>;
}
