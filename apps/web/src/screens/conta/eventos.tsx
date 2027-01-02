// #779 Conta › Segurança: a folha "Atividade da conta" (chunk à parte, baixa no toque). Só os eventos da própria conta; o texto de cada
// um vem do core. Estados: carregando, vazio, falha (com o próximo passo) e a lista. Em cima, o que fazer se algo não foi você: "Sair de
// todos" só encerra sessões, então a passkey, o conector e os códigos vêm antes, com atalho.
import { useEffect, useState } from "preact/hooks";
import { GUARDA_EVENTOS_DIAS } from "@ciclo/core";
import { EVENTOS_NA_TELA, textoDoEvento, type EventoConta } from "@ciclo/core/eventos-conta";
import { api } from "../../lib/api/index.ts";
import { Estado } from "../../lib/aviso/index.tsx";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Grupo } from "./grupo.tsx";

/** `passkeys` abre a folha Face ID e passkeys. `admin`: a conta de administração não tem Sua IA. `google`: dá para conectar o Google. */
export interface OpcoesEventos { passkeys?: () => void; admin?: boolean; google?: boolean }

export function FolhaEventos({ passkeys, admin = false, google = false }: OpcoesEventos) {
  const [lista, setLista] = useState<EventoConta[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const ler = async () => {
    setFalhou(false); setLista(null);
    try { setLista((await api<{ eventos: EventoConta[] }>("GET", "/api/account/eventos")).eventos); } catch { setFalhou(true); }
  };
  useEffect(() => { void ler(); }, []);
  return <div class="aj seg-folha">
    <SheetHead kicker="Segurança" title="Atividade da conta" />
    <p class="small sub">Serve para você perceber um acesso que não foi seu. No app, só você vê esta lista.</p>
    <Grupo titulo="Não reconhece algo?" nota={`Depois, em Segurança, ${google ? "confira o Google conectado, " : ""}toque em Ver códigos novos e, por fim, em Sair de todos.`}>
      <Linha icone="key" titulo="Face ID e passkeys" sub="Apague a passkey que não é sua" onClick={passkeys ?? closeSheet} />
      {!admin && <Linha icone="chat" titulo="Sua IA" sub="Revogue o conector que não é seu" href="#perfil/ia" />}
    </Grupo>
    {falhou ? <Estado tipo="erro" titulo="Não deu para carregar a atividade" acao={{ label: "Tentar de novo", onClick: () => void ler() }}>Confira a conexão e tente de novo.</Estado>
      : lista === null ? <p class="small sub" aria-busy="true">Carregando…</p>
      : !lista.length ? <Estado tipo="vazio" titulo="Nada registrado ainda">{admin ? "As próximas entradas, passkeys e exportações aparecem aqui." : "As próximas entradas, passkeys, exportações e conexões de IA aparecem aqui."}</Estado>
      : <Grupo titulo="Registros">
        {lista.map((e, i) => { const t = textoDoEvento(e); return <Linha key={i} icone={t.alerta ? "warn" : "clock"} titulo={t.titulo} sub={t.sub} />; })}
      </Grupo>}
    <p class="small sub">{lista?.length === EVENTOS_NA_TELA ? `Aqui aparecem ${EVENTOS_NA_TELA}, com lugar para o último de cada tipo; a lista toda vai na cópia dos seus dados. ` : ""}Cada registro sai sozinho depois de {GUARDA_EVENTOS_DIAS} dias. Não dá para apagar um registro só; tudo sai junto com a conta.</p>
  </div>;
}

export const abrirEventos = (o: OpcoesEventos = {}) => openSheet(() => <FolhaEventos {...o} />);
