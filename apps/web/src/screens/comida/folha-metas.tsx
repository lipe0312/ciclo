// A folha "Metas e métricas" (#427): junta Metas, Métricas e Ajustes de hoje. Abre do botão de sliders do cabeçalho e do "Mudar em Metas e métricas" da aba Semana.
import { cargaDiet, DIET, loadDiet } from "../../lib/store/regras.ts";
import { S } from "../../lib/store/index.ts";
import { closeSheet, openSheet, SheetHead } from "../../lib/folha/index.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { DIET as MODOS } from "../../lib/perfil-dados.ts";
import { SERVER } from "../../lib/api/index.ts";
import { Metas, MetasMacros } from "./metas.tsx";
import { Metricas } from "./metricas.tsx";
import { Ajustes } from "./ajustes.tsx";
import { StatusGravacao } from "./gravar-preferencia.tsx";
import "./metas.css";

function FolhaMetas() {
  const [modo, nome, descricao] = MODOS.find(([id]) => id === S.profile.diet.mode) ?? MODOS[1];
  const offline = SERVER && !navigator.onLine;
  return <div class="cm-metas-folha" data-elastico-folha>
    <SheetHead kicker="" title="Metas e métricas" />
    <p class="small sub cm-meta-contexto">Dieta flexível · registro <b>{nome.toLowerCase()}</b>{modo === "leve" ? " (falar ou escrever)" : ` (${descricao})`}.{" "}
      <a class="link44" href="#perfil/comida" onClick={closeSheet}>Perfil → Comida e registro</a>
    </p>
    {offline && <Estado tipo="offline">Os ajustes feitos aqui ficam neste aparelho até a conexão voltar.</Estado>}
    {!DIET.loaded && cargaDiet.falhou && !offline && <Estado tipo="erro" titulo="Não deu para carregar as preferências"
      acao={{ label: "Tentar de novo", onClick: () => void loadDiet() }} />}
    {DIET.loaded || offline ? <><Metas /><MetasMacros /><Metricas /><Ajustes /><StatusGravacao /></> : !cargaDiet.falhou && <Esqueleto linhas={4} />}
  </div>;
}

/** Abre a folha crescendo do botão que a pediu (o foco volta para ele ao fechar). */
export function abrirMetas(de: HTMLElement) {
  de.focus({ preventScroll: true });
  openSheet(() => <FolhaMetas />, undefined, { de });
}
