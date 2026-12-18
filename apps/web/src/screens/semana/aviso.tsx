// Aviso inline (não é modal) de dia planejado que passou sem treino: "Ontem era Superior. Não deu?".
// Aparece no Hoje e na Semana; a resposta grava a presença e reorganiza o resto da semana.
import { today } from "../../lib/store/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { abrirFalta } from "./folhas.tsx";
import { DOW_NM, addDays, dowIdx } from "../../lib/util.ts";
import { acaoDia, getSemana } from "./estado.ts";
import "./semana.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const quando = (d: string) => (d === addDays(today, -1) ? "Ontem" : `${DOW_NM[dowIdx(d)]} (${d.slice(8, 10)}/${d.slice(5, 7)})`);

/** `secundario` (#431): na Hoje o único .pri da tela é o "Começar treino"; o aviso usa o botão secundário. */
export function AvisoFalta({ semana, secundario }: { semana?: boolean; secundario?: boolean } = {}) {
  const s = getSemana();
  if (!s?.misses.length) return null;
  const date = s.misses[s.misses.length - 1];
  const d = s.days.find((x) => x.date === date);
  const nome = d?.plan?.name ?? "dia de treino";
  if (semana && d) return <Cartao cls="sem-nota">
    <Dica estado="atencao">{quando(date)} era {nome}. Falta registrar a presença.</Dica>
    <p class="small sub">{s.misses.length > 1 ? `Dias sem resposta: ${s.misses.length}. ` : ""}Responder reorganiza o resto da semana.</p>
    <div class="sem-acts"><Botao onClick={(e) => abrirFalta(d, e.currentTarget, true)}>Responder</Botao></div>
  </Cartao>;
  const resp = (resposta: string, ok: string) => acaoDia(date, { action: "falta", resposta }, ok);
  return <Cartao cls="sem-aviso" role="status">
    <div class="row start"><Icon id="warn" style="color:var(--warn);margin-top:2px" /><div style="flex:1;min-width:0">
      <h3>{quando(date)} era {nome}. Não deu?</h3>
      <p class="small sub" style="margin-top:4px">{s.misses.length > 1 ? `Mais ${s.misses.length - 1} dia(s) sem resposta. ` : ""}Responder reorganiza o resto da semana.</p>
      <div class="sem-acts">
        <Botao onClick={() => resp("fui", "Marcado: fui")}><Icon id="check" />Fui e esqueci de marcar</Botao>
        <Botao v={secundario ? undefined : "pri"} onClick={() => resp("nao_fui", "Volume redistribuído nos próximos dias")}>Não fui · reorganizar</Botao>
        <Botao onClick={() => resp("folga", "Folga registrada")}>Folga planejada</Botao>
      </div></div></div></Cartao>;
}
