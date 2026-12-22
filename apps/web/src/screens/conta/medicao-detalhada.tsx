// #378 O interruptor da medição detalhada (Privacidade e Medição e cookies). Só aparece com o item em vigor; nasce desligado.
import { Liga } from "../../lib/ui/liga.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { aceitoAgora } from "./consentimentos-dados.ts";
import type { Consentimentos, ItemTela } from "./consentimentos-dados.ts";

export function MedicaoDetalhada({ i, c, sub }: { i: ItemTela; c: Consentimentos; sub?: string }) {
  const ligada = aceitoAgora(i);
  return <Linha alta icone="gauge" titulo={i.rotulo} sub={sub}
    valor={<Liga ligado={ligada} rotulo={i.rotulo} ocupado={c.ocupado} onMuda={(novo) => void (novo ? c.ligarDetalhada(i) : c.retirar(i))} />}>
    <small class="sub">{ligada ? "Desligar apaga os detalhes já guardados." : "Desligada. Recusar não tira nenhuma função."}</small>
  </Linha>;
}
