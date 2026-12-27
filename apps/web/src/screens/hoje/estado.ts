// Estado da Home de evolução (#29). Servidor: GET /api/home (uma chamada; o core faz a conta). Demonstração: o mesmo core
// roda no navegador sobre 6 semanas de dados fictícios (demo.ts). A última resposta fica no aparelho para abrir sem sinal.
import * as C from "@ciclo/core";
import { S, commit, today } from "../../lib/store/index.ts";
import { SERVER, api, ehContaAdmin } from "../../lib/api/index.ts";
import { lsGet, lsSet } from "../../lib/util.ts";
import { aoTrocarDeConta, cacheConfiavel, podeGuardarCache } from "../../lib/store/dono.ts";
import { logDev } from "../../lib/aviso/log.ts";

const CACHE = `ciclo:v1:${SERVER ? "srv" : "demo"}:home:${today}`;
export interface Carga { view: C.HomeView | null; carregando: boolean; erro: boolean; ref: string }
export const H: Carga = { view: cacheConfiavel() ? lsGet<C.HomeView | null>(CACHE, null) : null, carregando: false, erro: false, ref: "" }; // #739
aoTrocarDeConta(() => { H.view = null; pedido = null; });
const guardarView = () => { if (podeGuardarCache(S.account?.id)) lsSet(CACHE, H.view); };
let pedido: Promise<void> | null = null;

/** #431 Demonstração: água e sono marcados na folha da métrica ("agua:2026-12-17" → litros, "sono:…" → horas), por cima dos fictícios. */
const DEMO_HOJE = "ciclo:v1:demo:home-hoje";
type DemoHoje = Record<string, number>;
function comDemoHoje<T extends { date: string }>(xs: T[] | undefined, id: "agua" | "sono", campo: "litros" | "horas"): T[] {
  const m = lsGet<DemoHoje>(DEMO_HOJE, {}), fora = new Set(Object.keys(m).filter((k) => k.startsWith(`${id}:`)).map((k) => k.slice(id.length + 1)));
  return (xs ?? []).filter((x) => !fora.has(x.date)).concat([...fora].map((date) => ({ date, [campo]: m[`${id}:${date}`] }) as unknown as T));
}

/** Demonstração: o servidor conta no D1; aqui o mesmo core conta sobre os dados fictícios + o que a pessoa registrar. */
async function demoView(): Promise<C.HomeView> {
  const { demoRaw } = await import("./demo.ts"); // #159 os dados fictícios só baixam na demonstração (o JS inicial está no teto)
  const ctx = C.ctxDoPerfil(S.profile);
  const raw = demoRaw(today);
  // a comida de hoje (e dos dias que a pessoa registrar na demo) vem do estado local, por cima da fictícia
  const feitos = new Set((S.food as { date: string }[]).map((f) => f.date));
  const comida = raw.comida.filter((c) => !feitos.has(c.date)).concat(C.lastDays(today, 7).filter((d) => feitos.has(d)).map((d) => {
    const t = C.dayTotals(S.food as C.FoodEntry[], d); return { date: d, kcal: t.kcal, prot: t.prot };
  }));
  const midias = S.gymMedia.map((m) => ({ gymId: m.gymId, equipmentId: m.equipmentId }));
  const agua = comDemoHoje(raw.agua, "agua", "litros"), sono = comDemoHoje(raw.sono, "sono", "horas");
  return C.homeView({ ...raw, comida, agua, sono }, { ...ctx, hoje: today, diasDevidos: 7, aparelhosSemMidia: C.MIDIA_APARELHO_ATIVA ? C.aparelhosSemMidia(S.gyms, midias, ctx.prioridades) : 0 });
}

/** Carrega uma vez por abertura (e de novo com `force`). Falha de rede mantém o que já estava na tela. */
export function carregarHome(force = false): Promise<void> {
  if (pedido && !force) return pedido;
  H.carregando = true; H.erro = false; H.ref = "";
  pedido = (async () => {
    await Promise.resolve(); // o efeito da tela roda antes de a casca assinar o commit
    try {
      H.view = SERVER ? (await api<{ home: C.HomeView }>("GET", `/api/home?date=${today}`)).home : await demoView();
      reaplicarCache(H.view);
      guardarView();
    } catch (e) {
      // #287 403 conta_admin não é falta de rede: o api() já levou a conta de administração para Pessoas
      if (!H.view && !ehContaAdmin(e)) { H.erro = true; H.ref = (e as { data?: { ref?: string } })?.data?.ref ?? ""; } // #452 "código ABC123" para achar no log
      if (!SERVER) logDev("home (demo)", e);
    } finally { H.carregando = false; commit(); }
  })();
  return pedido;
}

// ---------- #73 cartão de boas-vindas e "Complete o perfil": o servidor manda; o aparelho guarda só um cache otimista ----------
const conta = () => (SERVER ? S.account?.email ?? "?" : "demo");
const KEY_BV = () => `ciclo:boas-vindas-dispensado:${conta()}`, KEY_PERFIL = () => `ciclo:perfil-adiado:${conta()}`;

/** O servidor ainda não sabe da dispensa feita aqui (rede caiu no meio): esconde já e tenta gravar de novo. */
function reaplicarCache(v: C.HomeView) {
  if (lsGet<string | null>(KEY_BV(), null) && v.boasVindas === "mostrar") { v.boasVindas = "oculto"; void gravar({ boasVindas: "dispensar" }); }
  const adiado = lsGet<string | null>(KEY_PERFIL(), null);
  if (adiado && (!v.perfilAdiadoEm || v.perfilAdiadoEm < adiado)) { v.perfilAdiadoEm = adiado; void gravar({ perfil: "adiar" }); }
}

async function gravar(body: { boasVindas?: "dispensar"; perfil?: "adiar" }) {
  if (!SERVER) return;
  try { await api("PATCH", "/api/home/preferencias", body); }
  catch { /* fica no cache do aparelho; a próxima abertura tenta de novo */ }
}

/** "✕ Dispensar" do "Sua semana está pronta": some aqui na hora e no servidor para sempre. */
export function dispensarBoasVindas() {
  lsSet(KEY_BV(), today);
  if (H.view) { H.view.boasVindas = "oculto"; guardarView(); }
  commit();
  void gravar({ boasVindas: "dispensar" });
}

/** "Lembrar depois" do "Complete o Perfil de treino": 7 dias. */
export function adiarPerfil() {
  lsSet(KEY_PERFIL(), today);
  if (H.view) { H.view.perfilAdiadoEm = today; guardarView(); }
  commit();
  void gravar({ perfil: "adiar" });
}

// ---------- #431 registro rápido da folha de métrica: a Hoje mostra na hora; o servidor confere na próxima leitura ----------
let recarga: ReturnType<typeof setTimeout> | undefined;
/** Soma a comida registrada e/ou troca o valor de hoje de uma média (água, sono) no que a tela mostra, e relê a Home em seguida
 *  (na demonstração só a comida, que o core recalcula do estado local; água e sono fictícios ficam como a pessoa marcou). */
export function ajustarHoje(p: { comida?: { kcal: number; prot: number }; media?: { id: C.MediaId; v: number; date?: string } }) {
  const v = H.view;
  if (!v) return;
  if (p.comida) { const h = v.comida.hoje; v.comida = { ...v.comida, hoje: { kcal: h.kcal + p.comida.kcal, prot: h.prot + p.comida.prot, logged: true } }; }
  const md = p.media;
  const dia = md?.date ?? today;
  if (md) v.medias = (v.medias ?? []).map((m) => (m.id !== md.id ? m : { ...m, dias: m.dias.map((d) => (d.date === dia ? { ...d, v: md.v } : d)) }));
  if (md && !SERVER) lsSet(DEMO_HOJE, { ...lsGet<DemoHoje>(DEMO_HOJE, {}), [`${md.id}:${dia}`]: md.v }); // a demonstração lembra (demoView põe por cima)
  guardarView(); commit();
  clearTimeout(recarga); recarga = setTimeout(() => void carregarHome(true), SERVER ? 1500 : 0);
}

/** O cartão aparece? (o cache da Home pode ser de antes da dispensa feita neste aparelho) */
export const boasVindasVisivel = (v: C.HomeView) => v.boasVindas === "mostrar" && !lsGet<string | null>(KEY_BV(), null);
export const perfilAdiadoEm = (v: C.HomeView): string | null => {
  const l = lsGet<string | null>(KEY_PERFIL(), null), s = v.perfilAdiadoEm ?? null;
  return l && (!s || l > s) ? l : s;
};
