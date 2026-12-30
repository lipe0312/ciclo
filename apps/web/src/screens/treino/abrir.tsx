// #504 As folhas do Treino (editar, pular, terminar, como fazer) baixam à parte (#64): aqui ficam os gatilhos leves do pacote inicial.
// Baixam no ócio depois do primeiro desenho; se ainda assim a rede cair antes, o toque avisa e oferece "Tentar de novo".
import { BotaoIcone } from "../../lib/ui/botao.tsx";
import { baixarNoToque } from "../../lib/tela-lenta/no-toque.ts";

const folhas = baixarNoToque(() => import("./folhas.tsx"));
export const openSwap = (idx: number) => { folhas((m) => m.openSwap(idx)); };
export const openPares = (idx: number) => { folhas((m) => m.openPares(idx)); };
export const openEdit = (idx: number) => { folhas((m) => m.openEdit(idx)); };
export const openSkip = (idx: number) => { folhas((m) => m.openSkip(idx)); };
export const maisDoExercicio = (idx: number) => { folhas((m) => m.openMaisExercicio(idx)); };
export const openFinish = () => { folhas((m) => m.openFinish()); };
export const openOpcoesDia = (idx: number) => { folhas((m) => m.openOpcoesDia(idx)); };
export const openComoFazer = (exId: string) => { folhas((m) => m.openComoFazer(exId)); };
const ajustar = baixarNoToque(() => import("./ajustar.tsx"));
export const openAcrescentar = () => { ajustar((m) => m.openAcrescentar()); };
export const openOrdem = () => { ajustar((m) => m.openOrdem()); };
const corrigir = baixarNoToque(() => import("./corrigir.tsx")), menu = baixarNoToque(() => import("./menu.tsx"));
export const abrirCorrigir = (id: string) => { corrigir((m) => m.abrirCorrigir(id)); };
export const BotaoMenu = () => <BotaoIcone rotulo="Mais opções do treino" icone="more" onClick={() => { menu((m) => m.abrirMenuTreino()); }} />;
/** Para o ócio depois do primeiro desenho (app.tsx): as folhas ficam no cache do service worker antes de o sinal cair. */
export const FOLHAS_TREINO = [folhas, corrigir, menu, ajustar];
