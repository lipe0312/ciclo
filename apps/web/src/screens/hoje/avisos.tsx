// #431 Slot único de avisos da Hoje: mostra UM por vez, na ordem Compensa > Falta de ontem > Sem academia > Perfil/Checkup > Boas-vindas >
// lembrete do Diário (check-in, checkout, recap: na Hoje ele entra aqui, não na faixa da casca) > Sua IA > Conquista. Cada aviso decide sozinho se aparece (vários baixam à parte); o slot embrulha cada um e o CSS
// (hoje.css, .hm-avisos) esconde os vazios e tudo o que vem depois do primeiro com conteúdo. Nenhum aviso usa .pri (o da Hoje é o treino).
// As lacunas de registro e o Objetivo moram em #treino/resumo.
import type { ComponentChildren, FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { S, today } from "../../lib/store/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { mName } from "../../lib/store/regras.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { getSemana } from "../semana/estado.ts";
import { adiarPerfil } from "./estado.ts";

/** Sobrou só hoje? Quem decide é a regra da semana (core). A oferta é um aviso com CTA, não um formulário. */
export function Compensa() {
  const o = getSemana()?.offer;
  if (!o || o.date !== today) return null;
  return <Cartao marcado><div class="row start"><Icon id="info" style="color:var(--acc);margin-top:2px" /><div style="flex:1">
    <h3>Só sobrou hoje?</h3><p class="small sub" style="margin-top:4px">{o.muscles.map(mName).slice(0, 4).join(", ")} ficam sem o 2º estímulo. Sem compensatório, {o.outWithout} séries ficam de fora; com ele, {o.outWith}.</p>
    <Botao cls="hm-aviso-acao" href="#semana">Ver as opções</Botao></div></div></Cartao>;
}

/** #71 Pulou o Perfil de treino: o que falta para o app montar a semana e o caminho de volta. "Lembrar depois" esconde por 7 dias. */
export function CompletePerfil({ falta }: { falta: C.Falta[] }) {
  const primeiro = falta[0]?.passo ? C.PASSOS_PP.indexOf(falta[0].passo) : 0;
  return <Cartao cls="hm-vazia"><p class="kicker">Perfil de treino</p><h2 style="margin-top:4px">Complete o Perfil de treino</h2>
    <p class="small sub" style="margin-top:6px">Você pulou algumas perguntas. O que já respondeu está salvo; falta pouco para o app montar a sua semana.</p>
    {falta.length > 0 && <ul class="hm-passos">{falta.map((f) => <li key={f.rotulo}><Icon id="target" /><span class="small">{f.rotulo}</span></li>)}</ul>}
    <Botao cheio href={`#primeiros-passos/${Math.max(0, primeiro)}`}>Continuar de onde parei<Icon id="arrow" /></Botao>
    <Botao v="texto" cheio cls="hm-aviso-acao" onClick={adiarPerfil}>Lembrar depois</Botao></Cartao>;
}

// #134/#138/#140 O aviso de IA (e o de consumo da chave, ≥ 80% do teto) baixa depois da 1ª pintura (fora do JS inicial).
let Aviso: FunctionComponent | null = null;
let Consumo: FunctionComponent | null = null;
export function AvisoIa() {
  const [, set] = useState(0);
  useEffect(() => { if (!Aviso) import("../../lib/sua-ia/aviso.tsx").then((m) => { Aviso = m.AvisoIa; Consumo = m.AvisoConsumo; set(1); }).catch(() => {}); }, []);
  return Aviso ? <>{Consumo && <Consumo />}<Aviso /></> : null;
}

/** #147 Conquista nova da Evolução: o cartão (./conquista.tsx) e a conta baixam à parte (o JS inicial está no teto). */
export function ConquistaNova() {
  const [D, set] = useState<FunctionComponent | null>(null);
  useEffect(() => { import("./conquista.tsx").then((m) => set(() => m.default), () => {}); }, []);
  return D ? <D /> : null;
}

/** #482 Os próximos passos (a regra é do core; o cartão e a folha da comida baixam à parte: o JS inicial está no teto). */
export function ProximosPassosNoSlot({ passos }: { passos: C.ProximoPasso[] }) {
  const [D, set] = useState<FunctionComponent<{ passos: C.ProximoPasso[] }> | null>(null);
  useEffect(() => { import("./proximos-passos.tsx").then((m) => set(() => m.default), () => {}); }, []);
  return D ? <D passos={passos} /> : null;
}

/** Os passos de agora (vazio = o cartão não existe). Antes do 1º valor (sem semana), ou com a lista adiada, nada. */
export function passosDeAgora(checkup: "feito" | "pulado" | "nunca", semSemana: boolean, adiadoEm: string | null): C.ProximoPasso[] {
  return C.proximosPassos(S.profile, { primeiroValor: !semSemana && (checkup !== "nunca" || !SERVER), checkup, gyms: S.gyms, adiadoEm, hoje: today });
}

/** #27 O lembrete do Diário (check-in, checkout, recap) baixa à parte como na casca; na Hoje ele é um aviso do slot. */
let Lembrete: FunctionComponent<{ hidden?: boolean }> | null = null;
export function LembreteNoSlot() {
  const [, set] = useState(0);
  useEffect(() => { if (!Lembrete) import("../../lib/lembrete-diario/index.tsx").then((m) => { Lembrete = m.LembreteDiario; set(1); }, () => {}); }, []);
  return Lembrete ? <Lembrete /> : null;
}

/** Um aviso por vez: cada item num invólucro; o CSS mostra só o primeiro que tiver conteúdo. */
export const Avisos = ({ itens }: { itens: ComponentChildren[] }) =>
  <div class="hm-avisos">{itens.map((x, i) => <div key={i}>{x}</div>)}</div>;
