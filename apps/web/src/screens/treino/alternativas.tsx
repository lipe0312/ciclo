// #125 Alternativas do Detalhe: a MESMA lista e ordem da folha Trocar e do ciclo_treino_trocar (C.alternativas: banco fixo da
// mesma porção do músculo, filtrado pela academia do dia, dor e "nunca"; #636 o já feito primeiro). Baixa só quando o Detalhe abre.
// #430 Em linhas de lista (Linha), como o resto do layout novo.
import { C, S } from "../../lib/store/index.ts";
import { dayInput, gymById, jaFeitos } from "../../lib/store/regras.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import { href } from "../../lib/roteador/index.ts";
import { Linha } from "../../lib/ui/linha.tsx";
import { MiniClipe } from "../../lib/clipe/index.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

export function AlternativasDetalhe({ id }: { id: string }) {
  const inp = dayInput(), tem = new Set(inp.equipment);
  const alt = C.opcoesDeTroca({ exerciseId: id, muscle: C.EXERCISE_BY_ID[id]?.m ?? "peito" }, { noPlano: [], feitos: jaFeitos() }, inp);
  const gym = gymById(S.ui.gymId);
  if (!alt.mesmaParte.length && !alt.semAparelho.length) return null;
  const parte = alt.parte ? C.SUB_MUSCLES[alt.parte].nm.toLowerCase() : null;
  return <Cartao><h2>Alternativas</h2>
    {parte && <p class="small sub" style="margin-top:4px">Mesma parte ({parte}), na ordem da melhor troca{gym ? ` em ${gym.name}` : ""}.</p>}
    {alt.mesmaParte.length > 0 && <nav class="linhas alt-linhas" aria-label="Alternativas da mesma parte">{alt.mesmaParte.map((a) =>
      <Linha key={a.ex.id} alta icone={<MiniClipe id={a.ex.id} size={48} />} titulo={a.ex.nm} sub={a.motivo} href={href("treino", ["exercicio", a.ex.id])}>
        {(a.familiar || a.blockedByPain) && <span class="alt-meta">{a.familiar && <Dica estado="feito" as="span">você já faz</Dica>}{a.blockedByPain && <Dica estado="atencao" as="span">força região com dor</Dica>}</span>}
      </Linha>)}</nav>}
    {!alt.mesmaParte.length && <p class="small" style="margin-top:8px">Nenhuma da mesma parte com os aparelhos{gym ? ` de ${gym.name}` : ""}.</p>}
    {alt.semAparelho.length > 0 && <><h3 class="kicker alt-sec">Precisa de aparelho</h3>
      <ul class="small sub alt-falta">{alt.semAparelho.map((e) => <li key={e.id}>{e.nm} <span class="tiny">({e.eq.filter((q) => !tem.has(q)).map((q) => C.EQUIPMENT_BY_ID[q]?.nm ?? q).join(", ")})</span></li>)}</ul></>}
  </Cartao>;
}
