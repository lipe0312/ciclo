// Mini-assistente da 1ª vez em Academias (#41): tipo → nome → onde fica (opcional, #79) → dias; o lugar já nasce com os aparelhos certos.
// "Fazer manual" abre a lista e o passo a passo completo de sempre (mapa, aparelhos um a um, horários que lota).
import { useState } from "preact/hooks";
import { AvisoRascunho, useRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { C, DEFAULT_GYMS, S } from "../../lib/store/index.ts";
import { go, href } from "../../lib/roteador/index.ts";
import { MiniAssistente } from "../../lib/mini-assistente/index.tsx";
import type { PassoMini } from "../../lib/mini-assistente/index.tsx";
import { toast } from "../../lib/ui/index.tsx";
import { DOW, DOW_NM } from "../../lib/util.ts";
import { salvarLugar } from "../../lib/lugares/index.ts";
import { filaGravada } from "../../lib/api/index.ts";
import { SeletorDeLocal } from "./mapa.tsx";
import { antesDoPrimeiro } from "./refazer.tsx";
import type { Ponto } from "./mapa.tsx";

type Tipo = "completa" | "basica" | "casa";
const TIPOS: [Tipo, string, string, number][] = [["completa", "Academia completa", "barras, polias e máquinas", 0], ["basica", "Academia básica", "halteres, banco e poucas máquinas", 1], ["casa", "Em casa", "halteres, elástico e barra fixa", 2]];
const nomeDe = (t: Tipo) => (t === "casa" ? "Casa" : `Academia ${S.gyms.filter((g) => (g.kind ?? "academia") === "academia").length + 1}`);

export function AssistenteAcademias({ onManual }: { onManual: () => void }) {
  // a resposta leve do quiz ("academia, casa ou os dois") já sugere o tipo
  const sugerido: Tipo = S.profile.places?.length === 1 && S.profile.places[0] === "casa" ? "casa" : "completa";
  // #739 o que foi respondido fica no rascunho da conta: sessão vencida ao salvar, recarregar ou app morto não zera o assistente
  const r = useRascunho("acad:assistente", { i: 0, tipo: sugerido as Tipo, nome: nomeDe(sugerido), auto: true, dias: [] as C.Dow[], ponto: null as Ponto | null, endereco: "" }, "", ({ ponto: _p, endereco: _e, ...v }) => v); // endereço e ponto podem ser a casa: só na memória
  const { tipo, nome, auto, dias, ponto, endereco } = r.v;
  const [vez, setVez] = useState(0);
  const nomeOk = nome.trim().length > 0 && nome.trim().length <= C.PLACE_NAME_MAX;
  const passos: PassoMini[] = [
    { id: "tipo", title: "Que tipo de lugar é?", sub: "Já marco os aparelhos mais comuns; dá para ajustar depois.", tela: () =>
      <div class="opts">{TIPOS.map(([k, nm, d]) => <button type="button" key={k} class="opt big" aria-pressed={tipo === k} onClick={() => r.muda({ tipo: k, ...(auto ? { nome: nomeDe(k) } : {}) })}><b>{nm}</b><span>{d}</span></button>)}</div> },
    { id: "nome", title: "Como se chama?", sub: "Só para você reconhecer na lista.", ok: nomeOk, tela: () => <>
      <label class="f" for="ass-nome">Nome</label>
      <input id="ass-nome" class="input" value={nome} maxLength={C.PLACE_NAME_MAX} autocomplete="off" onInput={(e) => r.muda({ auto: false, nome: e.currentTarget.value })} />
      <p class="tiny sub" style="margin-top:4px">{nome.length} de {C.PLACE_NAME_MAX} letras</p></> },
    // #79 "Definir local no mapa" também no caminho curto: opcional, com "Pular"; a localização do aparelho só no toque
    { id: "mapa", title: "Onde fica?", sub: "Opcional: marque o ponto ou escreva o endereço.", pular: !ponto && !endereco.trim(), tela: () =>
      <SeletorDeLocal ponto={ponto} endereco={endereco} onChange={(p, end) => r.muda({ ponto: p, endereco: end })} /> },
    { id: "dias", title: "Em quais dias você vai lá?", sub: "É o lugar padrão desses dias. Se não souber, pule: dá para trocar em cada dia.", tela: () => <>
      <div class="chips">{DOW.map((x, k) => <button type="button" key={x} class="chip tall" aria-pressed={dias.includes(x as C.Dow)}
        onClick={() => { const d = r.atual.current.dias; r.muda({ dias: C.DOWS.filter((w) => (w === x ? !d.includes(w) : d.includes(w))) }); }}>{DOW_NM[k]}</button>)}</div>
      <p class="small sub" style="margin-top:10px">{dias.length ? `${dias.length} dia(s) por semana.` : "Nenhum dia marcado."}</p></> },
  ];
  return <>
    {r.recuperado && <AvisoRascunho oQue="cadastro" onDescartar={() => { r.limpar(); setVez(vez + 1); }} />}
    <MiniAssistente key={vez} passoInicial={r.v.i} onPasso={(i) => r.muda({ i })} tela="academias" passos={passos} concluir="Salvar lugar" onManual={() => { r.limpar(); onManual(); }} onFim={async () => {
    const base = DEFAULT_GYMS[TIPOS.find((t) => t[0] === tipo)![3]];
    const depois = antesDoPrimeiro(); // #139 1º lugar: a página dele oferece "Refazer a semana"
    const g = await salvarLugar(null, { name: nome, kind: tipo === "casa" ? "casa" : "academia", address: endereco.trim() || null, lat: ponto?.lat ?? null, lng: ponto?.lng ?? null, equipment: [...base.equipment], busyHours: [], weekdays: dias });
    if (filaGravada()) r.limpar(); depois(g.id); toast("Lugar criado"); go(href("academias", [g.id]));
  }} />
  </>;
}
