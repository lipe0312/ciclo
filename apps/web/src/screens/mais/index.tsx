// "Mais" (celular): os destinos que não cabem na pílula (o Chat e o resto).
// #71 Com os Primeiros passos pendentes, o resto do app ainda não abre: o ⋯ mostra só o que abre (voltar ao checkup e Conta).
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
import "../conta/linhas.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";

/** O que a tela Mais lista no celular: o Chat (saiu da pílula) e os destinos de MAIS. */
const MAIS_CELULAR = [PRINCIPAL.find((d) => d.id === "chat")!, ...MAIS];

const DESC: Record<string, string> = {
  chat: "Peça ajuda para ajustar o treino e a semana", evolucao: "Séries por músculo, cargas e recordes", corpo: "Mapa de dores e medidas",
  academias: "Os aparelhos de cada lugar", perfil: "O que o treino sabe sobre você", conta: "Dados, aparência e segurança", vida: "Para onde o app cresce, módulo a módulo",
};
const Item = ({ to, icon, nm, desc }: { to: string; icon: string; nm: string; desc?: string }) =>
  <Linha href={to} icone={icon} titulo={nm} sub={desc || undefined} />;

export default function Mais({ route }: { route?: Route } = {}) {
  const tutorial = mostrarTutorialInstalar(appInstalado()); // #175 dentro do app instalado o tutorial nunca aparece
  if (tutorial && route?.parts[0] === "instalar") return <Instalar contexto="mais" onFim={() => go(route.parts[1] === "primeiros-passos" ? "#primeiros-passos" : "#mais")} />;
  if (SERVER && S.onboarding === "pendente") return <><Botao v="texto" href="#primeiros-passos" style="margin-left:-8px"><Icon id="back" />Perfil de treino</Botao><h1 style="margin-bottom:14px">Mais</h1>
    <p class="small sub" style="margin-bottom:12px">O resto do app abre quando você terminar ou pular o Perfil de treino.</p>
    <Cartao tag="nav" cls="linhas" aria-label="Mais"><Item to="#primeiros-passos" icon="target" nm="Perfil de treino" desc="Continuar de onde parou" /><Item to="#conta" icon="key" nm="Conta" desc={DESC.conta} /></Cartao></>;
  return <><h1 style="margin-bottom:14px">Mais</h1>
    <Cartao tag="nav" cls="linhas" aria-label="Chat"><Item to="#chat" icon={MAIS_CELULAR[0].icon} nm={MAIS_CELULAR[0].nm} desc={DESC.chat} /></Cartao>
    <Cartao tag="nav" cls="linhas" aria-label="Mais" style="margin-top:var(--sp-3)">{MAIS_CELULAR.slice(1).map((d) => <Item key={d.id} to={`#${d.id}`} icon={d.icon} nm={d.nm} desc={DESC[d.id]} />)}
      {tutorial && <Item to="#mais/instalar" icon="plus" nm="Instalar o app" desc="Abre direto da tela inicial" />}</Cartao>
    <Sobre /></>;
}
