// Academias (Mais → Academias): lugares onde você treina (academia, casa, hotel), cada um com tipo, endereço e ponto no mapa;
// criar/editar pelo passo a passo, apagar com confirmação (reatribuindo os dias) e a página de cada aparelho com a sua mídia.
// Rotas: #academias · #academias/novo · #academias/<id> · #academias/<id>/editar · #academias/<id>/local (#79: só o mapa) · #academias/<id>/aparelho/<aparelho>
import { C, S, commit } from "../../lib/store/index.ts";
import type { Gym } from "../../lib/store/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { go, href } from "../../lib/roteador/index.ts";
import type { Route } from "../../lib/roteador/index.ts";
import { closeSheet, openSheet, SheetHead } from "../../lib/folha/index.tsx";
import { DOW_NM } from "../../lib/util.ts";
import { FotoAparelho } from "../../lib/grade-aparelhos/index.tsx";
import { apagarLugar, diasDoLugar, kindNm, midiaDoAparelho } from "../../lib/lugares/index.ts";
import { PassoAPasso } from "./passos.tsx";
import { AssistenteAcademias } from "./assistente.tsx";
import { assistenteVisto } from "../../lib/mini-assistente/index.tsx";
import { Mapa, linkMapa } from "./mapa.tsx";
import { useEnvio } from "../../lib/autorizacao/aviso.tsx";
import { PaginaAparelho } from "./aparelho.tsx";
import { OfertaRefazer, antesDoPrimeiro } from "./refazer.tsx";
import "./academias.css";
import { Estado } from "../../lib/aviso/index.tsx";
import { textoDoErro } from "../../lib/aviso/texto.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Painel } from "../../lib/ui/painel.tsx";
import { BotaoPerigo } from "../conta/dois-toques.tsx";

export { PassoAPasso } from "./passos.tsx";

const dias = (id: string) => diasDoLugar(id).map((d) => DOW_NM[C.DOWS.indexOf(d)]).join(", ");

// ---------- apagar (com confirmação e reatribuição de dias) ----------
let destino: string | null = null, apagando = false;
function Apagar({ g }: { g: Gym }) {
  const dd = diasDoLugar(g.id), outros = S.gyms.filter((x) => x.id !== g.id), n = S.gymMedia.filter((m) => m.gymId === g.id).length;
  const falta = dd.length > 0 && outros.length > 0 && !destino;
  return <>
    <SheetHead kicker="Apagar lugar" title={`Apagar ${g.name}?`} />
    <p class="small" style="margin:10px 0">{n ? `As ${n} mídia(s) deste lugar vão para a lixeira e somem de vez em 30 dias.` : "Este lugar não tem mídia guardada."} Os treinos já feitos continuam no histórico.</p>
    {dd.length > 0 && (outros.length
      ? <fieldset class="lug-dest"><legend class="f">Você vai nestes dias: {dias(g.id)}. Para qual lugar mudar?</legend>
        {outros.map((o) => <label key={o.id} class="lug-radio"><input type="radio" name="destino" checked={destino === o.id} onChange={() => { destino = o.id; commit(); }} /><span>{o.name}<span class="tiny sub"> · {kindNm(o.kind)}</span></span></label>)}</fieldset>
      : <Dica estado="atencao" texto>Não há outro lugar: os dias ({dias(g.id)}) ficam sem lugar padrão.</Dica>)}
    <div class="lug-apagar-a">
      <BotaoPerigo rotulo={<><Icon id="x" />{apagando ? "Apagando…" : "Apagar"}</>} armado="Toque de novo para apagar" aviso="Apaga o lugar de vez. Toque de novo em 3 s." nome={`Apagar ${g.name}`} disabled={falta || apagando}
        onConfirmar={async () => {
          apagando = true; commit();
          try { await apagarLugar(g.id, dd.length ? destino : null); closeSheet(); toast("Lugar apagado"); go(href("academias")); }
          catch (e: any) { toast(textoDoErro(e, "Não consegui apagar"), "erro"); }
          finally { apagando = false; commit(); }
        }} />
      <Botao onClick={closeSheet}>Cancelar</Botao></div>
    {falta && <p class="tiny sub" style="margin-top:8px">Escolha para qual lugar os dias vão.</p>}
  </>;
}
const abrirApagar = (g: Gym) => { destino = null; apagando = false; openSheet(() => <Apagar g={g} />); };

/** #79 Sem ponto: "Definir local no mapa"; com ponto: "Mudar local". Abre direto o passo do mapa. */
function BotaoLocal({ g, temPonto }: { g: Gym; temPonto: boolean }) {
  const rotulo = temPonto ? "Mudar local" : "Definir local no mapa";
  return <Botao v="texto" href={href("academias", [g.id, "local"])} aria-label={`${rotulo}: ${g.name}`}><Icon id="target" />{rotulo}</Botao>;
}

// ---------- lista ----------
function Lista() {
  const vazia = S.gyms.length === 0, comMapa = useEnvio("mapa")?.estado === "ok"; // #625 o link leva o ponto ao OpenStreetMap
  return <>
    <div class="row between start"><div><p class="kicker">Onde você treina</p><h1 style="margin-bottom:14px">Academias</h1></div>
      {!vazia && <Botao v="pri" href={href("academias", ["novo"])}><Icon id="plus" />Novo lugar</Botao>}</div>
    {vazia && <Estado tipo="vazio" titulo="Nenhum lugar ainda" acao={{ label: "Cadastrar um lugar", href: href("academias", ["novo"]) }}>Cadastre onde você treina para o app montar o treino com os aparelhos certos.</Estado>}
    <ul class="lug-lista" aria-label="Seus lugares">{S.gyms.map((g) => {
      const ponto = g.lat != null && g.lng != null ? { lat: g.lat, lng: g.lng } : null, d = dias(g.id);
      return <Cartao tag="li" key={g.id} cls="lug-card">
        <Linha alta href={href("academias", [g.id])} icone="gym" titulo={g.name}
          sub={<>{kindNm(g.kind)} · {g.equipment.length} aparelho(s){d ? ` · ${d}` : ""}<br />{g.address || (ponto ? "Ponto marcado no mapa" : "Sem endereço")}</>} />
        <div class="lug-card-a">
          {ponto && comMapa && <Botao v="texto" href={linkMapa(ponto)} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${g.name} no mapa (nova aba)`}><Icon id="target" />Mapa</Botao>}
          <BotaoLocal g={g} temPonto={!!ponto} /></div>
      </Cartao>;
    })}</ul>
  </>;
}

// ---------- página do lugar ----------
function Lugar({ g }: { g: Gym }) {
  const ponto = g.lat != null && g.lng != null ? { lat: g.lat, lng: g.lng } : null, d = dias(g.id);
  const eqs = C.EQUIPMENT.filter((e) => g.equipment.includes(e.id));
  const comMapa = useEnvio("mapa")?.estado === "ok"; // #625
  return <>
    <div class="row between start lug-cab">
      <div class="lug-tit"><p class="kicker">{kindNm(g.kind)}</p><h1>{g.name}</h1>
        <p class="sub">{g.address || "Sem endereço"}</p></div>
      <Botao href={href("academias", [g.id, "editar"])}><Icon id="edit" />Editar</Botao></div>
    <OfertaRefazer gymId={g.id} nome={g.name} />
    <div class={`lug-grade${ponto ? (eqs.length >= 5 ? "" : " compacta") : " sem-mapa"}`}>
      <Painel cls="lug-a-mapa" titulo="No mapa" acoes={ponto ? <>{comMapa && <Botao href={linkMapa(ponto)} target="_blank" rel="noopener noreferrer"><Icon id="target" />Abrir no OpenStreetMap</Botao>}<BotaoLocal g={g} temPonto /></> : <BotaoLocal g={g} temPonto={false} />}>
        {ponto ? <Mapa ponto={ponto} rotulo={`Mapa com a localização de ${g.name}`} /> : <p class="small sub">Sem ponto marcado no mapa.</p>}</Painel>
      <Painel cls="lug-a-rotina" titulo="Rotina">
        <dl class="refs"><div><dt>Dias</dt><dd>{d || "—"}</dd></div><div><dt>Lota</dt><dd>{g.busyHours.length ? g.busyHours.map((h) => h.replace("-", "–") + "h").join(", ") : "—"}</dd></div></dl></Painel>
      <Painel cls="lug-a-aps" titulo={<>Aparelhos <span class="badge num">{eqs.length}</span></>}>
        <p class="small sub" style="margin:0 0 var(--sp-2)">Toque em um aparelho para ver os exercícios que usam.</p>
        {eqs.length ? <nav class="lug-aps" aria-label="Aparelhos">{eqs.map((e) => { const n = midiaDoAparelho(g.id, e.id).length; return <Linha key={e.id} cls="lug-ap" href={href("academias", [g.id, "aparelho", e.id])}
          icone={<FotoAparelho eq={e} w={64} h={48} />} titulo={e.nm} sub={C.MIDIA_APARELHO_ATIVA && n > 0 ? `${n} mídia(s)` : undefined} />; })}</nav>
          : <p class="small sub">Nenhum aparelho marcado. <a class="link44 tx" href={href("academias", [g.id, "editar"])}>Marcar aparelhos</a></p>}</Painel>
    </div>
    <div class="lug-fim"><Botao v="perigo" onClick={() => abrirApagar(g)}><Icon id="x" />Apagar este lugar</Botao></div></>;
}

export default function Academias({ route }: { route?: Route }) {
  const [a, b, c] = route?.parts ?? [];
  if (a === "novo") { const depois = antesDoPrimeiro(); return <PassoAPasso key="novo" onDone={(g) => { depois(g.id); go(href("academias", [g.id])); }} onCancel={() => go(href("academias"))} />; }
  if (a) {
    const g = S.gyms.find((x) => x.id === a);
    if (!g) return <Estado tipo="vazio" titulo="Lugar não encontrado" acao={{ label: "Ver lugares", href: href("academias") }} />;
    if (b === "local") return <PassoAPasso key={`${g.id}-local`} inicial={g} so="mapa" onDone={() => go(href("academias", [g.id]))} onCancel={() => go(href("academias", [g.id]))} />;
    if (b === "editar") return <PassoAPasso key={g.id} inicial={g} onDone={() => go(href("academias", [g.id]))} onCancel={() => go(href("academias", [g.id]))} />;
    if (b === "aparelho" && c) return <PaginaAparelho gym={g} eqId={c} />;
    return <Lugar g={g} />;
  }
  // 1ª vez: mini-assistente (#41); "Fazer manual" marca como visto e mostra a lista de sempre
  if (!assistenteVisto("academias")) return <AssistenteAcademias onManual={commit} />;
  return <Lista />;
}
