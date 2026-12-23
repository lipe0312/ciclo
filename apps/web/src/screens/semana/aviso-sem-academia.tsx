// #79 Faixa discreta (não bloqueia) enquanto não há academia: o treino saiu com peso corporal (#139: e o que a pessoa marcou).
// Aparece na Semana, no Treino e no Hoje; some quando existe uma academia; "Dispensar" esconde por 7 dias (regra no core).
// A data da dispensa fica no perfil (meta.avisos, vale em qualquer aparelho) e no aparelho (cache otimista, como na #73).
import { C, S, commit, today } from "../../lib/store/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { profileChanged } from "../../lib/store/regras.ts";
import { href } from "../../lib/roteador/index.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { lsGet, lsSet } from "../../lib/util.ts";
import { regenerar } from "./estado.ts";
import "./semana.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Faixa } from "../../lib/aviso/faixa-aviso.tsx";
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
      <Botao data-uso="gerar_semana" onClick={() => void regenerar(false)}>Refazer a semana</Botao>
      <Botao v="texto" onClick={dispensar}>Dispensar por 7 dias</Botao>
    </div>
  </Cartao>;
  // #608 faixa única (lib/aviso): ações em texto e o × que dispensa por 7 dias; `fixa` (Primeiros passos) só informa
  return <Faixa icone="gym" cls="sem-academia" texto={<>Treino montado com peso corporal{S.profile.equipamentos?.length ? " e o que você marcou" : ""}. Falta algum aparelho? <b>Cadastre sua academia</b> e <b>refaça o treino</b>.</>}
    acoes={fixa ? undefined : [{ rotulo: "Cadastrar academia", href: href("academias", ["novo"]) }, { rotulo: "Refazer a semana", onClick: () => void regenerar(false) }]}
    dispensar={fixa ? undefined : { rotulo: "Dispensar o aviso por 7 dias", fn: dispensar }} />;
}
