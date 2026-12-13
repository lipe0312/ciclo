// #62/#373 Textos legais, abertos sem sessão (o convite linka para cá antes do cadastro): #termos, #privacidade, #termos/saude
// (Aviso de saúde) e #termos/medicao (Medição e cookies). O texto vem de docs/legal/*.md (gerado em textos.gerado.ts, com versão,
// data e SHA-256); aqui só vira elemento Preact, que escapa todo texto (nada de HTML solto). O controlador (nome e e-mail de
// contato) vem do servidor (/auth/legal; o e-mail é o CONTATO_EMAIL, nunca do repositório). Termos/Privacidade abaixo também
// aparecem dentro da etapa de aceite do cadastro.
import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import type { Route } from "../../lib/roteador/index.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import "../entrar/entrar.css";
import "./legal.css";
import { LEGAIS } from "./textos.gerado.ts";
import type { Bloco, DocId, DocTexto, Inline } from "./tipos.ts";

interface Controlador { nome: string | null; email: string | null }
interface Legal { controlador: Controlador; versoes: Record<string, string> }
const dataBR = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
const doc = (id: DocId) => LEGAIS.find((d) => d.id === id) as DocTexto;

function Ins({ c, ctl }: { c: Inline[]; ctl?: Controlador | null }) {
  return <>{c.map((n, i): ComponentChildren => {
    if (n.k === "t") return n.v;
    if (n.k === "b") return <b key={i}><Ins c={n.c} ctl={ctl} /></b>;
    if (n.k === "c") return <code key={i}>{n.v}</code>;
    if (n.k === "a") return n.href.startsWith("#")
      ? <a key={i} class="link44 tx" href={n.href}>{n.v}</a>
      : <a key={i} class="link44 tx" href={n.href} target="_blank" rel="noopener noreferrer">{n.v}</a>;
    if (n.v === "CONTROLADOR") return ctl?.nome ?? "quem administra este app";
    return ctl?.email ? <a key={i} class="link44 tx" href={`mailto:${ctl.email}`}>{ctl.email}</a> : "quem te convidou";
  })}</>;
}

function Corpo({ d, b, ctl }: { d: DocTexto; b: Bloco; ctl?: Controlador | null }) {
  if (b.k === "h2") return <h2 id={`${d.id}-${b.id}`} tabIndex={-1}>{b.t}</h2>;
  if (b.k === "p") return <p><Ins c={b.c} ctl={ctl} /></p>;
  if (b.k === "q") return <blockquote class="legal-destaque"><Ins c={b.c} ctl={ctl} /></blockquote>;
  if (b.k === "ul") return <ul>{b.li.map((li, i) => <li key={i}><Ins c={li} ctl={ctl} /></li>)}</ul>;
  if (b.k === "ol") return <ol>{b.li.map((li, i) => <li key={i}><Ins c={li} ctl={ctl} /></li>)}</ol>;
  return <div class="legal-tab" role="table">
    <div class="legal-tr legal-th" role="row">{b.cab.map((h) => <span key={h} role="columnheader">{h}</span>)}</div>
    {b.linhas.map((r, i) => <div class="legal-tr" role="row" key={i}>{r.map((c, j) => <span key={j} role="cell" data-rotulo={b.cab[j]}><Ins c={c} ctl={ctl} /></span>)}</div>)}
  </div>;
}

/** Só o texto (usado dentro do cadastro, na etapa de aceite). */
export function Documento({ id, controlador }: { id: DocId; controlador?: Controlador | null }) {
  const d = doc(id);
  return <div class="legal-txt">
    <p class="tiny sub">Versão de {dataBR(d.versao)}</p>
    <ul class="legal-resumo" aria-label="Resumo">{d.resumo.map((r, i) => <li key={i}><Ins c={r} ctl={controlador} /></li>)}</ul>
    {d.blocos.map((b, i) => <Corpo key={i} d={d} b={b} ctl={controlador} />)}
  </div>;
}
export const Termos = () => <Documento id="termos" />;
export const Privacidade = ({ controlador }: { controlador?: Controlador | null }) => <Documento id="privacidade" controlador={controlador} />;

const docDaRota = (r: Route): DocId => r.screen === "privacidade" ? "privacidade" : r.parts[0] === "saude" ? "saude" : r.parts[0] === "medicao" ? "medicao" : "termos";
const irPara = (id: string) => { const el = document.getElementById(id); if (!el) return; el.scrollIntoView({ block: "start" }); el.focus({ preventScroll: true }); };

export default function Legal({ route }: { route: Route }) {
  const id = docDaRota(route);
  const d = doc(id);
  const [legal, setLegal] = useState<Legal | null>(null);
  useEffect(() => { if (SERVER) api<Legal>("GET", "/auth/legal").then(setLegal).catch(() => setLegal(null)); }, []);
  useEffect(() => { scrollTo(0, 0); }, [id]);
  const ctl = legal?.controlador;
  const voltar = () => { if (history.length > 1) history.back(); else location.hash = "#entrar"; };
  return <div class="entrar legal">
    <div class="brand entrar-brand">Myko Health</div>{/* troque por <Marca cls="entrar-brand" /> (lib/marca) quando o componente chegar à main */}
    <nav class="legal-abas" aria-label="Documentos">
      {LEGAIS.map((x) => <a key={x.id} class="legal-aba" href={x.rota} aria-current={x.id === id ? "page" : undefined}>{x.curto}</a>)}
    </nav>
    <h1>{d.titulo}</h1>
    <p class="tiny sub">Versão de {dataBR(d.versao)} · em vigor desde {dataBR(d.vigor)}</p>
    <section class="legal-resumo-box" aria-labelledby="legal-resumo-t">
      <h2 id="legal-resumo-t">Em 5 linhas</h2>
      <ul>{d.resumo.map((r, i) => <li key={i}><Ins c={r} ctl={ctl} /></li>)}</ul>
    </section>
    <nav class="legal-indice" aria-label="Neste documento">
      <h2>Neste documento</h2>
      <ol>{d.blocos.flatMap((b) => b.k === "h2" ? [b] : []).map((h) =>
        <li key={h.id}><button type="button" class="legal-ancora" onClick={() => irPara(`${d.id}-${h.id}`)}>{h.t}</button></li>)}</ol>
    </nav>
    <div class="legal-txt">{d.blocos.map((b, i) => <Corpo key={i} d={d} b={b} ctl={ctl} />)}</div>
    <details class="legal-hash cad-doc">
      <summary>Código do texto (para conferência)</summary>
      <div>
        <p class="small">Este é o código (SHA-256) do texto desta versão. Se uma letra mudar, o código muda e a versão também. O aceite guarda este código.</p>
        <p class="legal-cod"><code>{d.hash}</code></p>
      </div>
    </details>
    <nav class="legal-nav" aria-label="Voltar">
      <a class="link44" href="#seguranca">Ver a página de segurança</a>
      <button type="button" class="btn" onClick={voltar}><Icon id="back" />Voltar</button>
    </nav>
  </div>;
}
