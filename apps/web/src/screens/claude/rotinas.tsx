// #89 Rotinas com a sua chave (Cron Trigger do Worker): revisão de domingo, responder os pedidos da caixa e checar a comida
// do dia. Por rotina: liga/desliga e horário (Brasília); usa a chave desta conversa e o teto dela. O resultado entra na faixa
// "pedidos na rotina" como proposta, nunca como escrita direta. #507: Painel, Linha e Liga da #504/#516.
import { useEffect, useState } from "preact/hooks";
import { SERVER, api } from "../../lib/api/index.ts";
import { toast } from "../../lib/ui/index.tsx";
import { Esqueleto } from "../../lib/aviso/index.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Liga } from "../../lib/ui/liga.tsx";
import { Painel } from "../../lib/ui/painel.tsx";

type Rotina = { rotina: "revisao" | "pedidos" | "comida"; nome: string; ligada: boolean; hora: number; provedor: string | null };
const DEMO: Rotina[] = [
  { rotina: "revisao", nome: "Revisão de domingo", ligada: false, hora: 9, provedor: null },
  { rotina: "pedidos", nome: "Responder os pedidos da caixa", ligada: false, hora: 9, provedor: null },
  { rotina: "comida", nome: "Checar a comida do dia", ligada: false, hora: 20, provedor: null },
];
const HORAS = Array.from({ length: 24 }, (_, h) => h);

export function RotinasCard({ provedor, nome }: { provedor: string; nome: string }) {
  const [lista, setLista] = useState<Rotina[] | null>(SERVER ? null : DEMO);
  useEffect(() => {
    if (!SERVER) return;
    api<{ rotinas: Rotina[] }>("GET", "/api/chat/rotinas").then((r) => setLista(r.rotinas), () => setLista([]));
  }, []);
  // #507 enquanto um PUT está no ar, aquela rotina fica ocupada: tocar de novo não dispara outro
  const [salvando, setSalvando] = useState<ReadonlySet<string>>(new Set());
  async function salvar(r: Rotina, mudanca: Partial<Rotina>) {
    if (salvando.has(r.rotina)) return;
    const nova = { ...r, ...mudanca, provedor };
    setLista((l) => (l ?? []).map((x) => (x.rotina === r.rotina ? nova : x)));
    if (!SERVER) return;
    setSalvando((s) => new Set(s).add(r.rotina));
    try { await api("PUT", `/api/chat/rotinas/${r.rotina}`, { ligada: nova.ligada, hora: nova.hora, provedor }); }
    catch { setLista((l) => (l ?? []).map((x) => (x.rotina === r.rotina ? r : x))); toast("Não deu para salvar a rotina"); }
    finally { setSalvando((s) => { const n = new Set(s); n.delete(r.rotina); return n; }); }
  }
  return <Painel titulo="Rotinas com a sua chave" cls="ch-rotinas">
    <p class="small sub ch-nota">Rodam sozinhas com a chave do {nome} e o teto dela. O resultado chega em “pedidos na rotina”, para você aprovar.</p>
    {lista == null ? <Esqueleto forma="texto" linhas={3} /> : !lista.length ? <p class="small sub">Não deu para carregar as rotinas. Feche e abra de novo.</p>
      : <div class="ch-rot-lista">{lista.map((r) => <Linha key={r.rotina} titulo={r.nome} sub={r.ligada ? `Ligada · às ${String(r.hora).padStart(2, "0")}h` : "Desligada"}
        valor={<span class="row ch-rot-ctl">
          <select class="input ch-rot-hora" aria-label={`Horário: ${r.nome}`} value={r.hora} disabled={salvando.has(r.rotina)} onChange={(ev) => salvar(r, { hora: Number((ev.target as HTMLSelectElement).value) })}>
            {HORAS.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}h</option>)}
          </select>
          <Liga ligado={r.ligada} rotulo={`Ligar: ${r.nome}`} ocupado={salvando.has(r.rotina)} onMuda={(v) => salvar(r, { ligada: v })} />
        </span>} />)}</div>}
    <p class="tiny sub">A revisão roda só no domingo. Desligue quando quiser.</p>
  </Painel>;
}
