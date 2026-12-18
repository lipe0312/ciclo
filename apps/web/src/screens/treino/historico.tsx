// Histórico: sessões passadas (volume e PRs) e cardio, do mais recente para trás. Servidor: paginado; demonstração: a semana.
import { useEffect, useState } from "preact/hooks";
import { C, S } from "../../lib/store/index.ts";
import { EXB } from "../../lib/store/regras.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { fmt, longDate } from "../../lib/util.ts";
import { cardioLine, cardioName } from "./cardio.tsx";
import { abrirCorrigir } from "./abrir.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { ComEsqueleto } from "../../lib/aviso/esqueleto.tsx";

interface Ses { id: string; date: string; startedAt: number; finishedAt: number | null; closedBy: string | null; name: string | null; sets: number; volume: number; prs: { exerciseId: string; kind: string; value: number; prev: number }[] }
const PR_TXT: Record<string, string> = { e1rm: "e1RM", carga: "carga", reps: "reps", tempo: "tempo" };

export function Historico() {
  const [sess, setSess] = useState<Ses[]>([]), [next, setNext] = useState<number | null>(null), [cardio, setCardio] = useState<C.CardioEntry[]>(S.week.cardio), [busy, setBusy] = useState(SERVER), [fail, setFail] = useState(false);
  const load = async (before: number | null) => {
    setBusy(true); setFail(false);
    try {
      const r = await api<{ sessions: Ses[]; next: number | null }>("GET", `/api/sessions?limit=15${before ? `&before=${before}` : ""}`);
      setSess((x) => (before ? [...x, ...r.sessions] : r.sessions)); setNext(r.next);
      if (!before) setCardio((await api<{ cardio: C.CardioEntry[] }>("GET", "/api/cardio?limit=100")).cardio);
    } catch { setFail(true); }
    setBusy(false);
  };
  useEffect(() => { if (SERVER) void load(null); else setSess(S.week.sessions.map((s: any, i: number) => ({ id: String(i), date: s.date, startedAt: 0, finishedAt: 1, closedBy: null, name: s.name, sets: 0, volume: 0, prs: [] }))); }, []);
  // com mais páginas por vir, cardio mais antigo que a última sessão carregada espera a próxima página
  const floor = next != null && sess.length ? sess[sess.length - 1].date : "";
  type Row = { date: string; k: string; ses?: Ses; car?: C.CardioEntry };
  const rows: Row[] = [...sess.map((s) => ({ date: s.date, k: "s" + s.id, ses: s })), ...cardio.filter((c) => c.date >= floor).map((c) => ({ date: c.date, k: "c" + c.id, car: c }))]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return <>
    <h1 style="margin:4px 0 12px">Histórico</h1>
    <Botao cheio style="margin-bottom:8px" href="#treino/resumo">Ver evolução do treino<Icon id="arrow" /></Botao>
    <Botao v="texto" cheio style="margin-bottom:12px" href="#evolucao/treino?p=6m">Evolução por período: 6 meses, 1 ano, Tudo<Icon id="arrow" /></Botao>{/* #147 */}
    {!SERVER && <p class="small sub" style="margin-bottom:10px">Demonstração: volume e recordes aparecem com o servidor.</p>}
    <Cartao><ComEsqueleto pronto={rows.length > 0 || !busy} forma="lista" linhas={4}>{() => rows.length ? rows.map((r) => r.ses ? <div key={r.k} style="padding:10px 0;border-top:1px solid var(--borda)">
        <div class="row between start" style="gap:8px"><div style="min-width:0;overflow-wrap:anywhere"><b>{r.ses.name ?? "Treino"}</b><p class="small sub num">{longDate(r.date)}{r.ses.finishedAt && r.ses.startedAt ? ` · ${C.fmtClock(r.ses.finishedAt - r.ses.startedAt)}` : ""}{r.ses.closedBy === "auto" ? " · fechou sozinho" : ""}</p></div>
          {r.ses.sets > 0 && <div class="num" style="text-align:right;flex:none"><b>{fmt(r.ses.volume)} kg</b><p class="tiny sub">{r.ses.sets} séries</p></div>}</div>
        {r.ses.prs.length > 0 && <div class="row wrapx" style="gap:6px;margin-top:6px">{r.ses.prs.slice(0, 6).map((p, i) => <span class="badge ok num" key={i} style="white-space:normal;max-width:100%;min-width:0;overflow-wrap:anywhere">PR {PR_TXT[p.kind] ?? p.kind} · {EXB[p.exerciseId]?.nm ?? p.exerciseId} {C.fmtPrValor(p.kind, p.value)}</span>)}</div>}
        {/* #123 dia feito não trava correção: séries e exercícios de um treino já feito */}
        {SERVER && r.ses.sets > 0 && <button type="button" class="link44 small" onClick={() => abrirCorrigir(r.ses!.id)}><Icon id="edit" />Corrigir séries</button>}</div>
      : <div key={r.k} class="row between" style="padding:10px 0;border-top:1px solid var(--borda)"><div><b>{cardioName(r.car!.type)}</b><p class="small sub num">{longDate(r.date)} · {cardioLine(r.car!)}</p></div><span class="badge">cardio</span></div>)
      : <p class="sub">Nenhum treino ainda. O primeiro aparece aqui ao encerrar.</p>}</ComEsqueleto>
      {fail && <p class="small" role="alert" style="color:var(--warn)">Sem conexão para carregar mais. <Botao onClick={() => load(next)}>Tentar de novo</Botao></p>}
      {next != null && !fail && <Botao cheio style="margin-top:10px" disabled={busy} onClick={() => load(next)}>{busy ? "Carregando…" : "Carregar mais"}</Botao>}</Cartao></>;
}
