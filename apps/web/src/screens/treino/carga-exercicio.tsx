// #248 Cargas do exercício: as últimas sessões, cada uma com a academia onde foi feita. Em máquina e polia (cada academia tem o
// seu peso) dá para filtrar por academia; em halter, barra e peso do corpo o histórico é um só.
import * as C from "@ciclo/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { S } from "../../lib/store/index.ts";
import { nomeLugar } from "../../lib/store/regras.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { Chip } from "../../lib/ui/index.tsx";
import { longDate } from "../../lib/util.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { ComEsqueleto } from "../../lib/aviso/esqueleto.tsx";

interface Ses { sessionId: string; date: string; startedAt: number; gymId: string | null; sets: C.SetLog[] }
type Filtro = "todas" | "sem" | string;
const LIM = 10;

export function CargaExercicio({ id }: { id: string }) {
  const [filtro, setFiltro] = useState<Filtro>("todas"), [sess, setSess] = useState<Ses[]>([]), [next, setNext] = useState<number | null>(null);
  const [porLocal, setPorLocal] = useState(C.historicoPorLocal(id, S.personalizados)), [busy, setBusy] = useState(true), [fail, setFail] = useState(false), [temSem, setTemSem] = useState(false);
  const atual = useRef<Filtro>(filtro); // resposta de um filtro que já mudou é descartada
  const carregar = async (f: Filtro, before: number | null) => {
    atual.current = f; setBusy(true); setFail(false);
    try {
      const lugar = f === "sem" ? "&semAcademia=1" : f !== "todas" ? `&gymId=${encodeURIComponent(f)}` : "";
      const r = await api<{ porLocal: boolean; sessions: Ses[]; next: number | null }>("GET", `/api/exercises/${encodeURIComponent(id)}/history?limit=${LIM}${before ? `&before=${before}` : ""}${lugar}`);
      if (atual.current !== f) return;
      setPorLocal(r.porLocal); setNext(r.next); setSess((x) => (before ? [...x, ...r.sessions] : r.sessions));
      if (f === "todas" && r.sessions.some((s) => !s.gymId)) setTemSem(true);
    } catch { if (atual.current === f) setFail(true); }
    if (atual.current === f) setBusy(false);
  };
  useEffect(() => { if (SERVER) void carregar(filtro, null); else setBusy(false); }, [id, filtro]);
  if (!SERVER) return null;
  const opcoes: [Filtro, string][] = [["todas", "Todas"], ...S.gyms.map((g) => [g.id, g.name] as [Filtro, string]), ...(temSem || filtro === "sem" ? [["sem", "Sem academia"] as [Filtro, string]] : [])];
  return <Cartao><h2>Sessões deste exercício</h2>
    {porLocal
      ? <p class="small sub" style="margin-top:6px">Máquina e polia pesam diferente em cada academia: cada sessão mostra onde foi feita.</p>
      : <p class="small sub" style="margin-top:6px">O peso é o mesmo em qualquer academia: o histórico é um só.</p>}
    {porLocal && opcoes.length > 2 && <div class="chips" role="group" aria-label="Filtrar por academia" style="margin-top:8px">{opcoes.map(([v, l]) => <Chip key={v} on={filtro === v} onClick={() => setFiltro(v)}>{l}</Chip>)}</div>}
    <ComEsqueleto pronto={sess.length > 0 || !busy} forma="lista" linhas={3}>{() => sess.length ? sess.map((s) => <div key={s.sessionId} style="padding:10px 0;border-top:1px solid var(--borda)">
        <div class="row between start carga-cab"><b class="num">{longDate(s.date)}</b>{porLocal && <span class="badge">{nomeLugar(s.gymId)}</span>}</div>
        <p class="small sub num">{s.sets.map((x) => C.fmtSerie(x)).join(" · ")}</p></div>)
      : <p class="sub" style="margin-top:8px">{filtro === "todas" ? "Ainda sem séries registradas neste exercício." : "Nenhuma sessão nesta academia ainda."}</p>}</ComEsqueleto>
    {fail && <p class="small" role="alert" style="color:var(--warn)">Sem conexão para carregar. <Botao onClick={() => carregar(filtro, null)}>Tentar de novo</Botao></p>}
    {next != null && !fail && <Botao cheio style="margin-top:10px" disabled={busy} onClick={() => carregar(filtro, next)}>{busy ? "Carregando…" : "Carregar mais"}</Botao>}
  </Cartao>;
}
