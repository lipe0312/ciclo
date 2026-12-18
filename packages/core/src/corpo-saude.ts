// #490 Peso, altura e "como você se vê" juntos podem ser dado de saúde (LGPD art. 11). O consentimento de saúde cobre os quatro campos do corpo:
// hoje, com `saude_dados` desligado, a frase de saúde do cadastro é `SAUDE_NOS_TERMOS` (consentimento.ts, na caixa dos Termos); ligado o item,
// a saúde tem caixa própria. Os três primeiros vão ao resumo de contexto que a IA da pessoa lê (`contextSummary`); "onde acumula gordura" não.
import { PERFIL_ROTULO } from "./perfil.ts";

/** Campos do perfil que o resumo da IA leva e que, somados, são dado de saúde. O teste (corpo-saude-490) falha se o resumo passar a usar outro. */
export const CAMPOS_CORPO_SAUDE = ["heightCm", "weightKg", "bodyType"] as const;
export type CampoCorpoSaude = (typeof CAMPOS_CORPO_SAUDE)[number];
/** Campo do corpo que também é dado de saúde, mas fica no app: não entra no resumo da IA. */
export const CAMPOS_CORPO_SO_NO_APP = ["fatWhere"] as const;

const lista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}` : (xs[0] ?? ""));
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const rotulos = (ks: readonly string[]) => lista(ks.map((k) => PERFIL_ROTULO[k]));
/** Frase de onde a pessoa informa o corpo (Perfil, Primeiros passos). Diz a verdade de cada campo e não promete efeito no treino. NÃO é o texto
 *  da caixa do cadastro: mudar o texto selado dela exige versão nova da caixa e dispara o re-aceite. */
export const FRASE_CORPO_SAUDE = `${maiuscula(rotulos([...CAMPOS_CORPO_SAUDE, ...CAMPOS_CORPO_SO_NO_APP]))} são dados de saúde, sob o seu consentimento para dados de saúde. ${maiuscula(rotulos(CAMPOS_CORPO_SAUDE))} vão para o resumo que a sua IA lê, se você usar uma; ${rotulos(CAMPOS_CORPO_SO_NO_APP)} não vai.`;
