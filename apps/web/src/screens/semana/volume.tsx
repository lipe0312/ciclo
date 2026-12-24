import * as C from "@ciclo/core";
import { BarrasDuasVezes, CartaoGrafico } from "../../lib/grafico/solido.tsx";
import { S } from "../../lib/store/index.ts";
import { mName } from "../../lib/store/regras.ts";
import { Dica } from "../../lib/ui/dica.tsx";
import type { Semana } from "./estado.ts";

export function Volume({ s }: { s: Semana }) {
  const metas = s.meta?.series ?? s.targets;
  const linhas = C.musculosComVolume(s.projected.done).map((m) => {
    const [primeira = 0, segunda = 0] = s.estimulos?.[m] ?? [];
    return {
      nome: mName(m), primeira, segunda, meta: metas[m] ?? 0,
      total: s.projected.done[m] ?? 0, vezes: s.projected.freq[m] ?? 0,
      prioridade: S.profile.priorities.includes(m), semMeta: !C.doPlano(m), // #692 antebraço: aparece se treinado, sem meta nem 2×
    };
  });
  const doPlano = linhas.filter((l) => !l.semMeta);
  const uma = doPlano.filter((l) => l.vezes === 1).map((l) => l.nome);
  const total = linhas.reduce((n, l) => n + l.total, 0);
  const duas = doPlano.filter((l) => l.vezes >= 2).length;
  const detalhadas = linhas.some((l) => l.vezes > 2);
  const prioridades = linhas.filter((l) => l.prioridade).map((l) => l.nome);
  return <CartaoGrafico cls="sem-volume" titulo="Volume projetado" valor={`${total} séries`} nome="o volume da semana"
    sub={<>Feito + planejado até domingo · {duas} de {doPlano.length} músculos com 2× ou mais</>}
    soTabela={!s.estimulos}
    tabela={{
      legenda: "Séries projetadas por músculo nesta semana",
      colunas: s.estimulos ? ["Músculo", "1ª vez", "2ª vez", "Total", "Meta", "Vezes"] : ["Músculo", "Total", "Meta", "Vezes"],
      linhas: linhas.map((l) => [l.nome, ...(s.estimulos ? [String(l.primeira), String(l.segunda)] : []),
        String(l.total), l.semMeta ? "sem meta" : String(l.meta), `${l.vezes}×`]),
    }}
    depois={<>
      {uma.length > 0 && <Dica estado="atencao">Atenção · {uma.join(", ")}: só 1 vez nesta semana. O plano pede 2.</Dica>}
      {prioridades.length > 0 && <Dica estado="info">Prioridades · {prioridades.join(", ")}</Dica>}
      {detalhadas && s.estimulos && <Dica estado="info">As barras mostram as duas primeiras vezes. A tabela inclui todos os estímulos.</Dica>}
    </>}>
    <BarrasDuasVezes linhas={linhas} meta={0} nome="Séries por músculo na 1ª e na 2ª vez" />
  </CartaoGrafico>;
}
