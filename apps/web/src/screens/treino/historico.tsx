// Histórico: sessões passadas (volume e PRs) e cardio, do mais recente para trás. Servidor: paginado; demonstração: a semana.
// #430 Layout novo: linhas de lista (ícone + título + data + valor) num cartão; recordes como dica (ícone + palavra); "Corrigir
// séries" como ação de texto da própria linha; vazio e erro pelo padrão da #452 (uma frase e a ação).
import { useEffect, useState } from "preact/hooks";
import { C, S } from "../../lib/store/index.ts";
import { EXB } from "../../lib/store/regras.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { fmt, longDate } from "../../lib/util.ts";
import { cardioLine, cardioName } from "./cardio-texto.ts";
import { abrirCorrigir } from "./abrir.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { ComEsqueleto } from "../../lib/aviso/esqueleto.tsx";
import { Estado } from "../../lib/aviso/estado.tsx";
import "./abas.css";

interface Ses { id: string; date: string; startedAt: number; finishedAt: number | null; closedBy: string | null; name: string | null; sets: number; volume: number; prs: { exerciseId: string; kind: string; value: number; prev: number }[] }
type Falha = null | { k: "sessoes"; before: number | null } | { k: "cardio" };
const PR_TXT: Record<string, string> = { e1rm: "e1RM", carga: "carga", reps: "reps", tempo: "tempo" };
const iconeCardio = (type: string) => C.MODALIDADES.find((m) => m.id === type)?.icon ?? (C.isEsporte(type) ? "ball" : "run");

export function Historico() {
  const [sess, setSess] = useState<Ses[]>([]), [next, setNext] = useState<number | null>(null), [cardio, setCardio] = useState<C.CardioEntry[]>(S.week.cardio), [busy, setBusy] = useState(SERVER), [fail, setFail] = useState<Falha>(null);
  // #430 cada consulta guarda a própria falha: "Tentar de novo" refaz exatamente a que falhou (a página de treinos ou o cardio)
  const loadCardio = async () => {
    setBusy(true); setFail(null);
    try { setCardio((await api<{ cardio: C.CardioEntry[] }>("GET", "/api/cardio?limit=100")).cardio); } catch { setFail({ k: "cardio" }); }
    setBusy(false);
  };
  const load = async (before: number | null) => {
    setBusy(true); setFail(null);
    try {
      const r = await api<{ sessions: Ses[]; next: number | null }>("GET", `/api/sessions?limit=15${before ? `&before=${before}` : ""}`);
      setSess((x) => (before ? [...x, ...r.sessions] : r.sessions)); setNext(r.next);
    } catch { setFail({ k: "sessoes", before }); setBusy(false); return; }
    if (before) setBusy(false); else await loadCardio();
  };
  const repetir = () => void (fail?.k === "cardio" ? loadCardio() : load(fail?.k === "sessoes" ? fail.before : null));
  useEffect(() => { if (SERVER) void load(null); else setSess(S.week.sessions.map((s: any, i: number) => ({ id: String(i), date: s.date, startedAt: 0, finishedAt: 1, closedBy: null, name: s.name, sets: 0, volume: 0, prs: [] }))); }, []);
  // com mais páginas por vir, cardio mais antigo que a última sessão carregada espera a próxima página
  const floor = next != null && sess.length ? sess[sess.length - 1].date : "";
  type Row = { date: string; k: string; ses?: Ses; car?: C.CardioEntry };
  const rows: Row[] = [...sess.map((s) => ({ date: s.date, k: "s" + s.id, ses: s })), ...cardio.filter((c) => c.date >= floor).map((c) => ({ date: c.date, k: "c" + c.id, car: c }))]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const semNada = !busy && !rows.length;
  return <>
    <h2 class="ab-tit">Histórico</h2>
    <Cartao tag="nav" cls="linhas hist-links" aria-label="Evolução">
      <Linha icone="spark" titulo="Evolução do treino" sub="Volume por músculo, força e presença" href="#treino/resumo" />
      <Linha icone="cal" titulo="Evolução por período" sub="6 meses, 1 ano ou tudo" href="#evolucao/treino?p=6m" />{/* #147 */}
    </Cartao>
    {!SERVER && <Dica estado="info" texto cls="ab-nota">Demonstração: volume e recordes aparecem com o servidor.</Dica>}
    {semNada && fail ? <Estado tipo="erro" titulo="Não deu para carregar o histórico" acao={{ label: "Tentar de novo", onClick: repetir }}>Sem conexão ou o servidor não respondeu. Seus treinos estão salvos.</Estado>
      : semNada ? <Estado tipo="vazio" titulo="Nenhum treino ainda" acao={{ label: "Ver o treino de hoje", href: "#treino" }}>O primeiro aparece aqui quando você toca em Terminar.</Estado>
      : <Cartao cls="linhas hist-lista"><ComEsqueleto pronto={rows.length > 0 || !busy} forma="lista" linhas={4}>{() => rows.map((r) => r.ses ? <SessaoLinha key={r.k} s={r.ses} />
        : <Linha key={r.k} icone={iconeCardio(r.car!.type)} titulo={cardioName(r.car!.type)} sub={`${longDate(r.date)} · ${cardioLine(r.car!)}`} valor="cardio" />)}</ComEsqueleto>
        {fail && <div class="hist-falha"><Dica estado="atencao" role="alert">{fail.k === "cardio" ? "Sem conexão para carregar o cardio." : "Sem conexão para carregar mais."}</Dica><Botao onClick={repetir}>Tentar de novo</Botao></div>}
        {next != null && !fail && <Botao cheio cls="ab-mais" disabled={busy} onClick={() => load(next)}>{busy ? "Carregando…" : "Carregar mais"}</Botao>}</Cartao>}
  </>;
}

function SessaoLinha({ s }: { s: Ses }) {
  const dur = s.finishedAt && s.startedAt ? ` · ${C.fmtClock(s.finishedAt - s.startedAt)}` : "";
  return <Linha alta icone="dumb" titulo={s.name ?? "Treino"} sub={`${longDate(s.date)}${dur}${s.closedBy === "auto" ? " · fechou sozinho" : ""}`}
    valor={s.sets > 0 ? <><b>{fmt(s.volume)} kg</b><small class="sub">{s.sets} séries</small></> : null}>
    {s.prs.length > 0 && <span class="hist-prs">{s.prs.slice(0, 6).map((p, i) => <Dica key={i} estado="feito" as="span">recorde de {PR_TXT[p.kind] ?? p.kind} · {EXB[p.exerciseId]?.nm ?? p.exerciseId} <span class="num">{C.fmtPrValor(p.kind, p.value)}</span></Dica>)}</span>}
    {/* #123 dia feito não trava correção: séries e exercícios de um treino já feito */}
    {SERVER && s.sets > 0 && <Botao v="texto" cls="hist-corr" onClick={() => abrirCorrigir(s.id)}><Icon id="edit" />Corrigir séries</Botao>}
  </Linha>;
}
