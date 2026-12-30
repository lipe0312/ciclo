// #740 Desistir do que o servidor recusou: em 2 toques, ao lado do "tentar de novo" (./conexao.tsx). Baixa só quando há falha.
// #757 com ele vem o "ver quais", que abre a lista do que não foi salvo (./lista.tsx).
import { descartarRecusados, destaConta, queue } from "../api/index.ts";
import type { Q } from "../api/index.ts";
import { useDoisToques } from "../../screens/conta/dois-toques.tsx";
import { abrirLista } from "./lista.tsx";
export { avisarSeries } from "./lista.tsx";

const NOME: [RegExp, string][] = [[/^\/api\/food|meal-templates/, "comida"], [/\/agua$/, "água"], [/^\/api\/(sessions|day-plan|plan-edits)/, "treino"], [/^\/api\/cardio/, "cardio"],
  [/^\/api\/checkin/, "check-in"], [/^\/api\/(checkout|diario)/, "fechamento do dia"], [/^\/api\/pains/, "dor"], [/^\/api\/measurements/, "medidas"], [/^\/api\/(inbox|chat|claude)/, "Chat"], [/^\/api\/(profile|account)/, "perfil"]];
/** Os tipos presentes, sem repetir e sem nada do conteúdo. */
export const tipos = (qs: readonly Q[]) => [...new Set(qs.map((q) => NOME.find(([r]) => r.test(q.path))?.[1] ?? "outros"))];
/** O que sai (puro): "comida", "comida e treino" ou "vários tipos". */
export function oQueSai(qs: readonly Q[]): string {
  const t = tipos(qs);
  return t.length > 2 ? "vários tipos" : t.join(" e ");
}

export function Descartar() {
  const d = useDoisToques(), qs = queue.filter((q) => q.falha && destaConta(q));
  const que = `descartar ${qs.length} ${qs.length === 1 ? "registro" : "registros"}`;
  return <>
    <button type="button" class="conexao descartar quais" aria-haspopup="dialog" onClick={(e) => abrirLista(e.currentTarget)}><span class="cx-t">ver quais</span></button>
    {qs.length > 0 && <button type="button" class={`conexao descartar${d.armado ? " armado" : ""}`} onKeyDown={d.semRepeticao} onClick={() => { if (d.toque()) descartarRecusados(); }}>
      <span class="cx-t"><span>{que}</span><span class="cx-b"><span class="cx-sep"> · </span>{d.armado ? "toque de novo" : oQueSai(qs)}</span></span></button>}
    <span class="sr" role="status">{d.armado ? `Toque de novo para ${que}: ${oQueSai(qs)}` : ""}</span>
  </>;
}
