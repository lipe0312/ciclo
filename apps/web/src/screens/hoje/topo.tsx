// #431 Primeira dobra da Hoje, igual ao preview d01: cartão de destaque (vidro) com o anel "% do dia", o treino de hoje e o botão grande;
// "Séries da semana N/M" com barra e dica; e o cartão Semana com a faixa de anéis. As contas são do core (progressoDoDia, seriesDaSemana,
// proximoTreino); aqui só desenha. Um só .pri na tela (o do treino de hoje), 56 px no terço de baixo do cartão.
import * as C from "@ciclo/core";
import { S, today } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Barra } from "../../lib/ui/barra.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { AnelMedidor, FaixaAneis } from "../../lib/aneis/index.tsx";
import { openSheet } from "../../lib/folha/index.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { DOW_NM, dowIdx } from "../../lib/util.ts";
import { gerarTreino, getSemana, planoDoDia } from "../semana/estado.ts";

const diaCurto = (iso: string) => `${DOW_NM[dowIdx(iso)]} ${Number(iso.slice(8, 10))}`;

/** Andamento do treino de hoje (0 a 100): séries feitas ÷ séries da sessão em andamento (a conta do modo treino). */
function andamento(): number {
  const s = S.session;
  if (!s || s.date !== today || s.finishedAt) return 0;
  const lg = (s.logs ?? {}) as Record<string, unknown[] | undefined>;
  const p = C.sessionProgress(s.plan.items.map((it: C.PlanItem) => ({ exerciseId: it.exerciseId, sets: lg[it.exerciseId]?.length ?? it.sets })), s.logs, s.skipped ?? {});
  return p.setsTotal ? Math.min(100, (p.setsDone / p.setsTotal) * 100) : 0;
}

export function Hero({ view }: { view: C.HomeView }) {
  const sem = getSemana(), d = sem?.days.find((x) => x.date === today) ?? null, p = d ? planoDoDia(d) : null;
  const feito = d?.status === "feito", rodando = !!S.session && !S.session.finishedAt && S.session.date === today;
  const c = view.comida, h = c.hoje.logged ? c.hoje : null;
  const pct = C.progressoDoDia({ treino: feito ? 100 : p ? andamento() : null, partes: [{ hoje: h?.prot ?? null, meta: c.metaProt }, { hoje: h?.kcal ?? null, meta: c.metaKcal }] });
  const prox = sem ? C.proximoTreino(sem.days.map((x) => ({ date: x.date, kind: x.kind, status: x.status, temPlano: !!x.plan })), today).proximo : null;
  const [kicker, titulo, sub] = !sem ? ["Treino de hoje", "Carregando a semana", "Um instante."]
    : p && !feito ? ["Treino de hoje", p.name, `${C.exerciciosDoDia(p).length} exercícios · ~${p.estMinutes} min`]
    : feito ? ["Treino de hoje", p?.name ?? "Treino feito", "Feito. Bom descanso."]
    : d?.status === "livre" ? ["Hoje", "Dia livre", "Se for treinar, gere um treino só com o que falta na semana."]
    : ["Hoje", "Dia de descanso", prox ? `Próximo treino: ${diaCurto(prox)}` : "Sem mais treinos nesta semana."];
  const acao = p && !feito ? <Botao v="pri" grande cheio href="#treino">{rodando ? "Continuar treino" : "Começar treino"}</Botao>
    : d?.status === "livre" ? <Botao v="pri" grande cheio onClick={() => void gerarTreino(today)}><Icon id="bolt" />Gerar treino</Botao>
    : <Botao grande cheio href="#treino/resumo">Ver o resumo do treino</Botao>;
  return <Cartao vidro tag="section" cls="hm-hero" data-destaque aria-label="Treino de hoje">
    <div class="hm-hero-anel">
      <AnelMedidor pct={pct ?? 0} rotulo={pct == null ? "Dia sem meta para medir" : `Dia ${pct}% feito`} cls="hm-anel" />
      <span class="hm-anel-n" aria-hidden="true"><b class="num">{pct == null ? "—" : `${pct}%`}</b><span>do dia</span></span>
    </div>
    <div class="hm-hero-t"><p class="kicker">{kicker}</p><h2>{titulo}</h2><p class="sub num">{sub}</p></div>
    {acao}
  </Cartao>;
}

/** "Séries da semana N/M": cada músculo conta até a meta dele; a dica diz o que falta. Sem meta (sem semana): não aparece. */
export function SeriesSemana() {
  const s = C.seriesDaSemana(S.week.done, getSemana()?.targets);
  if (!s) return null;
  return <Cartao cls="hm-series"><div class="row between"><h3>Séries da semana</h3><b class="num">{s.feitas}/{s.meta}</b></div>
    <Barra pct={s.pct} rotulo={`Séries da semana: ${s.feitas} de ${s.meta}`} />
    <Dica estado={s.dica.estado}>{s.dica.texto}</Dica></Cartao>;
}

/** #525 "Trocar dia": a folha (./troca-dia.tsx) baixa no toque, fora do JS inicial, e nasce do botão. */
export function abrirTrocaDia(de: Element | null) {
  import("./troca-dia.tsx").then((m) => openSheet(() => <m.TrocaDia />, undefined, { de }),
    () => toast("Não deu para abrir agora. Confira a conexão e toque de novo.", "erro"));
}

/** Cartão Semana (preview d01): "Trocar dia" no cabeçalho (só quando hoje tem treino a trocar), a faixa de anéis (cada dia abre o seu detalhe) e o caminho para a semana inteira. */
export function SemanaCartao() {
  const s = getSemana();
  if (!s) return null;
  // o servidor recusa trocar o dia que já tem série registrada ou presença (isClosed): nesse caso o botão nem aparece
  const sessaoHoje = S.session && S.session.date === today && Object.values((S.session.logs ?? {}) as Record<string, unknown[] | undefined>).some((l) => l?.length);
  const registrado = sessaoHoje || S.week.attendance[today] != null || (S.week.sessions as { date?: string }[]).some((x) => x.date === today);
  const troca = s.days.find((x) => x.date === today)?.status === "hoje" && !registrado;
  return <Cartao cls="hm-semana"><div class="row between"><h3>Semana</h3>
    {troca && <Botao v="texto" aria-haspopup="dialog" onClick={(e) => abrirTrocaDia(e.currentTarget)}>Trocar dia</Botao>}</div>
    <FaixaAneis />
    <Botao v="texto" cls="hm-semana-ver" href="#semana">Ver semana inteira<Icon id="arrow" /></Botao></Cartao>;
}
