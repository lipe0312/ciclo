// #526 O dia da Semana é uma Linha (ícone de estado, título e apoio curto) com UMA ação: o toque. Ele abre a folha do dia, com tudo
// que o dia aceita (ver, marcar presença, mover, trocar a geração, planejar, gerar, folga) em rádios e um só .pri. Não leva a outra página.
import { useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { today } from "../../lib/store/index.ts";
import { gymById, mName } from "../../lib/store/regras.ts";
import { href } from "../../lib/roteador/index.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Anel } from "../../lib/aneis/faixa.tsx";
import { abrirGerarOutro } from "../treino/gerar.tsx";
import { acaoDia, diaDe, gerarTreino, marcavel, planoDoDia, podeDesmarcar } from "./estado.ts";
import type { Dia } from "./estado.ts";
import { SeloOrigem, semTreino } from "./comum.tsx";
import { abrirFalta, abrirMover, abrirTrocar, aberto, destinosDe, diaCurto, useGravarNaFolha } from "./folhas.tsx";
import { Opcoes } from "./opcoes.tsx";
import type { Opcao } from "./opcoes.tsx";

/** Texto curto do estado do dia (a cor nunca é o único sinal). */
const ESTADO: Record<C.DayStatus, string> = {
  feito: "Feito", extra: "Treino extra", faltou: "Não treinou", folga: "Folga", pendente: "Sem resposta", hoje: "Hoje", livre: "Livre", planejado: "Planejado",
};

/** Título e apoio da linha: "Seg 14 · Superior A" / "Planejado · 6 exercícios · ~55 min". */
export function textoDoDia(d: Dia) {
  const p = planoDoDia(d);
  const nome = p ? p.name.split(" · ")[0] : d.status === "livre" ? "Dia livre" : ESTADO[d.status]; // "Superior A · ombros e tríceps" → "Superior A" (o resto está na folha)
  const titulo = `${diaCurto(d.date)} · ${nome}`;
  const partes = p ? [ESTADO[d.status]] : []; // sem treino o próprio título já diz o estado
  if (p) partes.push(C.avisoTreinoVazio(p) ? "Nada que dê para fazer com a dor marcada" : `${C.exerciciosDoDia(p).length} exercícios · ~${p.estMinutes} min`);
  if (d.cardio) partes.push(`cardio ${d.cardio.minutes} min`);
  return { titulo, sub: partes.join(" · ") || undefined };
}

/** Linha de um dia: o ícone é o anel do estado (a mesma forma da faixa). */
export function LinhaDia({ d }: { d: Dia }) {
  const a = C.formaDoDia(d.status, d.date, 0), { titulo, sub } = textoDoDia(d);
  return <Linha icone={<span class="sem-ic" aria-hidden="true"><Anel forma={a.forma} tom={a.tom} pct={a.pct} /></span>} titulo={titulo} sub={sub}
    cls={d.date === today ? "sem-linha-hoje" : undefined} onClick={(e) => abrirDia(d, e.currentTarget)} />;
}

export function abrirDia(d: Dia, de?: Element) { openSheet(() => <DiaFolha date={d.date} />, undefined, { de }); }

/** Para onde voltar na lista (a rolagem) quando "Ver o treino" abre a página do dia. */
export const retorno = { rota: null as string | null, y: 0 };
export const lembrarRetorno = (rota: string) => Object.assign(retorno, { rota, y: globalThis.scrollY ?? 0 });
export const esquecerRetorno = () => Object.assign(retorno, { rota: null, y: 0 });

interface Acao extends Opcao { vai: () => void | Promise<unknown>; fecha?: boolean; aviso?: string }

/** As ações do dia, na ordem em que a pessoa mais precisa. `fecha`: a folha fecha quando a gravação dá certo. */
export function acoesDoDia(d: Dia): Acao[] {
  const p = planoDoDia(d), pode = aberto(d), treino = d.kind !== "folga", a: Acao[] = [];
  if (p) a.push({ id: "ver", titulo: "Ver o treino", sub: "Exercícios, séries e o porquê do dia", vai: () => { const rota = href("semana", ["dia", d.date]); lembrarRetorno(rota); closeSheet(); location.hash = rota; } });
  if (marcavel(d) || podeDesmarcar(d)) a.push({ id: "presenca", titulo: podeDesmarcar(d) ? "Corrigir presença" : "Marcar presença", sub: "O registro reorganiza o resto da semana", vai: () => abrirFalta(d) });
  if (pode && semTreino(d)) a.push({ id: "gerar", titulo: "Gerar treino", sub: "Com o volume que falta nesta semana", fecha: true, vai: () => gerarTreino(d.date) });
  const outros = destinosDe(d).length > 0;
  if (pode && treino) {
    if (outros) a.push({ id: "mover", titulo: "Mover ou trocar de dia", sub: "Para um dia livre ou trocando com outro treino", vai: () => abrirMover(d) });
    a.push({ id: "geracao", titulo: "Trocar a geração do treino", sub: "Divisão, foco, duração, academia e formato", vai: () => abrirTrocar(d) });
    a.push({ id: "outro", titulo: "Gerar outro treino", sub: "Um treino novo só para este dia", vai: () => abrirGerarOutro(d.date) });
    a.push({ id: "folga", titulo: "Marcar folga neste dia", sub: "O treino sai e a semana se reorganiza", fecha: true, aviso: "O treino deste dia será retirado.",
      vai: () => acaoDia(d.date, { action: "folga" }, "Folga marcada · semana reorganizada") });
  }
  if (pode && !treino) {
    const extra = d.date === today;
    a.push({ id: "planejar", titulo: extra ? "Treinar hoje (extra)" : "Planejar treino neste dia", sub: "Monta um treino com o que falta na semana", fecha: true,
      vai: () => acaoDia(d.date, { action: extra ? "extra" : "treino" }, extra ? "Treino extra montado" : "Treino planejado") });
    if (outros) a.push({ id: "trazer", titulo: "Trazer um treino para cá", sub: "Troca com um dia de treino que ainda não passou", vai: () => abrirMover(d) });
  }
  return a;
}

function DiaFolha({ date }: { date: string }) {
  const { gravando, salvar } = useGravarNaFolha();
  const [id, setId] = useState<string | null>(null);
  const d = diaDe(date);
  if (!d) return null;
  const p = planoDoDia(d), acoes = acoesDoDia(d), atual = acoes.find((x) => x.id === (id ?? acoes[0]?.id));
  const gym = gymById(d.gymId)?.name;
  const continuar = () => {
    if (!atual) return;
    if (atual.fecha) void salvar(async () => !!(await atual.vai())); else void atual.vai();
  };
  return <><SheetHead kicker={diaCurto(date)} title={p?.name ?? (d.status === "livre" ? "Dia livre" : ESTADO[d.status])} />
    {p ? <p class="small sub num sem-folha-texto">{C.cabecalhoDia(p)}{gym ? ` · ${gym}` : ""}</p>
      : <p class="small sub sem-folha-texto">{d.status === "livre" ? "Se for treinar, gere um treino com o volume que falta nesta semana." : "Dia sem treino planejado."}</p>}
    {p && <p class="small sub">{Object.entries(p.perMuscle).map(([m, n]) => `${mName(m)} ${n}`).join(" · ")}</p>}
    <div class="sem-folha-avisos">
      {(d.source !== "auto" || p?.revisao) && p && <SeloOrigem d={d} p={p} dica />}
      {d.warn.map((w, i) => <Dica key={i} estado="atencao">{w}</Dica>)}
      {d.cardio && <Dica estado="info">Cardio · {d.cardio.minutes} min · {C.INTENSITIES[d.cardio.intensity].nm.toLowerCase()}</Dica>}
    </div>
    {acoes.length ? <>
      <Opcoes nome={`dia-${date}`} legenda="O que fazer neste dia" itens={acoes} valor={atual?.id ?? null} onPick={setId} travado={gravando} />
      {atual?.aviso && <Dica estado="atencao" role="status">{atual.aviso}</Dica>}
      <div class="sem-rodape">{atual?.id === "folga"
        ? <Botao v="perigo" grande cheio carregando={gravando} onClick={continuar}>Confirmar folga</Botao>
        : <Botao v="pri" grande cheio carregando={gravando} onClick={continuar}>Continuar</Botao>}</div>
    </> : <Dica estado="info">Este dia já passou e não tem o que mudar.</Dica>}</>;
}
