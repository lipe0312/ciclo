// #378 Coletor de uso do app (docs/legal/medicao.md). Travado enquanto os textos de medição e privacidade forem rascunho (core
// medicaoPublicada): sem ouvinte, fila, GET nem POST. Junta só em memória (nada em localStorage) e só o que a allowlist do core aceita
// (nome da tela sem id nem query, botão de lista fechada, IA conectada sim/não): nunca texto, id ou dado de saúde; só as telas e
// subtelas da lista abaixo. No máximo 1 POST por minuto POR ABA (outra aba ou uma recarga pode mandar antes: o servidor responde 429 e
// o lote volta à fila uma vez), também ao esconder a aba (fetch keepalive, que leva o X-Ciclo-Conta que o sendBeacon não leva). Tudo é
// de uma conta só: mudou a conta, o que era da anterior é descartado. Falha em silêncio: nunca redireciona, avisa ou trava a tela. Nada
// no ?demo, sem conta ou na administração. Baixa à parte (app.tsx), fora do JS inicial.
import { medicaoPublicada } from "@ciclo/core/medicao-publicada";
import { CHAVES_SAUDE_USO, LOTE_USO_MAX, USO_CHAVES_MAX, USO_SEGUNDOS_MAX, diaDoUso, normalizarRota, validarLoteUso } from "@ciclo/core/uso";
import { SERVER, perfilDaConta, souContaAdmin } from "./api/index.ts";

const INTERVALO = 60_000;
/** Resposta do aceite mais velha que isto não serve para mandar tempo por tela: com a aba sempre visível ninguém perguntaria de novo, e
 *  a detalhada pode ter sido retirada em outro aparelho. */
const VALIDADE = 5 * 60_000;
/** Teto do que fica esperando (sem sinal ou com a aba aberta por muito tempo): o excedente é descartado. */
const FILA_MAX = 200;
/** Subtelas que contam, por tela ("*" = um identificador, que não vai no lote). Fora da lista não conta: subtela nova nasce de fora,
 *  e as de saúde (Perfil → Dados básicos e Comida, Conta → Nome e dados, Evolução → Saúde/Corpo/Comida, passos) não entram. */
const SUBTELAS: Record<string, readonly string[]> = {
  treino: ["exercicio/*", "exercicios", "historico", "historico/*", "resumo", "resumo/*", "cardio", "cardio/*", "ativo", "ativo/*"],
  academias: ["novo", "*", "*/editar", "*/local", "*/aparelho", "*/aparelho/*"],
  perfil: ["objetivo", "prioridades", "rotina", "experiencia", "onde", "treino-atual", "preferencias", "claude", "ia", "ia/chaves", "ia/avancado"],
  conta: ["aparencia", "seguranca", "pessoas", "uso", "privacidade", "medicao", "dados"],
  semana: ["dia/*"],
  evolucao: ["musculo", "musculo/*", "treino"],
  mais: ["instalar", "instalar/primeiros-passos"],
  "primeiros-passos": ["objetivo", "musculos", "experiencia", "rotina", "onde", "ia", "iaacesso", "resumo", "casa"],
};

type Evento = { evento: string; tela?: string; botao?: string; conectada?: string; segundos?: number };
let fila: Evento[] = [];
let dono: string | null = null; // conta dona de tudo abaixo
let pedida: string | null = null; // tela medível na frente agora
let visita: { tela: string; desde: number; contada: boolean } | null = null;
/** null = ainda não se sabe (ou está perguntando de novo) se a detalhada está em vigor e aceita. Só `true` leva o tempo por tela. */
let detalhado: boolean | null = null;
/** A última resposta conhecida: de "não" para "sim" (aceito em outro aparelho), o que esperava é descartado. */
let sabido: boolean | null = null;
let perguntado = false, perguntando = false;
let respondidoEm = -Infinity; // última resposta do aceite (ou do interruptor)
let pergunta = 0; // resposta velha não vale
let epoca = 0; // sobe quando a fila é descartada: lote devolvido de antes não volta
let iaDia = "";
let ultimoEnvio = -Infinity;
let relogio: ReturnType<typeof setTimeout> | undefined;
let ligado = false;
const devolvidos = new WeakSet<Evento>();

const conta = () => (SERVER && !souContaAdmin() ? perfilDaConta.atual() : null);
const lerDaConta = (c: string, caminho: string) => fetch(caminho, { credentials: "same-origin", headers: { "X-Ciclo-Conta": c } });

/** A conta de agora; se mudou, nada do que era da anterior sobra (fila, visita, aceite). */
function sincronizar() {
  const c = conta();
  if (c !== dono) {
    dono = c; fila = []; visita = null; iaDia = ""; detalhado = sabido = null; perguntado = perguntando = false; pergunta++; epoca++;
    clearTimeout(relogio); relogio = undefined;
  }
  return c;
}

const casa = (molde: string, parts: readonly string[]) => { const m = molde.split("/"); return m.length === parts.length && m.every((x, i) => x === "*" || x === parts[i]); };
/** Nome da tela para a medição, ou null (saúde, subtela fora da lista ou tela desconhecida). */
export function telaMedivel(screen: string, parts: readonly string[] = []): string | null {
  const t = normalizarRota(screen);
  if (!t || CHAVES_SAUDE_USO.includes(t)) return null;
  return !parts.length || (SUBTELAS[t] ?? []).some((m) => casa(m, parts)) ? t : null;
}

function juntar(e: Evento) {
  if (!sincronizar()) return;
  const v = validarLoteUso({ eventos: [e] }); // a mesma régua do servidor: fora da lista ou saúde não entra
  if (!v.ok || !v.eventos.length || fila.length >= FILA_MAX) return;
  fila.push(e);
  agendar();
}

function agendar(espera = INTERVALO) {
  if (relogio === undefined && fila.length) relogio = setTimeout(() => enviar(), espera);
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

/** 429 (outra aba ou recarga mandou há pouco): o lote volta à frente da fila, uma vez só. */
function devolver(lote: Evento[]) {
  const voltam = lote.filter((e) => !devolvidos.has(e));
  for (const e of voltam) { devolvidos.add(e); if (detalhado === false) delete e.segundos; }
  fila = [...voltam, ...fila].slice(0, FILA_MAX);
  agendar();
}

/** `saindo` = a aba vai sumir: não dá para esperar resposta nenhuma. */
function enviar(saindo = false) {
  clearTimeout(relogio); relogio = undefined;
  const c = sincronizar();
  if (!c || !fila.length) return;
  // com o aceite sendo perguntado, espera a resposta (o que está na fila pode ser de antes do aceite); saindo no meio de uma
  // revalidação (já estava aceito), vai sem o tempo
  if (perguntando && !(saindo && detalhado)) return agendar(1000);
  const falta = ultimoEnvio + INTERVALO - Date.now();
  if (falta > 0) return agendar(falta);
  // tempo por tela só com o aceite confirmado há pouco: pergunta de novo e espera; sem resposta positiva (ou saindo), sai o tempo
  const velho = fila.some((e) => e.segundos !== undefined) && (detalhado !== true || Date.now() - respondidoEm > VALIDADE);
  if (velho && !saindo) { void perguntar(c); return agendar(1000); }
  const eventos = tirarLote(), e0 = epoca;
  if (velho) for (const e of eventos) delete e.segundos;
  ultimoEnvio = Date.now();
  // fetch direto (não o api()): 401, aceite pendente ou falta de sinal não mexem na tela
  try {
    void fetch("/api/uso", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json", "X-Ciclo-Conta": c }, body: JSON.stringify({ eventos }) })
      .then((r) => { if (r.status === 429 && conta() === c && epoca === e0) devolver(eventos); }, () => {});
  } catch { /* medição nunca derruba o app */ }
  agendar();
}

/** `naHora` = a pessoa mexeu no interruptor agora. Ligar descarta o que veio antes do aceite; desligar tira o tempo por tela. */
function aplicar(sim: boolean, naHora: boolean) {
  if (sim && (naHora ? sabido !== true : sabido === false)) {
    fila = []; epoca++;
    if (naHora && visita) visita.contada = true; // a tela aberta começou antes do aceite
  }
  if (!sim) for (const e of fila) delete e.segundos;
  detalhado = sabido = sim;
  respondidoEm = Date.now();
  if (visita && !visita.contada && !sim) contar(visita);
}

/** Antes de gravar o aceite da detalhada: o que espera é de antes dele (um envio no meio do pedido já contaria como detalhado). */
export function antesDeLigar() {
  if (ligado && sincronizar()) { fila = []; epoca++; }
}

/** A tela Conta liga e desliga aqui. */
export function definirDetalhado(sim: boolean) {
  if (!ligado || !sincronizar()) return;
  pergunta++; perguntando = false; perguntado = true;
  aplicar(sim, true);
}

async function perguntar(c: string) {
  perguntado = perguntando = true;
  const n = ++pergunta;
  let sim = false;
  try {
    const r = await lerDaConta(c, "/api/account/consents");
    const d = r.ok ? ((await r.json()) as { itens?: { item: string; vigente?: boolean; estado?: string; versaoAceita?: string; versaoVigente?: string }[] }) : null;
    const i = d?.itens?.find((x) => x.item === "medicao_detalhada");
    sim = !!i && i.vigente === true && i.estado === "aceito" && i.versaoAceita === i.versaoVigente;
  } catch { /* sem resposta: sem tempo por tela */ }
  if (n !== pergunta || conta() !== c) return; // outra conta, pergunta mais nova ou a pessoa mexeu no interruptor
  perguntando = false;
  aplicar(sim, false);
}

function contar(v: NonNullable<typeof visita>, segundos?: number) {
  v.contada = true;
  juntar(segundos === undefined ? { evento: "tela_vista", tela: v.tela } : { evento: "tela_vista", tela: v.tela, segundos });
}

/** IA conectada é a conexão de verdade (conector MCP já usado ou chave ativa), não o que o perfil diz. Uma vez por dia aberto; só o
 *  sim/não, nunca qual IA. Sem resposta, não se sabe: não vai nada. */
async function contarIa(c: string) {
  const dia = diaDoUso(Date.now());
  if (dia === iaDia) return;
  iaDia = dia;
  try {
    const r = await lerDaConta(c, "/api/account/ia");
    if (!r.ok) return;
    const d = (await r.json()) as { conector?: string; chaves?: { ativo?: boolean }[] };
    if (conta() !== c || typeof d.conector !== "string") return;
    juntar({ evento: "ia_conectada", conectada: d.conector === "ativo" || !!d.chaves?.some((k) => k.ativo) ? "sim" : "nao" });
  } catch { /* sem resposta */ }
}

function abrirVisita() {
  const c = sincronizar();
  if (!c || !pedida || visita || document.hidden) return;
  visita = { tela: pedida, desde: Date.now(), contada: false };
  void contarIa(c);
  if (!perguntado) void perguntar(c);
  else if (detalhado === false) contar(visita);
}

function fecharVisita() {
  sincronizar(); // conta mudou: a visita da anterior é descartada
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
  if (!toque || toque.getAttribute("aria-disabled") === "true") return; // travado: o toque só explica o motivo
  acao(toque.closest("[data-uso]")?.getAttribute("data-uso") ?? PELO_ALVO.find(([alvo]) => toque.closest(alvo))?.[1]);
}

function ligar() {
  if (ligado) return;
  ligado = true;
  const sair = () => { fecharVisita(); enviar(true); };
  // de volta à aba, o aceite é perguntado de novo (pode ter mudado em outro aparelho); até a resposta, nada leva tempo
  const voltar = () => { sincronizar(); if (perguntado) { pergunta++; perguntado = perguntando = false; detalhado = null; } abrirVisita(); };
  document.addEventListener("visibilitychange", () => (document.hidden ? sair() : voltar()));
  addEventListener("pagehide", sair);
  addEventListener("pageshow", voltar);
  document.addEventListener("click", clique, true);
  addEventListener("ciclo:uso", (e) => acao((e as CustomEvent).detail)); // ação que não é um botão só (enviar no Chat, com Enter)
}

/** Tela na frente (chamado pela casca a cada troca de rota); null = tela que não se mede. */
export function tela(screen: string | null, parts: readonly string[] = []) {
  if (!SERVER || !medicaoPublicada()) return; // texto em rascunho: nem ouvinte
  ligar();
  const t = screen ? telaMedivel(screen, parts) : null;
  if (t !== pedida) { fecharVisita(); pedida = t; if (t === "chat") acao("abrir_chat"); }
  abrirVisita();
}
