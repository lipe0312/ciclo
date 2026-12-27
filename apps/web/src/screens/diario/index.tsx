// Diário (#27, #42): check-in da manhã, checkout da noite (todo dia), saúde da semana e calendário de 7/30 dias.
// Rotas: #diario · #diario/checkout[/<data>] · #diario/resumo (recap do período) · #diario/treinar · #diario/exames.
import { useEffect } from "preact/hooks";
import type { Route } from "../../lib/roteador/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { commit, today } from "../../lib/store/index.ts";
import { camposDe, lerRascunho, mexidoHa, rascunhosCom } from "../../lib/store/rascunhos.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { D, loadDiario } from "../../lib/diario/estado.ts";
import { Estado, Esqueleto } from "../../lib/aviso/index.tsx";
import { Checkin, salvoCheckin } from "./checkin.tsx";
import { CheckoutCard, salvoCheckout } from "./checkout.tsx";
import { CalendarioFixo, Faixa, Folha30 } from "./calendario.tsx";
import { openSheet } from "../../lib/folha/index.tsx";
import { Saude } from "./saude.tsx";
import { Recap, FaixaRecap } from "./recap.tsx";
import { Treinar } from "./treinar.tsx";
import { Exames } from "./exames.tsx";
import "./diario.css";
import { BotaoIcone } from "../../lib/ui/botao.tsx";
import { Ico } from "./icones.tsx";

let retomado = false;
/** #739 Recarregou no meio de um check-in ou checkout: volta ao dia e ao cartão do rascunho mexido por último (uma vez por abertura).
 *  Só o que foi mexido há pouco troca o dia: um rascunho largado ontem à noite não tira o check-in de hoje da frente. */
function retomar(diaDaRota: string | undefined) {
  retomado = true;
  for (const id of rascunhosCom("")) {
    const [, tipo, d] = /^(ck|co|cardio|beb:diario):(\d{4}-\d{2}-\d{2})$/.exec(id) ?? [];
    if (!d || (diaDaRota && d !== diaDaRota) || mexidoHa(id) > 30 * 60_000) continue;
    const vale = tipo !== "ck" && tipo !== "co" ? lerRascunho(id) !== undefined : Object.keys(camposDe(id, tipo === "ck" ? salvoCheckin(d) : salvoCheckout(d))).length > 0;
    if (!vale) continue;
    if (D.sel !== d) { D.sel = d; commit(); }
    requestAnimationFrame(() => document.getElementById(tipo === "ck" ? "checkin" : "checkout")?.scrollIntoView({ block: "start" }));
    return;
  }
}

export default function Diario({ route }: { route: Route }) {
  const sub = route.parts[0];
  const dia = route.parts[1];
  useEffect(() => {
    if (sub !== "checkout") return;
    // a faixa abre o checkout do dia certo (ontem ou hoje); enviar faz a faixa sumir na hora
    if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && dia <= today && D.sel !== dia) { D.sel = dia; commit(); }
    requestAnimationFrame(() => document.getElementById("checkout")?.scrollIntoView({ block: "start" }));
  }, [sub, dia]);
  useEffect(() => { if (D.loaded && !retomado && (!sub || sub === "checkout")) retomar(dia); }, [D.loaded, sub]);
  if (sub === "exames") return <Exames />;
  if (sub === "resumo") return <Recap />;
  if (sub === "treinar") return <Treinar />;
  // "sexta, 18 de dezembro": frase por extenso, sem caixa alta (preview D-04); a faixa de 7 dias mora no cabeçalho
  // (embaixo do título no celular; à direita dele no computador, D-04 §1.9)
  const dataLonga = (() => { const [y, m, d] = today.split("-").map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12));
    const n = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { ...o, timeZone: "UTC" }).format(dt);
    return `${n({ weekday: "long" }).replace("-feira", "")}, ${d} de ${n({ month: "long" })}`; })();
  const cab = (faixa: boolean) => <header class="dia-topo-cab"><div class="dia-topo-tit"><p class="kicker dia-data">{dataLonga}{SERVER ? "" : " · demonstração"}</p><h1>Diário</h1></div>
      <div class="row dia-topo-acoes"><BotaoIcone cls="dia-so-celular dia-solto" rotulo="Calendário de 30 dias" aria-haspopup="dialog" onClick={(e) => { const de = e.currentTarget; de.focus({ preventScroll: true }); openSheet(() => <Folha30 />, undefined, { de }); }}><Icon id="cal" /></BotaoIcone>
        <BotaoIcone cls="dia-solto" rotulo="Evolução" href="#evolucao/saude"><Ico nome="evolucao" tam={20} /></BotaoIcone></div>
      {faixa && <Faixa />}</header>;
  // carregando substitui os cartões; erro sem dado também (nada de formulário vazio por cima de um histórico que não chegou)
  if (!D.loaded) return <>{cab(false)}{D.failed
    ? <Estado tipo="erro" titulo="Não deu para carregar o Diário" acao={{ label: "Tentar de novo", onClick: () => void loadDiario() }}>Seus registros estão salvos.</Estado>
    : <Esqueleto />}</>;
  return <>
    {cab(true)}
    {D.failed && <Estado tipo="offline">Mostrando o que está no aparelho. Seus registros estão salvos.</Estado>}
    <FaixaRecap />
    <div class="grid dash"><div class="stack"><Checkin key={`ck-${D.sel}`} /><CheckoutCard key={D.sel} /></div>
      <div class="stack dia-dir"><CalendarioFixo /><Saude /></div></div>
  </>;
}
