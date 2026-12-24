// Detalhe do exercício: 2 imagens, passo a passo, músculos no mapa, aparelho, faixa de reps, dicas, erros,
// alternativas e a mídia do SEU aparelho (quando houver).
// #430 "Suas cargas" = o cartão do exercício da página de detalhe da Evolução (#424: e1RM, carga da melhor série e o último treino
// série a série), seguido das sessões por academia; alternativas de cardio em linhas de lista (sem caixinha no ícone).
import * as C from "@ciclo/core";
import { useEffect, useState } from "preact/hooks";
import { S, calc } from "../../lib/store/index.ts";
import { DEFAULT_SUB, MapaMusculos } from "../../lib/mapa-musculos/index.tsx";
import { href } from "../../lib/roteador/index.ts";
import { MediaBox } from "./midia.tsx";
import { useTexto } from "../../lib/texto/index.ts";
import { EstadoLento } from "../../lib/aviso/estado-lento.tsx";
import { DetalhePersonalizado } from "./personalizado.tsx";
import { CargaExercicio } from "./carga-exercicio.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Clipe, OQueMuda, useListaPronta } from "../../lib/clipe/index.tsx";
import { Exercicio as CartaoEvolucao } from "../evolucao/musculo.tsx";
import { diaMes } from "../evolucao/datas.ts";
import { H, carregarHome } from "../hoje/estado.ts";
import "../evolucao/evolucao.css";
import "./abas.css";

const List = ({ title, items, empty, muda }: { title: string; items?: string[]; empty: string; muda?: string }) =>
  <Cartao><h2>{title}</h2><OQueMuda frase={muda} />{items?.length ? <ol class="steps">{items.map((t, i) => <li key={i}>{t}</li>)}</ol> : <p class="small sub" style="margin-top:6px">{empty}</p>}</Cartao>;

export function Detalhe({ id }: { id: string }) {
  if (C.ehIdPersonalizado(id)) return <DetalhePersonalizado id={id} />; // #107
  const it = C.CATALOG_BY_ID[id], tx = useTexto(id), pronta = useListaPronta(); // #679 o corpo sai de uma vez, sem o clipe empurrar depois
  if (!it) return <EstadoLento tipo="vazio" titulo="Exercício não encontrado" acao={{ label: "Ver exercícios", href: "#treino/exercicios" }} />;
  const primary = it.subMuscles?.length ? it.subMuscles : it.type === "forca" ? DEFAULT_SUB[it.m] : [];
  const alts = it.type === "cardio" ? C.CARDIO.filter((c) => c.id !== it.id).slice(0, 4) : [];
  // sem mídia (e com a gravação em stand-by, F-11) o cartão "Seu aparelho" não aparece vazio
  const midia = it.type === "forca" ? MediaBox({ exId: it.id, grande: true }) : null;
  return <>
    <p class="kicker">{it.type === "forca" ? `${C.MUSCLES[it.m].nm} · ${it.kind}` : "Cardio"}</p><h1 style="margin:2px 0 14px">{it.nm}</h1>
    {pronta && <div class="grid dash"><div class="stack">
      <Clipe key={it.id} id={it.id} legenda />
      <Cartao><div class="facts num" style="margin-top:0">
          {it.type === "forca" ? <><span><b>{it.r[0]}–{it.r[1]}</b> {it.medida === "tempo" ? "s" : "reps"}</span>{it.medida === "ambos" && <span>por tempo ou reps</span>}<span>descanso <b>{it.rest}s</b></span>{it.stretch && <span class="badge">alongado</span>}</>
            : <><span>registro em <b>{it.units.join(" / ")}</b></span><span class="tiny sub">kcal é estimada (MET × peso × tempo)</span></>}
          <span>{it.eq.length ? it.eq.map((e) => C.EQUIPMENT_BY_ID[e]?.nm ?? e).join(" + ") : "sem aparelho"}</span></div></Cartao>
      {/* #96 texto sob demanda: enquanto carrega (undefined), nada de mensagem de reserva piscando */}
      {tx !== undefined && <><List title="Como fazer" muda={tx?.muda} items={tx?.howTo} empty="Passo a passo em revisão. Enquanto isso: movimento controlado, amplitude completa e sobrar 1–2 repetições." />
      <div class="grid g2"><List title="Dicas" items={tx?.tips} empty="Em breve." /><List title="Erros comuns" items={tx?.mistakes} empty="Em breve." /></div></>}
      {it.type === "cardio" && <Cartao><h2>Intensidade</h2>{(Object.keys(C.INTENSITIES) as C.Intensity[]).map((k) => <div key={k} class="row between small" style="padding:6px 0"><span><b>{C.INTENSITIES[k].nm}</b> · {C.INTENSITIES[k].desc}</span><span class="num sub">~{C.cardioKcal(it, k, calc().weightKg, 30)} kcal/30 min</span></div>)}</Cartao>}
      {it.type === "forca" && <SuasCargas id={it.id} m={it.m} />}
      {it.type === "forca" && <CargaExercicio id={it.id} />}
    </div><div class="stack">
      {primary.length > 0 && <Cartao><h2>Músculos</h2><MapaMusculos primary={primary} secondary={it.secondary} size="sm" />{it.type === "forca" && it.cabeca && <p class="small" style="margin-top:8px">Trabalha mais a cabeça {it.cabeca}.</p>}</Cartao>}
      {midia && <Cartao><h2>Seu aparelho</h2>{midia}</Cartao>}
      {it.type === "forca" && <AlternativasLazy id={it.id} />}
      {alts.length > 0 && <Cartao tag="nav" cls="linhas" aria-label="Alternativas"><h2>Alternativas</h2>{alts.map((a) =>
        <Linha key={a.id} icone={C.MODALIDADES.find((m) => m.id === a.id)?.icon ?? "run"} titulo={a.nm} sub="cardio" href={href("treino", ["exercicio", a.id])} />)}</Cartao>}
    </div></div>}</>;
}

/** #125 Alternativas de força: a mesma lista da folha Trocar (C.alternativas). Baixa ao abrir: o banco fica fora do JS inicial. */
type ModAlt = typeof import("./alternativas.tsx");
let modAlt: ModAlt | null = null;
function AlternativasLazy({ id }: { id: string }) {
  const [, forca] = useState(0);
  useEffect(() => { if (!modAlt) void import("./alternativas.tsx").then((m) => { modAlt = m; forca((n) => n + 1); }); }, []);
  return modAlt ? <modAlt.AlternativasDetalhe id={id} /> : null;
}

/** #430 "Suas cargas": o cartão do exercício da Evolução (#424), com as últimas 6 semanas do mesmo dado da Home. Sem dado ainda, nada:
 *  as sessões por academia (CargaExercicio) logo abaixo dizem "Ainda sem séries registradas". */
function SuasCargas({ id, m }: { id: string; m: C.MuscleId }) {
  const [, forca] = useState(0);
  useEffect(() => { void carregarHome().then(() => forca((n) => n + 1)); }, []);
  const v = H.view;
  if (!v || v.vazio || !v.series.semanas.length) return null;
  const rot = v.series.semanas.slice(-6).map(diaMes), longos = rot.map((r) => `semana de ${r}`);
  return <section class="det-cargas" aria-label="Suas cargas"><h2 class="det-h">Suas cargas</h2>
    <CartaoEvolucao v={v} id={id} rot={rot} longos={longos} ordem={0} musculo={m} /></section>;
}
