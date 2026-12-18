// #398/#400 O que vai no <html> ao abrir: tema, modo, vidro e nível gráfico (D-01 §3.1, §3.4h). Fica no pacote inicial (teto de 130 KB, #64),
// por isso é mínimo e sem o core: lê a última escolha guardada neste aparelho (a da conta chega depois, em ./index.ts, que valida tudo com o
// core) e pinta antes de a tela aparecer. Valor estranho no armazenamento vira o padrão. `data-graf` é sempre alto|eco: "auto" nunca fica no DOM.
import { lsGet } from "../util.ts";
import { pintarBarra } from "./barra.ts";

export const CHAVE_APARENCIA = "ciclo:aparencia";
export const sistemaEscuro = () => !matchMedia("(prefers-color-scheme: light)").matches;

/** O convite (e o cadastro) abre em escuro com Reishi, qualquer que seja o cache deste aparelho (decisão do dono, 12/12). */
export const rotaDeConvite = () => /^#convite\b/.test(location.hash);

const palavra = (v: unknown, padrao: string) => (typeof v === "string" && /^[a-z]{3,8}$/.test(v) ? v : padrao);

/** Primeira pintura: a última escolha deste aparelho (guardada por ./index.ts com o nível já decidido) ou o padrão, Reishi escuro. */
export function aplicarDoAparelho() {
  const c = (rotaDeConvite() ? null : lsGet<Record<string, unknown> | null>(CHAVE_APARENCIA, null)) ?? {};
  const modo = palavra(c.modo, !rotaDeConvite() && lsGet<string>("ciclo:theme", "") === "light" ? "claro" : "escuro"); // "ciclo:theme" é a escolha de antes da #398
  const r = document.documentElement;
  r.setAttribute("data-tema", palavra(c.tema, "reishi"));
  r.setAttribute("data-modo", modo === "sistema" ? (sistemaEscuro() ? "escuro" : "claro") : modo);
  r.setAttribute("data-vidro", palavra(c.vidro, "padrao"));
  if (c.nivel === "eco" || c.nivel === "alto") r.setAttribute("data-graf", c.nivel);
  pintarBarra(); // #443 a barra do navegador acompanha o fundo do tema e do modo
}
