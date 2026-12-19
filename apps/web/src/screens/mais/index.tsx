// "Mais" (celular): os destinos que não cabem na pílula (o Chat e o resto).
// #71 Com os Primeiros passos pendentes, o resto do app ainda não abre: o ⋯ mostra só o que abre (voltar ao checkup e Conta).
// #558 (D-06) padrão de ajustes: a linha da pessoa (Avatar) abre a Conta; depois os grupos Conversar, Seu treino e Acompanhar,
// cada um num Cartao de vidro com Linhas (./conta/grupo.tsx). Os destinos continuam vindo de nav.ts (MAIS).
import { MAIS, PRINCIPAL } from "../../nav.ts";
import { S } from "../../lib/store/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import type { Route } from "../../lib/roteador/index.ts";
import { go } from "../../lib/roteador/index.ts";
import { mostrarTutorialInstalar } from "@ciclo/core";
import { Instalar } from "../entrar/instalar.tsx";
import { appInstalado } from "../entrar/instalar-evento.ts";
import Sobre from "./sobre.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Grupo } from "../conta/grupo.tsx";
import { Avatar, nomeCompleto } from "../conta/comum.tsx";

/** Grupo de cada destino de MAIS; um destino novo em nav.ts sem grupo cai em Acompanhar (nunca some da tela). */
const GRUPO: Record<string, "treino" | "acompanhar" | "conta"> = { perfil: "treino", academias: "treino", corpo: "treino", evolucao: "acompanhar", vida: "acompanhar", conta: "conta" };
const NOME: Record<string, string> = { perfil: "Perfil de treino", corpo: "Corpo e dores" };
const ICONE: Record<string, string> = { perfil: "target" };
const DESC: Record<string, string> = {
  chat: "Peça ajuda para ajustar o treino e a semana", evolucao: "Séries por músculo, cargas e recordes", perfil: "O que o treino sabe sobre você",
  conta: "Conta, Sua IA, segurança e dados", vida: "Para onde o app cresce",
};
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** Valor curto à direita da linha (só o que o aparelho já sabe, sem ir ao servidor). */
const valor = (id: string) => id === "academias" && S.gyms.length ? String(S.gyms.length) : id === "corpo" && S.pains.length ? plural(S.pains.length, "dor", "dores") : undefined;

const Item = ({ id, icon, nm }: { id: string; icon: string; nm: string }) =>
  <Linha href={`#${id}`} icone={ICONE[id] ?? icon} titulo={NOME[id] ?? nm} sub={DESC[id]} valor={valor(id)} />;

function Pessoa() {
  const a = S.account as { name?: string | null; sobrenome?: string | null } | null;
  const nome = SERVER ? nomeCompleto({ name: a?.name ?? null, sobrenome: a?.sobrenome ?? null }) : "Demonstração";
  return <Grupo rotulo="Sua conta" nav><Linha href="#conta" icone={<Avatar nome={SERVER ? a?.name ?? null : "Demo"} sobrenome={a?.sobrenome ?? null} />} titulo={nome} sub={DESC.conta} /></Grupo>;
}

export default function Mais({ route }: { route?: Route } = {}) {
  const tutorial = mostrarTutorialInstalar(appInstalado()); // #175 dentro do app instalado o tutorial nunca aparece
  if (tutorial && route?.parts[0] === "instalar") return <Instalar contexto="mais" onFim={() => go(route.parts[1] === "primeiros-passos" ? "#primeiros-passos" : "#mais")} />;
  if (SERVER && S.onboarding === "pendente") return <div class="aj"><Botao v="texto" href="#primeiros-passos" style="margin-left:-8px"><Icon id="back" />Perfil de treino</Botao>
    <div class="aj-tit"><h1>Mais</h1><p class="sub">O resto do app abre quando você terminar ou pular o Perfil de treino.</p></div>
    <Grupo rotulo="Mais" nav><Linha href="#primeiros-passos" icone="target" titulo="Perfil de treino" sub="Continuar de onde parou" /><Linha href="#conta" icone="key" titulo="Conta" sub="Dados, aparência e segurança" /></Grupo></div>;
  const chat = PRINCIPAL.find((d) => d.id === "chat")!;
  const de = (g: string) => MAIS.filter((d) => (GRUPO[d.id] ?? "acompanhar") === g);
  return <div class="aj">
    <div class="aj-tit"><h1>Mais</h1></div>
    <Pessoa />
    <Grupo titulo="Conversar" nav><Item id="chat" icon={chat.icon} nm={chat.nm} /></Grupo>
    <Grupo titulo="Seu treino" nav>{de("treino").map((d) => <Item key={d.id} id={d.id} icon={d.icon} nm={d.nm} />)}</Grupo>
    <Grupo titulo="Acompanhar" nav>{de("acompanhar").map((d) => <Item key={d.id} id={d.id} icon={d.icon} nm={d.nm} />)}
      {tutorial && <Linha href="#mais/instalar" icone="plus" titulo="Instalar o app" sub="Abre direto da tela inicial" />}</Grupo>
    <Sobre />
  </div>;
}
