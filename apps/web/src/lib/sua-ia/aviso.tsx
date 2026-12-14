// #133 O aviso de IA (como o do checkout): o texto vem do estadoIA do core, leva a Perfil → Sua IA, some por 7 dias ao
// dispensar e volta na hora quando o perfil de IA muda. Cada tela com "Fale com a IA" põe no máximo UM destes.
import * as C from "@ciclo/core";
import { Icon } from "../ui/index.tsx";
import { dispensaAviso, dispensarAviso, useEstadoIa } from "./estado.ts";
import "./aviso.css";
import { Botao } from "../ui/botao.tsx";

export function AvisoIa() {
  const e = useEstadoIa(true);
  const a = e?.estado.aviso ?? null;
  if (!C.mostrarAvisoIa(a, dispensaAviso(), Date.now()) || !a) return null;
  return <div class="note aviso-ia" role="status">
    <Icon id={a.id === "expirou" ? "warn" : "chat"} />
    <a class="link44 aviso-ia-txt" href={a.href}>{a.texto}</a>
    <Botao v="texto" cls="aviso-ia-x" aria-label="Dispensar o aviso por 7 dias" onClick={() => dispensarAviso(a)}><Icon id="x" /></Botao>
  </div>;
}

/** #138 Aviso de consumo: uma chave passou de 80% do teto do dia ou do mês. Não se dispensa (some quando o gasto zera ou o teto muda). */
export function AvisoConsumo() {
  const e = useEstadoIa();
  const c = e?.conta.consumo ?? [];
  if (!c.length) return null;
  return <div class="note warn aviso-ia" role="status">
    <Icon id="warn" />
    <a class="link44 aviso-ia-txt" href="#perfil/ia">{c.length === 1 ? c[0].texto : `${c[0].texto} ${c.length === 2 ? "Mais 1 chave" : `Mais ${c.length - 1} chaves`} perto do teto.`}</a>
  </div>;
}
