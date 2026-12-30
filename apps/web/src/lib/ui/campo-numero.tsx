// #652 O único campo − valor + do app: − e + andam pelo passo do tipo e tocar no número abre o teclado (vírgula ok).
// Enter, sair do campo e sumir da tela confirmam o que é válido; Esc cancela; inválido fica aberto com "De X a Y".
// Passo, limites e formato moram no core (campo-numero.ts). Fora de ./index.tsx (orçamento de JS #64).
// #657 Variante `grande` (modo treino): número grande com o rótulo, arrastar para os lados e o valor do último treino.
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { TIPOS_CAMPO, decidirCampo, faixaCampo, falaCampo, formatarCampo, lerCampo, rotuloComUnidade, rotuloFalado, somarPasso, textoCampo, type NomeCampo, type TipoCampo } from "@ciclo/core";
import { BotaoIcone } from "./botao.tsx";
import { Lucide } from "./lucide/index.tsx";
import { toast } from "../aviso/toast.tsx";
import "./campo-numero.css";

type Montado = { conferir: () => string | null; naFolha: () => boolean };
const montados = new Set<Montado>();
/** Antes de salvar ou avançar: fecha o campo aberto (grava o que é válido). Inválido fica aberto com "De X a Y" e a frase volta.
 *  `naFolha`: os campos da folha ou os da tela atrás dela, nunca os dois. */
export function conferirCampos(naFolha = false): string | null {
  let erro: string | null = null;
  for (const m of [...montados]) if (m.naFolha() === naFolha) erro = m.conferir() ?? erro;
  return erro;
}
/** A faixa no meio da frase: "de 0 a 10 L" (a unidade não muda). */
const noMeio = (n: NomeCampo) => faixaCampo(n).replace(/^D/, "d");
const dentroDaFolha = (n: any): boolean => { for (; n; n = n.parentNode) if (/(^| )sheet( |$)/.test(String(n.className))) return true; return false; };

export function CampoNumero(props: {
  tipo: NomeCampo; rotulo: string;
  /** null = ainda não respondido: mostra "—" */
  valor: number | null;
  /** `botao`: o − ou + tocado (para o efeito de toque de quem chama) */
  onMuda: (v: number, botao?: Element) => void;
  /** passo do exercício (carga); sem ele vale o do tipo */
  passo?: number;
  /** sem resposta, mas com um valor sugerido na tela: − e + andam a partir dele */
  base?: number;
  /** regra própria de − e + (a hora do relógio dá a volta, #576) */
  somar?: (de: number, dir: 1 | -1) => number;
  /** − ou + sem para onde ir */
  onLimite?: () => void;
  /** o valor vale na hora (não é rascunho de folha): descartar o inválido ao fechar a folha avisa */
  naHora?: boolean;
  /** pílula na largura toda */
  largo?: boolean;
  /** modo treino: `titulo` aparece em cima do número (sem ele, o rótulo); `fantasma` = valor do último treino, ainda não mexido;
   *  `rotPasso` = o passo dito nos botões ("Mais 2,5 kg") */
  grande?: { titulo?: string; fantasma?: boolean; rotPasso: string };
  /** #522 o que está sendo digitado sobrevive ao recarregar: `ini` reabre o campo com o texto; `guardar(null)` = fechou */
  rascunho?: { ini: string | null; guardar: (txt: string | null) => void };
}) {
  const { tipo, rotulo, valor, largo } = props;
  const t: TipoCampo = TIPOS_CAMPO[tipo];
  const reaberto = props.rascunho?.ini ?? null;
  const [txt, setTxtL] = useState<string | null>(reaberto), [erro, setErro] = useState(false), [mexeu, setMexeu] = useState(false);
  // refs: o que blur, toque e desmontagem leem sem esperar o redesenho (no Safari o toque num botão pode não tirar o foco)
  const digitado = useRef(reaberto ?? ""), ini = useRef(reaberto == null || valor == null ? "" : formatarCampo(tipo, valor)), fechado = useRef(reaberto == null), atual = useRef(valor), agora = useRef(props);
  atual.current = valor; agora.current = props;
  const arrasto = useRef<{ x: number } | null>(null), arrastou = useRef(false);
  const volta = useRef(false), caixa = useRef<any>(null), btn = useRef<HTMLButtonElement>(null), inp = useRef<HTMLInputElement>(null), ponte = useRef<HTMLInputElement | null>(null);
  const idErro = useId(), nome = rotulo.toLowerCase();
  // o teclado numérico do iPhone não tem sinal de menos: negativo usa o de texto
  const teclado = t.min < 0 ? "text" : t.casas === 0 ? "numeric" : "decimal";

  const setTxt = (v: string | null) => { if (v != null) digitado.current = v; setTxtL(v); agora.current.rascunho?.guardar(v); };
  const gravar = (n: number, botao?: Element) => { if (n === atual.current) return; atual.current = n; setMexeu(true); agora.current.onMuda(n, botao); };
  const fim = (foco: boolean) => { fechado.current = true; volta.current = foco; setErro(false); setTxt(null); };
  /** Fecha o campo aberto; devolve a frase quando o digitado não vale (e ele fica aberto). */
  function fechar(foco: boolean): string | null {
    if (fechado.current) return null;
    const r = decidirCampo(tipo, digitado.current, ini.current);
    if (r.acao === "invalido") { setErro(true); return `${rotulo}: ${noMeio(tipo)}`; }
    fim(foco);
    if (r.acao === "grava") gravar(r.n);
    return null;
  }
  const conferir = useRef(fechar); conferir.current = fechar;

  useEffect(() => {
    if (txt != null) { inp.current?.focus(); inp.current?.select?.(); ponte.current?.remove(); ponte.current = null; }
    else if (volta.current) { volta.current = false; btn.current?.focus(); }
  }, [txt == null]);
  useEffect(() => {
    const folha = dentroDaFolha(caixa.current);
    const m: Montado = { conferir: () => conferir.current(false), naFolha: () => folha };
    montados.add(m);
    return () => {
      montados.delete(m); ponte.current?.remove();
      if (fechado.current) return;
      // sumiu da tela com o campo aberto (voltar, trocar de passo): o válido é gravado, o inválido é descartado com aviso
      fechado.current = true;
      agora.current.rascunho?.guardar(null);
      const p = agora.current, r = decidirCampo(p.tipo, digitado.current, ini.current);
      if (r.acao === "grava" && r.n !== atual.current) p.onMuda(r.n);
      else if (r.acao === "invalido" && (p.naHora || !folha)) toast(`${p.rotulo} não mudou: ${noMeio(p.tipo)}`, "erro");
    };
  }, []);

  // iOS só abre o teclado se o foco nasce dentro do toque: foca um campo-ponte AGORA e o campo real assume ao montar (efeito acima).
  // A ponte fica dentro do componente: fora da folha, o foco preso da folha a roubaria.
  function abrir() {
    const p = document.createElement("input");
    p.inputMode = teclado; p.setAttribute("aria-hidden", "true"); p.tabIndex = -1;
    p.style.cssText = "position:absolute;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0";
    caixa.current?.appendChild(p); p.focus({ preventScroll: true }); ponte.current = p;
    fechado.current = false;
    ini.current = valor == null ? "" : formatarCampo(tipo, valor);
    setTxt(ini.current);
  }
  /** − e +. Com o campo aberto parte do que está digitado (inválido: do salvo) e o teclado fica. */
  function mexer(dir: 1 | -1, botao?: Element) {
    const aberto = !fechado.current;
    const doCampo = aberto && digitado.current !== ini.current ? lerCampo(tipo, digitado.current) : null;
    const de = doCampo ?? atual.current, { somar, passo, base, onLimite } = agora.current;
    const n = somar && de != null ? somar(de, dir) : somarPasso(tipo, de, dir, { passo, base });
    if (aberto) { ini.current = formatarCampo(tipo, n); setErro(false); setTxt(ini.current); }
    if (de != null && n === de) onLimite?.(); // limite é não sair do ponto de partida; voltar ao valor salvo não é
    gravar(n, botao);
  }
  const segurar = (e: Event) => { if (!fechado.current) e.preventDefault(); }; // o toque no − ou + não tira o foco do campo
  const passo = (dir: 1 | -1, verbo: string, icone: "minus" | "plus") =>
    <BotaoIcone rotulo={`${verbo} ${nome}`} onMouseDown={segurar} onClick={(e: Event) => mexer(dir, e.currentTarget as Element)}><Lucide nome={icone} /></BotaoIcone>;
  const entrada = (cls: string, aria: string) => <input key="in" class={`${cls} num`} ref={inp} type="text" inputMode={teclado} maxLength={8} autoComplete="off" value={txt ?? ""}
    aria-label={aria} aria-invalid={erro || undefined} aria-describedby={erro ? idErro : undefined}
    onFocus={(e) => e.currentTarget.select?.()} onInput={(e) => { setTxt(e.currentTarget.value); setErro(false); }} onBlur={() => fechar(false)}
    onKeyDown={(e) => {
      if (e.key === "Enter") { e.preventDefault(); fechar(true); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fim(true); } // só o campo: a folha em volta não fecha
    }} />;
  const fala = <span class="sr" aria-live="polite">{mexeu ? falaCampo(tipo, valor) : ""}</span>;
  const aviso = erro && <span class="tiny campo-n-erro" id={idErro} role="alert">{faixaCampo(tipo)}</span>;

  const g = props.grande;
  if (g) {
    const titulo = g.titulo ?? rotulo, mostra = valor == null ? "—" : formatarCampo(tipo, valor), un = t.unidade ? ` ${t.unidade}` : "";
    const pb = (dir: 1 | -1, verbo: string, icone: "minus" | "plus") =>
      <button type="button" class="pb" aria-label={`${verbo} ${g.rotPasso}`} onMouseDown={segurar} onClick={(e) => mexer(dir, e.currentTarget)}><Lucide nome={icone} /></button>;
    /** Cada 18 px para o lado vale um passo; o toque sem arrastar abre o teclado. */
    const arrasta = (x: number) => {
      const a = arrasto.current; if (!a) return;
      const n = Math.trunc((x - a.x) / 18); if (!n) return;
      a.x += n * 18; arrastou.current = true;
      gravar(somarPasso(tipo, atual.current, n > 0 ? 1 : -1, { passo: (agora.current.passo ?? t.passo) * Math.abs(n) }));
    };
    return <div class={`passo${g.fantasma ? " fantasma" : ""}`} role="group" aria-label={rotulo} ref={caixa}>
      {pb(-1, "Menos", "minus")}
      {txt != null
        ? <div class="pv"><span class="pv-rot">{titulo}</span>{entrada("pv-in", titulo)}</div>
        : <button type="button" key="v" ref={btn} class="pv" aria-label={`${titulo}: ${mostra}${un}${g.fantasma ? ", igual ao último treino" : ""}. Toque para digitar; arraste para os lados para mudar`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); arrasto.current = { x: e.clientX }; arrastou.current = false; }}
          onPointerMove={(e) => arrasta(e.clientX)} onPointerUp={() => { arrasto.current = null; }} onPointerCancel={() => { arrasto.current = null; }}
          onClick={() => { if (!arrastou.current) abrir(); arrastou.current = false; }}>
          <span class="pv-rot">{titulo}</span><b class="num">{mostra}{un && <small>{un}</small>}</b>
          {g.fantasma && <span class="pv-ant"><Lucide nome="clock" />como no último</span>}</button>}
      {pb(1, "Mais", "plus")}
      {aviso}{fala}</div>;
  }

  return <span class={`campo-n-wrap${largo ? " largo" : ""}`} ref={caixa}>
    <span class="campo-n" role="group" aria-label={rotulo}>
      {passo(-1, "Diminuir", "minus")}
      <span class="campo-n-meio">
        {/* reserva a largura do valor salvo: abrir o campo não empurra o + */}
        <span class="campo-n-molde num" aria-hidden="true">{textoCampo(tipo, valor)}</span>
        {txt == null
          ? <button type="button" key="v" ref={btn} class="campo-n-v num" aria-label={`${rotuloFalado(tipo, rotulo, valor)}. Toque para digitar`} onClick={abrir}>{textoCampo(tipo, valor)}</button>
          : entrada("campo-n-in", rotuloComUnidade(tipo, rotulo))}
      </span>
      {passo(1, "Aumentar", "plus")}
    </span>
    {aviso}{fala}
  </span>;
}
