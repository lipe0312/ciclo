// #580 Modelos da OpenAI num lugar só: o padrão, os aceitos (com preço) e os que saíram ou têm data para sair.
// Conferido em 23/12/2026 em developers.openai.com/api/docs: deprecations, pricing e models/<id>.

/** Padrão do app: o mais barato em vigor e o substituto que a OpenAI indica para as séries GPT-4o e GPT-4.1. */
export const OPENAI_MODELO_PADRAO = "gpt-6-luna";

/** Aceitos: US$ por 1 milhão de tokens (entrada, saída; tarifa Standard, contexto curto). Todos atendem o Chat Completions
 *  e aceitam `reasoning_effort: "none"`. Fora de propósito: GPT-6 Astra, 6.1, 6.2 e 6.3 só usam ferramentas na Responses API,
 *  que o app não usa. */
export const OPENAI_PRECO: Readonly<Record<string, { in: number; out: number }>> = {
  "gpt-6-luna": { in: 0.1, out: 0.5 }, "gpt-6-sol": { in: 2, out: 10 },
  "gpt-5.6-luna": { in: 0.2, out: 1.2 }, "gpt-5.6-terra": { in: 2, out: 12 }, "gpt-5.6-sol": { in: 5, out: 30 },
  "gpt-5.5": { in: 5, out: 30 }, "gpt-5.4-mini": { in: 0.75, out: 4.5 }, "gpt-5.4": { in: 2.5, out: 15 }, "gpt-5.2": { in: 1.75, out: 14 },
};

/** Saíram ou têm data de saída (AAAA-MM-DD). */
const SAIDA: Readonly<Record<string, string>> = {
  "gpt-4o": "2027-01-14", "gpt-4o-mini": "2027-01-14", "gpt-4.1": "2027-01-14", "gpt-4.1-mini": "2027-01-14",
  "gpt-4.1-nano": "2026-10-23", "o3-mini": "2026-10-23", "o4-mini": "2026-10-23",
  "gpt-5": "2026-12-11", "gpt-5-mini": "2026-12-11", "gpt-5-nano": "2026-12-11", "o3": "2026-12-11",
  "gpt-5.1": "2027-04-01", "gpt-5.4-nano": "2027-04-01",
};

const semData = (id: string) => id.replace(/-\d{4}-\d{2}-\d{2}$/, "");
const ler = <T>(t: Readonly<Record<string, T>>, id: string): T | null => { const b = semData(id); return Object.hasOwn(t, b) ? t[b] : null; };
/** Preço do modelo aceito (com ou sem data no ID); fora da tabela → null. */
export const precoOpenai = (id: string) => ler(OPENAI_PRECO, id);
/** Data de saída do modelo (AAAA-MM-DD), ou null se ele não está na lista dos que saem. */
export const saidaOpenai = (id: string) => ler(SAIDA, id);
/** GPT-5.4 em diante: no Chat Completions, ferramenta só funciona com `reasoning_effort: "none"`. */
export const ferramentaSoSemRaciocinio = (id: string) => semData(id) !== "gpt-5.2";

/** Corpo da chamada com a chave do servidor (resposta curta em JSON). Sem raciocínio: ele gastaria o limite de saída, que é
 *  também o que o teto mensal reserva. Modelo fora da tabela (OPENAI_MODEL) vai sem o campo, que ele pode não aceitar. */
export const parametrosOpenaiServidor = (modelo: string, maxSaida: number): Record<string, unknown> =>
  ({ model: modelo, max_completion_tokens: maxSaida, ...(precoOpenai(modelo) ? { reasoning_effort: "none" } : {}) });
