// #405 Faixa de dias em anéis: converte o estado do dia na forma do anel, no ícone (Lucide), na palavra e no aria-label.
// A forma carrega o estado (nunca só a cor): cheio+check = feito, aberto = hoje (proporcional), traço = descanso,
// tracejado = a fazer/falta, vazio = livre. Regra pura: o desenho vive em apps/web/src/lib/aneis.
import type { DayStatus } from "./semana.ts";

export type FormaAnel = "cheio" | "aberto" | "traco" | "tracejado" | "vazio";
/** #524 cor do estado, além da forma: feito = --st-feito (verde), atencao = --st-atencao (âmbar), hoje = destaque, neutro = trilho. */
export type TomAnel = "feito" | "atencao" | "hoje" | "neutro";
/** `curta` = a palavra curta do estado (a faixa não a escreve mais sob o anel, #524); `palavra` vai no aria-label. */
export interface DiaAnel { forma: FormaAnel; tom: TomAnel; icone: string; palavra: string; curta: string; pct: number; rotulo: string }

const SEMANA = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const FORMA: Record<DayStatus, { forma: FormaAnel; tom: TomAnel; icone: string; palavra: string; curta: string }> = {
  feito: { forma: "cheio", tom: "feito", icone: "circle-check", palavra: "feito", curta: "feito" },
  extra: { forma: "cheio", tom: "feito", icone: "circle-check", palavra: "treino extra", curta: "extra" },
  hoje: { forma: "aberto", tom: "hoje", icone: "circle-dot", palavra: "hoje", curta: "hoje" },
  folga: { forma: "traco", tom: "neutro", icone: "circle-minus", palavra: "descanso", curta: "descanso" },
  pendente: { forma: "tracejado", tom: "atencao", icone: "circle-dashed", palavra: "sem resposta", curta: "?" },
  faltou: { forma: "tracejado", tom: "atencao", icone: "circle-dashed", palavra: "falta", curta: "falta" },
  planejado: { forma: "tracejado", tom: "atencao", icone: "circle-dashed", palavra: "a fazer", curta: "" },
  livre: { forma: "vazio", tom: "neutro", icone: "circle", palavra: "livre", curta: "" },
};

/** "Quinta, 11 de dezembro" a partir de AAAA-MM-DD (sem fuso: conta só o calendário). */
export function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const dow = (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7;
  return `${SEMANA[dow]}, ${d} de ${MESES[m - 1]}`;
}

/** `pct` é o andamento do dia (0 a 100); só conta no dia de hoje. */
export function formaDoDia(status: DayStatus, date: string, pct = 0): DiaAnel {
  const f = FORMA[status];
  const p = f.forma === "aberto" ? Math.max(0, Math.min(100, Math.round(pct))) : f.forma === "cheio" ? 100 : 0;
  const rotulo = `${dataPorExtenso(date)}: ${f.palavra}${f.forma === "aberto" ? `, ${p}% do dia` : ""}`;
  return { ...f, pct: p, rotulo };
}
