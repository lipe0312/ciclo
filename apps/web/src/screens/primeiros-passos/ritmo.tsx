// #655 O ritmo dos Primeiros passos: a pessoa responde, o app reage (frase ou cena curta) e a próxima pergunta entra.
// Regras no core (retomadaPP, reacaoPP, cenasPP, direcaoPP); aqui só o desenho. O movimento é CSS (pp.css).
// As cenas (lib/cenas) baixam sob demanda, fora do JS inicial: sem o pacote pronto, a pergunta vem direto.
import { useLayoutEffect, useRef } from "preact/hooks";
import * as C from "@ciclo/core";
import { S } from "../../lib/store/index.ts";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";

export const reduzido = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- reação ----------
/** Acolhe primeiro, dica depois. Entra ao marcar e troca quando a resposta muda (o número da semana só se atualiza).
 *  `curta`: só o acolhimento, numa linha (tela cheia de controles, como Músculos). */
export const Reacao = ({ r, curta }: { r: C.ReacaoPP; curta?: boolean }) => curta ? <p key={r.acolhe} class="pp-reacao pp-r-curta">{r.acolhe}</p> : <Cartao key={`${r.acolhe}|${(r.linha ?? "").replace(/\d.*/, "")}`} cls="pp-reacao">
  <p class="pp-r-a">{r.acolhe}</p>
  {r.linha && <p class="pp-r-l">{r.linha}</p>}
  {r.apoio && <Dica estado="info" cls="pp-r-apoio">{r.apoio}</Dica>}
</Cartao>;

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

/** Quanto o quadro final fica para ser lido antes de a pergunta entrar (sem movimento, é a cena inteira que fica parada). */
const pausa = () => (reduzido() ? 2600 : document.documentElement.getAttribute("data-graf") === "eco" ? 600 : 800);

/** A cena no lugar da pergunta: termina e segue sozinha; um toque segue na hora. Sempre com as respostas reais. */
export function CenaDaVez({ qual, seguir }: { qual: C.CenaPP; seguir: () => void }) {
  const pulou = useRef(false), fim = useRef(false), t = useRef<ReturnType<typeof setTimeout>>();
  const depois = useRef(seguir);
  depois.current = seguir;
  useLayoutEffect(() => { mostradas.add(qual); return () => clearTimeout(t.current); }, []);
  const aoFim = () => {
    fim.current = true;
    if (pulou.current) depois.current(); else t.current = setTimeout(() => depois.current(), pausa());
  };
  const m = cenas!, p = S.profile;
  // o toque chega antes à cena (que se marca vista e chama onFim) e, já no quadro final, segue daqui
  return <div class="pp-cena" onClickCapture={() => { pulou.current = true; }} onClick={() => { if (fim.current) depois.current(); }}>
    {qual === "em-casa" ? <m.CenaEmCasa lugares={p.places} equipamentos={p.equipamentos} onFim={aoFim} />
      : qual === "sua-semana" ? <m.CenaSuaSemana dias={p.daysUsual} minutos={p.minutes ?? undefined} onFim={aoFim} />
      : qual === "sua-ia" ? <m.CenaSuaIa onFim={aoFim} />
      : <m.CenaSeuFoco grupos={C.groupsOfSubs(p.subPriorities ?? [])} objetivo={p.goal?.id} onFim={aoFim} />}
  </div>;
}

/** Depois de um toque numa opção: se a reação subir por cima dela, ou se o toque abriu algo embaixo (o lado da dor, o "sem IA"),
 *  rola só o que faltar, sem tirar a opção tocada do alto da tela. */
export function manterAVista(e: { target: EventTarget | null; currentTarget: EventTarget | null }, pe: HTMLElement | null) {
  const el = (e.target as HTMLElement | null)?.closest?.("button"), corpo = e.currentTarget as HTMLElement;
  if (!el || !pe) return;
  // em Dores a reação vem logo depois das opções (não no rodapé): quando algo abre, ela entra junto na conta
  const ultimo = () => (corpo.nextElementSibling?.classList.contains("pp-vaga") ? corpo.nextElementSibling : corpo) as HTMLElement;
  const antes = corpo.scrollHeight;
  setTimeout(() => {
    if (!el.isConnected) return;
    const botao = el.getBoundingClientRect(), fim = corpo.scrollHeight > antes ? ultimo().getBoundingClientRect().bottom : botao.bottom;
    const falta = Math.min(fim + 8 - pe.getBoundingClientRect().top, botao.top - 72);
    if (falta > 0) scrollBy({ top: falta, behavior: reduzido() ? "auto" : "smooth" });
  }, 80);
}
