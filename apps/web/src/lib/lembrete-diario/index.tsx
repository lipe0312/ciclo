// Lembrete do Diário (#27, #42, #668): aviso leve de registro, NUNCA modal; uma coisa por vez (core: entradaDoDia).
// Ordem: recap do período (fds/semana/mês) > "vai treinar hoje?" (dia sem treino) > check-in / checkout. "Mais tarde" some até amanhã 07:00.
// Nada aqui bloqueia a tela: dá para ir direto registrar comida e o recap volta no próximo acesso até concluir ou pular.
import { useEffect } from "preact/hooks";
import { C, S, today } from "../store/index.ts";
import { D, soAgua, bootDiario, hojeDiario, recapPendente, respostaTreino, responderTreino, snooze } from "../diario/estado.ts";
import { diaDe, garantirSemana } from "../../screens/semana/estado.ts";
import { go } from "../roteador/index.ts";
import { hourNow } from "../store/regras.ts";
import { AvisoRegistro } from "../aviso/aviso-registro.tsx";

const APOIO = { recap: "Um resumo rápido no Diário, quando der.", checkin: "Sono, energia e dor, se ainda não anotou." };
/** A linha de apoio; a do check-out segue o dia que o link abre (o de ontem pendente não é "hoje"). */
export const apoioDoLembrete = (kind: "recap" | "checkin" | "checkout", href: string, hoje: string) =>
  kind === "checkout" ? `O que fez ${href.endsWith(hoje) ? "hoje" : "ontem"}, se ainda não anotou.` : APOIO[kind];
let booted = false;
/** Abre o Diário uma vez por sessão (marca a abertura e carrega 35 dias). A casca chama ao montar: o Diário, a Hoje e a Evolução
 *  dependem disso. #536 sem a faixa global, só a Hoje montava o lembrete e o Diário aberto direto ficava no esqueleto. */
export function garantirDiario() { if (!booted) { booted = true; void bootDiario(); garantirSemana().catch(() => {}); } }
/** Rota do Diário (`#diario`, `#diario/…`): lá o recap tem cartão próprio e a faixa global não repete. */
export const naTelaDoDiario = (hash: string) => /^#diario(?:[/?]|$)/.test(hash);

export function LembreteDiario({ hidden = false }: { hidden?: boolean }) {
  useEffect(garantirDiario, []);
  if (hidden || !D.loaded) return null;
  const hoje = hojeDiario(), dia = diaDe(today);
  const r = C.entradaDoDia({
    hoje, hora: hourNow(), recap: recapPendente(), snoozedOn: D.reminder.snoozedOn,
    diaSemTreino: dia?.status === "livre", respostaTreino: respostaTreino(hoje), treinouHoje: !!(S.session || S.week.attendance[today] === "fui"),
    checkinHoje: !!(S.week.checkins[hoje] ?? D.checkins[hoje]), checkoutOntem: !!D.checkouts[C.lastDays(hoje, 2)[0]] && !soAgua(D.checkouts[C.lastDays(hoje, 2)[0]]), checkoutHoje: !!D.checkouts[hoje] && !soAgua(D.checkouts[hoje]), // #576 só água não é check-out
  });
  if (!r || location.hash.split("?")[0] === r.href) return null; // já está na tela que a faixa abriria
  if (r.kind === "recap" && naTelaDoDiario(location.hash)) return null; // no Diário o cartão do recap já aparece no topo
  if (C.lembreteJaNaTela(r, location.hash.split("?")[0], D.sel, hoje)) return null; // #527 o check-in/checkout daquele MESMO dia já está na tela do Diário
  // #668 o aviso leve de registro (lib/aviso): as mesmas regras e os mesmos textos; o × é o "Mais tarde" (até amanhã 07:00)
  const depois = { rotulo: "Mais tarde", fn: snooze };
  if (r.kind === "treinar") return <AvisoRegistro icone="dumb" titulo={r.text} apoio="Sim abre o Diário; Não vai para a Comida." dispensar={depois} respostas={[
    { rotulo: "Sim", onClick: () => { responderTreino("sim", hoje); go(r.href); } },
    { rotulo: "Não", onClick: () => { responderTreino("nao", hoje); go("#comida"); } }]} />;
  return <AvisoRegistro icone={r.kind === "recap" ? "cal" : "book"} titulo={r.text} chave={r.href} apoio={apoioDoLembrete(r.kind, r.href, hoje)} respostas={[{ rotulo: r.cta, href: r.href }]} dispensar={depois} />;
}
