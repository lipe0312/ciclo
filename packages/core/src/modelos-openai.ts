// #580 Modelos da OpenAI num lugar só: o padrão, os aceitos (com preço) e os que saíram ou têm data para sair.
// Conferido em 23/12/2026 em developers.openai.com/api/docs: deprecations, pricing e models/<id>.

/** Padrão do app: o mais barato em vigor e o substituto que a OpenAI indica para as séries GPT-4o e GPT-4.1. */
export const OPENAI_MODELO_PADRAO = "gpt-6-luna";

/** Aceitos: US$ por 1 milhão de tokens (entrada, saída; tarifa Standard, contexto curto). Todos atendem o Chat Completions
 *  e aceitam `reasoning_effort: "none"`. Fora de propósito: GPT-6 Astra, 6.1, 6.2 e 6.3 só usam ferramentas na Responses API,
 *  que o app não usa. */
export const OPENAI_PRECO: Readonly<Record<string, { in: number; out: number }>> = {
  "gpt-6-luna": { in: 0.1, out: 0.5 }, "gpt-6-sol": { in: 2, out: 10 },
  "gpt-5.6-luna": { in: 0.2, out: 1.2 }, "gpt-5.6-terra": { in: 2, out: 12 }, "gpt-5.6-sol": { in: 5, out: 30 }, "gpt-5.6": { in: 5, out: 30 },
  "gpt-5.5": { in: 5, out: 30 }, "gpt-5.4-mini": { in: 0.75, out: 4.5 }, "gpt-5.4": { in: 2.5, out: 15 }, "gpt-5.2": { in: 1.75, out: 14 },
};

/** Saíram ou têm data de saída (AAAA-MM-DD). Os que ainda respondem valem até a data para a chave sem o
 *  substituto; nos `desligado`, o preço é o que tinham e serve só para dizer se o novo pode custar mais. */
const SAIDA: Readonly<Record<string, { em: string; in: number; out: number; desligado?: true }>> = {
  "gpt-4o": { em: "2027-01-14", in: 2.5, out: 10 }, "gpt-4o-mini": { em: "2027-01-14", in: 0.15, out: 0.6 },
  "gpt-4.1": { em: "2027-01-14", in: 2, out: 8 }, "gpt-4.1-mini": { em: "2027-01-14", in: 0.4, out: 1.6 },
  "gpt-5.1": { em: "2027-04-01", in: 1.25, out: 10 }, "gpt-5.4-nano": { em: "2027-04-01", in: 0.2, out: 1.25 },
  "gpt-4o-2024-05-13": { em: "2026-10-23", in: 2.5, out: 10, desligado: true }, // esta versão saiu antes das outras do gpt-4o
  "gpt-4.1-nano": { em: "2026-10-23", in: 0.1, out: 0.4, desligado: true },
  "o3-mini": { em: "2026-10-23", in: 1.1, out: 4.4, desligado: true }, "o4-mini": { em: "2026-10-23", in: 1.1, out: 4.4, desligado: true },
  "gpt-5": { em: "2026-12-11", in: 1.25, out: 10, desligado: true }, "gpt-5-mini": { em: "2026-12-11", in: 0.25, out: 2, desligado: true },
  "gpt-5-nano": { em: "2026-12-11", in: 0.05, out: 0.4, desligado: true }, "o3": { em: "2026-12-11", in: 2, out: 8, desligado: true },
};

const semData = (id: string) => id.replace(/-\d{4}-\d{2}-\d{2}$/, "");
const ler = <T>(t: Readonly<Record<string, T>>, id: string): T | null => {
  const b = Object.hasOwn(t, id) ? id : semData(id); // a versão com data pode ter linha própria
  return Object.hasOwn(t, b) ? t[b] : null;
};
/** Preço do modelo em vigor (com ou sem data no ID); fora da tabela → null. */
export const precoOpenai = (id: string) => ler(OPENAI_PRECO, id);
/** Preço para a conta do teto: em vigor ou com data para sair; os que já saíram e os desconhecidos → null (lado seguro). */
export const precoCobradoOpenai = (id: string): { in: number; out: number } | null => {
  const s = ler(SAIDA, id);
  return precoOpenai(id) ?? (s && !s.desligado ? { in: s.in, out: s.out } : null);
};
/** O modelo novo pode custar mais que o antigo? Antigo sem preço conhecido: só o padrão (o mais barato) garante que não. */
export function podeCustarMais(antigo: string, novo: string): boolean {
  const a = precoOpenai(antigo) ?? ler(SAIDA, antigo), n = precoCobradoOpenai(novo);
  return a && n ? n.in > a.in || n.out > a.out : novo !== OPENAI_MODELO_PADRAO;
}
/** Data de saída do modelo (AAAA-MM-DD), ou null se ele não está na lista dos que saem. */
export const saidaOpenai = (id: string) => ler(SAIDA, id)?.em ?? null;
/** Ainda responde: em vigor, ou com data de saída que não chegou (no dia da saída já não conta com ele). */
export const respondeOpenai = (id: string, hoje: string) => !!precoOpenai(id) || (saidaOpenai(id) ?? "") > hoje;
/** O mais barato que ainda responde; um que vai sair só entra se não houver outro em vigor. */
export function maisBaratoOpenai(ids: readonly string[], hoje: string): string | null {
  const custo = (id: string) => { const p = precoCobradoOpenai(id)!; return p.in + p.out; };
  const emVigor = ids.filter((id) => precoOpenai(id));
  const l = emVigor.length ? emVigor : ids.filter((id) => respondeOpenai(id, hoje));
  return [...l].sort((a, b) => custo(a) - custo(b) || a.localeCompare(b))[0] ?? null;
}
/** Série GPT-4: não tem esforço de raciocínio. */
export const semEsforcoOpenai = (id: string) => id.startsWith("gpt-4");
/** GPT-5.4 em diante: no Chat Completions, ferramenta só funciona com `reasoning_effort: "none"`. */
export const ferramentaSoSemRaciocinio = (id: string) => !semEsforcoOpenai(id) && !["gpt-5.1", "gpt-5.2"].includes(semData(id));

/** Corpo da chamada com a chave do servidor (resposta curta em JSON). Sem raciocínio: ele gastaria o limite de saída, que é
 *  também o que o teto mensal reserva. Modelo fora da tabela (OPENAI_MODEL) vai sem o campo, que ele pode não aceitar. */
export const parametrosOpenaiServidor = (modelo: string, maxSaida: number): Record<string, unknown> =>
  ({ model: modelo, max_completion_tokens: maxSaida, ...(precoOpenai(modelo) ? { reasoning_effort: "none" } : {}) });
