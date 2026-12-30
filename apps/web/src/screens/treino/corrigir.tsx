// #123 Corrigir um treino registrado, mesmo terminado (dia feito não trava): editar carga/reps (ou tempo), apagar série e
// tirar o exercício. Servidor: grava e refaz o resumo; o volume da semana recalcula. Demonstração: só a sessão do aparelho.
import { useEffect, useRef, useState } from "preact/hooks";
import { C, S, commit } from "../../lib/store/index.ts";
import { EXB } from "../../lib/store/regras.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { SheetHead, openSheet } from "../../lib/folha/index.tsx";
import "./corrigir.css";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import "./treino.css";
import { textoDoErro } from "../../lib/aviso/texto.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { CampoNumero } from "../../lib/ui/campo-numero.tsx";
import { dispensarToast } from "../../lib/aviso/toast.tsx";

interface Serie { exerciseId: string; setNo: number; kg: number | null; reps: number | null; segundos: number | null }
interface Item { exerciseId: string; nm?: string; muscle?: string }
interface Sessao { id: string; date: string; plan: { name?: string; items?: Item[] }; sets: Serie[] }

export const abrirCorrigir = (id: string) => openSheet(() => <Corrigir id={id} />);

class NaoSalvou extends Error {}
const numero = (v: string) => { const n = parseFloat(v.replace(",", ".")); return Number.isFinite(n) ? n : null; };
/** A sessão do aparelho no formato do servidor (séries feitas; o nº é a posição, como no servidor). */
function local(id: string): Sessao | null {
  const s = S.session; if (!s || s.id !== id) return null;
  const sets: Serie[] = [];
  for (const [ex, logs] of Object.entries(s.logs as Record<string, any[]>)) logs.forEach((l, k) => {
    if (l.done) sets.push({ exerciseId: ex, setNo: k + 1, kg: numero(String(l.kg ?? "")), reps: l.modo === "tempo" ? null : parseInt(String(l.reps), 10) || 0, segundos: l.modo === "tempo" ? C.lerSegundos(l.seg ?? "") : null });
  });
  return { id, date: s.date, plan: s.plan, sets };
}
/** Espelha a correção na sessão do aparelho (Hoje mostra o resumo dela). */
function espelhar(id: string, f: (logs: Record<string, any[]>, plan: { items: Item[] }) => void, summary?: unknown) {
  const s = S.session; if (!s || s.id !== id) return;
  f(s.logs, s.plan);
  if (summary) s.summary = summary;
  else if (s.finishedAt) s.summary = C.sessionSummary(s.finishedAt - s.startedAt, Object.fromEntries(Object.entries(s.logs as Record<string, any[]>).map(([ex, l]) => [ex, l.filter((x) => x.done).map((x) => x.modo === "tempo" ? { kg: 0, reps: 0, segundos: C.lerSegundos(x.seg ?? "") } : { kg: numero(String(x.kg ?? "")) ?? 0, reps: parseInt(String(x.reps), 10) || 0 })]).filter(([, l]) => l.length)), {});
}
const semanaDeNovo = () => { if (SERVER) void import("../semana/estado.ts").then((m) => m.garantirSemana(true)).catch(() => {}); };

function Corrigir({ id }: { id: string }) {
  const [ses, setSes] = useState<Sessao | null>(null), [escolhida, setEscolhida] = useState<Record<string, number>>({}), [, setVer] = useState(0), rasc = useRef<Record<string, Serie>>({}), apagadas = useRef(new Set<string>()), fila = useRef<Promise<unknown>>(Promise.resolve()), timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({}), [erro, setErro] = useState(false), [busy, setBusy] = useState(false), [tirar, setTirar] = useState<string | null>(null);
  const carregar = async () => {
    if (!SERVER) return setSes(local(id));
    try { setSes(await api<Sessao>("GET", `/api/sessions/${encodeURIComponent(id)}`)); setErro(false); } catch { setErro(true); }
  };
  useEffect(() => { void carregar(); }, [id]);
  /** Uma fila só para tudo o que vai ao servidor aqui: gravação atrasada nunca passa na frente de um apagar (nem o contrário). Devolve se deu certo; o aviso reflete o resultado real. */
  const rodar = async (f: () => Promise<void>, ok?: string): Promise<boolean> => {
    setBusy(true);
    const vez = fila.current.catch(() => {}).then(async () => {
      try { await f(); await carregar(); semanaDeNovo(); commit(); if (ok) toast(ok); return true; }
      catch (e) { toast(e instanceof NaoSalvou ? e.message : textoDoErro(e, "Sem conexão: tente de novo com sinal"), "erro"); return false; }
    });
    fila.current = vez;
    const r = await vez; setBusy(false); return r;
  };
  if (erro) return <><SheetHead kicker="Corrigir treino" title="Sem conexão" /><p class="small sub" style="margin-top:8px">Abra de novo com sinal para corrigir.</p></>;
  if (!ses) return <><SheetHead kicker="Corrigir treino" title="Carregando…" /></>;
  const nome = (ex: string) => ses.plan.items?.find((i) => i.exerciseId === ex)?.nm ?? EXB[ex]?.nm ?? ex;
  const musculo = (ex: string) => ses.plan.items?.find((i) => i.exerciseId === ex)?.muscle;
  const porEx = new Map<string, Serie[]>();
  for (const x of [...ses.sets].sort((a, b) => a.setNo - b.setNo)) porEx.set(x.exerciseId, [...(porEx.get(x.exerciseId) ?? []), x]);

  /** #429 Os mesmos chips das séries e o stepper do modo treino: mexer grava depois de 0,6 s sem toque (uma ida ao servidor por correção). */
  const grava = (x: Serie, novo: Serie) =>
    rodar(async () => {
      if (apagadas.current.has(`${x.exerciseId}:${x.setNo}`)) return; // a série foi apagada no meio: gravação atrasada nunca a traz de volta
      let summary: unknown;
      if (SERVER) {
        const r = await api<{ summary?: unknown; saved?: boolean }>("POST", `/api/sessions/${encodeURIComponent(id)}/sets`, { corrigir: true, exerciseId: x.exerciseId, muscle: musculo(x.exerciseId), setNo: x.setNo, kg: novo.kg,
          ...(novo.segundos != null ? { segundos: novo.segundos } : { reps: novo.reps }) });
        if (r.saved === false) throw new NaoSalvou("A correção não foi salva. Tente de novo.");
        summary = r.summary;
      }
      espelhar(id, (logs) => { const l = logs[x.exerciseId]?.[x.setNo - 1]; if (l) { l.kg = novo.kg ?? ""; if (novo.segundos != null) l.seg = String(novo.segundos); else l.reps = novo.reps; } }, summary);
    }, "Série corrigida");
  /** `v` é o valor novo, exato (62,5 kg não vira 63): os botões andam pelo passo a partir do valor atual e o campo aceita digitar. */
  const muda = (x: Serie, campo: "kg" | "reps" | "seg", v: number) => {
    const chave = `${x.exerciseId}:${x.setNo}`, atual = rasc.current[chave] ?? x, novo = { ...atual };
    if (campo === "kg") novo.kg = Math.min(600, Math.max(0, Math.round(v * 100) / 100));
    else if (campo === "reps") novo.reps = Math.min(100, Math.max(0, Math.round(v)));
    else novo.segundos = Math.min(3600, Math.max(1, Math.round(v)));
    rasc.current[chave] = novo; setVer((n) => n + 1);
    clearTimeout(timers.current[chave]);
    timers.current[chave] = setTimeout(() => { void grava(x, novo).then(() => { if (rasc.current[chave] === novo) { delete rasc.current[chave]; setVer((n) => n + 1); } }); }, 600);
  };
  const apagar = async (x: Serie) => {
    const chave = `${x.exerciseId}:${x.setNo}`;
    clearTimeout(timers.current[chave]); delete rasc.current[chave]; apagadas.current.add(chave); // a correção agendada morre aqui
    const feito = await rodar(async () => {
      let summary: unknown;
      if (SERVER) summary = (await api<{ summary?: unknown }>("DELETE", `/api/sessions/${encodeURIComponent(id)}/sets/${encodeURIComponent(x.exerciseId)}/${x.setNo}`)).summary;
      espelhar(id, (logs) => { const l = logs[x.exerciseId]?.[x.setNo - 1]; if (l) l.done = false; }, summary);
    });
    if (!feito) { apagadas.current.delete(chave); return; } // sem conexão: a série continua aqui, sem "apagada" nem Desfazer
    toast(`Série ${x.setNo} apagada`, { acao: { rotulo: "Desfazer", fn: () => void rodar(async () => {
      let summary: unknown;
      if (SERVER) {
        const r = await api<{ summary?: unknown; saved?: boolean }>("POST", `/api/sessions/${encodeURIComponent(id)}/sets`, { corrigir: true, exerciseId: x.exerciseId, muscle: musculo(x.exerciseId), setNo: x.setNo, kg: x.kg,
          ...(x.segundos != null ? { segundos: x.segundos } : { reps: x.reps }) });
        if (r.saved === false) throw new NaoSalvou("A série não voltou. Tente de novo.");
        summary = r.summary;
      }
      espelhar(id, (logs) => { const l = logs[x.exerciseId]?.[x.setNo - 1]; if (l) l.done = true; }, summary);
      apagadas.current.delete(chave);
    }, `Série ${x.setNo} de volta`) } });
  };
  /** #765 Série esquecida: entra com o número e os valores que o core dá (os da última); a pessoa confere e ajusta. */
  const acrescentar = (ex: string, sets: Serie[]) => {
    const n = C.serieEsquecida(sets);
    if (!n) return;
    apagadas.current.delete(`${ex}:${n.setNo}`); dispensarToast(); // o "Desfazer" de um apagar antigo não pode cair em cima da nova
    void rodar(async () => {
      let summary: unknown;
      if (SERVER) {
        const r = await api<{ summary?: unknown; saved?: boolean }>("POST", `/api/sessions/${encodeURIComponent(id)}/sets`, { corrigir: true, exerciseId: ex, muscle: musculo(ex), setNo: n.setNo, kg: n.kg,
          ...(n.segundos != null ? { segundos: n.segundos } : { reps: n.reps }) });
        if (r.saved === false) throw new NaoSalvou("A série não foi salva. Tente de novo.");
        summary = r.summary;
      }
      espelhar(id, (logs) => {
        const l = (logs[ex] ??= []);
        while (l.length < n.setNo - 1) l.push({ kg: "", reps: "", done: false });
        l[n.setNo - 1] = { kg: n.kg ?? "", done: true, ...(n.segundos != null ? { modo: "tempo", seg: String(n.segundos) } : { reps: n.reps }) };
      }, summary);
      setEscolhida((e) => ({ ...e, [ex]: n.setNo }));
    }, `Série ${n.setNo} acrescentada: confira os valores`);
  };
  const tirarEx = (ex: string) => rodar(async () => {
    let summary: unknown;
    if (SERVER) summary = (await api<{ summary?: unknown }>("DELETE", `/api/sessions/${encodeURIComponent(id)}/exercises/${encodeURIComponent(ex)}`)).summary;
    espelhar(id, (logs, plan) => { delete logs[ex]; plan.items = plan.items.filter((i) => i.exerciseId !== ex); }, summary);
    setTirar(null);
  }, `${nome(ex)} saiu do treino`);

  return <><SheetHead kicker="Corrigir treino" title={ses.plan.name ?? "Treino"} />
    <Dica estado="info" texto cls="dica-bloco">Toque na série, ajuste carga e repetições e pronto. Vale mesmo com o dia feito; o volume da semana recalcula.</Dica>
    {!porEx.size && <p class="small">Nenhuma série registrada neste treino.</p>}
    {[...porEx].map(([ex, sets]) => {
      const x0 = sets.find((s) => s.setNo === escolhida[ex]) ?? sets[0], chave = `${ex}:${x0.setNo}`, x = rasc.current[chave] ?? x0;
      return <section class="corr-ex" key={ex} aria-label={nome(ex)}>
        <div class="row between"><b class="small" style="min-width:0">{nome(ex)}</b>
          {tirar === ex ? <span class="row" style="gap:6px"><Botao disabled={busy} onClick={() => setTirar(null)}>Voltar</Botao><Botao v="perigo" disabled={busy} onClick={() => tirarEx(ex)}>Tirar</Botao></span>
            : <Botao disabled={busy} onClick={() => setTirar(ex)}><Icon id="x" />Tirar do treino</Botao>}</div>
        <div class="s-trilha corr-chips" role="group" aria-label={`Séries de ${nome(ex)}`}>{sets.map((s) =>
          <button type="button" key={s.setNo} class="s-chip feita" aria-pressed={s.setNo === x0.setNo} aria-label={`Série ${s.setNo} de ${nome(ex)}`} onClick={() => setEscolhida({ ...escolhida, [ex]: s.setNo })}><b class="num">{s.setNo}</b></button>)}</div>
        <div class="corr-passos" aria-live="polite">
          {x.segundos != null
            ? <Num chave={`${chave}:seg`} tipo="segundos" rot="Tempo" val={x.segundos} aoMudar={(v) => muda(x0, "seg", v)} />
            : <><Num chave={`${chave}:kg`} tipo="carga" rot="Carga" val={x.kg ?? 0} passo={EXB[ex]?.inc ?? 2.5} aoMudar={(v) => muda(x0, "kg", v)} />
              <Num chave={`${chave}:reps`} tipo="repsFeitas" rot="Reps" val={x.reps ?? 0} aoMudar={(v) => muda(x0, "reps", v)} /></>}
          <Botao v="texto" disabled={busy} onClick={() => apagar(x0)}><Icon id="x" />Apagar série {x0.setNo}</Botao>
          {C.serieEsquecida(sets) && <Botao v="texto" disabled={busy} onClick={() => acrescentar(ex, sets)}><Icon id="plus" />Acrescentar série</Botao>}</div>
      </section>;
    })}</>;
}

/** Valor exato (#657): o campo único do app; 62,5 kg segue 62,5 e anda pelo passo do exercício. A chave troca com a série. */
function Num({ chave, tipo, rot, val, passo, aoMudar }: { chave: string; tipo: "carga" | "repsFeitas" | "segundos"; rot: string; val: number; passo?: number; aoMudar: (v: number) => void }) {
  return <div class="corr-campo"><span class="small sub">{rot}</span><CampoNumero key={chave} tipo={tipo} rotulo={rot} valor={val} passo={passo} naHora onMuda={aoMudar} /></div>;
}
