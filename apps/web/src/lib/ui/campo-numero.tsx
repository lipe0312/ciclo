// #652 O único campo − valor + do app: − e + andam pelo passo do tipo e tocar no número abre o teclado (vírgula ok).
// Enter e sair do campo confirmam, Esc cancela, inválido fica aberto com "De X a Y". Passo, limites e formato moram no core
// (campo-numero.ts). Fora de ./index.tsx (orçamento de JS #64).
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { TIPOS_CAMPO, decidirCampo, faixaCampo, falaCampo, formatarCampo, somarPasso, textoCampo, type NomeCampo, type TipoCampo } from "@ciclo/core";
import { BotaoIcone } from "./botao.tsx";
import { Lucide } from "./lucide/index.tsx";
import "./campo-numero.css";

export function CampoNumero({ tipo, rotulo, valor, onMuda, passo, base, largo, onInvalido }: {
  tipo: NomeCampo; rotulo: string;
  /** null = ainda não respondido: mostra "—" */
  valor: number | null;
  onMuda: (v: number) => void;
  /** passo do exercício (carga); sem ele vale o do tipo */
  passo?: number;
  /** sem resposta, mas com um valor sugerido na tela: − e + andam a partir dele */
  base?: number;
  /** pílula na largura toda */
  largo?: boolean;
  /** campo aberto com valor inválido: quem salva um formulário não passa por cima */
  onInvalido?: (invalido: boolean) => void;
}) {
  const t: TipoCampo = TIPOS_CAMPO[tipo];
  const [txt, setTxt] = useState<string | null>(null), [erro, setErro] = useState(false), [mexeu, setMexeu] = useState(false);
  const ini = useRef(""), fechou = useRef(true), volta = useRef(false);
  const caixa = useRef<HTMLSpanElement>(null), btn = useRef<HTMLButtonElement>(null), inp = useRef<HTMLInputElement>(null), ponte = useRef<HTMLInputElement | null>(null);
  const idErro = useId(), nome = rotulo.toLowerCase();
  // teclado sem sinal de menos ou dois-pontos no iPhone: negativo usa o de texto
  const teclado = t.horario ? "numeric" : t.min < 0 ? "text" : "decimal";

  useEffect(() => {
    if (txt != null) { inp.current?.focus(); inp.current?.select?.(); ponte.current?.remove(); ponte.current = null; }
    else if (volta.current) { volta.current = false; btn.current?.focus(); }
  }, [txt == null]);
  const avisa = useRef(onInvalido); avisa.current = onInvalido;
  useEffect(() => () => { ponte.current?.remove(); avisa.current?.(false); }, []); // sumiu da tela: não trava o salvar

  const invalido = (b: boolean) => { setErro(b); onInvalido?.(b); };
  const fim = (foco: boolean) => { fechou.current = true; volta.current = foco; invalido(false); setTxt(null); };
  function fechar(foco: boolean) {
    if (txt == null || fechou.current) return;
    const r = decidirCampo(tipo, txt, ini.current);
    if (r.acao === "invalido") return invalido(true);
    if (r.acao === "grava") { setMexeu(true); onMuda(r.n); }
    fim(foco);
  }
  // iOS só abre o teclado se o foco nasce dentro do toque: foca um campo-ponte AGORA e o campo real assume ao montar (efeito acima).
  // A ponte fica dentro do componente: fora da folha, o foco preso da folha a roubaria.
  function abrir() {
    const p = document.createElement("input");
    p.inputMode = teclado; p.setAttribute("aria-hidden", "true"); p.tabIndex = -1;
    p.style.cssText = "position:absolute;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0";
    caixa.current?.appendChild(p); p.focus({ preventScroll: true }); ponte.current = p;
    fechou.current = false;
    ini.current = valor == null ? "" : formatarCampo(tipo, valor);
    setTxt(ini.current);
  }
  function mexer(dir: 1 | -1) {
    if (txt != null) fim(false); // − ou + com o campo aberto: fecha e anda a partir do valor salvo
    const n = somarPasso(tipo, valor, dir, { passo, base });
    if (n !== valor) { setMexeu(true); onMuda(n); }
  }

  return <span class={`campo-n-wrap${largo ? " largo" : ""}`} ref={caixa}>
    <span class="campo-n" role="group" aria-label={rotulo}>
      <BotaoIcone rotulo={`Diminuir ${nome}`} onClick={() => mexer(-1)}><Lucide nome="minus" /></BotaoIcone>
      {txt == null
        ? <button type="button" key="v" ref={btn} class="campo-n-v num" aria-label={`${rotulo}: ${falaCampo(tipo, valor)}. Toque para digitar`} onClick={abrir}>{textoCampo(tipo, valor)}</button>
        : <input key="in" class="campo-n-in num" ref={inp} type="text" inputMode={teclado} maxLength={8} autoComplete="off" value={txt}
          aria-label={t.fala[1] ? `${rotulo} em ${t.fala[1]}` : rotulo} aria-invalid={erro || undefined} aria-describedby={erro ? idErro : undefined}
          onInput={(e) => setTxt(e.currentTarget.value)} onBlur={() => fechar(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); fechar(true); }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fim(true); } // só o campo: a folha em volta não fecha
          }} />}
      <BotaoIcone rotulo={`Aumentar ${nome}`} onClick={() => mexer(1)}><Lucide nome="plus" /></BotaoIcone>
    </span>
    {erro && <span class="tiny campo-n-erro" id={idErro} role="alert">{faixaCampo(tipo)}</span>}
    <span class="sr" aria-live="polite">{mexeu ? falaCampo(tipo, valor) : ""}</span>
  </span>;
}
