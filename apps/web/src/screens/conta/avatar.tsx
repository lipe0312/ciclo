// #62 Bolinha de perfil no topo da Home, à direita: iniciais da conta; abre o menu com Conta e Sair (./avatar-menu.tsx, baixa no toque).
import { S } from "../../lib/store/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { Avatar } from "./iniciais.tsx";
import "./conta.css";
import { BotaoIcone } from "../../lib/ui/botao.tsx";
import { baixarNoToque } from "../../lib/tela-lenta/no-toque.ts";

export const menu = baixarNoToque(() => import("./avatar-menu.tsx"));

export function AvatarMenu() {
  const a = S.account as { name: string | null; sobrenome?: string | null } | null;
  return <BotaoIcone cls="avatar-btn" onClick={() => { menu((m) => m.abrirMenu()); }} rotulo={`Abrir menu da conta${a?.name ? ` de ${a.name}` : ""}`} aria-haspopup="dialog">
    <Avatar nome={SERVER ? a?.name ?? null : "Demo"} sobrenome={a?.sobrenome ?? null} />
  </BotaoIcone>;
}
