// Semana: todos os dias já planejados (gerados na segunda), cada um com detalhe, trocar geração, mover/trocar,
// folga e regenerar com diff (#121 substitui, sem desfazer). Presença e faltas usam folha; o compensatório só aparece quando a regra diz.
// #82 a divisão da pessoa ("Seguindo a sua divisão" ou Manter / Ajustar). As peças que o Hoje usa ficam em comum.tsx.
// Rotas: #semana · #semana/dia/<YYYY-MM-DD>
import { useEffect, useRef } from "preact/hooks";
import * as C from "@ciclo/core";
import { S, commit, today } from "../../lib/store/index.ts";
import { gymById, mName } from "../../lib/store/regras.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { href } from "../../lib/roteador/index.ts";
import { Card } from "../../lib/ui/index.tsx";
import { DOW_NM, longDate } from "../../lib/util.ts";
import { acaoDia, diaDe, garantirSemana, gerarTreino, getFalhaSemana, getSemana, getVazio, marcavel, planoDoDia, podeDesmarcar } from "./estado.ts";
import type { Dia, Semana } from "./estado.ts";
import { AvisoFalta } from "./aviso.tsx";
import { DivisaoCard } from "./divisao.tsx";
import { STATUS, SeloOrigem, semTreino } from "./comum.tsx";
export { Marcar, STATUS, SeloOrigem, semTreino } from "./comum.tsx";
import { AvisoSemAcademia } from "./aviso-sem-academia.tsx";
import { abrirEmpurrar, abrirFalta, abrirMover, abrirRegenerar, abrirTrocar, aberto, diaCurto } from "./folhas.tsx";
import { abrirGerarOutro } from "../treino/gerar.tsx";
import "./semana.css";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { FaixaAneis } from "../../lib/aneis/faixa.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { cascata, pulsa } from "../../lib/dicas/index.ts";
import { Volume } from "./volume.tsx";
import { AbasTreino } from "../../lib/abas-treino/index.tsx";

const SEM_PLANO: Record<C.DayStatus, string> = {
  feito: "Treino feito", extra: "Treino extra", faltou: "Não treinou", folga: "Folga", pendente: "Treino planejado", hoje: "Treino", livre: "Livre", planejado: "Treino",
};
const curto = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;

function EstadoDia({ d, titulo }: { d: Dia; titulo?: string }) {
  const estado = d.status === "feito" || d.status === "extra" ? "feito"
    : d.status === "faltou" ? "falta" : d.status === "pendente" ? "atencao" : "info";
  return <Dica as="span" estado={estado}>{titulo ?? STATUS[d.status]}</Dica>;
}

function Presenca({ d }: { d: Dia }) {
  return (marcavel(d) || podeDesmarcar(d)) && <button type="button" class="btn ghost" onClick={(e) => abrirFalta(d, e.currentTarget)}>
    {podeDesmarcar(d) ? "Corrigir presença" : "Marcar presença"}
  </button>;
}

/** #113 Hoje tem treino e não dá: empurra os treinos um dia (prévia antes de confirmar). */
function HojeNaoDa({ s }: { s: Semana }) {
  // só com treino hoje ainda não feito: já treinou (feito), folga ou livre não têm o que empurrar
  if (s.days.find((d) => d.date === today)?.status !== "hoje") return null;
  return <Card><div class="row between wrapx" style="gap:8px"><div style="min-width:0"><h2>Hoje não dá?</h2>
    <p class="small sub" style="margin-top:4px">Empurre os treinos: hoje vira folga e cada um anda um dia.</p></div>
    <button type="button" class="btn" onClick={(e) => abrirEmpurrar(e.currentTarget)}>Empurrar treinos</button></div></Card>;
}

function DiaCard({ d, principal }: { d: Dia; principal: boolean }) {
  const p = planoDoDia(d), pode = aberto(d), hoje = d.date === today;
  const cartao = useRef<HTMLElement>(null);
  const gym = gymById(d.gymId)?.name;
  return <article ref={cartao} class="card sem-dia" data-destaque={hoje ? "" : undefined}>
    <div class="sem-dia-cab">
      <time dateTime={d.date} class="sem-data"><span>{DOW_NM[C.DOWS.indexOf(d.dow)]}</span><b class="num">{curto(d.date)}</b></time>
      <div class="sem-dia-txt">
        {p ? <><h3>{p.name}</h3><EstadoDia d={d} /></>
          : <h3><EstadoDia d={d} titulo={SEM_PLANO[d.status]} /></h3>}
      </div>
    </div>
    {p && <>
      <p class="small sub num">{C.cabecalhoDia(p)}</p>
      <Dica estado="info">{gym ?? "Sem academia definida"}</Dica>
      <p class="small sub">{Object.entries(p.perMuscle).map(([m, n]) => `${mName(m)} ${n}`).join(" · ")}</p>
      {(d.source !== "auto" || p.revisao) && <SeloOrigem d={d} p={p} dica />}
      {d.warn.map((w, i) => <Dica key={i} estado="atencao">{w}</Dica>)}
    </>}
    {!p && d.status === "livre" && <Dica estado="info">Se for treinar, gere um treino com o volume que falta nesta semana.</Dica>}
    {d.cardio && <Dica estado="info">Cardio · {d.cardio.minutes} min · {C.INTENSITIES[d.cardio.intensity].nm.toLowerCase()}</Dica>}
    <div class="sem-acts">
      {p && <a class={`btn${principal ? " pri lg" : ""}`} href={href("semana", ["dia", d.date])} aria-label={`Ver treino de ${diaCurto(d.date)}`}>Ver</a>}
      {pode && d.kind !== "folga" && <button type="button" class="btn" onClick={(e) => abrirTrocar(d, e.currentTarget)}>Trocar geração</button>}
      {pode && <button type="button" class="btn" onClick={(e) => abrirMover(d, e.currentTarget)}>{d.kind !== "folga" ? "Mover" : "Planejar"}</button>}
      {semTreino(d) && <button type="button" class={`btn${principal ? " pri lg" : ""}`} onClick={async () => {
        if (await gerarTreino(d.date)) pulsa(cartao.current);
      }}>Gerar treino</button>}
      <Presenca d={d} />
    </div>
  </article>;
}

function Oferta({ s, principal }: { s: Semana; principal: boolean }) {
  const o = s.offer; if (!o) return null;
  const d = diaDe(o.date)!;
  const gerar = (mode: C.Mode, ok: string) => acaoDia(o.date, { action: "gerar", opts: { ...d.opts, mode, keep: false } }, ok);
  return <Card cls="sem-oferta"><p class="kicker">Compensatório · {diaCurto(o.date)}</p>
    <h2 style="margin-top:4px">Só sobrou {o.date === today ? "hoje" : "1 treino"}</h2>
    <Dica estado="atencao">{o.muscles.map(mName).join(", ")} {o.muscles.length > 1 ? "ficam" : "fica"} com menos de 2 estímulos e nenhum dia cobre.</Dica>
    <div class="sem-num small num"><span>Sem compensatório: <b>{o.outWithout}</b> séries de fora</span><span>Completo: <b>{o.outWith}</b></span><span>Só prioridades: <b>{o.outExpress}</b></span></div>
    <div class="sem-acts">
      <button type="button" class={`btn${principal ? " pri lg" : ""}`} onClick={() => gerar("compensatorio", "Compensatório gerado")}>Compensatório completo</button>
      <button type="button" class="btn" onClick={() => gerar("expresso", "Expresso gerado")}>Só prioridades (expresso)</button>
      <button type="button" class="btn" onClick={() => acaoDia(o.date, { action: "manter" }, "A semana fecha assim. A próxima não dobra.")}>Deixar a semana fechar assim</button>
    </div>
    <details class="sem-pq"><summary>Por que estou vendo isso?</summary><p class="small sub">{o.why} Regra: o compensatório só aparece quando sobra 1 treino e algum músculo fica com menos de 2 estímulos sem outro dia que cubra. Nada muda sem o seu toque.</p></details>
  </Card>;
}

function Motivos({ s }: { s: Semana }) {
  const { changes, deload } = s.progression;
  if (!changes.length && !deload.on) return null;
  return <Card><p class="kicker">Ajustes desta semana</p>
    {deload.on && <Dica estado="atencao">Deload · {deload.reason} Volume ×0,6, cargas mantidas.</Dica>}
    {!!changes.length && <ul class="sem-motivos">{changes.map((c) => <li key={c.muscle}><Dica estado={c.delta > 0 ? "info" : "atencao"}>{c.text}</Dica></li>)}</ul>}
    <p class="tiny sub">Pelo pump, dor residual e desempenho da semana passada. Limites: 4–20 séries por músculo.</p></Card>;
}

let retornoDia: { rota: string; y: number } | null = null;

function Lista({ s }: { s: Semana }) {
  const treinos = s.days.filter((d) => d.kind !== "folga").length;
  const dias = useRef<HTMLDivElement>(null);
  const falha = getFalhaSemana();
  useEffect(() => {
    if (retornoDia) {
      const y = retornoDia.y;
      retornoDia = null;
      const quadro = requestAnimationFrame(() => scrollTo(0, y));
      return () => cancelAnimationFrame(quadro);
    }
    cascata(dias.current, "semana-dias");
  }, []);
  return <div class="sem-tela" onClickCapture={(e) => {
    const alvo = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#semana/dia/"]');
    if (alvo && !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      retornoDia = { rota: alvo.hash, y: scrollY };
    }
  }}>
    <header><p class="kicker">{curto(s.weekStart)} a {curto(s.days[6].date)}</p><h1>Semana</h1>
      <p class="small sub num">{treinos} treinos planejados · fecha em {s.closePct}% do orçamento</p></header>
    <FaixaAneis />
    {falha && <FalhaSemana tipo={falha} cache />}
    <div class="sem-grade">
      <AvisoFalta semana />
      <AvisoSemAcademia semana />
      <HojeNaoDa s={s} />
      <Oferta s={s} principal={!falha} />
      <DivisaoCard s={s} />
    </div>
    <section class="sem-secao" aria-labelledby="sem-dias">
      <h2 id="sem-dias">Dias</h2>
      <div class="sem-grade" ref={dias}>{s.days.map((d) => <DiaCard key={d.date} d={d} principal={!falha && !s.offer && d.date === today} />)}</div>
    </section>
    <Volume s={s} />
    <div class="sem-grade">
      <Motivos s={s} />
      <Card><h2>Gerações</h2><p class="small sub">Cada dia tem um treino só. Regenerar substitui o atual. Para voltar a um treino, peça ao Chat.</p>
        <div class="sem-acts"><button type="button" class="btn" onClick={(e) => abrirRegenerar(e.currentTarget)}>Regenerar</button></div></Card>
    </div>
  </div>;
}

function FalhaSemana({ tipo, cache = false }: { tipo: "erro" | "offline"; cache?: boolean }) {
  const tentar = () => { void garantirSemana(true); commit(); };
  return <Estado tipo={tipo} titulo={tipo === "erro" ? "Não deu para carregar a semana" : "Sem conexão"}
    acao={{ label: "Tentar de novo", onClick: tentar }}>
    {cache ? "Você está vendo a semana guardada neste aparelho." : tipo === "offline" ? "Confira o sinal para buscar seus treinos." : "Tente buscar os treinos novamente."}
  </Estado>;
}

function Detalhe({ date }: { date: string }) {
  const d = diaDe(date);
  if (!d) return <Estado tipo="vazio" titulo="Dia fora desta semana" acao={{ label: "Ver a semana", href: "#semana" }}>Veja os treinos e as folgas da semana atual.</Estado>;
  const p = planoDoDia(d); // #108 o treino salvo do dia, nunca um extra calculado na hora
  const pode = aberto(d);
  return <div class="sem-tela">
    <header>
    <p class="kicker">{longDate(date)}{d.gymId ? ` · ${gymById(d.gymId)?.name ?? ""}` : ""}</p>
    <h1 style="margin:2px 0 6px">{p?.name ?? (d.status === "livre" ? "Sem treino" : SEM_PLANO[d.status])}</h1>
    {p && <EstadoDia d={d} />}
    {p && (d.source !== "auto" || p.revisao) && <p class="tiny" style="margin-bottom:6px"><SeloOrigem d={d} p={p} dica /></p>}
    {p && <p class="small sub num">{C.cabecalhoDia(p)}{d.opts.format && d.opts.format !== "tradicional" ? ` · ${d.opts.format === "superserie" ? "superséries" : "circuito"}` : ""}</p>}
    </header>
    <div class="sem-grade">
      {p && p.items.length > 0 ? <Card cls="sem-exercicios"><h2>Exercícios</h2><div class="sem-exs">{C.exerciciosDoDia(p).map((it, i) => <Exercicio key={i} it={it} />)}</div></Card>
        : <Card><Estado tipo="vazio" titulo={semTreino(d) ? "Sem treino neste dia" : "Sem exercícios planejados"}
          acao={semTreino(d) ? { label: "Gerar treino", onClick: () => void gerarTreino(d.date) } : undefined}>
          {p?.why[0] ?? (semTreino(d) ? "Se for treinar, gere um treino para este dia." : "Dia de descanso. Recuperar também conta.")}
        </Estado></Card>}

      {d.cardio && <Card><h2>Cardio previsto</h2><p class="small" style="margin-top:6px"><b>{C.CARDIO_BY_ID[d.cardio.type]?.nm} · {d.cardio.minutes} min · {C.INTENSITIES[d.cardio.intensity].nm.toLowerCase()}</b></p><p class="tiny sub">{d.cardio.why}</p></Card>}
      {p && <Card><h2>Por quê</h2><ul class="sem-motivos">{p.why.map((w, i) => <li key={i}><Dica estado="info" texto>{w}</Dica></li>)}{d.warn.map((w, i) => <li key={`w${i}`}><Dica estado="atencao">{w}</Dica></li>)}</ul></Card>}
      {(marcavel(d) || podeDesmarcar(d)) && <Card><h2>Presença</h2><p class="small sub">O registro reorganiza a semana.</p><div class="sem-acts"><Presenca d={d} /></div></Card>}
      {pode && <Card><h2>Mudar este dia</h2><div class="sem-acts">
        {d.kind !== "folga" && <button type="button" class={`btn${p?.items.length ? " pri lg" : ""}`} onClick={() => abrirGerarOutro(d.date)}>Gerar outro treino</button>}
        {d.kind !== "folga" && <button type="button" class="btn" onClick={(e) => abrirTrocar(d, e.currentTarget)}>Trocar geração</button>}
        <button type="button" class="btn" onClick={(e) => abrirMover(d, e.currentTarget)}>{d.kind !== "folga" ? "Mover" : "Planejar treino"}</button>
      </div>{d.date === today && <a class="btn ghost full" style="margin-top:8px" href="#hoje">Ver no Hoje</a>}</Card>}
    </div></div>;
}

function Exercicio({ it }: { it: C.PlanItem }) {
  const cat = C.CATALOG_BY_ID[it.exerciseId];
  const corpo = <div style="min-width:0"><h3>{it.nm}</h3><p class="tiny sub num">{it.prehab ? "fortalecimento · " : ""}{mName(it.muscle)} · {it.sets} × {it.reps[0]}–{it.reps[1]} · descanso {it.rest}s</p></div>;
  return cat ? <a class="sem-ex" href={href("treino", ["exercicio", it.exerciseId])}>{corpo}<Lucide nome="info" /></a> : <div class="sem-ex">{corpo}</div>;
}

export default function Tela({ route }: { route: Route }) {
  useEffect(() => { garantirSemana(true); }, []);
  const s = getSemana();
  // #77 a mesma barra de abas do Treino, com Semana marcada (o detalhe do dia é um nível abaixo, sem abas)
  const abas = <AbasTreino atual="semana" />;
  const falha = getFalhaSemana(), vazio = getVazio();
  if (!s) return <>{abas}<div class="sem-tela"><h1>Semana</h1>
    {falha ? <FalhaSemana tipo={falha} /> : vazio
      ? <Estado tipo="vazio" titulo="Monte sua semana de treino" acao={{ label: "Completar perfil de treino", href: "#primeiros-passos" }}>{vazio}</Estado>
      : <Esqueleto linhas={3} />}
  </div></>;
  if (route.parts[0] === "dia" && route.parts[1]) {
    if (retornoDia?.rota !== location.hash) retornoDia = null;
    return <Detalhe date={route.parts[1]} />;
  }
  return <>{abas}<Lista s={s} /></>;
}
