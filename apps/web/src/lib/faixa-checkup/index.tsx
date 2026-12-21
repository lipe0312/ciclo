// #63 Cartão "Complete para aprofundar mais" (quem pulou o Perfil de treino): leva ao Perfil de treino, sem modal.
// Dispensar esconde por 7 dias (neste aparelho); concluir esconde de vez. Reaproveitável na Home (#29): <FaixaCheckup />.
// A regra (estado, 7 dias) vive no core.
import { C, S, commit } from "../store/index.ts";
import { SERVER } from "../api/index.ts";
import { Icon } from "../ui/index.tsx";
import { lsGet, lsSet } from "../util.ts";
import { Botao } from "../ui/botao.tsx";
import { Cartao } from "../ui/cartao.tsx";

// Por conta (e-mail), para não vazar entre contas no mesmo aparelho.
const KEY = () => `ciclo:checkup-ate:${SERVER ? S.account?.email ?? "?" : "demo"}`;
/** Demo (`?demo&pulou`): conta zerada que pulou o checkup. */
const demoPulou = !SERVER && /[?&]pulou\b/.test(location.search);

export const estadoDoCheckup = (): C.EstadoCheckup =>
  demoPulou && S.profile.meta?.checkup !== "feito" ? "pulado" : C.estadoCheckup(!SERVER || S.onboarding === "concluido", S.profile.meta);
export const limparDispensaCheckup = () => lsSet(KEY(), null);

/** `secundario` (#431): na Hoje o único .pri da tela é o "Começar treino"; a faixa usa o botão secundário. */
export function FaixaCheckup({ secundario }: { secundario?: boolean } = {}) {
  const est = estadoDoCheckup();
  if (est === "nunca" || !C.mostrarFaixaCheckup(est, lsGet<number | null>(KEY(), null), Date.now())) return null;
  return <Cartao tag="section" cls="note-checkup" aria-labelledby="aprofundar-t">
    <div class="row start" style="gap:10px"><Icon id="target" style="color:var(--acc);margin-top:2px" />
      <div style="flex:1;min-width:0"><p class="kicker">Perfil de treino</p><h2 id="aprofundar-t" style="margin-top:4px">Complete para aprofundar mais</h2>
        <p class="small sub" style="margin-top:4px">Músculos que mais importam, dores e corpo deixam o treino mais certo para você. Leva 2 min.</p></div></div>
    <div class="row wrapx note-checkup-a"><Botao v={secundario ? undefined : "pri"} href="#perfil">Completar Perfil de treino</Botao>
      <Botao v="texto" onClick={() => { lsSet(KEY(), C.dispensarCheckup(Date.now())); commit(); }}>Lembrar em 7 dias</Botao></div>
  </Cartao>;
}
