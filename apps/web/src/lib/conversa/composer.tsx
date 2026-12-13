// #406 Composer compartilhado (Chat e Comida), D-03: vidro acima da pílula, "+" (atalhos da tela) à esquerda, campo de 16 px
// que cresce até ~5 linhas e, à direita, o microfone discreto que vira "enviar" quando há texto. Falar troca o campo por uma
// faixa de gravação (ondas, tempo e "Pronto"), sem tela cheia. Enter envia; Shift+Enter quebra a linha. O teclado do
// celular não cobre: com o visualViewport, o rodapé sobe. Texto sempre por JSX (escapado); nada de HTML.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../ui/index.tsx";
import { Mic } from "../voz/index.tsx";
import { acaoPrimaria, criarGeracao, focoDaConversa, formatarTempo } from "./regras.ts";
import "./conversa.css";

const LINHAS = 5;

function crescer(el: HTMLTextAreaElement | null) {
  if (!el || typeof getComputedStyle !== "function") return;
  el.style.height = "auto";
  if (!el.value) { el.style.height = ""; return; } // vazio: a altura do CSS (44 px)
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 22;
  el.style.height = `${Math.min(el.scrollHeight + 2, lh * LINHAS + 22)}px`;
}

/**
 * Teclado aberto: quanto o visualViewport encolheu embaixo. Só com o campo focado e acima de 80 px (barra de endereço e
 * zoom mexem uns pixels): o rodapé sobe para cima do teclado. Também publica a altura da barra inferior (--nav-h) e a do
 * rodapé (--cv-comp) no pai, para a última mensagem nunca ficar embaixo dele.
 */
function useTeclado(ref: { current: HTMLElement | null }) {
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const raiz = el.parentElement;
    const vv = (globalThis as { visualViewport?: VisualViewport }).visualViewport;
    const f = () => {
      const focado = !!document.activeElement && !!el.contains?.(document.activeElement);
      const kb = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
      const aberto = focado && kb >= 80;
      if (aberto) el.setAttribute("data-teclado", ""); else el.removeAttribute("data-teclado");
      el.style.setProperty("--teclado", `${aberto ? kb : 0}px`);
      const nav = document.querySelector?.(".bottom")?.getBoundingClientRect().height;
      if (raiz && nav) raiz.style.setProperty("--nav-h", `${Math.round(nav)}px`);
    };
    const medir = () => { const h = el.getBoundingClientRect?.().height; if (raiz && h) raiz.style.setProperty("--cv-comp", `${Math.round(h)}px`); };
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
    ro?.observe(el); medir();
    vv?.addEventListener("resize", f); vv?.addEventListener("scroll", f);
    el.addEventListener("focusin", f); el.addEventListener("focusout", f); f();
    return () => {
      ro?.disconnect();
      vv?.removeEventListener("resize", f); vv?.removeEventListener("scroll", f);
      el.removeEventListener("focusin", f); el.removeEventListener("focusout", f);
      raiz?.style.removeProperty?.("--cv-comp");
    };
  }, []);
}

function Fixo({ children }: { children?: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useTeclado(ref);
  return <div ref={ref} class="cv-rodape">{children}</div>;
}

/**
 * Rodapé fixo da conversa: sugestões (acima) e composer, juntos, acima da pílula. Um foco por vez: com um cartão em
 * edição (`editando` > 0), os dois saem. `sugestoes` entra só com texto vazio (a regra está em `focoDaConversa`).
 */
export function RodapeConversa({ editando, temTexto = false, sugestoes, children }: { editando: number; temTexto?: boolean; sugestoes?: ComponentChildren; children?: ComponentChildren }) {
  const foco = focoDaConversa({ editando, temTexto });
  if (!foco.composer) return null;
  return <Fixo>{foco.sugestoes && sugestoes}{children}</Fixo>;
}

export interface Atalho { id: string; rotulo: string; icone: string; onEscolher: () => void }

export interface PropsComposer {
  valor: string; onValor: (v: string) => void; onEnviar: () => void;
  /** Rótulo do campo (leitor de tela): o campo não tem rótulo visível. */ rotuloCampo: string;
  placeholder?: string; maxLength?: number;
  /** Os atalhos do "+" nesta tela (Chat: anexar; Comida: refeições salvas, foto). Sem atalhos, sem o "+". */ atalhos?: readonly Atalho[];
  rotuloAtalhos?: string;
  /** Enviando: o botão fica esperando (sem enviar duas vezes). */ ocupado?: boolean;
  /** Cada incremento leva o foco ao campo (ex.: tocou numa sugestão). */ foco?: number;
  /** Saiu do campo (o Chat guarda o rascunho aqui). */ onBlur?: () => void;
  /** Linhas extras acima do campo (anexo, "mandar para a rotina"). */ acima?: ComponentChildren;
}

export function Composer({ valor, onValor, onEnviar, rotuloCampo, placeholder = "Mensagem", maxLength, atalhos = [], rotuloAtalhos = "Atalhos", ocupado = false, foco = 0, acima, onBlur }: PropsComposer) {
  const campo = useRef<HTMLTextAreaElement>(null);
  const micRef = useRef<HTMLSpanElement>(null);
  const [txt, setTxt] = useState(valor);
  const [voz, setVoz] = useState("");
  const [menu, setMenu] = useState(false);
  const [seg, setSeg] = useState(0);
  const gravando = /^(Ouvindo|Pedindo|Transcrevendo)/.test(voz);
  const ouvindo = /^(Ouvindo|Pedindo)/.test(voz);
  const acao = acaoPrimaria({ temTexto: txt.trim().length > 0, gravando });
  const mudar = (v: string) => { setTxt(v); onValor(v); };
  // transcrição pendente (Whisper demora): só vale para a fala que começou nesta geração; enviar ou desmontar invalida
  const gen = useRef(criarGeracao());
  const fala = useRef(0);
  useEffect(() => () => gen.current.invalidar(), []);
  const doMic = (v: string) => { if (gen.current.vale(fala.current)) mudar(v); };
  const status = (s: string) => { if (/^(Ouvindo|Pedindo)/.test(s)) fala.current = gen.current.atual(); setVoz(s === "Toque para falar" ? "" : s); };
  useEffect(() => { setTxt(valor); }, [valor]); // o pai mudou o texto (sugestão, "Fale com a IA", envio limpou)
  useEffect(() => { crescer(campo.current); }); // a cada desenho: digitar não re-renderiza o pai, então o "antes" do envio não é confiável
  useEffect(() => { if (foco) campo.current?.focus(); }, [foco]);
  useEffect(() => {
    if (!ouvindo) { setSeg(0); return; }
    const t0 = Date.now(), id = setInterval(() => setSeg(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(id);
  }, [ouvindo]);
  useEffect(() => {
    if (!menu) return;
    const fora = (e: Event) => { if (!(e.target as Element | null)?.closest?.(".cv-mais")) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [menu]);
  const mandar = () => { if (ocupado) return; gen.current.invalidar(); onEnviar(); };
  const pararGravacao = () => (micRef.current as unknown as { querySelector?: (s: string) => HTMLElement | null } | null)?.querySelector?.("button.mic")?.click();
  return <form class="cv-composer vidro" onSubmit={(e) => { e.preventDefault(); mandar(); }}>
    {acima}
    {voz && !gravando && voz !== "Pronto. Revise e registre." && <p class="tiny sub cv-voz" role="status" aria-live="polite">{voz}</p>}
    <div class="cv-linha">
      {atalhos.length > 0 && <div class="cv-mais">
        <button type="button" class="cv-btn" aria-label={rotuloAtalhos} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon id="plus" /></button>
        {menu && <div class="cv-menu" role="menu" aria-label={rotuloAtalhos}>
          {atalhos.map((a) => <button key={a.id} type="button" role="menuitem" class="cv-item" onClick={() => { setMenu(false); a.onEscolher(); }}><Icon id={a.icone} />{a.rotulo}</button>)}
        </div>}
      </div>}
      {gravando
        ? <div class="cv-gravando">
          <span class="cv-ondas" aria-hidden="true"><i /><i /><i /><i /><i /></span>
          <span class="cv-tempo num" role="status">{ouvindo ? formatarTempo(seg) : "Transcrevendo…"}</span>
          {ouvindo && <button type="button" class="cv-pronto" onClick={pararGravacao}>Pronto</button>}
        </div>
        : <textarea ref={campo} class="cv-campo" rows={1} aria-label={rotuloCampo} placeholder={placeholder} maxLength={maxLength} enterkeyhint="send"
          value={txt} onInput={(e) => { mudar(e.currentTarget.value); crescer(e.currentTarget); }} onBlur={onBlur}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); mudar(e.currentTarget.value); mandar(); } }} />}
      {/* o microfone fica montado sempre (some só quando vira "enviar" ou na faixa): desmontar no meio da fala interromperia a gravação */}
      <span ref={micRef} class={`cv-mic${acao === "enviar" || ouvindo ? " off" : ""}`}>
        <Mic value={txt} onChange={doMic} label="Falar a mensagem" onStatus={status} />
      </span>
      {acao === "enviar" && <button type="submit" class="cv-btn cv-enviar" aria-label="Enviar" aria-busy={ocupado}><Icon id="send" /></button>}
    </div>
  </form>;
}
