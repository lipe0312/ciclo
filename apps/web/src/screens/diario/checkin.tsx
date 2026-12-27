// Check-in da manhã (veio do Hoje): sono, energia, dor muscular, estresse, comida de ontem, peso opcional e texto livre (#42). ≤ 10 s.
// #527 fiel ao preview d04: ícone de estado + kicker + título, rótulo com ícone em cima e o segmento em largura total embaixo.
import { useMemo, useState } from "preact/hooks";
import { C, today } from "../../lib/store/index.ts";
import { valoresDoRascunho } from "@ciclo/core";
import { apagarDepoisDeEnviar, apagarRascunho, camposDe, mexerCampos } from "../../lib/store/rascunhos.ts";
import { AvisoRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { longDate } from "../../lib/util.ts";
import { fmt } from "../../lib/util.ts";
import { D, checkinOf, saveCheckin } from "../../lib/diario/estado.ts";
import type { CheckinVals } from "../../lib/diario/estado.ts";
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
// o que o formulário mostra sem rascunho; a nota vem do Diário (o /api/state não traz)
export function salvoCheckin(d: string): Record<string, any> {
  const s = checkinOf(d) as Record<string, any> | undefined;
  return { _registro: !!(s ?? D.checkins[d]), ...Object.fromEntries(Object.keys(CK).map((k) => [k, s?.[k] ?? null])), pesoTxt: s?.weightKg != null ? String(s.weightKg) : "", note: D.checkins[d]?.note ?? null };
}

export function Checkin() {
  const [editando, setEditando] = useState(false);
  const [, redesenha] = useState(0);
  const [faltaDe, setFaltaDe] = useState<{ dia: string; msg: string } | null>(null); // o aviso é do dia em que foi dado: trocar de dia o apaga
  const d = D.sel, saved = checkinOf(d), id = `ck:${d}`;
  // #739 o que a pessoa mexeu e não salvou: fica no aparelho (preso à conta) e volta depois de recarregar
  const campos = camposDe(id, salvoCheckin(d)), pendente = Object.keys(campos).length > 0;
  const havia = useMemo(() => pendente, [d]);
  const draft: Record<string, any> = { ...salvoCheckin(d), ...valoresDoRascunho(campos) };
  const mudar = (m: Record<string, unknown>) => { mexerCampos(id, salvoCheckin(d), m); redesenha((x) => x + 1); };
  const r = saved ? C.readiness(saved as Parameters<typeof C.readiness>[0]) : null;
  const falta = faltaDe?.dia === d ? faltaDe.msg : "", setFalta = (msg: string) => setFaltaDe(msg ? { dia: d, msg } : null);
  const quando = d === today ? "hoje" : longDate(d);
  function save() {
    const w = parseFloat(((document.getElementById("ckWeight") as HTMLInputElement | null)?.value || "").replace(",", "."));
    const { pesoTxt: _peso, _registro: _r, ...form } = draft;
    const v = { ...(saved ?? {}), ...form, weightKg: Number.isFinite(w) ? w : (saved as { weightKg?: number | null } | undefined)?.weightKg ?? null } as Record<string, any>;
    const miss = Object.keys(CK).filter((k) => v[k] == null);
    if (miss.length) return setFalta(`Falta: ${miss.map((k) => CK[k].nm.toLowerCase()).join(", ")}`);
    if (v.weightKg != null && (v.weightKg < 30 || v.weightKg > 250)) return setFalta("Peso entre 30 e 250 kg");
    setFalta("");
    mudar({ pesoTxt: v.weightKg != null ? String(v.weightKg) : "" }); // no formato do salvo: depois de salvar, nada fica pendente
    // #740 "salvo" só com a confirmação; antes dela, onde está de verdade (a recusa já tem o próprio aviso)
    const espera = setTimeout(() => toast("Check-in guardado neste aparelho, enviando", { tom: "info" }), 600); setEditando(false);
    const envio = saveCheckin(d, v as CheckinVals);
    apagarDepoisDeEnviar(id, envio); // #739 o rascunho só sai quando o envio chegou ou entrou na fila: recusado, volta depois de recarregar
    void envio.then((r) => { clearTimeout(espera); if (r === "erro") { if (D.sel === d) setEditando(true); setFalta("Este check-in não foi salvo. Confira e salve de novo."); } else toast(r === "ok" ? "Check-in salvo" : "Check-in guardado neste aparelho. Envia quando der", r === "ok" ? {} : { tom: "info" }); });
  }
  const ontem = C.lastDays(d, 2)[0];
  // salvo e sem edição: recolhe numa linha com a prontidão, o conselho e o resumo (preview D-04 §2.2 A)
  if (saved && r && !editando && !pendente) {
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
    {havia && pendente && <AvisoRascunho oQue="rascunho do check-in" onDescartar={() => { apagarRascunho(id); setEditando(false); setFalta(""); redesenha((x) => x + 1); }} />}
    <div class="dia-campos">{Object.entries(CK).map(([k, c]) => <div class="dia-ckl" key={k}>
      <p class="dia-rot"><Ico nome={c.ic} cls="dia-ri" />{c.nm}</p>
      <Seg opts={c.opts} value={draft[k]} label={c.nm} onPick={(v) => { setFalta(""); mudar({ [k]: v }); }} />
      {k === "soreness" && <p class="tiny sub">Dor em articulação ou lesão vai no mapa de dores (Mais → Dores).</p>}
      {k === "food" && <Botao v="texto" cls="dia-link" href={`#comida/${ontem}`}><Ico nome="conversa" />{d === today ? "Ver a conversa de ontem" : `Ver a conversa de ${longDate(ontem)}`}<Icon id="arrow" /></Botao>}</div>)}
      <div class="dia-ckl"><label class="dia-rot" for="ckWeight">Peso <span class="sub">(opcional)</span></label><input class="input num dia-peso" id="ckWeight" key={d} inputMode="decimal" placeholder="kg · em jejum" value={draft.pesoTxt} onInput={(e) => mudar({ pesoTxt: e.currentTarget.value })} /></div>
      <NotaVoz id="ckNote" rotulo="Conta como foi" placeholder="Dormiu mal? Acordou com dor? (texto ou voz)" value={draft.note ?? ""} max={500} rotuloMic="Ditar como foi"
        onChange={(v) => mudar({ note: v || null })} /></div>
    {falta && <Dica estado="atencao" texto role="alert" cls="dia-aviso">{falta}</Dica>}
    <Botao v="pri" grande cheio cls="dia-acao" onClick={save}><Icon id="check" />{saved ? "Atualizar check-in" : "Salvar check-in"}</Botao>
  </Cartao>;
}
