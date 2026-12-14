// #62 Bolinha de perfil no topo da Home, à direita: iniciais da conta; abre o menu com Conta e Sair.
import { S } from "../../lib/store/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { Avatar, nomeCompleto, sair } from "./comum.tsx";
import "./conta.css";
import "./linhas.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { BotaoIcone } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";

export function AvatarMenu() {
  const a = S.account as { name: string | null; sobrenome?: string | null; email?: string | null } | null;
  const nome = SERVER ? a?.name ?? null : "Demo";
  const abrir = () => openSheet(() => <div class="avatar-menu">
    <SheetHead kicker="Conta" title={SERVER ? nomeCompleto({ name: a?.name ?? null, sobrenome: a?.sobrenome ?? null }) : "Demonstração"} />
    {SERVER && a?.email && <p class="small sub">{a.email}</p>}
    <Linha href="#conta" onClick={closeSheet} icone="user" titulo="Conta" />
    <Linha href="#conta/perfil" onClick={closeSheet} icone="edit" titulo="Perfil" />
    {SERVER && <Botao v="perigo" cheio onClick={() => { closeSheet(); void sair(); }}>Sair</Botao>}
  </div>);
  return <BotaoIcone cls="avatar-btn" onClick={abrir} rotulo={`Abrir menu da conta${a?.name ? ` de ${a.name}` : ""}`} aria-haspopup="dialog">
    <Avatar nome={nome} sobrenome={a?.sobrenome ?? null} />
  </BotaoIcone>;
}
