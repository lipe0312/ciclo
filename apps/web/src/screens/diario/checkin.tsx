// Check-in da manhã (veio do Hoje): sono, energia, dor muscular, estresse, comida de ontem, peso opcional e texto livre (#42). ≤ 10 s.
// #527 fiel ao preview d04: ícone de estado + kicker + título, rótulo com ícone em cima e o segmento em largura total embaixo.
import { useState } from "preact/hooks";
import { C, S, commit, today } from "../../lib/store/index.ts";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { longDate } from "../../lib/util.ts";
import { fmt } from "../../lib/util.ts";
import { D, checkinOf, saveCheckin } from "../../lib/diario/estado.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Ico, EstadoIco, type NomeIco } from "./icones.tsx";
import { NotaVoz } from "./nota.tsx";

export const CK: Record<string, { nm: string; ic: NomeIco; opts: [number, string][] }> = {
  sleepH: { nm: "Sono", ic: "sono", opts: [[5, "≤5h"], [6, "6h"], [7, "7h"], [8, "8h"], [9, "9h+"]] },
  energy: { nm: "Energia", ic: "energia", opts: [[1, "baixa"], [2, "ok"], [3, "alta"]] },
  soreness: { nm: "Dor muscular", ic: "atividade", opts: [[0, "0 · zero"], [1, "1 · leve"], [2, "2 · alta"]] },
  stress: { nm: "Estresse", ic: "alvo", opts: [[1, "baixo"], [2, "médio"], [3, "alto"]] },
  food: { nm: "Comida ontem", ic: "refeicao", opts: [[-1, "menos"], [0, "normal"], [1, "mais"]] },
};
// a nota vem do Diário (o /api/state não traz)
const draftOf = (d: string) => (S.ui.ckDraft?.date === d ? S.ui.ckDraft : { date: d, ...(checkinOf(d) ?? {}), note: D.checkins[d]?.note ?? null });

export function Checkin() {
  const [editando, setEditando] = useState(false);
  const [faltaDe, setFaltaDe] = useState<{ dia: string; msg: string } | null>(null); // o aviso é do dia em que foi dado: trocar de dia o apaga
  const d = D.sel, saved = checkinOf(d), draft = draftOf(d);
  const r = saved ? C.readiness(saved as Parameters<typeof C.readiness>[0]) : null;
  const falta = faltaDe?.dia === d ? faltaDe.msg : "", setFalta = (msg: string) => setFaltaDe(msg ? { dia: d, msg } : null);
  const quando = d === today ? "hoje" : longDate(d);
  function save() {
    const w = parseFloat(((document.getElementById("ckWeight") as HTMLInputElement | null)?.value || "").replace(",", "."));
    const v = { ...draft, weightKg: Number.isFinite(w) ? w : draft.weightKg ?? null };
    const miss = Object.keys(CK).filter((k) => v[k] == null);
    if (miss.length) return setFalta(`Falta: ${miss.map((k) => CK[k].nm.toLowerCase()).join(", ")}`);
    if (v.weightKg != null && (v.weightKg < 30 || v.weightKg > 250)) return setFalta("Peso entre 30 e 250 kg");
    const { date, ...vals } = v; S.ui.ckDraft = null; setFalta("");
    // #740 "salvo" só com a confirmação; antes dela, onde está de verdade (a recusa já tem o próprio aviso)
    const espera = setTimeout(() => toast("Check-in guardado neste aparelho, enviando", { tom: "info" }), 600); setEditando(false);
    void saveCheckin(date, vals).then((r) => { clearTimeout(espera); if (r === "erro") { if (D.sel === date) setEditando(true); setFalta("Este check-in não foi salvo. Confira e salve de novo."); } else toast(r === "ok" ? "Check-in salvo" : "Check-in guardado neste aparelho. Envia quando der", r === "ok" ? {} : { tom: "info" }); });
  }
  const ontem = C.lastDays(d, 2)[0];
  // salvo e sem edição: recolhe numa linha com a prontidão, o conselho e o resumo (preview D-04 §2.2 A)
  if (saved && r && !editando) {
    const resumo = Object.entries(CK).map(([k, c]) => `${c.nm.toLowerCase()} ${c.opts.find(([v]) => v === (saved as Record<string, unknown>)[k])?.[1] ?? "—"}`).join(" · ");
    const peso = (saved as { weightKg?: number | null }).weightKg;
    return <Cartao id="checkin" cls="dia-ck dia-ck-feito">
      <div class="dia-ck-cab"><EstadoIco feito rotulo="Check-in feito" />
        <div class="dia-ck-t"><p class="kicker">Check-in da manhã · {quando}</p><h2 class="dia-tit">Prontidão: {r.label}</h2></div>
        <Botao v="texto" cls="dia-editar" onClick={() => setEditando(true)} aria-label="Editar o check-in"><Ico nome="editar" />Editar</Botao></div>
      <p class="small">{r.advice}</p>
      <p class="tiny sub num">{resumo}{peso ? ` · ${fmt(peso, 1)} kg` : ""}</p>
    </Cartao>;
  }
  const feitos = Object.keys(CK).filter((k) => draft[k] != null).length;
  return <Cartao cls={`dia-ck${!saved && d === today ? " hl" : ""}`} id="checkin">
    <div class="dia-ck-cab"><EstadoIco feito={!!saved} rotulo={saved ? "Check-in feito" : "Check-in pendente"} />
      <div class="dia-ck-t"><p class="kicker">Check-in da manhã · {quando}</p><h2 class="dia-tit">Como você está?</h2></div>
      <span class="small sub num dia-prog" aria-live="polite">{feitos} de {Object.keys(CK).length}</span></div>
    <p class="small sub">É o dado mais importante da revisão de domingo. Toque e pronto: 10 segundos.</p>
    <div class="dia-campos">{Object.entries(CK).map(([k, c]) => <div class="dia-ckl" key={k}>
      <p class="dia-rot"><Ico nome={c.ic} cls="dia-ri" />{c.nm}</p>
      <Seg opts={c.opts} value={draft[k]} label={c.nm} onPick={(v) => { setFalta(""); S.ui.ckDraft = { ...draftOf(d), [k]: v }; commit(); }} />
      {k === "soreness" && <p class="tiny sub">Dor em articulação ou lesão vai no mapa de dores (Mais → Dores).</p>}
      {k === "food" && <Botao v="texto" cls="dia-link" href={`#comida/${ontem}`}><Ico nome="conversa" />{d === today ? "Ver a conversa de ontem" : `Ver a conversa de ${longDate(ontem)}`}<Icon id="arrow" /></Botao>}</div>)}
      <div class="dia-ckl"><label class="dia-rot" for="ckWeight">Peso <span class="sub">(opcional)</span></label><input class="input num dia-peso" id="ckWeight" key={d} inputMode="decimal" placeholder="kg · em jejum" defaultValue={draft.weightKg ?? ""} /></div>
      <NotaVoz id="ckNote" rotulo="Conta como foi" placeholder="Dormiu mal? Acordou com dor? (texto ou voz)" value={draft.note ?? ""} max={500} rotuloMic="Ditar como foi"
        onChange={(v) => { S.ui.ckDraft = { ...draftOf(d), note: v || null }; commit(); }} /></div>
    {falta && <Dica estado="atencao" texto role="alert" cls="dia-aviso">{falta}</Dica>}
    <Botao v="pri" grande cheio cls="dia-acao" onClick={save}><Icon id="check" />{saved ? "Atualizar check-in" : "Salvar check-in"}</Botao>
  </Cartao>;
}
