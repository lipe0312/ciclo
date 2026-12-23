// #654 A seção das cenas no catálogo (?demo#catalogo): as quatro, com respostas de exemplo, para avaliar antes de entrarem no caminho.
import { CenaEmCasa } from "./em-casa.tsx";
import { CenaSeuFoco } from "./seu-foco.tsx";
import { CenaSuaIa } from "./sua-ia.tsx";
import { CenaSuaSemana } from "./sua-semana.tsx";

export function CatalogoCenas() {
  return <section class="cn-cat" aria-label="Cenas do perfil de treino">
    <div class="cn-cat-cab"><h2>Cenas</h2><p class="small sub">Respostas de exemplo. Toque na cena para pular.</p></div>
    <CenaSuaIa />
    <CenaSuaSemana dias={["seg", "qua", "sex"]} minutos={45} />
    <CenaEmCasa lugares={["casa"]} />
    <CenaSeuFoco grupos={["ombro", "peito", "costas"]} />
  </section>;
}
