// #87 Comida em dias anteriores: seta e calendário escolhem o dia (até 30 dias atrás, o mesmo limite do Chat). Registrar,
// editar e apagar valem para o dia escolhido; os totais do dia e o painel da semana se recalculam. Dia fora da janela que
// o app já carregou (14 dias) é buscado do servidor só quando escolhido.
import { useEffect, useRef } from "preact/hooks";
import { DIAS_PARA_TRAS } from "@ciclo/core";
import { commit, today } from "../../lib/store/index.ts";
import { receberComida } from "../../lib/store/regras.ts";
import type { FoodResponse } from "../../lib/store/regras.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { addDays } from "../../lib/util.ts";
import { diaValido, sentidoDoArrasto } from "./dia-regras.ts";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";

export const DIA_MIN = addDays(today, -DIAS_PARA_TRAS);
const JANELA = addDays(today, -13); // o que loadFood já traz
const buscados = new Set<string>();

/** Traz do servidor os registros de um dia antigo e junta aos que o app tem (sem duplicar). */
async function carregarDia(d: string) {
  if (!SERVER || d >= JANELA || buscados.has(d)) return;
  buscados.add(d);
  try {
    const r = await api<FoodResponse>("GET", `/api/food?from=${d}&to=${d}`);
    receberComida(r, d, d); commit();
  } catch { buscados.delete(d); /* offline: fica o que há */ }
}

/** #114 Atualização sozinha: loadFood volta só a janela de 14 dias. Os dias antigos que a pessoa já abriu são buscados de novo e SUBSTITUEM
 *  os registros do dia (nunca somam: o que foi apagado ou corrigido no servidor não volta). */
export async function recarregarDiasBuscados() {
  if (!SERVER) return;
  for (const d of [...buscados]) {
    try {
      const r = await api<FoodResponse>("GET", `/api/food?from=${d}&to=${d}`);
      receberComida(r, d, d);
    } catch { /* offline: fica sem esse dia até abri-lo de novo */ }
  }
  commit();
}

const fmtDia = (o: Intl.DateTimeFormatOptions, d: string) => new Intl.DateTimeFormat("pt-BR", { ...o, timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)).replace(".", "");
/** "Hoje · 17 de dez", "Ontem · 16 de dez" ou "Sex · 12 de dez": nome do dia e data, separados para o nome ficar em negrito. */
export const rotuloDia = (d: string) => ({
  nome: d === today ? "Hoje" : d === addDays(today, -1) ? "Ontem" : fmtDia({ weekday: "short" }, d).replace(/^./, (c) => c.toUpperCase()),
  data: `${Number(d.slice(8))} de ${fmtDia({ month: "short" }, d)}`,
});

/** Seta para o dia anterior/próximo e o dia no meio (tocar nele abre o calendário nativo, até 30 dias atrás). Toques de 44 px; a data vem escrita. */
export function SeletorDia({ dia, setDia }: { dia: string; setDia: (d: string) => void }) {
  useEffect(() => { carregarDia(dia); }, [dia]);
  const { nome, data } = rotuloDia(dia);
  return <div class="cm-sel" role="group" aria-label="Dia dos registros">
    <BotaoIcone rotulo="Dia anterior" icone="back" disabled={dia <= DIA_MIN} onClick={() => setDia(addDays(dia, -1))} />
    <label class="cm-sel-dia"><span class="num"><b>{nome}</b> <span class="sub">· {data}</span></span>
      <input class="cm-sel-data" type="date" aria-label="Escolher o dia" min={DIA_MIN} max={today} value={dia}
        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* sem showPicker: o toque nativo abre */ } }}
        onChange={(e) => { const v = e.currentTarget.value; if (diaValido(v, today, DIA_MIN)) setDia(v); else e.currentTarget.value = dia; }} /></label>
    <BotaoIcone rotulo="Próximo dia" icone="arrow" disabled={dia >= today} onClick={() => setDia(addDays(dia, 1))} />
    {dia !== today && <Botao v="texto" cls="cm-sel-hoje" onClick={() => setDia(today)}>Hoje</Botao>}
  </div>;
}

/** Arrastar para os lados na conversa troca o dia (só toque; o mouse seleciona texto). A rolagem vertical segue do navegador (touch-action: pan-y no CSS);
 *  o rodapé (composer e sugestões, que rolam de lado) e o editor aberto não contam. */
export function useArrastarDia(ref: { current: HTMLElement | null }, dia: string, setDia: (d: string) => void) {
  const atual = useRef({ dia, setDia }); atual.current = { dia, setDia }; // o gesto sempre parte do dia que está na tela (sem esperar o efeito religar)
  useEffect(() => {
    const el = ref.current; if (!el) return;
    let id = -1, x0 = 0, y0 = 0;
    const ini = (e: PointerEvent) => {
      if (e.pointerType !== "touch" || (e.target as HTMLElement | null)?.closest?.(".cv-rodape, .cm-editando, input, textarea, select")) return;
      id = e.pointerId; x0 = e.clientX; y0 = e.clientY;
    };
    const fim = (e: PointerEvent) => {
      if (e.pointerId !== id) return; id = -1;
      const s = sentidoDoArrasto(e.clientX - x0, e.clientY - y0), alvo = addDays(atual.current.dia, s);
      if (s && diaValido(alvo, today, DIA_MIN)) atual.current.setDia(alvo);
    };
    const cancela = () => { id = -1; };
    el.addEventListener("pointerdown", ini); el.addEventListener("pointerup", fim); el.addEventListener("pointercancel", cancela);
    return () => { el.removeEventListener("pointerdown", ini); el.removeEventListener("pointerup", fim); el.removeEventListener("pointercancel", cancela); };
  }, [ref]);
}
