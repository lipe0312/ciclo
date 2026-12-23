// #626 Saída que ficou por terminar (o logout falhou no aparelho). O app guarda só o horário do toque em Sair e refaz o logout
// antes de abrir qualquer dado; o servidor nunca encerra por engano a sessão de quem entrou depois.

/** Cabeçalho do logout atrasado: há quantos ms a pessoa tocou em Sair (idade, não horário: não depende do relógio do servidor). */
export const CABECALHO_SAIU_HA = "X-Ciclo-Saiu-Ha";
/** Só uma sessão criada há pouco pode ser poupada: relógio do aparelho adiantado não salva sessão antiga. */
export const SESSAO_FRESCA_MS = 10 * 60_000;

/** O logout terminou? 2xx com `ok: true` do servidor (não a página de um portal cativo) ou 401 (já não há sessão). */
export const saidaConcluida = (status: number, ok: unknown) => status === 401 || (status >= 200 && status < 300 && ok === true);

/** Idade do toque em Sair a partir da marca (o horário). Marca estragada ou relógio voltado = 0 (encerra tudo). */
export const idadeDaSaida = (marca: string | null, agora: number) => (Number(marca) > 0 ? Math.max(0, agora - Number(marca)) : 0);

/** Até que horário de criação a sessão é da saída pedida; mais nova que isso é de quem entrou depois. null = sem corte. */
export function corteDaSaida(haMs: string | null | undefined, agora: number): number | null {
  if (!haMs || !/^\d{1,12}$/.test(haMs)) return null;
  return Math.max(agora - Number(haMs), agora - SESSAO_FRESCA_MS);
}
