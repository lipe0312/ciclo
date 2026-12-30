// #452 Os estados de uma tela que não tem o conteúdo ainda: vazio (ensina e dá 1 ação), erro (diz o que houve e como tentar de novo),
// offline (os dados do aparelho valem) e carregando (esqueleto com brilho curto). Dica (ícone + texto), sem caixa nem círculo.
import type { ComponentChildren } from "preact";
import { Dica } from "../ui/dica.tsx";
import { Botao } from "../ui/botao.tsx";

export type TipoEstado = "vazio" | "erro" | "offline";
const TITULO: Record<TipoEstado, string> = { vazio: "Nada por aqui ainda", erro: "Algo deu errado", offline: "Sem conexão" };

/** Ação opcional: link (href) ou botão (onClick). Um CTA por estado. */
export interface AcaoEstado { label: string; href?: string; onClick?: () => void }

/** `semPapel`: quem envolve o estado já é o alerta (lib/erro-app/limite.tsx); sem isto o leitor de tela anunciaria duas vezes. */
export function Estado({ tipo, titulo, children, acao, semPapel }: { tipo: TipoEstado; titulo?: string; children?: ComponentChildren; acao?: AcaoEstado; semPapel?: boolean }) {
  return <div class={`estado estado-${tipo}`}>
    {titulo !== "" && <Dica estado={tipo === "vazio" ? "info" : "atencao"} role={semPapel || tipo === "vazio" ? undefined : tipo === "erro" ? "alert" : "status"}>{titulo ?? TITULO[tipo]}</Dica>}
    {children && <p class="small sub estado-x">{children}</p>}
    {acao && (acao.href ? <Botao v="pri" href={acao.href}>{acao.label}</Botao>
      : <Botao v="pri" onClick={acao.onClick}>{acao.label}</Botao>)}
  </div>;
}
