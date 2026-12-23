// #62 Conta: o que as subtelas compartilham — dados da conta, sair, cabeçalho com voltar e o avatar de iniciais.
import type { ComponentChildren } from "preact";
import type * as C from "@ciclo/core";
import { Avatar } from "./iniciais.tsx";
import { SERVER } from "../../lib/api/index.ts";
import { S } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { CHAVE_SAINDO, saidaPendente } from "../../lib/saida/marca.ts";
import { concluirSaida, marcarSaida } from "../../lib/saida/concluir.ts";
import { mostrarAviso } from "../../lib/saida/tela.tsx";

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
  const saindo = saidaPendente(); // #626 a marca "sair pendente" sobrevive à limpeza
  try { localStorage.clear(); if (saindo) localStorage.setItem(CHAVE_SAINDO, "1"); } catch { /* sem storage */ }
  try { sessionStorage.clear(); } catch { /* sem storage */ }
}

/** Sair: apaga a sessão no servidor e o cookie, limpa o aparelho e volta para o login.
 *  #626 sem conseguir, fica a marca "sair pendente": o app refaz o logout antes de abrir qualquer coisa (lib/saida). */
export async function sair() {
  limparNavegador(); // antes da marca: com o armazenamento cheio ela ainda cabe
  if (SERVER) {
    const anotou = marcarSaida(), saiu = await concluirSaida(); // a marca antes do pedido: fechar o app no meio não perde a saída
    limparNavegador();
    if (!saiu && !anotou) return mostrarAviso(); // sem a marca, recarregar abriria a conta: o aviso fica na tela
  }
  location.hash = "#entrar"; location.reload();
}

export const nomeCompleto = (a: Pick<Account, "name" | "sobrenome"> | null) => [a?.name, a?.sobrenome].filter(Boolean).join(" ") || "Sua conta";

export { Avatar };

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
