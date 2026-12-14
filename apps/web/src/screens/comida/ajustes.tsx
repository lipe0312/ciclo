import { COMIDA_APROVACAO, COMIDA_APROVACAO_NM } from "@ciclo/core";
import type { ComidaAprovacao } from "@ciclo/core";
import { S, commit } from "../../lib/store/index.ts";
import { DEMO_PREF_COMIDA, DIET } from "../../lib/store/regras.ts";
import { SERVER, send } from "../../lib/api/index.ts";
import { Seg } from "../../lib/ui/index.tsx";
import { lsSet } from "../../lib/util.ts";
import { useGravacaoComida } from "./gravar-preferencia.tsx";

const AJUDA: Record<ComidaAprovacao, string> = {
  sempre: "O Chat mostra a prévia com itens, gramas e total. Você toca em “Registrar” para confirmar.",
  so_duvidas: "Registra direto o que ficou claro e pede conferência só quando há dúvida.",
  nunca: "Registra direto. Você confere e ajusta depois no cartão.",
};

async function salvarAprovacao(x: ComidaAprovacao): Promise<"salvo" | "pendente" | "erro"> {
  const antes = DIET.aprovacao, conta = S.account?.id;
  DIET.aprovacao = x;
  commit();
  if (!SERVER) { lsSet(DEMO_PREF_COMIDA.aprovacao, x); return "salvo"; }
  try {
    const r = await send("PATCH", "/api/home/preferencias", { comidaAprovacao: x });
    return r ? "salvo" : "pendente";
  } catch {
    if (S.account?.id === conta && DIET.aprovacao === x) { DIET.aprovacao = antes; commit(); }
    return "erro";
  }
}

export function Ajustes() {
  const v = DIET.aprovacao, { gravar, aviso } = useGravacaoComida();
  return <section class="cm-meta-secao" aria-labelledby="cm-aprovacao-titulo">
    <h3 id="cm-aprovacao-titulo">Comida dita na conversa</h3>
    <div class="cm-meta-campo">
      <p class="small sub">Pedir sua aprovação antes de registrar</p>
      <Seg label="Pedir aprovação" opts={COMIDA_APROVACAO.map((x): [ComidaAprovacao, string] => [x, COMIDA_APROVACAO_NM[x]])} value={v}
        onPick={(x) => { if (x !== v) void gravar(() => salvarAprovacao(x)); }} />
    </div>
    <p class="small sub">{AJUDA[v]} Registros do Chat aparecem como estimativa. Suas edições no Ciclo têm prioridade.</p>
    {aviso}
  </section>;
}
