// #452 Log de erro sem dado pessoal + id de correlação. O Worker registra só: escopo, rota (o padrão, sem ids longos), nome do erro
// e um id curto ("ABC123"). Nunca a mensagem da exceção, o corpo do pedido, o e-mail nem a query (podem citar texto da pessoa).
// O mesmo id vai na resposta 500 (`ref`): o app mostra "código ABC123" e o dono acha a linha certa no log.
import { json } from "./http.ts";

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 letras e números sem confusão (sem I, O, 0, 1)
export const REF_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Id de correlação de 6 caracteres (32^6, ~1 bilhão): serve para achar a linha no log, não é segredo nem dado da pessoa. */
export function idCorrelacao(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALFABETO[b % 32]).join("");
}

/** A rota sem query e sem pedaço que lembre dado (com @, com dígito ou longo: e-mail, token, código de convite, id): só o formato da rota vai para o log. */
const rotaSegura = (rota: string) => rota.split("?")[0].split("/").map((p) => (/[@\d]/.test(p) || p.length > 16 ? ":x" : p)).join("/").slice(0, 80);

/** Registra o erro (escopo, rota, nome do erro, id) e devolve o id. `e` só contribui com o `name`. */
export function logarErro(escopo: string, rota: string, e: unknown): string {
  const ref = idCorrelacao();
  console.error(escopo, rotaSegura(rota), e instanceof Error ? e.name : "erro", `ref=${ref}`);
  return ref;
}

/** 500 genérico com o id de correlação (o texto continua "erro interno": o app troca pelo mapa em pt-BR). */
export const erroInterno = (ref: string, extra: Record<string, string> = {}) => json({ error: "erro interno", code: "interno", ref }, 500, extra);
