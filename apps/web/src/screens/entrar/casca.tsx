// #433 Casca do convite, entrar e cadastro (D-05). No iPhone, uma coluna da altura da tela: o conteúdo em cima e o rodapé (`.en-pe`,
// caixas e o único .pri de 56 px) no terço de baixo. No computador (≥ 960 px), duas metades: à esquerda a marca, a frase e as 3 etapas
// (ícone + palavra: feito, agora, falta); à direita, o passo. Também o topo dos passos (Voltar · "Passo N de 3 · …" com a barra em 3
// partes · × ou Pular), a lista de ícone + texto, o erro em linha (Dica de atenção na cor de erro) e a folha dos textos completos.
import type { ComponentChildren, ComponentType } from "preact";
import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import { Marca } from "../../lib/marca/index.tsx";
import { BotaoIcone } from "../../lib/ui/botao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Folha, SheetHead, openSheet, setSheetRerender } from "../../lib/folha/index.tsx";
import { IcEn, type NomeEn } from "./en-icones.tsx";
import "./entrar.css";

const LARGO = "(min-width: 960px)";
const mm = () => (typeof matchMedia === "function" ? matchMedia(LARGO) : null);
/** Computador (≥ 960 px): a casca ganha a metade da marca. Sem matchMedia (testes), é o iPhone. */
export function useLargo(): boolean {
  const [largo, setLargo] = useState(() => !!mm()?.matches);
  useEffect(() => {
    const q = mm();
    if (!q?.addEventListener) return;
    const muda = () => setLargo(q.matches);
    q.addEventListener("change", muda);
    return () => q.removeEventListener("change", muda);
  }, []);
  return largo;
}

/** Lista de ícone + texto, sem caixa (o que o app faz, o que acontece no aparelho). */
export const Dicas = ({ itens, cls = "" }: { itens: [NomeEn, ComponentChildren][]; cls?: string }) =>
  <ul class={`en-dicas ${cls}`.trim()}>{itens.map(([ic, t], k) => <li key={k}><IcEn nome={ic} /><span>{t}</span></li>)}</ul>;

/** Erro em linha, logo abaixo do campo ou do botão que falhou: ícone + o que fazer, na cor de erro (nunca só a cor). */
export const ErroEn = ({ id, children }: { id?: string; children: ComponentChildren }) =>
  <Dica estado="atencao" role="alert" cls="en-erro" id={id}>{children}</Dica>;

export const FRASE = "Seu treino, sua comida e seu descanso no mesmo lugar.";
export const O_QUE_FAZ: [NomeEn, string][] = [
  ["halter", "Uma semana de treino que se ajusta aos dias que você vai"],
  ["refeicao", "Comida por texto ou foto, sem pesar nada"],
  ["sono", "Sono e energia num toque de manhã"],
];
const ETAPAS: [string, string][] = [["Conta", "termos, privacidade e idade"], ["Tema", "cores e aparência"], ["Perfil de treino", "objetivo, semana e academia"]];

/** `etapa`: 0 = nenhuma começou (convite, entrar), 1 = conta, 2 = tema. `lado={false}`: só a coluna do passo, também no computador. */
export function Casca({ etapa = 0, lado = true, cls = "", children }: { etapa?: 0 | 1 | 2; lado?: boolean; cls?: string; children: ComponentChildren }) {
  const largo = useLargo(), [folha, setFolha] = useState(false);
  useEffect(() => { ligarFolha = () => setFolha(true); return () => { ligarFolha = null; }; }, []);
  const comLado = largo && lado;
  return <div class={`en-casca${comLado ? " com-lado" : ""}`}>
    {comLado && <aside class="en-lado" aria-label="Myko Health">
      <Marca cls="en-lado-marca" />
      <div class="en-lado-meio">
        <p class="kicker">Piloto por convite</p>
        <p class="en-lado-t">{FRASE}</p>
        <Dicas itens={O_QUE_FAZ} />
      </div>
      <ol class="en-etapas" aria-label="Etapas do cadastro">{ETAPAS.map(([t, s], i) => {
        const n = i + 1, st = !etapa || n > etapa ? "falta" : n < etapa ? "feito" : "agora";
        return <li key={t} class={`et-${st}`} aria-current={st === "agora" ? "step" : undefined}>
          <IcEn nome={st === "feito" ? "feito" : st === "agora" ? "seta" : "falta"} />
          <span><b>{`${n}. ${t}`}</b><span class="sub small">{`${st === "feito" ? "feito" : st === "agora" ? "agora" : "falta"} · ${s}`}</span></span>
        </li>;
      })}</ol>
    </aside>}
    <div class={`en-passo ${cls}`.trim()}>{children}</div>
    {folha && <HostFolha />}
  </div>;
}

/** O topo do passo: Voltar (ou nada) · rótulo e a barra em 3 partes · o que vai à direita (× ou Pular). `n`: passo de 1 a 3; `frac`: quanto
 *  do passo n já foi (0 a 100). Sem `n`, só o rótulo, no meio (ex.: "Conta criada"). */
export function TopoEn({ voltar, voltarOff, n, frac = 0, rotulo, direita, rotuloBarra }: {
  voltar?: () => void; voltarOff?: boolean; n?: 1 | 2 | 3; frac?: number; rotulo: string; direita?: ComponentChildren; rotuloBarra?: string;
}) {
  const pct = n ? Math.round(((n - 1) * 100 + frac) / 3) : 0;
  return <header class="en-topo">
    {voltar ? <BotaoIcone rotulo="Voltar" onClick={voltar} disabled={voltarOff}><IcEn nome="voltar" /></BotaoIcone> : <span />}
    <div class="en-prog">
      <p class="kicker num">{rotulo}</p>
      {n && <div class="en-seg3" role="progressbar" aria-label={rotuloBarra ?? `Cadastro: passo ${n} de 3`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        {[1, 2, 3].map((i) => <i key={i} class={i < n ? "on" : i === n ? "meio" : ""} style={i === n ? `--f:${Math.max(8, Math.min(100, frac))}%` : undefined} />)}
      </div>}
    </div>
    {direita ?? <span />}
  </header>;
}

/** O × do topo (fechar o cadastro ou os códigos). */
export const FecharEn = ({ rotulo, onClick, disabled, cls }: { rotulo: string; onClick: () => void; disabled?: boolean; cls?: string }) =>
  <BotaoIcone rotulo={rotulo} onClick={onClick} disabled={disabled} cls={cls}><IcEn nome="fechar" /></BotaoIcone>;

// ---- folha dos textos completos (a folha que cresce do link tocado). Estas telas abrem fora da casca do app: a folha mora aqui. ----
let ligarFolha: (() => void) | null = null;
function HostFolha() {
  const [tick, setTick] = useState(0);
  useLayoutEffect(() => { setSheetRerender(() => setTick((t) => t + 1)); }, []);
  return <Folha tick={tick} />;
}
/** Abre o texto completo (Termos, Privacidade) numa folha grande, que nasce do link tocado. */
export function abrirTexto(de: Element | null, kicker: string, titulo: string, Doc: ComponentType) {
  ligarFolha?.();
  setTimeout(() => openSheet(() => <div class="en-folha"><SheetHead kicker={kicker} title={titulo} /><Doc /></div>, undefined, { de, grande: true }), 0);
}
