// #679 Clipe do exercício: o único lugar que desenha o movimento. Recebe o ID e resolve tema, formato (WebM, MP4 de reserva) e capa.
// Só baixa e toca quando está visível; com "reduzir movimento" fica a capa com um botão. Sem clipe, sai a `reserva` de quem chamou.
// `MiniClipe` é a mesma figura em miniatura, nas listas, antes de abrir o exercício.
import * as C from "@ciclo/core";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { BotaoIcone } from "../ui/botao.tsx";
import { DEFAULT_SUB } from "../mapa-musculos/index.tsx";
import { SemFoto } from "../sem-foto/index.tsx";
import { useArquivos, type Arquivos, type Tema } from "./dados.ts";
import "./clipe.css";

export { carregarClipes } from "./dados.ts";

const REDUZ = "(prefers-reduced-motion: reduce)";
const temaDaTela = (): Tema => (document.documentElement.getAttribute("data-modo") === "claro" ? "claro" : "escuro");

/** O que o <html> diz (modo da tela, folha aberta), acompanhando a troca. */
function useDoHtml<T>(ler: () => T, atributo: string): T {
  const [v, set] = useState(ler);
  useEffect(() => {
    if (typeof MutationObserver !== "function") return;
    const o = new MutationObserver(() => set(ler));
    o.observe(document.documentElement, { attributes: true, attributeFilter: [atributo] });
    set(ler);
    return () => o.disconnect();
  }, []);
  return v;
}
const folhaAberta = () => document.documentElement.classList.contains("folha-on");

function useReduzir() {
  const [reduz, set] = useState(() => matchMedia(REDUZ).matches);
  useEffect(() => {
    const m = matchMedia(REDUZ), f = () => set(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return reduz;
}

/** #743 App na tela? Bloqueado ou em outro app, o clipe para (o sistema nem sempre o retoma sozinho). */
function useNaFrente() {
  const [v, set] = useState(() => !document.hidden);
  useEffect(() => {
    const f = () => set(!document.hidden);
    document.addEventListener("visibilitychange", f);
    f();
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  return v;
}

/** Texto alternativo: o exercício e a porção em destaque (a cabeça, quando a porção ainda não a diz). */
export function descricaoDoClipe(id: string) {
  const it = C.CATALOG_BY_ID[id];
  if (!it) return "Movimento do exercício";
  if (it.type !== "forca") return `Movimento de ${it.nm}`;
  const partes = (it.subMuscles?.length ? it.subMuscles : DEFAULT_SUB[it.m]).map((s) => C.SUB_MUSCLES[s].nm.replace(" · ", ", ").toLowerCase()).join(" e ");
  const cabeca = it.cabeca && !partes.includes("cabeça") ? `, mais a cabeça ${it.cabeca}` : "";
  return `Movimento de ${it.nm}, com destaque em ${partes}${cabeca}`;
}

/** #677 A frase que separa as variações parecidas, junto do "como fazer". */
export const OQueMuda = ({ frase }: { frase?: string }) => (frase ? <p class="small clipe-muda"><b>O que muda:</b> {frase}</p> : null);

/** Na miniatura não há botão nem descrição: o toque é da linha e o nome já está ao lado. */
type Mini = { anima: boolean; coberto: boolean };

export function Clipe({ id, tardio = false, legenda = false, reserva = null, mini }: {
  id: string;
  /** o lugar tem tamanho fixo: o clipe pode chegar depois sem empurrar nada */
  tardio?: boolean;
  /** aviso curto embaixo */
  legenda?: boolean;
  /** o que fica quando não há clipe */
  reserva?: ComponentChildren;
  /** só o `MiniClipe` usa */
  mini?: Mini;
}) {
  const a = useArquivos(id, useDoHtml(temaDaTela, "data-modo"), tardio), chave = a?.webm ?? a?.mp4 ?? a?.webp;
  const [quebrado, setQuebrado] = useState<string>();
  if (!a || !chave || chave === quebrado) return <>{reserva}</>;
  return <Tela key={chave} a={a} alt={descricaoDoClipe(id)} legenda={legenda} mini={mini} onErro={() => setQuebrado(chave)} />;
}

/** O clipe na lista, antes de abrir o exercício. O lugar tem tamanho fixo (`size`, ou a classe `cls`): sem clipe fica o ícone.
 *  `anima` só em lista curta, como a do treino; lista longa mostra a capa (3 KB, contra 36 KB do vídeo). `coberto`: há um cartão na frente. */
export function MiniClipe({ id, cls, size = 56, icon, anima = false, coberto = false }: { id: string; cls?: string; size?: number; icon?: string; anima?: boolean; coberto?: boolean }) {
  return <span class={`clipe-mini${cls ? ` ${cls}` : ""}`} style={cls ? undefined : `width:${size}px;height:${size}px`} aria-hidden="true">
    <Clipe id={id} tardio mini={{ anima, coberto }} reserva={<SemFoto size={size} icon={icon} />} /></span>;
}

function Tela({ a, alt, legenda, mini, onErro }: { a: Arquivos; alt: string; legenda: boolean; mini?: Mini; onErro: () => void }) {
  const caixa = useRef<HTMLDivElement>(null), video = useRef<HTMLVideoElement>(null);
  const reduz = useReduzir(), folha = useDoHtml(folhaAberta, "class"), naFrente = useNaFrente();
  const parada = !!mini && (!mini.anima || reduz || document.documentElement.getAttribute("data-graf") === "eco"); // miniatura só com a capa
  const fontes = ([[a.webm, "video/webm"], [a.mp4, "video/mp4"]] as const).filter(([src]) => src);
  // capa e vídeo falham cada um por si: a reserva só entra quando não sobrou nenhum
  const [semCapa, setSemCapa] = useState(!a.webp), [semVideo, setSemVideo] = useState(!fontes.length);
  const [naTela, setNaTela] = useState(false), [visto, setVisto] = useState(false), [comQuadro, setComQuadro] = useState(false);
  /** a escolha no botão (null = o padrão) e a recusa do aparelho em tocar sozinho (economia de energia) */
  const [escolha, setEscolha] = useState<boolean | null>(null), [recusou, setRecusou] = useState(false);
  const toca = !parada && !mini?.coberto && (escolha ?? (!reduz && !recusou));
  useEffect(() => { if (semCapa && (semVideo || parada)) onErro(); }, [semCapa, semVideo, parada]);

  useEffect(() => {
    const ver = (v: boolean) => { setNaTela(v); if (v) setVisto(true); };
    if (!caixa.current || typeof IntersectionObserver !== "function") return ver(true);
    const io = new IntersectionObserver((es) => ver(!!es[es.length - 1]?.isIntersecting), { threshold: 0.2 });
    io.observe(caixa.current);
    return () => io.disconnect();
  }, []);

  const tocar = () => { const v = video.current; if (!v) return; v.muted = true; void v.play?.()?.catch((e) => { if (e?.name === "NotAllowedError") { setRecusou(true); setEscolha(null); /* o botão volta a dizer "Tocar" */ } }); };
  // com uma folha na frente, só toca o clipe que está dentro dela (o observador de cima não enxerga o que cobre)
  useEffect(() => { if (naFrente && naTela && toca && !(folha && !caixa.current?.closest(".sheet"))) tocar(); else video.current?.pause?.(); }, [naTela, toca, visto, folha, naFrente]);
  // o play sai no próprio toque: com economia de energia o aparelho só aceita assim
  const alternar = () => { setEscolha(!toca); setRecusou(false); if (toca) video.current?.pause?.(); else tocar(); };

  return <div class="clipe">
    <div class="clipe-tela" ref={caixa}>
      <div class="clipe-img" {...(mini ? {} : { role: "img", "aria-label": alt })}>
        {visto && !semCapa && <img src={a.webp} alt="" decoding="async" onError={() => setSemCapa(true)} />}
        {visto && !semVideo && !parada && <video ref={video} class={comQuadro ? "on" : ""} muted loop playsInline preload="none" tabIndex={-1} aria-hidden="true" onPlaying={() => setComQuadro(true)}>
          {/* só o erro da última fonte conta: antes dele o navegador ainda tenta a seguinte */}
          {fontes.map(([src, type], i) => <source key={src} src={src} type={type} onError={i === fontes.length - 1 ? () => setSemVideo(true) : undefined} />)}
        </video>}
      </div>
      {!mini && (reduz || recusou || escolha !== null) && !semVideo && <BotaoIcone cls="clipe-tocar" rotulo={toca ? "Pausar o clipe" : "Tocar o clipe"} icone={toca ? "pause" : "play"} onClick={alternar} />}
    </div>
    {legenda && <p class="tiny sub clipe-aviso">Mostra a ideia geral do movimento.</p>}
  </div>;
}
