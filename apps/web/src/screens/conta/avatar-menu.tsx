// #62 O menu da bolinha de perfil (Conta, Perfil e Sair): baixa só no toque (#504, orçamento de JS #64).
import { S } from "../../lib/store/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { nomeCompleto, sair } from "./comum.tsx";
import "./linhas.css";

export function abrirMenu() {
  const a = S.account as { name: string | null; sobrenome?: string | null; email?: string | null } | null;
  openSheet(() => <div class="avatar-menu">
    <SheetHead kicker="Conta" title={SERVER ? nomeCompleto({ name: a?.name ?? null, sobrenome: a?.sobrenome ?? null }) : "Demonstração"} />
    {SERVER && a?.email && <p class="small sub">{a.email}</p>}
    <Linha href="#conta" onClick={closeSheet} icone="user" titulo="Conta" />
    <Linha href="#conta/perfil" onClick={closeSheet} icone="edit" titulo="Perfil" />
    {SERVER && <Botao v="perigo" cheio onClick={() => { closeSheet(); void sair(); }}>Sair</Botao>}
  </div>);
}
