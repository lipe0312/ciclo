// #405 Faixa de dias em anéis: converte o estado do dia na forma do anel, no ícone (Lucide), na palavra e no aria-label.
// A forma carrega o estado (nunca só a cor): cheio+check = feito, aberto = hoje (proporcional), traço = descanso,
// tracejado = a fazer/falta, vazio = livre. Regra pura: o desenho vive em apps/web/src/lib/aneis.
import type { DayStatus } from "./semana.ts";

export type FormaAnel = "cheio" | "aberto" | "traco" | "tracejado" | "vazio";
export interface DiaAnel { forma: FormaAnel; icone: string; palavra: string; pct: number; rotulo: string }

const SEMANA = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const FORMA: Record<DayStatus, { forma: FormaAnel; icone: string; palavra: string }> = {
  feito: { forma: "cheio", icone: "circle-check", palavra: "feito" },
  extra: { forma: "cheio", icone: "circle-check", palavra: "treino extra" },
  hoje: { forma: "aberto", icone: "circle-dot", palavra: "hoje" },
  folga: { forma: "traco", icone: "circle-minus", palavra: "descanso" },
  pendente: { forma: "tracejado", icone: "circle-dashed", palavra: "falta" },
  faltou: { forma: "tracejado", icone: "circle-dashed", palavra: "falta" },
  planejado: { forma: "tracejado", icone: "circle-dashed", palavra: "a fazer" },
  livre: { forma: "vazio", icone: "circle", palavra: "livre" },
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
