// #431 Primeira dobra da Hoje, igual ao preview d01: cartão de destaque (vidro) com o anel "Foco da semana" (#607), o treino de hoje e o botão grande;
// "Séries da semana N/M" com barra e dica; e o cartão Semana com a faixa de anéis. As contas são do core (focoDaSemana, seriesDaSemana,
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
import { mName } from "../../lib/store/regras.ts";
import { DOW_NM, dowIdx } from "../../lib/util.ts";
import { gerandoEm, gerarTreino, getSemana, metasDaSemana, planoDoDia } from "../semana/estado.ts";

const diaCurto = (iso: string) => `${DOW_NM[dowIdx(iso)]} ${Number(iso.slice(8, 10))}`;

/** #607 O anel: séries dos músculos prioritários na semana ÷ meta deles (core: focoDaSemana), com a comparação curta com a semana passada.
 *  A semana passada vem do servidor por dia (view.semanaPassada); num cache antigo só há o total (a comparação então não projeta, só informa). */
function foco(view: C.HomeView) {
  const sp = view.semanaPassada, sr = view.series;
  const anterior = sp ? { total: sp.total, ateHoje: sp.ateHoje } : sr ? { total: C.volumeAnterior(sr), ateHoje: null } : null;
  return C.focoDaSemana({ hoje: today, feitas: S.week.done, metas: metasDaSemana(), prioridades: C.ctxDoPerfil(S.profile).prioridades, anterior });
}

export function Hero({ view }: { view: C.HomeView }) {
  const sem = getSemana(), d = sem?.days.find((x) => x.date === today) ?? null, p = d ? planoDoDia(d) : null;
  // #692 folga em que só houve antebraço continua folga na semana (nada a reorganizar), mas teve treino: a tela diz que foi feito
  const rodando = !!S.session && !S.session.finishedAt && S.session.date === today;
  const feito = d?.status === "feito" || (d?.kind === "folga" && d.status === "extra" && !rodando);
  const f = foco(view), centro = !f ? "—" : f.pct == null ? String(f.feitas) : `${f.pct}%`; // semana passada: só a contagem, sem %
  const prox = sem ? C.proximoTreino(sem.days.map((x) => ({ date: x.date, kind: x.kind, status: x.status, temPlano: !!x.plan })), today).proximo : null;
  const [kicker, titulo, sub] = !sem ? ["Treino de hoje", "Carregando a semana", "Um instante."]
    : p && !feito ? ["Treino de hoje", p.name, C.avisoTreinoVazio(p) ?? `${C.exerciciosDoDia(p).length} exercícios · ~${p.estMinutes} min`]
    : feito ? ["Treino de hoje", p?.name ?? "Treino feito", "Feito. Bom descanso."]
    : d?.status === "livre" ? ["Hoje", "Dia livre", "Se for treinar, gere um treino só com o que falta na semana."]
    : ["Hoje", "Dia de descanso", prox ? `Próximo treino: ${diaCurto(prox)}` : "Sem mais treinos nesta semana."];
  const acao = p && !feito ? <Botao v="pri" grande cheio href="#treino">{rodando ? "Continuar treino" : C.avisoTreinoVazio(p) ? "Ver o treino" : "Começar treino"}</Botao>
    : d?.status === "livre" ? <Botao v="pri" grande cheio onClick={() => void gerarTreino(today)}><Icon id="bolt" />{gerandoEm(today) ? "Gerando…" : "Gerar treino"}</Botao>
    : <Botao grande cheio href="#treino/resumo">Ver o resumo do treino</Botao>;
  return <Cartao vidro tag="section" cls="hm-hero" data-destaque aria-label="Treino de hoje">
    <div class="hm-hero-anel">
      <a class="hm-anel-lk" href="#evolucao/musculo" aria-label={`${f?.rotulo ?? "Foco da semana: sem meta de séries para medir"}. Abrir Evolução, Músculos`}>
        <AnelMedidor pct={f?.pct ?? 0} rotulo={f?.rotulo ?? "Foco da semana sem meta para medir"} cls="hm-anel" />
        <span class="hm-anel-n" aria-hidden="true"><b class="num">{centro}</b><span>{f?.legenda ?? "foco da semana"}</span></span>
      </a>
      {f?.comparacao && <span class="hm-anel-cmp small sub num">{f.comparacao.texto}</span>}
    </div>
    <div class="hm-hero-t"><p class="kicker">{kicker}</p><h2>{titulo}</h2><p class="sub num">{sub}</p></div>
    {acao}
  </Cartao>;
}

/** "Séries da semana N/M": cada músculo conta até a meta dele; a dica diz o que falta. Sem meta (sem semana): não aparece.
 *  #607 Semana ainda sem série: a média das últimas 4 semanas no lugar do estado vazio. */
export function SeriesSemana({ view }: { view?: C.HomeView | null }) {
  const s = C.seriesDaSemana(S.week.done, metasDaSemana());
  if (!s) return null;
  const fora = C.musculosComVolume(S.week.done).filter((x) => !C.doPlano(x)); // #692 antebraço: tem série, não tem meta
  const m = s.feitas === 0 && !fora.length && view?.series ? C.mediaDeTotais(C.totaisAnteriores(view.series).slice(-4)) : null;
  // semana ainda sem série e com histórico: a média SUBSTITUI o "0/M", a barra vazia e o "Faltam M" (o vazio que ensina é o do primeiro treino)
  if (m) return <Cartao cls="hm-series"><h3>Séries da semana</h3>
    <p class="hm-series-med num"><b>Média das últimas 4 semanas: {m.media} {m.media === 1 ? "série" : "séries"}</b></p>
    <p class="small sub">Faça o primeiro treino da semana e a contagem começa aqui.</p></Cartao>;
  return <Cartao cls="hm-series"><div class="row between"><h3>Séries da semana</h3><b class="num">{s.feitas}/{s.meta}</b></div>
    <Barra pct={s.pct} rotulo={`Séries da semana: ${s.feitas} de ${s.meta}`} />
    <Dica estado={s.dica.estado}>{s.dica.texto}</Dica>
    {fora.map((x) => <p class="small sub num" key={x}>{mName(x)}: {S.week.done[x]} {S.week.done[x] === 1 ? "série" : "séries"}, sem meta</p>)}</Cartao>;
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
    {troca && <Botao v="texto" aria-haspopup="dialog" data-uso="trocar_dia" onClick={(e) => abrirTrocaDia(e.currentTarget)}>Trocar dia</Botao>}</div>
    <FaixaAneis />
    <Botao v="texto" cls="hm-semana-ver" href="#semana">Ver semana inteira<Icon id="arrow" /></Botao></Cartao>;
}
