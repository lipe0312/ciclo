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

/** O que a tela Mais lista no celular: o Chat (saiu da pílula) e os destinos de MAIS. */
const MAIS_CELULAR = [PRINCIPAL.find((d) => d.id === "chat")!, ...MAIS];

const Item = ({ to, icon, nm, desc }: { to: string; icon: string; nm: string; desc?: string }) =>
  <a class="sec" href={to}><span class="n"><Icon id={icon} /></span><span><b>{nm}</b>{desc && <span class="small sub" style="display:block">{desc}</span>}</span><Icon id="arrow" /></a>;

export default function Mais({ route }: { route?: Route } = {}) {
  const tutorial = mostrarTutorialInstalar(appInstalado()); // #175 dentro do app instalado o tutorial nunca aparece
  if (tutorial && route?.parts[0] === "instalar") return <Instalar contexto="mais" onFim={() => go(route.parts[1] === "primeiros-passos" ? "#primeiros-passos" : "#mais")} />;
  if (SERVER && S.onboarding === "pendente") return <><h1 style="margin-bottom:14px">Mais</h1>
    <p class="small sub" style="margin-bottom:12px">O resto do app abre quando você terminar ou pular o Perfil de treino.</p>
    <nav class="stack" aria-label="Mais"><Item to="#primeiros-passos" icon="target" nm="Perfil de treino" desc="continuar de onde parou" /><Item to="#conta" icon="key" nm="Conta" /></nav></>;
  return <><h1 style="margin-bottom:14px">Mais</h1>
    <nav class="stack" aria-label="Mais">{MAIS_CELULAR.map((d) => <Item key={d.id} to={`#${d.id}`} icon={d.icon} nm={d.nm} />)}
      {tutorial && <Item to="#mais/instalar" icon="plus" nm="Instalar o app" />}</nav>
    <Sobre /></>;
}
