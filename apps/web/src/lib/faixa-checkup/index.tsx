// #63 Faixa "Complete para aprofundar mais" (quem pulou o Perfil de treino): leva ao Perfil de treino, sem modal.
// Dispensar esconde por 7 dias (neste aparelho); concluir esconde de vez. Reaproveitável na Home (#29): <FaixaCheckup />.
// A regra (estado, 7 dias) vive no core.
import { C, S, commit } from "../store/index.ts";
import { SERVER } from "../api/index.ts";
import { lsGet, lsSet } from "../util.ts";
import { Faixa } from "../aviso/faixa-aviso.tsx";

// Por conta (e-mail), para não vazar entre contas no mesmo aparelho.
const KEY = () => `ciclo:checkup-ate:${SERVER ? S.account?.email ?? "?" : "demo"}`;
/** Demo (`?demo&pulou`): conta zerada que pulou o checkup. */
const demoPulou = !SERVER && /[?&]pulou\b/.test(location.search);

export const estadoDoCheckup = (): C.EstadoCheckup =>
  demoPulou && S.profile.meta?.checkup !== "feito" ? "pulado" : C.estadoCheckup(!SERVER || S.onboarding === "concluido", S.profile.meta);
export const limparDispensaCheckup = () => lsSet(KEY(), null);

/** #608 O convite do checkup na faixa única (lib/aviso), compacto: a frase numa linha, "Completar Perfil de treino" em texto e o × que lembra em 7 dias.
 *  `secundario` ficou só por compatibilidade: a faixa nunca usa o botão principal (o da Hoje é o treino). */
export function FaixaCheckup(_: { secundario?: boolean } = {}) {
  const est = estadoDoCheckup();
  if (est === "nunca" || !C.mostrarFaixaCheckup(est, lsGet<number | null>(KEY(), null), Date.now())) return null;
  return <Faixa icone="target" texto="Complete para aprofundar mais" acoes={[{ rotulo: "Completar Perfil de treino", href: "#perfil" }]}
    dispensar={{ rotulo: "Lembrar em 7 dias", fn: () => { lsSet(KEY(), C.dispensarCheckup(Date.now())); commit(); } }} />;
}
