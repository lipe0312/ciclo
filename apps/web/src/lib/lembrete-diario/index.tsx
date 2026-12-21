// Lembrete do Diário (#27, #42): faixa fina no topo, NUNCA modal; uma coisa por vez (core: entradaDoDia).
// Ordem: recap do período (fds/semana/mês) > "vai treinar hoje?" (dia sem treino) > check-in / checkout. "Mais tarde" some até amanhã 07:00.
// Nada aqui bloqueia a tela: dá para ir direto registrar comida e o recap volta no próximo acesso até concluir ou pular.
import { useEffect } from "preact/hooks";
import { C, S, today } from "../store/index.ts";
import { D, soAgua, bootDiario, hojeDiario, recapPendente, respostaTreino, responderTreino, snooze } from "../diario/estado.ts";
import { diaDe, garantirSemana } from "../../screens/semana/estado.ts";
import { go } from "../roteador/index.ts";
import { Icon } from "../ui/index.tsx";
import { hourNow } from "../store/regras.ts";
import "./lembrete.css";
import { Botao } from "../ui/botao.tsx";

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
  if (r.kind === "treinar") return <div class="lembrete-diario" role="status">
    <Icon id="dumb" />
    <span class="ld-link">{r.text}</span>
    <Botao cls="ld-sim" onClick={() => { responderTreino("sim", hoje); go(r.href); }}>Sim</Botao>
    <Botao v="texto" cls="ld-later" onClick={() => { responderTreino("nao", hoje); go("#comida"); }}>Não</Botao>
  </div>;
  return <div class="lembrete-diario" role="status">
    <Icon id={r.kind === "recap" ? "cal" : "book"} />
    <a href={r.href} class="ld-link">{r.text}<Icon id="arrow" /></a>
    <Botao v="texto" cls="ld-later" onClick={snooze}>Mais tarde</Botao>
  </div>;
}
