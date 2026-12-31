// #765 Acrescentar um exercício e mudar a ordem do treino do dia (com ou sem o treino rodando). Regra no core (sessao-dia).
// Baixa só quando abre.
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { acrescentarItem, acrescentarNaSessao, moverItem, moverNaSessao } from "@ciclo/core/sessao-dia";
import { resultadosBusca } from "@ciclo/core/treino-abas";
import { C, S, commit, today } from "../../lib/store/index.ts";
import { activePlan, dayInput, mName } from "../../lib/store/regras.ts";
import { SERVER, send } from "../../lib/api/index.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { toast } from "../../lib/ui/index.tsx";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { MiniClipe } from "../../lib/clipe/index.tsx";
import { loadRefs, running } from "./sessao.ts";
import { guardarPlanoEditado } from "./plano-servidor.ts";
import "./folhas.css";

/** O servidor aceita até 20 exercícios no treino do dia. */
const MAXIMO = 20;

export const openAcrescentar = () => openSheet(() => <Acrescentar />, undefined, { grande: true });
export const openOrdem = () => openSheet(() => <Ordem />);

/** Grava a lista nova: na sessão aberta (versão nova no servidor) ou no treino do dia, marcado como mexido à mão. */
function noTreinoDoDia(items: C.PlanItem[]) {
  const plan = C.resumirDia({ ...activePlan(), items });
  const antes = S.ui.treinoVisto, ass = C.assinaturaTreino(plan);
  // visto na hora (sem rede o envio fica na fila): é o que o Começar leva na sessão, senão a volta da rede a desfaria
  S.plan = plan; S.ui.locked = true; S.ui.planSource = "manual"; S.ui.treinoVisto = ass; commit();
  if (!SERVER) return;
  void send("PUT", `/api/day-plan/${today}`, { plan, gymId: S.ui.gymId, source: "manual" }).catch(() => {
    if (S.ui.treinoVisto === ass) { S.ui.treinoVisto = antes; commit(); } // recusado: o servidor segue com o de antes
    toast("Não salvou no servidor: a mudança vale neste aparelho; tente de novo com internet", "erro");
  });
}
type Sessao = Parameters<typeof guardarPlanoEditado>[0];
function naSessao(f: (s: Sessao) => { sessao: Sessao } | null): boolean {
  const s = S.session;
  s.plan.doDia ??= S.ui.treinoVisto ?? C.assinaturaTreino(s.plan); // sem isto o treino do dia desfaria a mudança
  const r = f(s);
  if (!r) return false;
  r.sessao.plan = C.resumirDia(r.sessao.plan);
  guardarPlanoEditado(r.sessao); commit();
  return true;
}

function acrescentar(novo: C.PlanItem) {
  if (activePlan().items.length >= MAXIMO) return toast(`Até ${MAXIMO} exercícios no treino`, "erro");
  if (running()) {
    if (!naSessao((s) => acrescentarNaSessao(s, novo))) return toast("Esse exercício já está no treino");
    void loadRefs();
  } else {
    const items = acrescentarItem(activePlan().items, novo);
    if (!items) return toast("Esse exercício já está no treino");
    noTreinoDoDia(items);
  }
  closeSheet(); toast(`${novo.nm} entrou no fim do treino`);
}

interface Opcao { id: string; nm: string; muscle: C.MuscleId; item: () => C.PlanItem }
/** Catálogo que a academia do dia permite (a busca da biblioteca) mais os exercícios da própria pessoa. */
function opcoes(q: string, muscle: C.MuscleId | null): Opcao[] {
  const tem = new Set(dayInput().equipment), ja = new Set(activePlan().items.map((i) => i.exerciseId));
  const meus: Opcao[] = Object.values(S.personalizados as Record<string, C.ExercicioPersonalizado>)
    .filter((p) => (!muscle || p.musculo === muscle) && C.norm(p.nome).includes(C.norm(q)))
    .map((p) => ({ id: p.id, nm: p.nome, muscle: p.musculo, item: () => ({ exerciseId: p.id, nm: p.nome, muscle: p.musculo, kind: C.tipoPersonalizado(p.aparelho), sets: 3, reps: [8, 12], rest: 90, alts: [], personalizado: true, manual: true }) }));
  const catalogo: Opcao[] = C.searchCatalog({ q, muscle }).flatMap((x) => {
    const e = C.EXERCISE_BY_ID[x.id];
    return e && e.eq.every((a) => tem.has(a)) ? [{ id: e.id, nm: e.nm, muscle: e.m, item: () => C.item(e, 3, [], { manual: true }) }] : [];
  });
  return [...meus, ...catalogo].filter((o) => !ja.has(o.id));
}
function Acrescentar() {
  const [q, setQ] = useState(""), [muscle, setMuscle] = useState<C.MuscleId | null>(null), [todos, setTodos] = useState(false);
  const procura = !!q.trim() || !!muscle, lista = procura ? opcoes(q, muscle) : [], { itens, escondidos } = resultadosBusca(lista, q, todos);
  return <><SheetHead kicker="Treino de hoje" title="Acrescentar exercício" />
    <input class="input" style="margin-top:8px" type="search" aria-label="Buscar exercício" placeholder="Buscar (rosca, supino…)" maxLength={60} value={q} onInput={(e) => { setQ(e.currentTarget.value); setTodos(false); }} />
    <select class="input" style="margin-top:8px" aria-label="Músculo" value={muscle ?? ""} onChange={(e) => setMuscle((e.currentTarget.value || null) as C.MuscleId | null)}>
      <option value="">Todos os músculos</option>{C.MUSCLE_IDS.map((m) => <option key={m} value={m}>{C.MUSCLES[m].nm}</option>)}</select>
    <p class="tiny sub" role="status" style="margin-top:8px">{!procura ? "Digite o nome ou escolha o músculo. Entram 3 séries; dá para editar depois."
      : lista.length ? `${lista.length} ${lista.length === 1 ? "exercício" : "exercícios"} com os aparelhos daqui` : "Nenhum com esse nome e os aparelhos daqui."}</p>
    {itens.length > 0 && <Cartao tag="nav" cls="linhas" aria-label="Exercícios encontrados">{itens.map((o) =>
      <Linha key={o.id} icone={<MiniClipe id={o.id} size={40} />} titulo={o.nm} sub={mName(o.muscle)} onClick={() => acrescentar(o.item())} />)}</Cartao>}
    {escondidos > 0 && <Botao v="texto" cheio onClick={() => setTodos(true)}>Ver todos os {lista.length}</Botao>}</>;
}

function mover(idx: number, dir: 1 | -1) {
  if (running()) { naSessao((s) => moverNaSessao(s, idx, dir)); return; }
  const items = moverItem(activePlan().items, idx, dir);
  if (items) noTreinoDoDia(items);
}
function Ordem() {
  const items = activePlan().items;
  // o item movido sai do lugar no DOM e o foco cairia no "Fechar": volta ao botão do mesmo exercício (na ponta, ao oposto)
  const botoes = useRef<Record<string, HTMLElement | null>>({}), pedido = useRef<{ id: string; dir: 1 | -1 } | null>(null);
  useLayoutEffect(() => {
    const p = pedido.current; if (!p) return;
    pedido.current = null;
    const i = items.findIndex((x) => x.exerciseId === p.id), dir = i === 0 ? 1 : i === items.length - 1 ? -1 : p.dir;
    botoes.current[`${p.id}:${dir}`]?.focus();
  });
  const seta = (id: string, i: number, dir: 1 | -1) => <BotaoIcone rotulo={`${dir < 0 ? "Subir" : "Descer"} ${items[i].nm}`} disabled={dir < 0 ? i === 0 : i === items.length - 1}
    refEl={(el: HTMLElement | null) => { botoes.current[`${id}:${dir}`] = el; }} onClick={() => { pedido.current = { id, dir }; mover(i, dir); }}><Lucide nome={dir < 0 ? "chevron-up" : "chevron-down"} /></BotaoIcone>;
  return <><SheetHead kicker="Treino de hoje" title="Mudar a ordem" />
    <ol class="ordem">{items.map((it, i) => <li key={it.exerciseId}><span class="ordem-nm"><b class="num">{i + 1}</b> {it.nm}</span>
      {seta(it.exerciseId, i, -1)}{seta(it.exerciseId, i, 1)}</li>)}</ol>
    <Botao v="pri" cheio onClick={closeSheet}>Pronto</Botao></>;
}
