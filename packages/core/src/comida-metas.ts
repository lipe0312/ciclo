/** Proteína: a meta é mostrada em g/kg e guardada em g/dia (limites do servidor, perfil.ts). Passo e limites: campo-numero.ts. */
export const proteinaDaMeta = (gkg: number, kg = 70) => Math.max(20, Math.min(500, Math.round(kg * Math.round(gkg * 10) / 10))); // em décimos: 85 × 2,3 = 196, não 195
