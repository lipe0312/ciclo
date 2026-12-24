// Relógio do servidor no fuso do app (America/Sao_Paulo, UTC−3). Neutro: Worker, API e MCP usam daqui.
const SP = 3 * 3600e3;
/** Data de hoje (YYYY-MM-DD) em São Paulo. */
export const hojeSP = () => dataSP(Date.now());
/** Data (YYYY-MM-DD) de um instante em São Paulo. */
export const dataSP = (ms: number) => new Date(ms - SP).toISOString().slice(0, 10);
