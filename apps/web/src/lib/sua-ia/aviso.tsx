// #133 O aviso de IA (como o do checkout): o texto vem do estadoIA do core, leva a Perfil → Sua IA, some por 7 dias ao
// dispensar e volta na hora quando o perfil de IA muda. Cada tela com "Fale com a IA" põe no máximo UM destes.
import * as C from "@ciclo/core";
import { Faixa } from "../aviso/faixa-aviso.tsx";
import { dispensaAviso, dispensarAviso, useEstadoIa } from "./estado.ts";

export function AvisoIa() {
  const e = useEstadoIa(true);
  const a = e?.estado.aviso ?? null;
  if (!C.mostrarAvisoIa(a, dispensaAviso(), Date.now()) || !a) return null;
  return <Faixa icone={a.id === "expirou" ? "warn" : "chat"} texto={a.texto} href={a.href} tom={a.id === "expirou" ? "atencao" : "info"}
    dispensar={{ rotulo: "Dispensar o aviso por 7 dias", fn: () => dispensarAviso(a) }} />;
}

/** #138 Aviso de consumo: uma chave passou de 80% do teto do dia ou do mês. Não se dispensa (some quando o gasto zera ou o teto muda). */
export function AvisoConsumo() {
  const e = useEstadoIa();
  const c = e?.conta.consumo ?? [];
  if (!c.length) return null;
  return <Faixa icone="warn" tom="atencao" href="#perfil/ia"
    texto={c.length === 1 ? c[0].texto : `${c[0].texto} ${c.length === 2 ? "Mais 1 chave" : `Mais ${c.length - 1} chaves`} perto do teto.`} />;
}
