// #606 Modal "Gerando seu treino": as 6 etapas reais que o servidor devolve (titulo fixo do core + achado), um elemento central próprio
// que respira e completa por etapa (molas da Onda, só transform/opacity) e a saída livre ("Continuar usando o app": a geração segue).
// Carrega sob demanda (a primeira vez que se toca em "Gerar treino"). O ritmo e o ciclo de vida estão em ./gerando-fluxo.ts.
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { toast } from "../../lib/aviso/index.tsx";
import { nivelAtual } from "../../lib/aparencia/index.ts";
import { commit, today } from "../../lib/store/index.ts";
import { href } from "../../lib/roteador/index.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { pontes } from "../semana/estado.ts";
import type * as C from "@ciclo/core";
import { criarGeracao, etapasDeDemo, type Deps, type EstadoGeracao, type Geracao } from "./gerando-fluxo.ts";
import "./gerando.css";

/** Duas variações do elemento central (#606): "anel" (6 arcos que acendem, um por etapa) ou "orbe" (disco que cresce e respira). */
export type VariacaoCentral = "anel" | "orbe";
export const VARIACAO_CENTRAL: VariacaoCentral = "anel";
export { etapasDeDemo };

/** Sem mola: "reduzir movimento" ou nível Econômico (o CSS troca a animação por um esmaecer simples). */
export const semMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches || nivelAtual() === "eco";

const PALAVRA = { feito: "feito", agora: "agora", espera: "a seguir" } as const;
type EstadoEtapa = keyof typeof PALAVRA;
const estadoDe = (e: EstadoGeracao, i: number): EstadoEtapa => i < e.feitas ? "feito" : i === e.atual && e.fase !== "erro" ? "agora" : "espera";

/** Elemento central. `--p` (0…1) é só a contagem das etapas reais que já têm check (nada de porcentagem inventada na tela). */
export function Central({ e, variacao = VARIACAO_CENTRAL }: { e: EstadoGeracao; variacao?: VariacaoCentral }) {
  const total = e.etapas.length, pronto = e.feitas >= total, viva = e.fase === "gerando" && !pronto;
  const cls = `gd-central gd-v-${variacao}${viva ? " viva" : ""}${pronto ? " pronto" : ""}`;
  return <div class={cls} style={`--p:${e.feitas / total}`} aria-hidden="true" data-variacao={variacao}>
    {variacao === "anel"
      ? <svg viewBox="0 0 96 96" class="gd-anel-svg" focusable="false">
        {Array.from({ length: total }, (_, i) => <circle key={i} cx="48" cy="48" r="40" pathLength="100" stroke-dasharray="14 86" class={`gd-arco${i < e.feitas ? " on" : i === e.atual && viva ? " agora" : ""}`} style={`--i:${i}`} />)}
      </svg>
      : <><span class="gd-halo" /><span class="gd-orbe"><i /></span></>}
    <span class="gd-miolo" key={e.feitas}>{pronto ? <Lucide nome="circle-check" tam={28} cls="gd-ok" /> : <i class="gd-ponto" />}</span>
  </div>;
}

export interface TextosGerando { kicker: string; titulo: string }
const DO_TREINO: TextosGerando = { kicker: "Gerar treino", titulo: "Gerando seu treino" };
/** #655 A mesma tela ao gerar a semana no fim dos Primeiros passos (lá não há app para onde sair: sem o rodapé de saída). */
const DA_SEMANA: TextosGerando = { kicker: "Perfil de treino", titulo: "Gerando sua semana" };

/** O desenho puro da folha (recebe o estado): testável sem folha, sem relógio e sem servidor. */
export function VistaGerando({ e, simples = semMovimento(), variacao = VARIACAO_CENTRAL, textos = DO_TREINO, semSair = false, onContinuar, onTentar }: { e: EstadoGeracao; simples?: boolean; variacao?: VariacaoCentral; textos?: TextosGerando; semSair?: boolean; onContinuar: () => void; onTentar: () => void }) {
  const agora = e.etapas[Math.min(e.atual, e.etapas.length - 1)];
  const erro = e.fase === "erro";
  return <div class={`gd-folha${simples ? " gd-simples" : ""}`} data-fase={e.fase}>
    <SheetHead kicker={textos.kicker} title={erro ? "Não deu para gerar" : textos.titulo} />
    <Central e={e} variacao={variacao} />
    <ol class="gd-etapas" aria-label="Etapas">{e.etapas.map((et, i) => {
      const st = estadoDe(e, i), mostra = st !== "espera" && e.achados && !!et.achado;
      return <li key={et.id} class={`gd-et ${st}${st === "agora" && !mostra && e.fase === "gerando" ? " viva" : ""}`} data-estado={st} style={`--i:${i}`}>
        <Lucide nome={st === "feito" ? "circle-check" : "circle-dashed"} cls={`gd-ic${st === "feito" ? " pop" : ""}`} />
        <div class="gd-txt"><span class="gd-t">{et.titulo}<span class="sr"> · {PALAVRA[st]}</span></span>
          {mostra && <span class="gd-a tiny sub">{et.achado}</span>}</div>
      </li>;
    })}</ol>
    <p class="sr" role={erro ? "alert" : "status"}>{erro ? e.erro : e.fase === "pronto" ? "Tudo pronto" : agora?.titulo}</p>
    {erro && <Dica estado="atencao" role="alert" cls="gd-erro">{e.erro}</Dica>}
    <div class="gd-pe">
      {erro
        ? <Botao v="pri" cheio cls="gd-go" onClick={onTentar}><Icon id="cycle" />Tentar de novo</Botao>
        : !semSair && <><Dica estado="info" texto cls="gd-nota">Pode sair: o treino continua sendo montado e avisamos quando estiver pronto.</Dica>
          <Botao cheio cls="gd-go" onClick={onContinuar}>Continuar usando o app</Botao></>}
    </div>
  </div>;
}

// ---- ligação com a folha, a semana e as telas ----
let g: Geracao | null = null, daSemana = false;
const abrirFolha = () => { const meu = g, extra = daSemana ? { textos: DA_SEMANA, semSair: true } : {}; openSheet(() => meu ? <VistaGerando e={meu.estado} {...extra} onContinuar={closeSheet} onTentar={() => void meu.tentarDeNovo()} /> : null, () => { meu?.fecharFolha(); }); };

/** Marca o dia que acabou de ganhar treino: as telas do dia o mostram em cascata (CSS em gerando.css) por um instante. */
function cascata() { const h = document.documentElement; h.setAttribute("data-gerou", "1"); setTimeout(() => h.removeAttribute("data-gerou"), 1400); }

/** "Gerar treino" (dia sem treino): `etapas` vêm do servidor; na demonstração, as fictícias no mesmo formato. */
export const gerarTreinoDoDia = (date: string) => gerarTreinoComModal(date, {
  pedir: () => SERVER ? api("POST", `/api/week/day/${date}/gerar-treino`, { today }) : pontes.demo().then((d) => d.gerarTreino(date)).then((r) => ({ ...r, etapas: etapasDeDemo() })),
  adotar: pontes.adotar, pendente: (on) => pontes.pendente(date, on),
});
/** "Gerar outro treino": esse pedido não devolve `etapas`; valem as 6 fixas do core, sem achado. `depois` roda quando a semana nova entra. */
export const gerarOutroTreino = (date: string, opts: C.DayOpts, depois?: () => void) => gerarTreinoComModal(date, {
  pedir: () => SERVER ? api("POST", `/api/week/day/${date}`, { action: "outro", opts, today }) : pontes.demo().then((d) => d.acao(date, { action: "outro", opts })),
  adotar: (week) => { pontes.adotar(week); if (week) depois?.(); }, pendente: (on) => pontes.pendente(date, on),
});

/** Abre o modal e dispara a geração (uma por vez: tocar de novo enquanto roda só traz a folha de volta). */
export function gerarTreinoComModal(date: string, deps: Pick<Deps, "pedir" | "adotar" | "pendente">): Promise<boolean> {
  if (g && g.estado.fase === "gerando") { g.reabrir(); return Promise.resolve(false); }
  daSemana = false;
  g = criarGeracao({ ...deps, cascata }, {
    abrir: () => abrirFolha(), fechar: () => closeSheet(), mudou: () => commit(), toast: (t, o) => toast(t, o),
    ver: () => { location.hash = date === today ? "#hoje" : href("semana", ["dia", date]); },
  });
  abrirFolha(); g.iniciar();
  return Promise.resolve(false);
}
export const gerandoAgora = () => g?.estado.fase === "gerando";

/** #655 "Gerar a minha semana" (resumo dos Primeiros passos): uma geração por vez. `adotar` leva a pessoa à semana e avisa;
 *  por isso o aviso de "pronto" de quem fechou a folha não se repete (o de erro fica, com "Tentar de novo"). */
export function gerarSemanaComModal(deps: Pick<Deps, "pedir" | "adotar" | "pendente">): void {
  if (g && g.estado.fase === "gerando") { g.reabrir(); return; }
  daSemana = true;
  g = criarGeracao({ ...deps, cascata }, {
    abrir: () => abrirFolha(), fechar: () => closeSheet(), mudou: () => commit(), toast: (t, o) => { if (o?.tom === "erro") toast(t, o); },
    ver: () => { location.hash = "#hoje"; },
  });
  abrirFolha(); g.iniciar();
}
