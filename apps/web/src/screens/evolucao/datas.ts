// #424 Datas da Evolução sem `Intl.DateTimeFormat` (o Safari do iPhone com iOS 16 já derrubou a tela por formatação, #506): só conta e tabela.
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const partes = (iso: string) => ({ a: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)), d: Number(iso.slice(8, 10)) });
const soma = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

/** "8/12" */
export const diaMes = (iso: string) => { const p = partes(iso); return `${p.d}/${p.m}`; };
/** "14 de dez" (com o ano, se não for o do `anoRef`: "14 de dez de 2025") */
export function dataCurta(iso: string, anoRef: string): string {
  const p = partes(iso);
  return `${p.d} de ${MESES[p.m - 1] ?? "?"}${String(p.a) === anoRef ? "" : ` de ${p.a}`}`;
}
/** A semana que começa na segunda `inicio`: "8 a 14/12" (ou "28/11 a 4/12" quando atravessa o mês). */
export function faixaSemana(inicio: string): string {
  const a = partes(inicio), fim = soma(inicio, 6), b = partes(fim);
  return a.m === b.m ? `${a.d} a ${b.d}/${b.m}` : `${a.d}/${a.m} a ${b.d}/${b.m}`;
}
