// #173 Textos e contas pequenas da tela do convite e do cadastro enxuto (sem DOM, testadas em apps/web/test/convite-173.test.ts).
import { HttpError } from "../../lib/api/index.ts";
import { erroPasskey } from "./webauthn.ts";

const MIN = 60_000, HORA = 60 * MIN, DIA = 24 * HORA;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Contagem do convite: "6 dias e 3 h", "5 h e 20 min", "12 min". Vencido ou sem data = "venceu". */
export function restante(ate: number, agora: number): string {
  const ms = ate - agora;
  if (!Number.isFinite(ms) || ms <= 0) return "venceu";
  if (ms >= DIA) { const d = Math.floor(ms / DIA), h = Math.floor((ms % DIA) / HORA); return h ? `${plural(d, "dia", "dias")} e ${h} h` : plural(d, "dia", "dias"); }
  if (ms >= HORA) { const h = Math.floor(ms / HORA), m = Math.floor((ms % HORA) / MIN); return m ? `${h} h e ${m} min` : `${h} h`; }
  return ms < MIN ? "menos de 1 min" : `${Math.floor(ms / MIN)} min`;
}

/** "4 de dezembro às 14:30" (hora do aparelho). */
export function quandoVence(ms: number): string {
  const d = new Date(ms);
  return `${d.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

/** "AAAA-MM-DD" da fase (fim_testes) → "31 de janeiro de 2027". Fora do formato = null (a tela some com o trecho "até"). */
export function dataBr(iso: unknown): string | null {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** "Grátis · sem fins financeiros · demonstração · fase de testes até {data}"; sem data, sem o "até". */
export function seloPiloto(fimTestes: unknown): string {
  const d = dataBr(fimTestes);
  return `Grátis · sem fins financeiros · demonstração · fase de testes${d ? ` até ${d}` : ""}`;
}

/** #433 O que está errado no código de recuperação digitado, em linha (antes de gastar uma tentativa no servidor). null = formato certo.
 *  `len`: caracteres do código sem traço (RECOVERY_LEN no core); `ok`: o código já normalizado pelo core (normalizeCode). */
export function erroCodigoRecuperacao(digitado: string, len: number, ok: boolean): string | null {
  if (ok) return null;
  const n = digitado.toUpperCase().replace(/[\s-]/g, "").length, falta = len - n;
  if (n === 0) return "Digite um dos códigos que você guardou.";
  if (falta > 0) return `Falta${falta === 1 ? "" : "m"} ${falta} caractere${falta === 1 ? "" : "s"}. O código tem ${len}.`;
  if (falta < 0) return `Sobra${falta === -1 ? "" : "m"} ${-falta} caractere${falta === -1 ? "" : "s"}. O código tem ${len}.`;
  return "Confira o código: só letras e números, como no que você guardou.";
}

const codigoDe = (e: HttpError) => (e.data as { code?: string } | null)?.code ?? "";
/** O convite não tem mais conserto nesta tela (vencido, usado, inexistente ou sem vaga): a tela troca para o aviso final. */
export const conviteSemSaida = (e: unknown): boolean => e instanceof HttpError && ["convite_invalido", "sem_vagas"].includes(codigoDe(e));

/** #741 Recusa definitiva: só ela apaga o rascunho. Sem vaga, limite, servidor fora e falta de rede são passageiros. */
export const conviteRecusado = (e: unknown): boolean => e instanceof HttpError && codigoDe(e) === "convite_invalido";

/** Texto humano de cada erro do cadastro (nunca o texto técnico do servidor, exceto a mensagem única do convite, que já é humana). */
export function erroCadastro(e: unknown): string {
  if (e instanceof HttpError) {
    const c = codigoDe(e);
    if (e.status === 429 || c === "limite" || c === "limite_global") return "Muitas tentativas agora. Espere alguns minutos e tente de novo.";
    if (c === "convite_invalido") return e.message;
    if (c === "convite_email") return "Este convite é de outro e-mail. Peça um convite para o seu a quem te convidou.";
    if (c === "sem_vagas") return "Acabaram as vagas desta fase do piloto. Fale com quem te convidou.";
    if (c === "turnstile") return "Não deu para confirmar que você não é um robô. Espere a verificação terminar e tente de novo.";
    if (c === "aceite") return "Marque o aceite dos termos e da privacidade para criar a conta.";
    if (c === "autorizar_google" || c === "ultimo_acesso") return e.message; // #642
    if (c === "versao_mudou") return "O texto do aceite mudou enquanto você se cadastrava. Recarregue a página e marque de novo."; // #376
    if (c === "setup_errado") return "Código ou e-mail não conferem.";
    if (e.status >= 500) return "O servidor não respondeu direito. Tente de novo em instantes.";
    return erroPasskey(e);
  }
  const n = (e as { name?: string })?.name;
  if (n === "NotAllowedError" || (e instanceof Error && e.message === "cancelado")) return "Você cancelou, ou o aparelho não liberou a passkey. Toque no botão para tentar de novo.";
  if (n === "TypeError") return "Sem conexão. Confira a internet e tente de novo.";
  return erroPasskey(e);
}

/** Erros do passo "código de configuração" (POST /auth/setup/conferir). `robo` = o servidor pede a verificação contra robôs. */
export function erroConferir(e: unknown): { texto: string; robo: boolean } {
  if (e instanceof HttpError) {
    const c = codigoDe(e);
    if (c === "turnstile") return { texto: "Depois de algumas tentativas, o app pede a verificação contra robôs. Espere ela terminar e toque em Continuar.", robo: true };
    if (e.status === 403) return { texto: "O primeiro acesso deste app já foi feito. Volte e entre com o Face ID.", robo: false };
  }
  return { texto: erroCadastro(e), robo: false };
}
