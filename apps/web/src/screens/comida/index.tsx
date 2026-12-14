// Comida: dia escolhido (hoje ou até 30 dias atrás, #87), conversa do dia (cartões de refeição, composer, sugestões), o que falta hoje, painel de 7 dias, base de alimentos (#43), metas e calorias adaptativas (#28). Uma peça por arquivo.
import { useEffect, useState } from "preact/hooks";
import { today } from "../../lib/store/index.ts";
import { cargaDiet, DIET, loadDiet, loadFood } from "../../lib/store/regras.ts";
import { S } from "../../lib/store/index.ts";
import { Conversa, DiaCard } from "./registro.tsx";
import { PainelSemana } from "./painel.tsx";
import { Metas } from "./metas.tsx";
import { BaseAlimentos } from "./base.tsx";
import { Ajustes } from "./ajustes.tsx";
import { Metricas } from "./metricas.tsx";
import { SeletorDia } from "./dia.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { closeSheet, openSheet, SheetHead } from "../../lib/folha/index.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { DIET as MODOS } from "../../lib/perfil-dados.ts";
import { SERVER } from "../../lib/api/index.ts";
import "./metas.css";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";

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
    {DIET.loaded || offline ? <><Metas /><Metricas /><Ajustes /></> : !cargaDiet.falhou && <Esqueleto linhas={4} />}
  </div>;
}

export default function Comida() {
  const [dia, setDia] = useState(today);
  useEffect(() => { loadFood().then(loadDiet); }, []);
  return <><div class="row between wrapx cm-metas-topo"><h1>Comida</h1>
      <div class="row cm-metas-acoes">
        <Botao href="#evolucao/comida"><Icon id="spark" />Evolução</Botao>
        <BotaoIcone rotulo="Metas e métricas" aria-haspopup="dialog" onClick={(e) => {
          const de = e.currentTarget;
          de.focus({ preventScroll: true });
          openSheet(() => <FolhaMetas />, undefined, { de });
        }}><Lucide nome="sliders-horizontal" tam={20} /></BotaoIcone>
      </div></div>
    <div class="grid g2" style="align-items:start">
      <div class="grid"><SeletorDia dia={dia} setDia={setDia} /><DiaCard dia={dia} /><Conversa dia={dia} /><BaseAlimentos /><div class="cm-fim-tela" aria-hidden="true" /></div>
      <div class="grid"><PainelSemana /></div>
    </div></>;
}
