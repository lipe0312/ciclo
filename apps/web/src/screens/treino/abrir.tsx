// #504 As folhas do Treino (editar, pular, terminar, como fazer) baixam só no toque: aqui ficam os gatilhos leves do pacote inicial (#64).
import { BotaoIcone } from "../../lib/ui/botao.tsx";

const folhas = () => import("./folhas.tsx");
export const openSwap = (idx: number) => { void folhas().then((m) => m.openSwap(idx)); };
export const openPares = (idx: number) => { void folhas().then((m) => m.openPares(idx)); };
export const openEdit = (idx: number) => { void folhas().then((m) => m.openEdit(idx)); };
export const openSkip = (idx: number) => { void folhas().then((m) => m.openSkip(idx)); };
export const openFinish = () => { void folhas().then((m) => m.openFinish()); };
export const openComoFazer = (exId: string) => { void folhas().then((m) => m.openComoFazer(exId)); };
export const abrirCorrigir = (id: string) => { void import("./corrigir.tsx").then((m) => m.abrirCorrigir(id)); };
export const BotaoMenu = () => <BotaoIcone rotulo="Mais opções do treino" icone="more" onClick={() => { void import("./menu.tsx").then((m) => m.abrirMenuTreino()); }} />;
