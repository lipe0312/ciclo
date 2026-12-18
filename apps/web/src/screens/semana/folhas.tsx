// Folhas da Semana: trocar a geração de um dia, mover/trocar dias e regenerar com diff. #121 Regerar substitui (sem desfazer).
import type * as C from "@ciclo/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { S, calc, commit, today } from "../../lib/store/index.ts";
import { FOCUS } from "../../lib/store/regras.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Chip, Seg } from "../../lib/ui/index.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { DOW_NM, dowIdx } from "../../lib/util.ts";
import { acaoDia, desmarcar, diaDe, empurrar, getSemana, marcar, podeDesmarcar, podeNaoTreinei, previaEmpurrar, previaRegenerar, regenerar } from "./estado.ts";
import type { Dia, Empurrao } from "./estado.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Opcoes } from "./opcoes.tsx";
import type { Opcao } from "./opcoes.tsx";

export const diaCurto = (date: string) => `${DOW_NM[dowIdx(date)]} ${Number(date.slice(8, 10))}`;
export const aberto = (d: Dia) => ["hoje", "planejado", "folga", "livre"].includes(d.status) && d.date >= today;

/** Uma gravação por folha. Uma resposta atrasada nunca fecha a folha aberta em seguida. */
export function useGravarNaFolha() {
  const ativa = useRef(true);
  const emVoo = useRef(false);
  const [gravando, setGravando] = useState(false);
  useEffect(() => () => { ativa.current = false; }, []);
  const salvar = async (acao: () => Promise<boolean>) => {
    if (emVoo.current) return;
    emVoo.current = true; setGravando(true);
    try {
      if (await acao() && ativa.current) closeSheet();
    } finally {
      emVoo.current = false;
      if (ativa.current) setGravando(false);
    }
  };
  return { gravando, salvar };
}

const Salvando = () => <Dica estado="info" role="status" cls="dica-bloco">Salvando na semana…</Dica>;

// ---------- trocar a geração ----------
let rasc: (C.DayOpts & { date: string }) | null = null;
export function abrirTrocar(d: Dia, de?: Element) { rasc = { date: d.date, ...d.opts }; openSheet(() => <Trocar />, undefined, { de }); }
function Trocar() {
  const r = rasc, d = r && diaDe(r.date);
  const { gravando, salvar } = useGravarNaFolha();
  if (!r || !d) return null;
  const up = (o: Partial<C.DayOpts>) => { Object.assign(r, o); commit(); };
  const fid = FOCUS.find(([, , ms]) => ms.join() === (r.focus ?? []).join())?.[0] ?? "auto";
  const gerar = (opts: C.DayOpts) => salvar(() => acaoDia(r.date, { action: "gerar", opts }, "Dia gerado de novo"));
  const limpo = (): C.DayOpts => {
    const o: C.DayOpts = {};
    if (r.split) o.split = r.split; if (r.focus?.length) o.focus = r.focus; if (r.minutes) o.minutes = r.minutes;
    if (r.gymId) o.gymId = r.gymId; if (r.format && r.format !== "tradicional") o.format = r.format; if (r.crowded) o.crowded = true;
    if (r.mode && r.mode !== "normal") o.mode = r.mode;
    return o;
  };
  return <><SheetHead kicker={`Trocar a geração · ${diaCurto(r.date)}`} title={d.plan?.name ?? "Dia de treino"} />
    <p class="small sub" style="margin:6px 0 14px">O resto da semana se reorganiza pelo orçamento de séries. O treino novo substitui o deste dia.</p>
    <div class="sem-form">
      <div><span class="f">Divisão</span><Seg opts={[[null, "Automática"], ["sup", "Superior"], ["inf", "Inferior"], ["full", "Corpo inteiro"]]} value={r.split ?? null}
        onPick={(v) => up({ split: v as C.Split | null, focus: null })} label="Divisão" /></div>
      <div><span class="f">Foco</span><div class="chips">{FOCUS.map(([id, nm, ms]) =>
        <Chip key={id} on={fid === id} onClick={() => up({ focus: ms.length ? ms : null, split: null })}>{nm}</Chip>)}</div></div>
      <div><span class="f">Duração (min)</span><Seg opts={[30, 45, 60, 75, 90].map((n) => [n, String(n)] as [number, string])} value={r.minutes ?? calc().minutes} onPick={(v) => up({ minutes: v })} label="Duração" /></div>
      {S.gyms.length ? <label class="sem-campo"><span class="f">Academia</span>
        <select class="input" value={r.gymId ?? d.gymId ?? S.gyms[0].id} onChange={(e) => up({ gymId: e.currentTarget.value })}>
          {S.gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select></label> : <Dica estado="info">Cadastre uma academia para escolher onde treinar neste dia.</Dica>}
      <div><span class="f">Formato</span><Seg opts={[["tradicional", "Normal"], ["superserie", "Superséries"], ["circuito", "Circuito"]]} value={r.format ?? "tradicional"} onPick={(v) => up({ format: v as C.Format })} label="Formato" /></div>
    </div>
    <div class="sem-rodape"><Botao v="pri" grande cheio disabled={gravando} onClick={() => gerar(limpo())}>Gerar este dia</Botao></div>
    {d.source === "voce" && <Botao v="texto" cheio style="margin-top:8px" disabled={gravando} onClick={() => gerar({})}>Voltar ao automático</Botao>}
    {gravando && <Salvando />}</>;
}

// ---------- mover / trocar (rádios com divisória e um .pri) ----------
/** Dias abertos para onde este dia pode ir (treino: qualquer outro dia aberto; dia livre: só os que têm treino). */
export function destinosDe(d: Dia): Dia[] {
  const treino = d.kind !== "folga";
  return (getSemana()?.days ?? []).filter((x) => x.date !== d.date && aberto(x) && (treino || x.kind !== "folga"));
}
export function abrirMover(d: Dia, de?: Element) { openSheet(() => <Mover date={d.date} />, undefined, { de }); }
function Mover({ date }: { date: string }) {
  const { gravando, salvar } = useGravarNaFolha();
  const [id, setId] = useState<string | null>(null);
  const s = getSemana(), d = diaDe(date);
  if (!s || !d) return null;
  const treino = d.kind !== "folga";
  const destinos = destinosDe(d);
  const itens: Opcao[] = destinos.map((x) => ({ id: x.date, titulo: diaCurto(x.date), sub: x.kind === "folga" ? "Livre" : x.plan?.name ?? "Treino" }));
  const alvo = destinos.find((x) => x.date === (id ?? destinos[0]?.date));
  const livre = alvo?.kind === "folga";
  const ir = () => {
    if (!alvo) return;
    const body = treino && livre ? { action: "mover", to: alvo.date } : { action: "trocar", to: alvo.date };
    void salvar(() => acaoDia(date, body, treino && livre ? `Movido para ${diaCurto(alvo.date)}` : `Trocado com ${diaCurto(alvo.date)}`));
  };
  return <><SheetHead kicker={diaCurto(date)} title={treino ? `Mover ${d.plan?.name ?? "o treino"}` : "Trazer um treino"} />
    <p class="small sub sem-folha-texto">{treino ? "Leve este treino para um dia livre ou troque com outro dia de treino." : "Escolha o treino que vem para este dia. Os dois dias trocam de lugar."}</p>
    {itens.length ? <>
      <Opcoes nome={`mover-${date}`} legenda="Para qual dia" itens={itens} valor={alvo?.date ?? null} onPick={setId} travado={gravando} />
      <div class="sem-rodape"><Botao v="pri" grande cheio carregando={gravando} onClick={ir}>{treino && livre ? "Mover para este dia" : "Trocar com este dia"}</Botao></div></>
      : <Dica estado="info">Nenhum outro dia aberto nesta semana.</Dica>}</>;
}

// ---------- "Trocar dia" (o cartão da Semana): o que fazer com o treino de hoje ou do próximo dia aberto ----------
export function abrirTrocarDia(de?: Element) { openSheet(() => <TrocarDia />, undefined, { de }); }
const minusculo = (date: string) => diaCurto(date).toLowerCase();
function TrocarDia() {
  const { gravando, salvar } = useGravarNaFolha();
  const [id, setId] = useState<string | null>(null);
  const s = getSemana();
  if (!s) return null;
  const abertos = s.days.filter(aberto), hojeDia = s.days.find((x) => x.date === today);
  const d = abertos.find((x) => x.date === today) ?? abertos.find((x) => x.kind !== "folga") ?? abertos[0];
  if (!d) return <><SheetHead kicker="Semana" title="Trocar dia" /><Dica estado="info">Não há dia aberto para trocar nesta semana.</Dica></>;
  const treino = d.kind !== "folga", extra = d.date === today, outros = destinosDe(d).length > 0;
  // o título diz sobre qual dia a troca age; se hoje já foi concluído, a troca vai para o dia futuro e isso aparece escrito
  const titulo = `${treino ? "Trocar o treino de" : "Trocar o dia de"} ${extra ? "hoje" : minusculo(d.date)}`;
  const acoes: (Opcao & { vai?: () => void; grava?: () => Promise<boolean>; aviso?: string })[] = treino ? [
    ...(outros ? [{ id: "mover", titulo: "Mover para outro dia", sub: "Para um dia livre ou trocando com outro treino", vai: () => abrirMover(d) }] : []),
    { id: "geracao", titulo: "Trocar a geração do treino", sub: "Divisão, foco, duração, academia e formato", vai: () => abrirTrocar(d) },
    ...(d.status === "hoje" ? [{ id: "empurrar", titulo: "Empurrar os treinos um dia", sub: "Hoje vira folga e cada treino anda um dia", vai: () => abrirEmpurrar() }] : []),
    { id: "folga", titulo: "Folga neste dia", sub: "O treino sai e a semana se reorganiza", aviso: "O treino deste dia será retirado.",
      grava: () => acaoDia(d.date, { action: "folga" }, "Folga marcada · semana reorganizada") },
  ] : [
    { id: "planejar", titulo: extra ? "Treinar hoje (extra)" : "Planejar treino neste dia", sub: "Monta um treino com o que falta na semana",
      grava: () => acaoDia(d.date, { action: extra ? "extra" : "treino" }, extra ? "Treino extra montado" : "Treino planejado") },
    ...(outros ? [{ id: "trazer", titulo: "Trazer um treino para cá", sub: "Troca com um dia de treino que ainda não passou", vai: () => abrirMover(d) }] : []),
  ];
  const atual = acoes.find((x) => x.id === (id ?? acoes[0].id)) ?? acoes[0];
  const ir = () => { const g = atual.grava; if (g) void salvar(g); else atual.vai?.(); };
  const concluido = !extra && !!hojeDia && ["feito", "extra"].includes(hojeDia.status);
  return <><SheetHead kicker="Semana" title={titulo} />
    <p class="small sub sem-folha-texto">{concluido ? "O treino de hoje já foi feito, então a troca vale para " + minusculo(d.date) + ". " : ""}{treino ? `${diaCurto(d.date)} · ${d.plan?.name ?? "Treino"}. O resto da semana se ajusta.` : `${diaCurto(d.date)} está livre. O resto da semana se ajusta.`}</p>
    <Opcoes nome="trocar-dia" legenda="O que fazer com este dia" itens={acoes} valor={atual.id} onPick={setId} travado={gravando} />
    {atual.aviso && <Dica estado="atencao" role="status">{atual.aviso}</Dica>}
    <div class="sem-rodape">{atual.id === "folga"
      ? <Botao v="perigo" grande cheio carregando={gravando} onClick={ir}>Confirmar folga</Botao>
      : <Botao v="pri" grande cheio carregando={gravando} onClick={ir}>Confirmar troca</Botao>}</div></>;
}

export function abrirFalta(d: Dia, de?: Element, aviso = false) {
  openSheet(() => <Falta d={d} aviso={aviso} />, undefined, { de });
}
function Falta({ d, aviso }: { d: Dia; aviso: boolean }) {
  const { gravando, salvar } = useGravarNaFolha();
  const corrigir = podeDesmarcar(d);
  return <><SheetHead kicker={diaCurto(d.date)} title={corrigir ? "Corrigir presença" : "Treinou neste dia?"} />
    <p class="small sub sem-folha-texto">A resposta reorganiza os próximos treinos.</p>
    <div class="sem-opcoes">
      {!corrigir && <Botao v="pri" grande cheio disabled={gravando} onClick={() => void salvar(() => marcar(d, true))}>Treinei</Botao>}
      {(corrigir || aviso || podeNaoTreinei(d)) && <Botao cheio disabled={gravando} onClick={() => void salvar(() => corrigir ? desmarcar(d) : marcar(d, false))}>{corrigir ? "Mudar para não treinei" : "Não treinei"}</Botao>}
      {aviso && <Botao cheio disabled={gravando} onClick={() => void salvar(() => acaoDia(d.date, { action: "falta", resposta: "folga" }, "Folga registrada"))}>Folga planejada</Botao>}
      {gravando && <Salvando />}
    </div></>;
}

// ---------- regenerar com diff ----------
const reg: { reset: boolean; diff: C.DayDiff[] | null; carregando: boolean } = { reset: false, diff: null, carregando: false };
let pedidoReg = 0;
async function prever() {
  const pedido = ++pedidoReg;
  reg.carregando = true; reg.diff = null; commit();
  const diff = await previaRegenerar(reg.reset);
  if (pedido !== pedidoReg) return;
  reg.diff = diff; reg.carregando = false; commit();
}
export function abrirRegenerar(de?: Element) { reg.reset = false; reg.diff = null; openSheet(() => <Regenerar />, undefined, { de }); void prever(); }
function Regenerar() {
  const { gravando, salvar } = useGravarNaFolha();
  return <><SheetHead kicker="Regenerar a semana" title="O que muda" />
    <p class="small sub" style="margin:6px 0 12px">Monta de novo os dias que ainda não passaram com o perfil, as dores e o volume de agora. Substitui os treinos desses dias, inclusive os da IA.</p>
    <fieldset class="sem-fieldset" disabled={gravando}><legend class="f">Trocas</legend>
      <Seg cls="sem-seg" opts={[[false, "Manter minhas trocas"], [true, "Descartar minhas trocas"]]} value={reg.reset} onPick={(v) => { reg.reset = v; void prever(); }} label="Trocas" />
    </fieldset>
    <div class="sem-diff" aria-live="polite">{reg.carregando ? <Esqueleto linhas={2} />
      : !reg.diff ? <Estado tipo="erro" titulo="Não deu para calcular as mudanças" acao={{ label: "Tentar de novo", onClick: prever }} />
      : !reg.diff.length ? <Estado tipo="vazio" titulo="A semana já está atualizada" />
      : reg.diff.map((x) => <div key={x.date} class="sem-diff-dia"><p class="small"><b>{diaCurto(x.date)}</b> · <span class="sub">{x.before}</span> → <b>{x.after}</b></p>
        {x.lines.length > 0 && <ul>{x.lines.map((l, i) => <li key={i} class={l.startsWith("+") ? "mais" : l.startsWith("−") ? "menos" : ""}>{l}</li>)}</ul>}</div>)}</div>
    <div class="sem-rodape">
      <Botao style="flex:1" onClick={closeSheet}>Cancelar</Botao>
      {!!reg.diff?.length && <Botao v="pri" grande disabled={gravando} onClick={() => salvar(() => regenerar(reg.reset))}>Aplicar</Botao>}</div>
    {gravando && <Salvando />}</>;
}

// ---------- #113 empurrar treino (prévia → confirmar) ----------
const emp: { previa: Empurrao | null; carregando: boolean } = { previa: null, carregando: false };
let pedidoEmp = 0;
function preverEmpurrao() {
  const pedido = ++pedidoEmp;
  emp.previa = null; emp.carregando = true; commit();
  void previaEmpurrar().then((p) => { if (pedido === pedidoEmp) { emp.previa = p; emp.carregando = false; commit(); } });
}
export function abrirEmpurrar(de?: Element) {
  preverEmpurrao();
  openSheet(() => <Empurrar />, undefined, { de });
}
function Empurrar() {
  const { gravando, salvar } = useGravarNaFolha();
  const p = emp.previa;
  return <><SheetHead kicker="Hoje não dá" title="Empurrar treinos" />
    <p class="small sub" style="margin:6px 0 12px">Hoje vira folga e cada treino anda um dia. Treino feito não se move; o que passar do domingo volta para o orçamento da semana.</p>
    <div class="sem-diff" aria-live="polite">{emp.carregando ? <Esqueleto linhas={2} />
      : !p ? <Estado tipo="erro" titulo="Não deu para calcular as mudanças" acao={{ label: "Tentar de novo", onClick: preverEmpurrao }} />
      : !p.moves.length ? <Estado tipo="vazio" titulo="Nenhum treino pode ser empurrado" />
      : p.moves.map((m) => <div key={m.de} class="sem-diff-dia"><p class="small"><b>{m.nome}</b></p>
        <p class="small sub">{diaCurto(m.de)} → {m.para ? <b>{diaCurto(m.para)}</b> : "sai da semana · volta para o orçamento"}</p></div>)}</div>
    <div class="sem-rodape">
      <Botao style="flex:1" onClick={closeSheet}>Cancelar</Botao>
      {!!p?.moves.length && <Botao v="pri" grande disabled={gravando} onClick={() => salvar(empurrar)}>Empurrar</Botao>}</div>
    {gravando && <Salvando />}</>;
}
