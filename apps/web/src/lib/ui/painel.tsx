// #504 Painel: o cartão com cabeçalho (kicker, título e um resumo ou o ×), conteúdo e as ações no pé. Um só para a Hoje, a Comida e o Corpo.
//   <Painel titulo="Peso e medidas" resumo={<Ritmo r={r} />} acoes={<><Botao href="#corpo">Registrar</Botao><Botao v="texto" href="#corpo">Ver tudo</Botao></>}>…</Painel>
//   <Painel kicker="Nova dor" titulo="Ombro" fechar={["Desmarcar", limpar]}>…</Painel>
import type { ComponentChildren, Ref } from "preact";
import { Cartao } from "./cartao.tsx";
import { BotaoIcone } from "./botao.tsx";
import "./ui.css";

export function Painel({ kicker, titulo, resumo, fechar, acoes, children, cls, tag = "section", refEl, idTitulo }: {
  kicker?: ComponentChildren; titulo?: ComponentChildren; resumo?: ComponentChildren;
  /** [rótulo, ação] do × no canto */ fechar?: [string, () => void];
  acoes?: ComponentChildren; children?: ComponentChildren; cls?: string;
  tag?: "section" | "article" | "div"; refEl?: Ref<HTMLElement>; idTitulo?: string;
}) {
  const cab = kicker != null || titulo != null || resumo != null || fechar;
  return <Cartao tag={tag} cls={`painel${cls ? ` ${cls}` : ""}`} refEl={refEl} aria-labelledby={titulo != null ? idTitulo : undefined}>
    {cab && <header class="painel-cab"><div class="painel-tit">{kicker != null && <p class="kicker">{kicker}</p>}{titulo != null && <h2 id={idTitulo}>{titulo}</h2>}</div>
      {resumo}{fechar && <BotaoIcone icone="x" rotulo={fechar[0]} onClick={fechar[1]} />}</header>}
    {children}
    {acoes && <div class="painel-acoes">{acoes}</div>}
  </Cartao>;
}
