import { precisaAprovacao, type ComidaAprovacao, type InterpretacaoComida } from "./comida-conversa.ts";
import { temConferir } from "./porcoes.ts";

type DiaDaProposta = Pick<InterpretacaoComida, "confianca"> & Parameters<typeof temConferir>[0];
export type RefeicaoPropostaChat = {
  refeicao: string; resumo: string; kcal: number; proteina: number;
  data?: string; hora?: string; texto?: string;
  itens?: Pick<InterpretacaoComida["refeicoes"][number]["itens"][number], "nome" | "texto" | "key" | "g" | "faixa" | "kcal" | "prot">[];
};

export function podeRegistrarPropostaComida(pref: ComidaAprovacao, previa: {
  dias: readonly DiaDaProposta[]; duvidas: readonly string[]; escolha: boolean; temRegistroNovo: boolean;
}): boolean {
  const { dias, duvidas, escolha, temRegistroNovo } = previa;
  return temRegistroNovo && dias.length > 0 && !dias.some(temConferir)
    && !precisaAprovacao(pref, { duvidas: [...duvidas], confianca: dias.some((d) => d.confianca === "baixa") ? "baixa" : "media" }, escolha);
}
