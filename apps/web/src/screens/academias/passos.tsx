// Cadastro de um lugar em passos curtos (estilo quiz): nome e tipo → mapa → aparelhos → horários que lota → dias da semana.
// Componente reutilizável: a tela Academias usa para criar e editar; os Primeiros passos podem montar o mesmo (`PassoAPasso`).
import { useState } from "preact/hooks";
import { AvisoRascunho, useRascunho } from "../../lib/store/aviso-rascunho.tsx";
import { C } from "../../lib/store/index.ts";
import type { Gym } from "../../lib/store/index.ts";
import { Chip, Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { EQ_CATS, GradeAparelhos } from "../../lib/grade-aparelhos/index.tsx";
import { DOW, DOW_NM } from "../../lib/util.ts";
import { S } from "../../lib/store/index.ts";
import { kindNm, lugarDoDia, rascunhoDe, salvarLugar } from "../../lib/lugares/index.ts";
import { filaGravada } from "../../lib/api/index.ts";
import type { LugarRascunho } from "../../lib/lugares/index.ts";
import { SeletorDeLocal } from "./mapa.tsx";
import { classePulso, pararPulso } from "../../lib/pulso/index.ts";
import "./academias.css";
import { textoDoErro } from "../../lib/aviso/texto.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Barra } from "../../lib/ui/barra.tsx";
import { Dica } from "../../lib/ui/dica.tsx";

/** #63 Nenhum aparelho vem marcado de fábrica (a pessoa marca o que tem; "Academia completa" marca tudo de uma vez). */
const PRESET: Record<C.PlaceKind, string[]> = { academia: [], casa: [], hotel: [] };
const nomePadrao = (k: C.PlaceKind) => (k === "academia" ? `Academia ${S.gyms.filter((g) => (g.kind ?? "academia") === "academia").length + 1}` : kindNm(k));

export interface PassoProps {
  /** Lugar a editar; ausente = lugar novo. */
  inicial?: Gym | null;
  onDone: (g: Gym) => void;
  onCancel?: () => void;
  /** #79 "Definir local no mapa": abre só o passo do mapa da edição (não o cadastro inteiro). */
  so?: "mapa";
}

export function PassoAPasso({ inicial, onDone, onCancel, so }: PassoProps) {
  const editar = !!inicial;
  const [busy, setBusy] = useState(false), [cat, setCat] = useState("todos");
  const id = inicial?.id ?? null;
  // #739 o formulário fica no rascunho da conta até salvar ou cancelar; na edição, só volta se o lugar salvo ainda for o mesmo
  const salvo = rascunhoDe(inicial ?? undefined);
  const base = { i: 0, auto: !editar, d: editar ? salvo : { ...salvo, name: nomePadrao(salvo.kind) } };
  const r = useRascunho(`acad:${id ?? "novo"}${so ? `:${so}` : ""}`, base, editar ? salvo : "",
    ({ d: { address: _a, lat: _l, lng: _g, ...d }, ...v }) => ({ ...v, d })); // endereço e ponto podem ser a casa: só na memória
  const { i, d, auto } = r.v; // auto: nome ainda é o sugerido (muda junto com o tipo)
  const setI = (n: number) => r.muda({ i: n });
  const set = (p: Partial<LugarRascunho>) => { pararPulso(); r.muda({ d: { ...r.atual.current.d, ...p } }); };
  const cancelar = () => { r.limpar(); onCancel?.(); };

  const PASSOS = [
    { id: "nome", title: "Como se chama o lugar?", sub: "Pode ser a academia, a sua casa ou um hotel de viagem.", ok: d.name.trim().length > 0 && d.name.trim().length <= C.PLACE_NAME_MAX, tela: () => <>
      <span class="f">Tipo</span>
      <Seg opts={C.PLACE_KINDS.map((k) => [k, kindNm(k)] as [C.PlaceKind, string])} value={d.kind} label="Tipo do lugar" onPick={(k) => {
        set({ kind: k, ...(auto ? { name: nomePadrao(k) } : {}), ...(editar ? {} : { equipment: [...PRESET[k]] }) });
      }} />
      <div style="margin-top:18px"><label class="f" for="lug-nome">Nome</label>
        <input id="lug-nome" class="input" value={d.name} maxLength={C.PLACE_NAME_MAX} autocomplete="off" onInput={(e) => { r.muda({ auto: false }); set({ name: e.currentTarget.value }); }} />
        <p class="tiny sub" style="margin-top:4px">{d.name.length} de {C.PLACE_NAME_MAX} letras</p></div>
      <span class="ap-box lug-kind"><img class="ap-img" src={`/img/ap/lugar-${d.kind}.svg`} alt={kindNm(d.kind)} loading="lazy" width={160} height={120} /></span></> },
    { id: "mapa", title: "Onde fica?", sub: "Marque o ponto ou escreva o endereço. Dá para pular.", ok: true, tela: () =>
      <SeletorDeLocal ponto={d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : null} endereco={d.address ?? ""}
        onChange={(p, end) => set({ lat: p?.lat ?? null, lng: p?.lng ?? null, address: end || null })} /> },
    { id: "aparelhos", title: "O que tem aí?", sub: d.kind === "hotel" ? "Hotel começa vazio: marque só o que você viu." : "Toque nos aparelhos que existem. “Academia completa” marca tudo.", ok: true, tela: () => <>
      <div class="row wrapx" style="gap:10px"><span class="badge num">{d.equipment.length} de {C.EQUIPMENT.length}</span>
        <Botao onClick={() => set({ equipment: C.EQUIPMENT.map((e) => e.id) })}>Academia completa</Botao>
        <Botao onClick={() => set({ equipment: [] })}>Limpar</Botao></div>
      <div class="chips" style="margin:12px 0">{EQ_CATS.filter(([k]) => k === "todos" || C.EQUIPMENT.some((e) => e.cat === k)).map(([k, n]) => <Chip key={k} on={cat === k} onClick={() => setCat(k)}>{n}</Chip>)}</div>
      <GradeAparelhos selected={d.equipment} cat={cat} onToggle={(e) => set({ equipment: d.equipment.includes(e) ? d.equipment.filter((x) => x !== e) : [...d.equipment, e] })} /></> },
    { id: "lota", soAcademia: true, title: "Quando costuma lotar?", sub: "O app evita aparelhos disputados nesses horários. Se não sabe, pule.", ok: true, tela: () => <>
      <div class="chips">{C.BUSY_SLOTS.map((h) => <Chip key={h} on={d.busyHours.includes(h)} onClick={() => set({ busyHours: d.busyHours.includes(h) ? d.busyHours.filter((x) => x !== h) : [...d.busyHours, h] })}>{h.replace("-", "–")}h</Chip>)}</div>
      <p class="small sub" style="margin-top:10px">{d.busyHours.length ? "Marcado: " + d.busyHours.map((h) => h.replace("-", "–") + "h").join(", ") : "Nenhum horário marcado."}</p></> },
    { id: "dias", title: "Em quais dias você vai lá?", sub: "É o lugar padrão desses dias. Cada dia tem um lugar só; dá para trocar no dia.", ok: true, tela: () => {
      const outros = DOW.map((x, k) => ({ x, k, de: d.weekdays.includes(x as C.Dow) ? lugarDoDia(x, id ?? undefined) : null })).filter((o) => o.de);
      return <>
        <div class="chips">{DOW.map((x, k) => <button type="button" key={x} class="chip tall" aria-pressed={d.weekdays.includes(x as C.Dow)} onClick={() => set({ weekdays: C.DOWS.filter((w) => (w === x ? !d.weekdays.includes(w) : d.weekdays.includes(w))) })}>{DOW_NM[k]}</button>)}</div>
        {outros.length > 0 && <Dica estado="info" texto cls="dica-bloco">{outros.map((o) => `${DOW_NM[o.k]} era de ${o.de!.name}`).join("; ")}. Ao salvar, passa a ser deste lugar.</Dica>}
        {!d.weekdays.length && <p class="small sub" style="margin-top:10px">Nenhum dia marcado: o lugar fica disponível para escolher no dia.</p>}</>;
    } },
  ].filter((p) => (!(p as { soAcademia?: boolean }).soAcademia || d.kind === "academia") && (!so || p.id === so));

  const step = Math.min(i, PASSOS.length - 1), P = PASSOS[step], ultimo = step === PASSOS.length - 1;
  const pct = Math.round(((step + 1) / PASSOS.length) * 100);
  const salvar = async () => {
    setBusy(true);
    try { const g = await salvarLugar(id, d); if (filaGravada()) r.limpar(); toast(editar ? "Lugar atualizado" : "Lugar criado"); onDone(g); }
    catch (e: any) { toast(textoDoErro(e, "Não consegui salvar"), "erro"); }
    finally { setBusy(false); }
  };
  return <div class="pp lug-pp">
    <div class="pp-top"><Botao onClick={() => (step === 0 ? cancelar() : setI(step - 1))}><Icon id="back" />{step === 0 ? "Cancelar" : "Voltar"}</Botao>
      <span class="small sub num" aria-hidden="true">{step + 1} de {PASSOS.length}</span>
      {editar && !so ? <Botao v="texto" disabled={busy || !PASSOS[0].ok} onClick={salvar}>Salvar agora</Botao> : <span />}</div>
    <Barra pct={pct} rotulo="Progresso do cadastro" />
    <h1 class="pp-q">{P.title}</h1><p class="sub pp-sub">{P.sub}</p>
    {r.recuperado && <AvisoRascunho oQue={editar ? "mudanças" : "cadastro"} onDescartar={r.limpar} />}
    {/* #79 a tela é chamada como função: como <Tela /> (função nova a cada render) o input remontava e o teclado fechava */}
    <div class={`pp-body ${classePulso()}`}>{P.tela()}</div>
    <div class="pp-cta">{ultimo
      ? <Botao v="pri" grande cheio disabled={busy || !P.ok} onClick={salvar}><Icon id="check" />{busy ? "Salvando…" : so ? "Salvar local" : editar ? "Salvar alterações" : "Salvar lugar"}</Botao>
      : <Botao v="pri" grande cheio disabled={!P.ok} onClick={() => setI(step + 1)}>{P.id === "mapa" && d.lat == null ? "Pular" : "Continuar"}<Icon id="arrow" /></Botao>}
      {!P.ok && <p class="tiny sub" style="text-align:center;margin-top:6px">Dê um nome ao lugar (até {C.PLACE_NAME_MAX} letras).</p>}</div>
  </div>;
}
