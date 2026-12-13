// #406 Regras puras da conversa (Chat e Comida): limite de sugestões, um foco por vez, o que o botão da direita faz,
// hierarquia da bolha (1ª linha), separador de dia, "lida" e o tempo da gravação. Sem DOM, para testar direto.

/** decisao-comida §3 e componentes §13 (dica 8): no máximo 3 sugestões, a 1ª em destaque suave. */
export const MAX_SUGESTOES = 3;
export const limitarSugestoes = <T>(itens: readonly T[]): T[] => itens.slice(0, MAX_SUGESTOES);

/**
 * Um foco por vez (decisao-comida §3): com um cartão em edição, composer e sugestões saem. Com texto no campo, as
 * sugestões saem da frente (o texto já é o assunto); o composer fica.
 */
export function focoDaConversa({ editando, temTexto = false }: { editando: number; temTexto?: boolean }): { composer: boolean; sugestoes: boolean } {
  const livre = editando <= 0;
  return { composer: livre, sugestoes: livre && !temTexto };
}

/** O botão da direita do composer: microfone sem texto, enviar com texto. Gravando, continua sendo o microfone (parar). */
export const acaoPrimaria = ({ temTexto, gravando }: { temTexto: boolean; gravando: boolean }): "falar" | "enviar" => (temTexto && !gravando ? "enviar" : "falar");

/** Hierarquia da bolha: a 1ª linha (ou a 1ª frase curta, havendo 2 ou mais) vai em negrito; frase única fica inteira. */
export function primeiraLinha(texto: string): { titulo: string | null; resto: string } {
  const t = texto.trim();
  if (!t) return { titulo: null, resto: "" };
  const q = t.indexOf("\n");
  if (q > 0) return { titulo: t.slice(0, q).trim(), resto: t.slice(q + 1).trim() };
  const m = /^(.{1,80}?[.!?])\s+(\S[\s\S]*)$/.exec(t);
  return m ? { titulo: m[1], resto: m[2] } : { titulo: null, resto: t };
}

const diaDe = (ms: number) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
/** "Hoje", "Ontem" ou dd/mm. */
export function rotuloDia(ms: number, agora: number): string {
  const dif = Math.round((diaDe(agora) - diaDe(ms)) / 86_400_000);
  if (dif === 0) return "Hoje";
  if (dif === 1) return "Ontem";
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}
/** O separador de dia entra na 1ª mensagem e sempre que o dia muda. */
export const novoDia = (anterior: number | null, atual: number) => anterior == null || diaDe(anterior) !== diaDe(atual);

/** "Lida": a minha mensagem vira lida quando uma resposta do assistente (papel "ia") veio depois; aviso ou erro local não conta. */
export function foiLida(papeis: readonly string[], i: number): boolean {
  for (let k = i + 1; k < papeis.length; k++) if (papeis[k] === "ia") return true;
  return false;
}

/**
 * Geração da transcrição: cada fala leva o número vigente quando começa; enviar a mensagem ou desmontar o composer invalida
 * (soma 1). Uma transcrição que chega depois (Whisper demora) com número velho não sobrescreve o rascunho.
 */
export function criarGeracao() {
  let g = 0;
  return { atual: () => g, invalidar: () => { g++; }, vale: (n: number) => n === g };
}

/** Tempo da faixa de gravação: m:ss. */
export const formatarTempo = (seg: number) => `${Math.floor(seg / 60)}:${String(Math.floor(seg % 60)).padStart(2, "0")}`;
