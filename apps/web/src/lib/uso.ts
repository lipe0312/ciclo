// #378 Coletor de uso do app (docs/legal/medicao.md). Junta só em memória (nada em localStorage) e só o que a allowlist do core aceita
// (nome da tela sem id nem query, botão de lista fechada, IA conectada sim/não): nunca texto, id ou dado de saúde, e tela de saúde não
// entra. No máximo 1 POST por minuto (o resto espera), também ao esconder a aba (fetch keepalive, que leva o X-Ciclo-Conta que o
// sendBeacon não leva). Falha em silêncio: nunca redireciona, avisa ou trava a tela. Nada no ?demo, sem conta ou na administração.
// Baixa à parte (app.tsx), fora do JS inicial.
import { CHAVES_SAUDE_USO, LOTE_USO_MAX, USO_CHAVES_MAX, USO_SEGUNDOS_MAX, diaDoUso, normalizarRota, validarLoteUso } from "@ciclo/core/uso";
import { SERVER, perfilDaConta, souContaAdmin } from "./api/index.ts";
import { S } from "./store/index.ts";

const INTERVALO = 60_000;
/** Teto do que fica esperando (sem sinal ou com a aba aberta por muito tempo): o excedente é descartado. */
const FILA_MAX = 200;
/** Subtelas de saúde que o nome da tela não revela (Evolução → Saúde/Corpo/Comida, Perfil → Dados básicos/Mobilidade, passos). */
const SUBTELAS_SAUDE: readonly string[] = [...CHAVES_SAUDE_USO, "saude", "voce", "mobilidade"];

type Evento = { evento: string; tela?: string; botao?: string; conectada?: string; segundos?: number };
let fila: Evento[] = [];
let dono: string | null = null; // conta dona da fila
let pedida: string | null = null; // tela medível na frente agora
let visita: { tela: string; desde: number; contada: boolean } | null = null;
/** null = ainda não se sabe se a medição detalhada está em vigor e aceita (só ela leva o tempo por tela). */
let detalhado: boolean | null = null;
let perguntado = false;
let iaDia = "";
let ultimoEnvio = -Infinity;
let relogio: ReturnType<typeof setTimeout> | undefined;
let ligado = false;

const conta = () => (SERVER && !souContaAdmin() ? perfilDaConta.atual() : null);

/** Nome da tela para a medição, ou null (saúde ou fora da lista). */
export function telaMedivel(screen: string, parts: readonly string[] = []): string | null {
  if (parts.some((p) => SUBTELAS_SAUDE.includes(p))) return null;
  const t = normalizarRota(screen);
  return t && !CHAVES_SAUDE_USO.includes(t) ? t : null;
}

function juntar(e: Evento) {
  const c = conta();
  if (!c) return;
  if (c !== dono) { fila = []; dono = c; iaDia = ""; perguntado = false; detalhado = null; }
  const v = validarLoteUso({ eventos: [e] }); // a mesma régua do servidor: fora da lista ou saúde não entra
  if (!v.ok || !v.eventos.length || fila.length >= FILA_MAX) return;
  fila.push(e);
  agendar();
}

function agendar(espera = INTERVALO) {
  if (relogio === undefined && fila.length) relogio = setTimeout(enviar, espera);
}

/** Até LOTE_USO_MAX eventos e USO_CHAVES_MAX telas/botões diferentes; o resto fica para o minuto seguinte. */
function tirarLote(): Evento[] {
  const chaves = new Set<string>(), lote: Evento[] = [], sobra: Evento[] = [];
  for (const e of fila) {
    const k = `${e.evento}:${e.tela ?? e.botao ?? e.conectada}`;
    if (lote.length < LOTE_USO_MAX && (chaves.has(k) || chaves.size < USO_CHAVES_MAX)) { chaves.add(k); lote.push(e); }
    else sobra.push(e);
  }
  fila = sobra;
  return lote;
}

function enviar() {
  clearTimeout(relogio); relogio = undefined;
  if (!fila.length) return;
  const c = conta();
  if (!c || c !== dono) { fila = []; return; }
  const falta = ultimoEnvio + INTERVALO - Date.now();
  if (falta > 0) return agendar(falta);
  const eventos = tirarLote();
  ultimoEnvio = Date.now();
  // fetch direto (não o api()): 401, aceite pendente, 429 ou falta de sinal não mexem na tela
  try {
    void fetch("/api/uso", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json", "X-Ciclo-Conta": c }, body: JSON.stringify({ eventos }) }).catch(() => {});
  } catch { /* medição nunca derruba o app */ }
  agendar();
}

/** A tela Conta liga e desliga aqui; desligar tira o tempo por tela do que ainda não saiu. */
export function definirDetalhado(sim: boolean) {
  perguntado = true;
  detalhado = sim;
  if (!sim) for (const e of fila) delete e.segundos;
  if (visita && !visita.contada && !sim) contar(visita);
}

async function perguntar() {
  perguntado = true;
  let sim = false;
  try {
    const r = await fetch("/api/account/consents", { credentials: "same-origin" });
    const d = r.ok ? ((await r.json()) as { itens?: { item: string; vigente?: boolean; estado?: string; versaoAceita?: string; versaoVigente?: string }[] }) : null;
    const i = d?.itens?.find((x) => x.item === "medicao_detalhada");
    sim = !!i && i.vigente === true && i.estado === "aceito" && i.versaoAceita === i.versaoVigente;
  } catch { /* sem resposta: sem tempo por tela */ }
  if (detalhado === null) definirDetalhado(sim); // a pessoa mexeu no interruptor no meio: vale o dela
}

function contar(v: NonNullable<typeof visita>, segundos?: number) {
  v.contada = true;
  juntar(segundos === undefined ? { evento: "tela_vista", tela: v.tela } : { evento: "tela_vista", tela: v.tela, segundos });
}

/** IA conectada (sim/não): uma vez por dia aberto, junto da primeira tela. Só o sim/não, nunca qual IA. */
function contarIa() {
  const dia = diaDoUso(Date.now());
  if (dia === iaDia) return;
  const ia = S.profile?.ia;
  juntar({ evento: "ia_conectada", conectada: ia?.usa?.length || ia?.principal ? "sim" : "nao" });
  iaDia = dia;
}

function abrirVisita() {
  if (!pedida || visita || document.hidden || !conta()) return;
  visita = { tela: pedida, desde: Date.now(), contada: false };
  contarIa();
  if (!perguntado) void perguntar();
  else if (detalhado === false && visita) contar(visita);
}

function fecharVisita() {
  const v = visita;
  visita = null;
  if (v && !v.contada) contar(v, detalhado ? Math.min(USO_SEGUNDOS_MAX, Math.max(0, Math.round((Date.now() - v.desde) / 1000))) : undefined);
}

const acao = (botao: unknown) => { if (typeof botao === "string") juntar({ evento: "acao", botao }); };
/** Botões de telas que não levam atributo: o alvo já é único. */
const PELO_ALVO: readonly [string, string][] = [['a[href^="/api/account/export"]', "exportar_dados"], ['a[href="#mais/instalar"]', "instalar_app"]];

/** Clique em botão nomeado: `data-uso="iniciar_treino"` (só nomes de ACOES_USO passam). Sem atributo, só os alvos de PELO_ALVO. */
function clique(e: Event) {
  const toque = (e.target as Element | null)?.closest?.("button, a");
  if (!toque) return;
  acao(toque.closest("[data-uso]")?.getAttribute("data-uso") ?? PELO_ALVO.find(([alvo]) => toque.closest(alvo))?.[1]);
}

function ligar() {
  if (ligado) return;
  ligado = true;
  const sair = () => { fecharVisita(); enviar(); };
  document.addEventListener("visibilitychange", () => (document.hidden ? sair() : abrirVisita()));
  addEventListener("pagehide", sair);
  addEventListener("pageshow", abrirVisita);
  document.addEventListener("click", clique, true);
  addEventListener("ciclo:uso", (e) => acao((e as CustomEvent).detail)); // ação que não é um botão só (enviar no Chat, com Enter)
}

/** Tela na frente (chamado pela casca a cada troca de rota); null = tela que não se mede. */
export function tela(screen: string | null, parts: readonly string[] = []) {
  if (!SERVER) return;
  ligar();
  const t = screen ? telaMedivel(screen, parts) : null;
  if (t !== pedida) { fecharVisita(); pedida = t; if (t === "chat") acao("abrir_chat"); }
  abrirVisita();
}
