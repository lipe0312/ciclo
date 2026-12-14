// Diário (#27, #42): check-in da manhã, checkout da noite (todo dia), saúde da semana e calendário de 7/30 dias.
// Rotas: #diario · #diario/checkout[/<data>] · #diario/resumo (recap do período) · #diario/treinar · #diario/exames.
import { useEffect } from "preact/hooks";
import type { Route } from "../../lib/roteador/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { commit, today } from "../../lib/store/index.ts";
import { longDate } from "../../lib/util.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { D, loadDiario } from "../../lib/diario/estado.ts";
import { Estado, Esqueleto } from "../../lib/aviso/index.tsx";
import { Checkin } from "./checkin.tsx";
import { CheckoutCard } from "./checkout.tsx";
import { Faixa, Folha30 } from "./calendario.tsx";
import { openSheet } from "../../lib/folha/index.tsx";
import { Saude } from "./saude.tsx";
import { Recap, FaixaRecap } from "./recap.tsx";
import { Treinar } from "./treinar.tsx";
import { Exames } from "./exames.tsx";
import "./diario.css";
import { BotaoIcone } from "../../lib/ui/botao.tsx";

export default function Diario({ route }: { route: Route }) {
  const sub = route.parts[0];
  const dia = route.parts[1];
  useEffect(() => {
    if (sub !== "checkout") return;
    // a faixa abre o checkout do dia certo (ontem ou hoje); enviar faz a faixa sumir na hora
    if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && dia <= today && D.sel !== dia) { D.sel = dia; commit(); }
    requestAnimationFrame(() => document.getElementById("checkout")?.scrollIntoView({ block: "start" }));
  }, [sub, dia]);
  if (sub === "exames") return <Exames />;
  if (sub === "resumo") return <Recap />;
  if (sub === "treinar") return <Treinar />;
  return <>
    <div class="row between dia-topo-cab"><div><p class="kicker">{longDate(today)}{SERVER ? "" : " · demonstração"}</p><h1>Diário</h1></div>
      <div class="row dia-topo-acoes"><BotaoIcone rotulo="Calendário de 30 dias" aria-haspopup="dialog" onClick={(e) => { const de = e.currentTarget; de.focus({ preventScroll: true }); openSheet(() => <Folha30 />, undefined, { de }); }}><Icon id="cal" /></BotaoIcone>
        <BotaoIcone rotulo="Evolução" href="#evolucao/saude" icone="spark" /></div></div>
    <Faixa />
    {D.failed && (D.loaded ? <Estado tipo="offline">Mostrando o que está no aparelho. Seus registros estão salvos.</Estado>
      : <Estado tipo="erro" titulo="Não deu para carregar o Diário" acao={{ label: "Tentar de novo", onClick: () => void loadDiario() }}>Seus registros estão salvos.</Estado>)}
    {!D.loaded && !D.failed && <Esqueleto />}
    <FaixaRecap />
    <div class="grid dash"><div class="stack"><Checkin /><CheckoutCard key={D.sel} /></div>
      <div class="stack"><Saude /></div></div>
  </>;
}
