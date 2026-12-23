// Aviso inline (não é modal) de dia planejado que passou sem treino: "Ontem era Superior. Não deu?".
// Aparece no Hoje e na Semana (#668: o mesmo aviso leve de registro); a resposta grava a presença e reorganiza o resto da semana.
// No Hoje dá para dispensar: cala o aviso daquele dia neste aparelho, sem gravar nada; na Semana ele continua lá para responder.
import * as C from "@ciclo/core";
import { S, commit, today } from "../../lib/store/index.ts";
import { SERVER } from "../../lib/api/index.ts";
import { AvisoRegistro } from "../../lib/aviso/aviso-registro.tsx";
import { DOW_NM, addDays, dowIdx, lsGet, lsSet } from "../../lib/util.ts";
import { acaoDia, getSemana } from "./estado.ts";
import "./semana.css";

const quando = (d: string) => (d === addDays(today, -1) ? "Ontem" : `${DOW_NM[dowIdx(d)]} (${d.slice(8, 10)}/${d.slice(5, 7)})`);
const chaveDispensa = () => `ciclo:v1:${SERVER ? "srv" : "demo"}:falta-dispensada:${(S.account as { id?: string } | null)?.id ?? ""}`;

/** `secundario` (#431) ficou só por compatibilidade: o aviso nunca usa o .pri (o da tela é o "Começar treino"). */
export function AvisoFalta({ semana }: { semana?: boolean; secundario?: boolean } = {}) {
  const s = getSemana();
  if (!s?.misses.length) return null;
  const date = semana ? s.misses[s.misses.length - 1] : C.faltaParaAvisar(s.misses, lsGet<string | null>(chaveDispensa(), null));
  if (!date) return null;
  const nome = s.days.find((x) => x.date === date)?.plan?.name ?? "dia de treino";
  const resto = s.misses.length - 1;
  const resp = (resposta: string, ok: string) => () => acaoDia(date, { action: "falta", resposta }, ok);
  return <AvisoRegistro icone="cal" titulo={`${quando(date)} era ${nome}. Não deu?`}
    apoio={`${resto ? `Mais ${resto} ${resto === 1 ? "dia" : "dias"} sem resposta. ` : ""}Responder reorganiza o resto da semana.`}
    respostas={[{ rotulo: "Fui e esqueci de marcar", onClick: resp("fui", "Marcado: fui") },
      { rotulo: "Não fui · reorganizar", onClick: resp("nao_fui", "Volume redistribuído nos próximos dias") },
      { rotulo: "Folga planejada", onClick: resp("folga", "Folga registrada") }]}
    dispensar={semana ? undefined : { rotulo: "Dispensar este aviso", fn: () => { lsSet(chaveDispensa(), date); commit(); } }} />;
}
