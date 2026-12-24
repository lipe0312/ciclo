// "Gerar outro treino" (#44): folha com até 4 perguntas de toque, todas opcionais. O core refaz o dia pelo orçamento da
// semana (2× por músculo, sem compensar dobrado). #121 Substitui o treino do dia: o anterior não fica como alternativa.
// #430 Abre do ⋯ da lista do dia (e do dia na Semana). #606 Ao gerar, a folha dá lugar ao modal "Gerando seu treino" (o mesmo de "Gerar treino",
// ./gerando.tsx): as 6 etapas fixas do core, sem achado (este pedido não devolve `etapas`); fechar o modal não cancela.
import { C, S, commit, seguirTreinoDoDiaNaSessao, today } from "../../lib/store/index.ts";
import { gymById, mName } from "../../lib/store/regras.ts";
import { SheetHead, openSheet } from "../../lib/folha/index.tsx";
import { Icon, Seg, Chip, toast } from "../../lib/ui/index.tsx";
import { diaDe, gerarOutroTreino, getSemana, garantirSemana } from "../semana/estado.ts";
import { diaCurto } from "../semana/folhas.tsx";
import "../semana/semana.css";
import "./gerar.css";
import { Botao } from "../../lib/ui/botao.tsx";

interface Rasc { date: string; livres: string[]; estilo: "livre" | "maquina" | null; leve: boolean; adiantar: C.MuscleId | null }
let rasc: Rasc | null = null;

/** Aparelhos que o dia pode usar: os da academia do dia que algum exercício dos grupos do treino precisa. */
export function aparelhosDoDia(groups: C.Group[], equipment: string[]): C.Equipment[] {
  const usa = new Set(C.EXERCISES.filter((e) => groups.includes(C.MUSCLES[e.m].group) && !e.planOff).flatMap((e) => e.eq));
  return C.EQUIPMENT.filter((q) => equipment.includes(q.id) && usa.has(q.id));
}

export function abrirGerarOutro(date: string = today, de?: Element | null) {
  const d = diaDe(date);
  if (!d) { void garantirSemana().then(() => abrirGerarOutro(date, de)); return toast("Carregando a semana…"); }
  const gym = gymById(d.gymId)?.equipment ?? [];
  const todos = aparelhosDoDia(d.plan?.groups ?? ["sup", "inf"], gym).map((q) => q.id);
  const o = d.opts;
  rasc = { date, livres: todos.filter((q) => !o.ocupados?.includes(q)), estilo: o.estilo ?? null, leve: !!o.leve, adiantar: o.adiantar ?? null };
  const meu = rasc;
  openSheet(() => <Gerar />, () => { if (rasc === meu) rasc = null; }, de ? { de } : {});
}

function opcoesDe(r: Rasc, todos: string[]): C.DayOpts {
  const opts: C.DayOpts = {};
  const ocupados = todos.filter((q) => !r.livres.includes(q));
  if (ocupados.length) opts.ocupados = ocupados;
  if (r.estilo) opts.estilo = r.estilo;
  if (r.leve) opts.leve = true;
  if (r.adiantar) opts.adiantar = r.adiantar;
  return opts;
}

function gerar(todos: string[]) {
  const r = rasc; if (!r || !getSemana()) return;
  rasc = null; // o modal assume a folha; fechá-lo não cancela o pedido
  void gerarOutroTreino(r.date, opcoesDe(r, todos), () => { if (r.date === today) aplicarHoje(); });
}

/** O treino de hoje passa a ser o da semana nova (antes de começar) ou troca só o que ainda não foi feito (durante). */
export function aplicarHoje() {
  const d = diaDe(today), plan = d?.plan; if (!plan?.items.length) return;
  const ses = S.session;
  // #122 durante o treino: a mesma regra da mudança pela IA (na mesma sessão, sem perder séries, com aviso)
  if (ses && !ses.finishedAt) void seguirTreinoDoDiaNaSessao(plan).then((m) => { if (m) commit(); });
  else { S.plan = plan; S.ui.locked = true; S.ui.planSource = "semana"; }
  S.ui.swapsToday = {};
}

function Gerar() {
  const r = rasc, d = r && diaDe(r.date), s = getSemana();
  if (!r || !d || !s) return null;
  const plan = d.plan;
  const gym = gymById(d.gymId);
  const todos = aparelhosDoDia(plan?.groups ?? ["sup", "inf"], gym?.equipment ?? []);
  const ids = todos.map((q) => q.id);
  const kicker = `Gerar outro treino · ${r.date === today ? "hoje" : diaCurto(r.date)}`;
  const sugerido = plan ? C.sugerirAdiantar(s, plan, S.profile.priorities) : null;
  const doDia = plan ? C.MUSCULOS_DO_PLANO.filter((m) => (plan.perMuscle[m] ?? 0) > 0 || m === sugerido) : [];
  const up = (p: Partial<Rasc>) => { Object.assign(r, p); commit(); };
  const toggle = (id: string) => up({ livres: r.livres.includes(id) ? r.livres.filter((x) => x !== id) : [...r.livres, id] });
  const ocup = ids.length - ids.filter((q) => r.livres.includes(q)).length;
  return <div class="ger-folha ger-altura"><SheetHead kicker={kicker} title={plan?.name ?? "Treino"} />
    <p class="ger-intro tiny sub">Tudo opcional · respeita o volume da semana (2× por músculo, sem dobrar).</p>
    <div class="stack ger">
      {ids.length > 0 && <div><span class="f" id="gLivres">Quais aparelhos estão livres? <span class="sub tiny">desmarque os ocupados{ocup ? ` (${ocup})` : ""}</span></span>
        <div class="chips ger-eq" role="group" aria-labelledby="gLivres">{todos.map((q) => <Chip key={q.id} on={r.livres.includes(q.id)} onClick={() => toggle(q.id)}>{q.nm}</Chip>)}</div></div>}
      <div><span class="f">Estilo</span><Seg opts={[[null, "Tanto faz"], ["livre", "Mais peso livre"], ["maquina", "Mais máquina"]] as [Rasc["estilo"], string][]} value={r.estilo} onPick={(v) => up({ estilo: v })} label="Estilo" /></div>
      <div><span class="f">Intensidade</span><Seg opts={[[false, "Normal"], [true, "Mais leve hoje"]]} value={r.leve} onPick={(v) => up({ leve: v })} label="Intensidade" /></div>
      <div><label class="f" for="gAdi">Aproveitar para adiantar</label>
        <select class="input" id="gAdi" value={r.adiantar ?? ""} onChange={(e) => up({ adiantar: (e.currentTarget.value || null) as C.MuscleId | null })}>
          <option value="">Nenhum</option>{doDia.map((m) => <option key={m} value={m}>{mName(m)}{m === sugerido ? " · atrás na semana (sugerido)" : ""}</option>)}</select></div>
    </div>
    <Botao v="pri" cheio cls="ger-go" onClick={() => gerar(ids)}><Icon id="cycle" />Gerar outro treino</Botao></div>;
}
