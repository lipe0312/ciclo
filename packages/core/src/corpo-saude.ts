// #490 Peso, altura e "como você se vê" juntos podem ser dado de saúde (LGPD art. 11): ficam sob o consentimento de saúde e vão ao resumo
// de contexto que a IA da pessoa lê (`contextSummary`). Uma lista e uma frase, para a Política, o consentimento e as telas dizerem o mesmo.
import { PERFIL_ROTULO } from "./perfil.ts";

/** Campos do perfil que o resumo da IA leva e que, somados, são dado de saúde. O teste (corpo-saude-490) falha se o resumo passar a usar outro. */
export const CAMPOS_CORPO_SAUDE = ["heightCm", "weightKg", "bodyType"] as const;
export type CampoCorpoSaude = (typeof CAMPOS_CORPO_SAUDE)[number];

const lista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}` : (xs[0] ?? ""));
/** Frase de onde a pessoa informa o corpo (Perfil, Primeiros passos) e que a caixa de saúde do cadastro reaproveita. Sem prometer efeito no treino. */
export const FRASE_CORPO_SAUDE = `${lista(CAMPOS_CORPO_SAUDE.map((k) => PERFIL_ROTULO[k]))} são dados de saúde: ficam sob o seu consentimento e vão para o resumo que a sua IA lê, se você usar uma.`;
