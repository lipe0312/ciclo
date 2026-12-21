// Aviso inline (não é modal) de dia planejado que passou sem treino: "Ontem era Superior. Não deu?".
// Aparece no Hoje e na Semana; a resposta grava a presença e reorganiza o resto da semana.
import { today } from "../../lib/store/index.ts";
import { Faixa } from "../../lib/aviso/faixa-aviso.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { abrirFalta } from "./folhas.tsx";
import { DOW_NM, addDays, dowIdx } from "../../lib/util.ts";
import { acaoDia, getSemana } from "./estado.ts";
import "./semana.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const quando = (d: string) => (d === addDays(today, -1) ? "Ontem" : `${DOW_NM[dowIdx(d)]} (${d.slice(8, 10)}/${d.slice(5, 7)})`);

/** `secundario` (#431) ficou só por compatibilidade: a faixa da Hoje nunca usa o .pri (o da tela é o "Começar treino"). */
export function AvisoFalta({ semana }: { semana?: boolean; secundario?: boolean } = {}) {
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
  // #608 na Hoje: a faixa única (lib/aviso); as 2 primeiras respostas em destaque e a folga como ação secundária em texto
  return <Faixa icone="warn" tom="atencao" texto={<>{quando(date)} era {nome}. Não deu?
    <span class="fav-sub">{s.misses.length > 1 ? `Mais ${s.misses.length - 1} dia(s) sem resposta. ` : ""}Responder reorganiza o resto da semana.</span></>}
    acoes={[{ rotulo: "Fui e esqueci de marcar", onClick: () => resp("fui", "Marcado: fui") },
      { rotulo: "Não fui · reorganizar", onClick: () => resp("nao_fui", "Volume redistribuído nos próximos dias") },
      { rotulo: "Folga planejada", onClick: () => resp("folga", "Folga registrada") }]} />;
}
