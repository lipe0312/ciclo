// #62 Conta: o que as subtelas compartilham — dados da conta, sair, cabeçalho com voltar e o avatar de iniciais.
import type { ComponentChildren } from "preact";
import * as C from "@ciclo/core";
import { SERVER, api } from "../../lib/api/index.ts";
import { S } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";

export interface Account {
  id?: string; // o servidor manda; a conta de administração não carrega o state, então é daqui que as telas dela sabem de quem é a preferência
  name: string | null; sobrenome: string | null; email: string | null; role: "owner" | "user"; via: string | null;
  sexo: C.Sexo | null; nascimento: string | null; alturaCm: number | null; pesoKg: number | null;
}

/** Data de versão de texto ("2026-12-18" → "18/12/2026"): o mesmo formato em Privacidade e no painel. */
export const versaoBR = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : v);
export const dia = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" }) : "nunca");

/** Some tudo o que o app guardou neste navegador (fila offline, caches de tela, preferências). A origem é só do app. */
export function limparNavegador() {
  try { localStorage.clear(); } catch { /* sem storage */ }
  try { sessionStorage.clear(); } catch { /* sem storage */ }
}

/** Sair: apaga a sessão no servidor e o cookie, limpa o aparelho e volta para o login. */
export async function sair() {
  if (SERVER) { try { await api("POST", "/auth/logout", {}); } catch { /* sem rede: o cookie some no próximo login; a tela volta ao login de qualquer jeito */ } }
  limparNavegador();
  location.hash = "#entrar"; location.reload();
}

export const nomeCompleto = (a: Pick<Account, "name" | "sobrenome"> | null) => [a?.name, a?.sobrenome].filter(Boolean).join(" ") || "Sua conta";

export function Avatar({ nome, sobrenome, grande }: { nome: string | null | undefined; sobrenome?: string | null; grande?: boolean }) {
  return <span class={`avatar${grande ? " lg" : ""}`} aria-hidden="true">{C.iniciais(nome, sobrenome)}</span>;
}

/** Cabeçalho de subtela: título e, no padrão D-06 (#558), uma linha de apoio (o "‹ Conta" é o Voltar da barra do topo; #268 não repete aqui). */
export function Sub({ titulo, sub, children }: { titulo: string; sub?: string; children?: ComponentChildren }) {
  // com Primeiros passos pendentes a barra do topo não mostra o Voltar: o "‹ Conta" fica aqui
  const semVoltarNoTopo = SERVER && S.onboarding === "pendente";
  return <div class="conta">
    {semVoltarNoTopo && <Botao v="texto" cls="conta-voltar" href="#conta"><Icon id="back" />Conta</Botao>}
    <div class="aj-tit"><h1>{titulo}</h1>{sub && <p class="sub">{sub}</p>}</div>
    {children}
  </div>;
}
