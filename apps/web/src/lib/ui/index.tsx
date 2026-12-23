// Componentes básicos: ícone, chip, segmento (e o reexport do toast). Campo − valor +: ./campo-numero.tsx (#652). Botão, cartão, linha, painel e barra: ./botao.tsx, ./cartao.tsx, ./linha.tsx, ./painel.tsx, ./barra.tsx (#504).
import type { JSX } from "preact";
import { ALIAS, DO_SPRITE, LUCIDE } from "./lucide/index.tsx";

/** Ícone (#559): desenho Lucide (./lucide) inline, num ponto só; o id antigo do sprite vira nome Lucide por ALIAS. `proprio` (barra e
 *  lateral, D-02: ícones de navegação aprovados) e os ids de DO_SPRITE mantêm o desenho do Ciclo do sprite (index.html). Id sem
 *  equivalente cai no sprite. O CSS de `svg.i` (tamanho, traço, cor) vale igual nos dois. */
export const Icon = ({ id, cls = "", style, proprio = false }: { id: string; cls?: string; style?: string | JSX.CSSProperties; proprio?: boolean }) => {
  const nome = ALIAS[id] ?? id, d = !proprio && !DO_SPRITE.has(id) && Object.hasOwn(LUCIDE, nome) ? LUCIDE[nome] : null;
  return d
    ? <svg class={`i ${cls}`} style={style} viewBox="0 0 24 24" data-i={id} aria-hidden="true" focusable="false">{d}</svg>
    : <svg class={`i ${cls}`} style={style} data-i={id} aria-hidden="true"><use href={`#i-${id}`} /></svg>;
};

// #643 chip e segmento moram em ./controles.tsx: a primeira tela não usa, então ficam fora do JS inicial
export { Chip, Seg } from "./controles.tsx";

// toast: mora em lib/aviso (#452); este reexport mantém os imports antigos (`import { toast } from "…/ui/index.tsx"`) valendo
export { toast, Toast } from "../aviso/toast.tsx";
// #516 Liga (./liga.tsx) e #519 Menu (./menu.tsx): importe direto do arquivo, fora do JS inicial (como botao.tsx)
// #481 Escolha (./escolha.tsx) e TopoPassos (./topo-passos.tsx): importe direto do arquivo, fora do JS inicial
// #557 TituloSeletor (./titulo-seletor.tsx): importe direto do arquivo, fora do JS inicial (usa o Menu)
