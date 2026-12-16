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
import { CalendarioFixo, Faixa, Folha30 } from "./calendario.tsx";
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
  const dataCurta = (() => { const [y, m, d] = today.split("-").map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12));
    const n = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { ...o, timeZone: "UTC" }).format(dt).replace(".", "");
    return `${n({ weekday: "short" })}, ${d} ${n({ month: "short" })}`; })();
  const cab = <div class="row between dia-topo-cab"><div><p class="kicker dia-data">{dataCurta}{SERVER ? "" : " · demonstração"}</p><h1>Diário</h1></div>
      <div class="row dia-topo-acoes"><BotaoIcone cls="dia-so-celular" rotulo="Calendário de 30 dias" aria-haspopup="dialog" onClick={(e) => { const de = e.currentTarget; de.focus({ preventScroll: true }); openSheet(() => <Folha30 />, undefined, { de }); }}><Icon id="cal" /></BotaoIcone>
        <BotaoIcone rotulo="Evolução" href="#evolucao/saude"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 7-8.5 8.5-5-5L2 17" /><path d="M16 7h6v6" /></svg></BotaoIcone></div></div>;
  // carregando substitui os cartões; erro sem dado também (nada de formulário vazio por cima de um histórico que não chegou)
  if (!D.loaded) return <>{cab}{D.failed
    ? <Estado tipo="erro" titulo="Não deu para carregar o Diário" acao={{ label: "Tentar de novo", onClick: () => void loadDiario() }}>Seus registros estão salvos.</Estado>
    : <Esqueleto />}</>;
  return <>
    {cab}
    {D.failed && <Estado tipo="offline">Mostrando o que está no aparelho. Seus registros estão salvos.</Estado>}
    <Faixa />
    <FaixaRecap />
    <div class="grid dash"><div class="stack"><Checkin /><CheckoutCard key={D.sel} /></div>
      <div class="stack dia-dir"><CalendarioFixo /><Saude /></div></div>
  </>;
}
