// #655 O ritmo dos Primeiros passos: a pessoa responde, o app reage (frase ou cena curta) e a próxima pergunta entra.
// Regras no core (retomadaPP, reacaoPP, cenasPP, direcaoPP); aqui só o desenho. O movimento é CSS (pp.css).
// As cenas (lib/cenas) baixam sob demanda, fora do JS inicial: sem o pacote pronto, a pergunta vem direto.
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { S } from "../../lib/store/index.ts";
import { LEITURA_MS } from "../../lib/ritmo-pp.ts";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";

export const reduzido = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- reação ----------
/** Perguntas de várias escolhas: a reação muda a cada toque, então o cartão é o mesmo (só o texto troca) e a altura não encolhe. */
export const VARIAS: ReadonlySet<string> = new Set(["onde", "rotina", "acompanhar", "ia", "dores"]);
/** Muda quando a resposta pede uma entrada nova: numa escolha só, outra resposta; em várias, nunca. */
export const chaveDaReacao = (passo: string, r: C.ReacaoPP) => (VARIAS.has(passo) ? passo : r.acolhe);

/** Acolhe primeiro, dica depois. `parada`: a pergunta já abriu respondida, então aparece sem animar de novo. */
export function Reacao({ r, fixa, parada }: { r: C.ReacaoPP; fixa: boolean; parada: boolean }) {
  const [quieta] = useState(parada);
  const el = useRef<HTMLElement>(null), alta = useRef(0);
  // em várias escolhas a altura só cresce: desmarcar ou marcar não faz o cartão pular
  useLayoutEffect(() => {
    const h = fixa ? el.current?.offsetHeight ?? 0 : 0;
    if (h > alta.current) { alta.current = h; el.current!.style.minHeight = `${h}px`; }
  });
  return <Cartao refEl={el} cls={`pp-reacao${quieta ? " parada" : ""}`}>
    <p class="pp-r-a">{r.acolhe}</p>
    {r.linha && <p class="pp-r-l">{r.linha}</p>}
    {r.apoio && <Dica estado="info" cls="pp-r-apoio">{r.apoio}</Dica>}
  </Cartao>;
}
/** Músculos, tela cheia de controles: só o acolhimento, numa linha, no lugar do "Rascunho salvo". */
export const ReacaoCurta = ({ r, parada }: { r: C.ReacaoPP; parada: boolean }) => {
  const [quieta] = useState(parada);
  return <p class={`pp-reacao pp-r-curta${quieta ? " parada" : ""}`}>{r.acolhe}</p>;
};

// ---------- cenas ----------
type Cenas = typeof import("../../lib/cenas/index.ts");
let cenas: Cenas | null = null;
/** Uma vez cada: a que já apareceu não volta (nem depois de "Voltar"). Só em memória: recarregar abre numa pergunta. */
const mostradas = new Set<C.CenaPP>();
export const carregarCenas = () => { if (!cenas) void import("../../lib/cenas/index.ts").then((m) => { cenas = m; }, () => {}); };
/** As cenas que tocam nesta ida. Pacote que demorou ou falhou: nenhuma. */
export function cenasDaIda(de: string, para: string): C.CenaPP[] {
  const m = cenas;
  return m ? C.cenasPP(S.profile, de, para).filter((c) => !mostradas.has(c) && !m.cenaVista(c)) : [];
}
/** Os testes esquecem a visita entre um caso e outro. */
export const esquecerCenas = () => { mostradas.clear(); cenas?.esquecerVisita(); };

/** Quanto o quadro final fica para ser lido antes de a pergunta entrar. */
const pausa = () => LEITURA_MS[reduzido() ? "semMovimento" : document.documentElement.getAttribute("data-graf") === "eco" ? "eco" : "alto"];

/** A cena no lugar da pergunta: termina e segue sozinha; um toque segue na hora. Sempre com as respostas reais. */
export function CenaDaVez({ qual, seguir, anunciar }: { qual: C.CenaPP; seguir: () => void; anunciar: (frase: string) => void }) {
  const pulou = useRef(false), fim = useRef(false), t = useRef<ReturnType<typeof setTimeout>>();
  const depois = useRef(seguir);
  depois.current = seguir;
  useLayoutEffect(() => { mostradas.add(qual); return () => { clearTimeout(t.current); anunciar(""); }; }, []);
  const aoFim = () => {
    fim.current = true;
    if (pulou.current) depois.current(); else t.current = setTimeout(() => depois.current(), pausa());
  };
  // "Ver de novo": o que esperava o fim da 1ª vez sai, e a cena segue só quando a repetição terminar
  const rever = () => { clearTimeout(t.current); fim.current = false; pulou.current = false; };
  const m = cenas!, p = S.profile;
  // o toque chega antes à cena (que se marca vista e chama onFim) e, já no quadro final, segue daqui
  return <div class="pp-cena" onClickCapture={() => { pulou.current = true; }} onClick={() => { if (fim.current) depois.current(); }}>
    {qual === "em-casa" ? <m.CenaEmCasa lugares={p.places} equipamentos={p.equipamentos} onFim={aoFim} onFrase={anunciar} onRever={rever} />
      : qual === "sua-semana" ? <m.CenaSuaSemana dias={p.daysUsual} minutos={p.minutes ?? undefined} onFim={aoFim} onFrase={anunciar} onRever={rever} />
      : qual === "sua-ia" ? <m.CenaSuaIa onFim={aoFim} onFrase={anunciar} onRever={rever} />
      : <m.CenaSeuFoco grupos={C.groupsOfSubs(p.subPriorities ?? [])} objetivo={p.goal?.id} onFim={aoFim} onFrase={anunciar} onRever={rever} />}
  </div>;
}

/** Depois de um toque numa opção: se a reação (ou o que o toque abriu) ficou abaixo do rodapé, rola só o que faltar, sem tirar a
 *  opção tocada do alto da tela. */
export function manterAVista(e: { target: EventTarget | null; currentTarget: EventTarget | null }, pe: HTMLElement | null) {
  const el = (e.target as HTMLElement | null)?.closest?.("button"), corpo = e.currentTarget as HTMLElement;
  if (!el || !pe) return;
  const antes = corpo.scrollHeight;
  setTimeout(() => {
    if (!el.isConnected) return;
    // a reação vem depois das opções; o que o toque abriu (lado da dor, "sem IA") cresce o corpo
    const botao = el.getBoundingClientRect(), vaga = corpo.nextElementSibling?.firstElementChild;
    const fim = Math.max(botao.bottom, vaga?.getBoundingClientRect().bottom ?? 0, corpo.scrollHeight > antes ? corpo.getBoundingClientRect().bottom : 0);
    const falta = Math.min(fim + 16 - pe.getBoundingClientRect().top, botao.top - 72);
    if (falta > 0) rolar(falta);
  }, 80);
}
const rolar = (falta: number) => scrollTo({ top: scrollY + falta, behavior: reduzido() ? "auto" : "smooth" });

/** #659 A idade sem resposta à vista: rola só o que faltar para a confirmação (ou o campo, sem ela) caber acima do rodapé.
 *  `focar`: a pessoa tentou avançar, o foco vai junto. Ao sair do campo, não: o foco é de onde ela tocou. */
export function mostrarIdade(dentro: HTMLElement | null, focar = false) {
  setTimeout(() => {
    const col = dentro?.closest?.(".pp-col"), campo = col?.querySelector<HTMLElement>("#pp-age"), pe = col?.querySelector(".pp-cta");
    if (!col || !campo || !pe) return;
    const conf = col.querySelector<HTMLElement>(".conf-idade"), linha = campo.closest(".pp-num")!.getBoundingClientRect();
    if (focar) (conf ?? campo).focus({ preventScroll: true });
    const alvo = conf?.getBoundingClientRect() ?? linha;
    // o campo para onde a pessoa foi (a confirmação o empurra para baixo) também fica acima do rodapé
    const emUso = focar ? null : document.activeElement?.closest?.(".pp-num")?.getBoundingClientRect();
    const desce = Math.min(Math.max(alvo.bottom, emUso?.bottom ?? 0) + 16 - pe.getBoundingClientRect().top, alvo.top - 72);
    const falta = desce > 0 ? desce : Math.min(0, linha.top - 72);
    if (falta) rolar(falta);
  }, 80);
}

/** #655 Ao chegar no Hoje o foco vai ao título (o botão que gerou a semana saiu da tela com a folha, e sobraria o body). */
export function focarTitulo(ate = Date.now() + 4000) {
  const h = document.querySelector<HTMLElement>('.view.on[aria-label="hoje"] h1');
  if (h && !document.querySelector(".sheet.open")) { h.tabIndex = -1; h.focus({ preventScroll: true }); if (document.activeElement === h) return; }
  if (Date.now() < ate) setTimeout(() => focarTitulo(ate), 60);
}
