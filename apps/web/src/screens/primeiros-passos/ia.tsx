// #133 As 2 telas de IA dos Primeiros passos (#480/#481: saíram do caminho; seguem abrindo no próprio link, #primeiros-passos/ia) (padrão do quiz: salvam por passo, Pular, Voltar). Aqui só se
// declara; a chave nunca é digitada aqui (vai para o cofre, em Perfil → Sua IA).
import * as C from "@ciclo/core";
import { S } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { go, href } from "../../lib/roteador/index.ts";
import { ComoUsa, EscolhaIa } from "../../lib/sua-ia/escolha.tsx";
import { abrirGuiaIa } from "../../lib/sua-ia/guia.tsx";
import "../../lib/sua-ia/sua-ia.css";
import { Botao } from "../../lib/ui/botao.tsx";

function mudarIa(ia: C.PerfilIa, onMudou: () => void) {
  const v = C.validarPerfilIa(ia);
  if (v.ok) { S.profile.ia = v.valor; onMudou(); }
}

export const TelaIa = ({ onMudou }: { onMudou: () => void }) =>
  <EscolhaIa valor={S.profile.ia} onChange={(ia) => mudarIa(ia, onMudou)} />;

export function TelaIaAcesso({ onMudou, onDepois }: { onMudou: () => void; onDepois: () => void }) {
  const ia = S.profile.ia, primeiro = C.caminhos(ia)[0];
  // sem IA escolhida, esta tela não tem o que perguntar: volta para a escolha (ou segue com Pular etapa)
  if (!ia) return <div class="note" role="status"><Icon id="chat" /><div>
    <p class="small">Você ainda não escolheu a sua IA (ou "Não uso IA").</p>
    <Botao style="margin-top:8px" onClick={() => go(href("primeiros-passos", ["ia"]))}><Icon id="back" />Voltar e escolher</Botao></div></div>;
  return <>
    <ComoUsa valor={ia} onChange={(novo) => mudarIa(novo, onMudou)} />
    {ia && <div class="note sia-fim" role="status"><Icon id="chat" /><div>
      <p class="small"><b>{C.resumoCaminho(ia)}</b></p>
      {primeiro && <div class="row wrapx" style="gap:8px;margin-top:8px">
        <Botao onClick={() => abrirGuiaIa([primeiro], "Configurar agora", () => go("#perfil/ia"))}><Icon id="arrow" />Configurar agora</Botao>
        <Botao v="texto" onClick={onDepois}>Depois</Botao></div>}
      <p class="tiny sub" style="margin-top:6px">Dá para trocar a qualquer hora em Perfil → Sua IA.</p></div></div>}
  </>;
}
