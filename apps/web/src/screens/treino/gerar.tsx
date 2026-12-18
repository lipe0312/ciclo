// "Gerar outro treino" (#44): folha com até 4 perguntas de toque, todas opcionais. O core refaz o dia pelo orçamento da
// semana (2× por músculo, sem compensar dobrado). #121 Substitui o treino do dia: o anterior não fica como alternativa.
// #430 Abre do ⋯ da lista do dia (e do dia na Semana). Ao gerar, a mesma folha vira "Gerando seu treino" com as etapas reais do
// pedido (core `etapasGeracao`), sem barra de progresso falsa: primeiro relê a semana (Cancelar ainda não gravou nada e volta às
// perguntas); depois o pedido sai e o servidor faz tudo numa vez só (aí não dá mais para cancelar, e a folha diz isso).
import { C, S, commit, seguirTreinoDoDiaNaSessao, today } from "../../lib/store/index.ts";
import { gymById, mName } from "../../lib/store/regras.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Icon, Seg, Chip, toast } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { acaoDia, adotarSemana, diaDe, getSemana, garantirSemana, lerSemana } from "../semana/estado.ts";
import { diaCurto } from "../semana/folhas.tsx";
import { estadoEtapas, etapasGeracao } from "@ciclo/core/treino-abas";
import type { FaseGeracao } from "@ciclo/core/treino-abas";
import "../semana/semana.css";
import "./gerar.css";
import { Botao } from "../../lib/ui/botao.tsx";

type Fase = "perguntas" | Exclude<FaseGeracao, "pronto">;
interface Rasc { date: string; livres: string[]; estilo: "livre" | "maquina" | null; leve: boolean; adiantar: C.MuscleId | null; fase: Fase; erro: string | null; /** altura da folha nas perguntas: o "Gerando" guarda a mesma (sem salto) */ altura: number | null }
let rasc: Rasc | null = null;
/** Cada "Gerar" ganha um número; Cancelar (ou fechar a folha) antes de o pedido sair troca o número e a leitura em curso é ignorada. */
let pedido = 0;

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
  rasc = { date, livres: todos.filter((q) => !o.ocupados?.includes(q)), estilo: o.estilo ?? null, leve: !!o.leve, adiantar: o.adiantar ?? null, fase: "perguntas", erro: null, altura: null };
  const meu = rasc;
  // fechar a folha enquanto relê a semana = cancelar; com o pedido já no servidor, ele termina e o dia muda do mesmo jeito
  openSheet(() => <Gerar />, () => { if (rasc === meu) { if (meu.fase === "ler") pedido++; rasc = null; } }, de ? { de } : {});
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

async function gerar(todos: string[]) {
  const r = rasc; if (!r || !getSemana()) return;
  const meu = ++pedido;
  r.altura = document.querySelector(".sheet .ger-folha")?.getBoundingClientRect().height ?? null;
  r.fase = "ler"; r.erro = null; commit();
  // etapa "lendo sua semana": lê sem gravar; cancelou no meio = a resposta é jogada fora (nem estado, nem cache, nem versão)
  const lida = await lerSemana();
  if (meu !== pedido || rasc !== r) return;
  if ("falha" in lida) { r.fase = "perguntas"; r.erro = lida.falha === "offline" ? "Sem conexão: nada mudou. Tente de novo quando o sinal voltar." : "Não deu para ler a semana: nada mudou. Tente de novo."; commit(); return; }
  adotarSemana(lida.week);
  r.fase = "escolher"; commit();
  const ok = await acaoDia(r.date, { action: "outro", opts: opcoesDe(r, todos) }, "Treino gerado de novo");
  if (!ok) { if (rasc === r) { r.fase = "perguntas"; r.erro = "O treino não mudou. Confira a conexão e toque em Gerar de novo."; commit(); } return; }
  if (r.date === today) aplicarHoje();
  if (rasc === r) closeSheet();
  commit();
}

function cancelar() {
  const r = rasc; if (!r || r.fase !== "ler") return;
  pedido++; r.fase = "perguntas"; commit();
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

const PALAVRA = { feito: "feito", agora: "agora", espera: "a seguir" } as const;

function Gerando({ r, todos }: { r: Rasc; todos: C.Equipment[] }) {
  const ocupados = todos.filter((q) => !r.livres.includes(q.id)).map((q) => q.nm);
  const etapas = estadoEtapas(etapasGeracao({ ocupados, estilo: r.estilo, leve: r.leve, adiantar: r.adiantar ? mName(r.adiantar) : null }), r.fase === "ler" ? "ler" : "escolher");
  return <>
    <ol class="ger-etapas" aria-label="Etapas">{etapas.map((e) =>
      <li key={e.id} class={`ger-et ${e.estado}`}><Dica estado={e.estado === "feito" ? "feito" : "falta"}>{e.texto} <span class="sub">· {PALAVRA[e.estado]}</span></Dica></li>)}</ol>
    <p class="sr" role="status">{r.fase === "ler" ? "Lendo sua semana" : "Escolhendo os exercícios"}</p>
    {/* o Cancelar fica no mesmo lugar nas duas fases (P1); com o pedido no servidor ele desabilita e diz por quê (P9) */}
    <div class="ger-pe">
      {r.fase !== "ler" && <Dica estado="info" texto cls="ger-nota" id="gNota">O pedido já está no servidor: não dá mais para cancelar. Leva só alguns segundos.</Dica>}
      <Botao cheio cls="ger-go" onClick={cancelar} motivo={r.fase !== "ler" && "O pedido já está no servidor: não dá mais para cancelar."} aria-describedby={r.fase !== "ler" ? "gNota" : undefined}><Icon id="x" />Cancelar</Botao></div>
  </>;
}

function Gerar() {
  const r = rasc, d = r && diaDe(r.date), s = getSemana();
  if (!r || !d || !s) return null;
  const plan = d.plan;
  const gym = gymById(d.gymId);
  const todos = aparelhosDoDia(plan?.groups ?? ["sup", "inf"], gym?.equipment ?? []);
  const ids = todos.map((q) => q.id);
  const kicker = `Gerar outro treino · ${r.date === today ? "hoje" : diaCurto(r.date)}`;
  // a folha guarda a altura entre perguntas e "Gerando" (sem salto, CLS): .ger-folha tem altura mínima fixa
  if (r.fase !== "perguntas") return <div class="ger-folha ger-gerando ger-altura" style={r.altura ? `min-height:${Math.round(r.altura)}px` : undefined}><SheetHead kicker={kicker} title="Gerando seu treino" /><Gerando r={r} todos={todos} /></div>;
  const sugerido = plan ? C.sugerirAdiantar(s, plan, S.profile.priorities) : null;
  const doDia = plan ? C.MUSCLE_IDS.filter((m) => (plan.perMuscle[m] ?? 0) > 0 || m === sugerido) : [];
  const up = (p: Partial<Rasc>) => { Object.assign(r, p, { erro: null }); commit(); };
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
    {r.erro && <Dica estado="atencao" role="alert" cls="ger-nota">{r.erro}</Dica>}
    <Botao v="pri" cheio cls="ger-go" onClick={() => gerar(ids)}><Icon id="cycle" />Gerar outro treino</Botao></div>;
}
