// Check-in da manhã (veio do Hoje): sono, energia, dor muscular, estresse, comida de ontem, peso opcional e texto livre (#42). ≤ 10 s.
import { useState } from "preact/hooks";
import { C, S, commit, today } from "../../lib/store/index.ts";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Mic } from "../../lib/voz/index.tsx";
import { longDate } from "../../lib/util.ts";
import { D, checkinOf, saveCheckin } from "../../lib/diario/estado.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";

export const CK: Record<string, { nm: string; opts: [number, string][] }> = {
  sleepH: { nm: "Sono", opts: [[5, "≤5h"], [6, "6h"], [7, "7h"], [8, "8h"], [9, "9h+"]] },
  energy: { nm: "Energia", opts: [[1, "baixa"], [2, "ok"], [3, "alta"]] },
  soreness: { nm: "Dor muscular", opts: [[0, "zero"], [1, "leve"], [2, "alta"]] },
  stress: { nm: "Estresse", opts: [[1, "baixo"], [2, "médio"], [3, "alto"]] },
  food: { nm: "Comida ontem", opts: [[-1, "menos"], [0, "normal"], [1, "mais"]] },
};
// a nota vem do Diário (o /api/state não traz)
const draftOf = (d: string) => (S.ui.ckDraft?.date === d ? S.ui.ckDraft : { date: d, ...(checkinOf(d) ?? {}), note: D.checkins[d]?.note ?? null });

export function Checkin() {
  const [editando, setEditando] = useState(false);
  const d = D.sel, saved = checkinOf(d), draft = draftOf(d);
  const r = saved ? C.readiness(saved as Parameters<typeof C.readiness>[0]) : null;
  function save() {
    const w = parseFloat(((document.getElementById("ckWeight") as HTMLInputElement | null)?.value || "").replace(",", "."));
    const v = { ...draft, weightKg: Number.isFinite(w) ? w : draft.weightKg ?? null };
    const miss = Object.keys(CK).filter((k) => v[k] == null);
    if (miss.length) return toast(`Falta: ${miss.map((k) => CK[k].nm.toLowerCase()).join(", ")}`);
    if (v.weightKg != null && (v.weightKg < 30 || v.weightKg > 250)) return toast("Peso entre 30 e 250 kg");
    const { date, ...vals } = v; S.ui.ckDraft = null;
    saveCheckin(date, vals); setEditando(false); toast("Check-in salvo");
  }
  const ontem = C.lastDays(d, 2)[0];
  // salvo e sem edição: recolhe numa linha com a prontidão, o conselho e o resumo (preview D-04 §2.2 A)
  if (saved && r && !editando) return <Cartao id="checkin" cls="dia-ck-feito">
    <Linha alta valor={<Dica estado="feito">feito</Dica>} titulo={`Prontidão: ${r.label}`} sub={`Check-in da manhã · ${d === today ? "hoje" : longDate(d)}`}>
      <small class="sub">{r.advice}</small>
      <small class="sub num">{Object.entries(CK).map(([k, c]) => `${c.nm.toLowerCase()} ${c.opts.find(([v]) => v === (saved as Record<string, unknown>)[k])?.[1] ?? "—"}`).join(" · ")}</small></Linha>
    <Botao v="texto" cls="dia-acao-2" onClick={() => setEditando(true)}><Icon id="edit" />Editar</Botao>
  </Cartao>;
  return <Cartao cls={!saved && d === today ? "hl" : ""} id="checkin">
    <div class="row between dia-ck-cab"><div><p class="kicker">Check-in da manhã · {d === today ? "hoje" : longDate(d)}</p>
      <h2 class="dia-tit">{r ? `Prontidão: ${r.label}` : "Como você está? (10 s)"}</h2></div>
      <span class="dia-cont num"><Lucide nome="circle-dashed" tam={20} />{Object.keys(CK).filter((k) => draft[k] != null).length} de {Object.keys(CK).length}</span></div>
    <p class="small sub">{r ? r.advice : "É o dado mais importante da revisão de domingo. Toque e pronto."}</p>
    <div class="dia-campos">{Object.entries(CK).map(([k, c]) => <div class="dia-perg" key={k}><span class="dia-rot">{c.nm}</span>
      <Seg opts={c.opts} value={draft[k]} label={c.nm} onPick={(v) => { S.ui.ckDraft = { ...draftOf(d), [k]: v }; commit(); }} />
      {k === "soreness" && <p class="small sub">Dor em articulação ou lesão vai no mapa de dores (Mais → Dores).</p>}
      {k === "food" && <Botao v="texto" cls="dia-conversa" href={`#comida/${ontem}`}><Icon id="chat" />Ver a conversa de ontem<Icon id="arrow" /></Botao>}</div>)}
      <div class="dia-perg"><label class="dia-rot" for="ckWeight">Peso <span class="sub">(opcional)</span></label><input class="input num dia-peso" id="ckWeight" key={d} inputMode="decimal" placeholder="kg · em jejum" defaultValue={draft.weightKg ?? ""} /></div>
      <div class="dia-perg"><label class="dia-rot" for="ckNote">Conta como foi <span class="sub">(opcional)</span></label>
        <div class="row start dia-nota"><textarea class="input" id="ckNote" maxLength={500} placeholder="Dormiu mal? Acordou com dor? (texto ou voz)" value={draft.note ?? ""}
          onInput={(e) => { S.ui.ckDraft = { ...draftOf(d), note: e.currentTarget.value || null }; commit(); }} />
          <Mic value={draft.note ?? ""} onChange={(v) => { S.ui.ckDraft = { ...draftOf(d), note: v.slice(0, 500) || null }; commit(); }} label="Ditar como foi" /></div></div></div>
    <Botao v="pri" grande cheio cls="dia-acao" onClick={save}><Icon id="check" />{saved ? "Atualizar check-in" : "Salvar check-in"}</Botao>
  </Cartao>;
}
