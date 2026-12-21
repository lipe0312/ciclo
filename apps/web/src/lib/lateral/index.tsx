// #418 Botão de recolher a lateral do computador (D-02 §12.2), baixado à parte (orçamento de JS #64): os links da lateral
// vêm no pacote inicial (app.tsx) e o estado fica em <html data-lateral>, para o CSS mudar a largura sem esperar este arquivo.
// Botão de 44 px no topo, panel-left-close ↔ panel-left-open em crossfade com blur, aria-expanded; a escolha fica no aparelho.
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../ui/index.tsx";
import { Marca } from "../marca/index.tsx";
import { SERVER } from "../api/index.ts";
import { MAIS, PRINCIPAL } from "../../nav.ts";
import type { Dest } from "../../nav.ts";
import { CHAVE_LATERAL, alternar, lateralInicial, marcar } from "./regras.ts";
import type { EstadoLateral } from "./regras.ts";
import { BotaoIcone } from "../ui/botao.tsx";

type Flip = typeof import("./flip.ts");
const ler = () => { try { return localStorage.getItem(CHAVE_LATERAL); } catch { return null; } };
const reduz = () => !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const conteudo = () => document.querySelector<HTMLElement>(".main > .wrap");

export function BotaoLateral() {
  const [estado, setEstado] = useState<EstadoLateral>(() => { const e = lateralInicial(ler(), globalThis.innerWidth ?? 1280); marcar(e); return e; });
  const btn = useRef<HTMLButtonElement>(null);
  const flip = useRef<Promise<Flip> | null>(null);
  const antes = useRef<{ r: import("./flip.ts").Retrato; f: Flip } | null>(null);
  // alvo do último toque: dois toques seguidos (durante a espera do import ou dos nomes) alternam sobre ele, não sobre o estado de antes
  const alvo = useRef(estado);

  useLayoutEffect(() => {
    const a = antes.current; antes.current = null;
    const side = a && btn.current?.closest<HTMLElement>(".side");
    if (!a || !side) return;
    a.f.animar(side, conteudo(), a.r, estado === "aberta");
  }, [estado]);

  const tocar = async () => {
    const para = alternar(alvo.current); alvo.current = para;
    try { localStorage.setItem(CHAVE_LATERAL, para); } catch { /* sem armazenamento: vale até recarregar */ }
    // reduzir movimento: troca seca (nem baixa a animação)
    const side = reduz() ? null : btn.current?.closest<HTMLElement>(".side");
    const f = side ? await (flip.current ??= import("./flip.ts")).catch(() => null) : null;
    if (alvo.current !== para) return; // outro toque já pediu o contrário: ele decide
    if (f && side && para === "recolhida") await f.apagarNomes(side);
    if (alvo.current !== para) return;
    if (f && side) antes.current = { r: f.retratar(side, conteudo()), f };
    marcar(para); setEstado(para);
  };

  const aberta = estado === "aberta";
  return <BotaoIcone cls="side-btn" refEl={btn} aria-expanded={aberta} aria-controls="side-lista" rotulo="Menu lateral"
    onPointerDown={() => { if (!reduz()) flip.current ??= import("./flip.ts"); }} onClick={() => { void tocar(); }}>
    <span class="side-ic-par"><Icon id="panel-left-close" cls="ic-fecha" /><Icon id="panel-left-open" cls="ic-abre" /></span>
  </BotaoIcone>;
}

/** Item da lateral: o nome também vai no aria-label (recolhida, só o ícone aparece). */
const Item = ({ d, atual }: { d: Pick<Dest, "id" | "icon" | "nm">; atual: boolean }) =>
  <a href={`#${d.id}`} aria-current={atual ? "page" : undefined} aria-label={d.nm}><Icon id={d.icon} proprio /><span class="side-nm">{d.nm}</span></a>;
const Sep = () => <p class="side-sep kicker"><span class="side-nm">Mais</span></p>;

/** Conteúdo da lateral (o <nav class="side"> e o vidro ficam na casca). A conta de administração só tem a Conta. */
export function Lateral({ screen, adm }: { screen: string; adm: boolean }) {
  // #77 Semana é aba do Treino: a lateral marca Treino
  const cur = (id: string) => id === screen || (id === "treino" && screen === "semana");
  return <>
    <div class="side-topo"><Marca /><BotaoLateral /></div>
    <div class="side-lista" id="side-lista">
      {adm ? <Item d={{ id: "conta", icon: "key", nm: "Conta" }} atual={screen === "conta"} /> : <>
        {PRINCIPAL.map((d) => <Item key={d.id} d={d} atual={cur(d.id)} />)}
        <Sep />
        {MAIS.map((d) => <Item key={d.id} d={d} atual={cur(d.id)} />)}
      </>}
      {adm && <Sep />}
      <Item d={{ id: "mais", icon: "info", nm: "Sobre" }} atual={screen === "mais"} />
      <div class="foot side-nm">{SERVER ? "Dados no seu Cloudflare (D1/R2)." : "Demonstração: dados fictícios, salvos só neste navegador."}</div>
    </div>
  </>;
}
