// #159 Resumo de treino (veio da Hoje na #431, onde não cabe mais), Semana | Mês: só números escritos (sem gráfico), cada um com a diferença contra o período
// anterior em palavras, com o tempo médio por treino. Aqui também moram o Objetivo e as lacunas de registro que saíram da Hoje (#431).
// A conta toda vem do core (resumoTreino, gaps, metas).
import { useState } from "preact/hooks";
import { C, S } from "../../lib/store/index.ts";
import { Icon, Seg } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { fmt, lsGet, lsSet } from "../../lib/util.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const KEY = "ciclo:v1:home:resumo-periodo";
const dm = (iso: string) => new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z")).replace(".", "");
const mesNome = (iso: string) => new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));
const faixa = (a: string, b: string) => (a === b ? dm(a) : `${dm(a)} a ${dm(b)}`);

export function ResumoTreino({ view }: { view: C.HomeView }) {
  const [per, setPer] = useState<C.PeriodoResumo>(() => (lsGet<string>(KEY, "semana") === "mes" ? "mes" : "semana"));
  const t = view.treino; // cache antigo da Home (antes da #159) não tem o resumo: o cartão espera a próxima leitura
  if (!t) return null;
  const r = t[per], a = r.atual;
  const troca = (p: C.PeriodoResumo) => { setPer(p); lsSet(KEY, p); };
  const stats: { k: string; v: string; sub?: string; dif: string }[] = [
    { k: "Presença", v: `${a.dias} de ${r.meta} dias`, dif: C.difTexto(r.dif.dias, ["dia", "dias"], per) },
    { k: "Séries", v: `${fmt(a.series)} séries`, dif: C.difTexto(r.dif.series, ["série", "séries"], per) },
    { k: "Cardio", v: `${fmt(a.cardioMin)} min`, sub: a.cardioMediaSemana != null ? `média ${fmt(a.cardioMediaSemana)} min por semana` : undefined, dif: C.difTexto(r.dif.cardioMin, ["min", "min"], per) },
    { k: "Tempo por treino", v: a.duracaoMin != null ? `${fmt(a.duracaoMin)} min` : "—", sub: a.duracaoMin == null ? "sem treino encerrado com horário" : undefined, dif: a.duracaoMin == null ? "" : C.difTexto(r.dif.duracaoMin, ["min", "min"], per) },
  ];
  return <Cartao cls="rt" aria-label="Resumo do treino">
    <div class="row between wrapx" style="gap:8px"><h2>Treino</h2>
      <Seg<C.PeriodoResumo> label="Período do resumo" value={per} onPick={troca} opts={[["semana", "Semana"], ["mes", "Mês"]]} desliza /></div>
    <p class="small sub" style="margin-top:6px">{per === "semana" ? "Semana" : mesNome(r.inicio).replace(/^./, (c) => c.toUpperCase())} em andamento · {faixa(r.inicio, r.fim)}</p>
    {r.temDados ? <>
      <div class="rt-stats">{stats.map((s) => <div key={s.k} class="rt-stat"><p class="tiny sub">{s.k}</p>
        <p class="num rt-v">{s.v}</p>{s.sub && <p class="tiny sub">{s.sub}</p>}{s.dif && <p class="tiny">{s.dif}</p>}</div>)}</div>
      <p class="tiny sub" style="margin-top:10px">Comparado com {faixa(r.antInicio, r.antFim)} ({per === "semana" ? "semana passada" : "mês passado"}, os mesmos {r.decorridos} {r.decorridos === 1 ? "dia" : "dias"}).</p></>
      : <p class="small sub" role="status" style="margin-top:10px">Precisa de mais registros: os números aparecem depois dos primeiros treinos.</p>}
    <Botao v="texto" cheio style="margin-top:8px" href="#evolucao/treino"><Icon id="spark" />Ver evolução</Botao>
  </Cartao>;
}

// ---------- "O que você não está registrando" (#29; até 5 lacunas pelo impacto no objetivo) ----------
export function Lacunas({ gaps }: { gaps: C.Gap[] }) {
  if (!gaps.length) return <Cartao><div class="row start"><Icon id="check" style="color:var(--ok);margin-top:2px" /><div><h2>Registros em dia</h2>
    <p class="small sub" style="margin-top:4px">Medidas, peso, comida e check-in estão recentes. É isso que faz o Chat acertar o seu plano.</p></div></div></Cartao>;
  return <Cartao><div class="row between wrapx" style="gap:8px"><h2>O que você não está registrando</h2><Dica estado="atencao" as="span">{gaps.length} {gaps.length === 1 ? "lacuna" : "lacunas"}</Dica></div>
    <p class="small sub" style="margin:4px 0 6px">Do que mais pesa no seu objetivo para o que menos pesa.</p>
    <ol class="hm-gaps">{gaps.map((g) => <li key={g.id}><span class="hm-gap-t">{g.texto}</span><Botao href={g.href}>{g.cta}</Botao></li>)}</ol>
  </Cartao>;
}

// ---------- objetivo ----------
/** Objetivo (#431: saiu da Hoje e mora aqui, junto do resumo): a frase, a semana do prazo e cada meta numa linha com o ritmo (ícone + palavra). */
export function Objetivo({ view }: { view: C.HomeView }) {
  const g = S.profile.goal, h = g.horizonWeeks, sem = view.metas[0]?.inicio != null ? view.metas[0].semana : 1;
  return <Cartao cls="hm-obj"><div class="row start"><Icon id="target" style="color:var(--acc);margin-top:3px" /><div style="flex:1;min-width:0">
    <p class="kicker">Objetivo · semana {Math.min(sem, h)} de {h}</p><p class="hm-objetivo">{g.statement}</p>
    <ul class="hm-metas">{view.metas.map((m) => <li key={m.id} class="hm-meta"><span class="small">{m.nome} <b class="num">{valorMeta(m)}</b></span>
      <Dica as="span" estado={m.ritmo === "atras" ? "atencao" : m.ritmo === "sem_dados" ? "info" : "feito"}>{C.RITMO_TXT[m.ritmo]}</Dica></li>)}</ul>
    <Botao v="texto" cls="hm-obj-acao" href="#perfil/objetivo">Alterar objetivo<Icon id="arrow" /></Botao>
  </div></div></Cartao>;
}
const sinal = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n), d)}`;
function valorMeta(m: C.MetaCard) {
  if (m.id === "freq") return m.atual == null ? "—" : `${m.atual}% de ${m.alvo}%`;
  if (m.atual == null || m.feito == null) return "sem dados";
  if (m.alvo === 0) return `${sinal(m.feito)} ${m.unidade} · manter`;
  return `${sinal(m.feito)} de ${sinal(m.alvo)} ${m.unidade}`;
}
