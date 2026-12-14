// #79 Faixa discreta (não bloqueia) enquanto não há academia: o treino saiu com peso corporal (#139: e o que a pessoa marcou).
// Aparece na Semana, no Treino e no Hoje; some quando existe uma academia; "Dispensar" esconde por 7 dias (regra no core).
// A data da dispensa fica no perfil (meta.avisos, vale em qualquer aparelho) e no aparelho (cache otimista, como na #73).
import { C, S, commit, today } from "../../lib/store/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { profileChanged } from "../../lib/store/regras.ts";
import { href } from "../../lib/roteador/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { lsGet, lsSet } from "../../lib/util.ts";
import { regenerar } from "./estado.ts";
import "./semana.css";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const KEY = () => `ciclo:sem-academia-dispensada:${SERVER ? S.account?.email ?? "?" : "demo"}`;
const dispensadaEm = (): string | null => {
  const s = S.profile.meta?.avisos?.semAcademia ?? null, l = lsGet<string | null>(KEY(), null);
  return l && (!s || l > s) ? l : s;
};
const visivel = () => C.faixaSemAcademia({ academias: S.gyms.length, dispensadaEm: dispensadaEm(), hoje: today }) === "mostrar";

/** `fixa`: a tela de pronto dos Primeiros passos repete o aviso uma vez, sem "Dispensar" nem "Refazer". */
export function AvisoSemAcademia({ fixa, semana }: { fixa?: boolean; semana?: boolean }) {
  if (fixa ? S.gyms.length > 0 : !visivel()) return null;
  const dispensar = () => {
    lsSet(KEY(), today);
    S.profile.meta = { ...S.profile.meta, avisos: { ...S.profile.meta?.avisos, semAcademia: today } };
    profileChanged(); commit();
  };
  if (semana) return <Cartao cls="sem-nota sem-nota-academia">
    <Dica estado="info">Sem academia cadastrada</Dica>
    <p class="small sub">Treino montado com peso corporal{S.profile.equipamentos?.length ? " e o que você marcou" : ""}.</p>
    <div class="sem-acts">
      <Botao href={href("academias", ["novo"])}>Cadastrar academia</Botao>
      <Botao onClick={() => void regenerar(false)}>Refazer a semana</Botao>
      <Botao v="texto" onClick={dispensar}>Dispensar por 7 dias</Botao>
    </div>
  </Cartao>;
  return <div class="note sem-academia" role="status">
    <Icon id="gym" /><div class="sem-academia-t">
      <p class="small">Treino montado com peso corporal{S.profile.equipamentos?.length ? " e o que você marcou" : ""}. Falta algum aparelho? <b>Cadastre sua academia</b> e <b>refaça o treino</b>.</p>
      {!fixa && <div class="sem-academia-a">
        <Botao href={href("academias", ["novo"])}><Icon id="plus" />Cadastrar academia</Botao>
        <Botao v="texto" onClick={() => void regenerar(false)}><Icon id="cycle" />Refazer a semana</Botao></div>}</div>
    {!fixa && <BotaoIcone rotulo="Dispensar o aviso por 7 dias" icone="x" onClick={dispensar} />}
  </div>;
}
