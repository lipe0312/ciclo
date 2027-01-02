import { CAMPO_DO_PERFIL, montarPerfilApp } from "@ciclo/core";
import type { Conflito } from "@ciclo/core";
import { destinoDoEnvio } from "@ciclo/core/envio-unico";
import { api, contaNaFila, escritaDePerfil, flush, HttpError, perfilDaConta, queue } from "./index.ts";
import { mesclarRascunho, perfilSync } from "../store/index.ts";
import { lsGet, lsSet } from "../util.ts";

type Corpo = { data?: Record<string, unknown>; de?: Record<string, unknown> } | undefined;
const CAMPOS = Object.values(CAMPO_DO_PERFIL);
const tres = (p: object) => Object.fromEntries(CAMPOS.map((k) => [k, (p as Record<string, unknown>)[k] ?? null]));

let escritaPerfil: Promise<unknown> = Promise.resolve();

// O Worker grava o perfil inteiro: uma escrita deste aparelho deve ler o resultado da anterior.
export function serializarPerfil<T>(conta: string | null, body: unknown, enviar: () => Promise<T>, naFila = false): Promise<T> {
  const escrita = escritaPerfil.then(async () => {
    const conferir = () => {
      if (!conta || conta !== perfilDaConta.atual()) throw new HttpError("A conta mudou. Reabra o perfil.", 409, { code: "conta_mudou" });
    };
    conferir();
    const b = body as Corpo, de = b?.de;
    if (de) b.de = tres(de); // #630 do perfil só vão os três campos, também os da fila
    if (perfilSync.de) perfilSync.de = tres(perfilSync.de); // e o rascunho no aparelho não ganha uma cópia do perfil
    // #630 o que espera a escolha da pessoa não se reenvia: o servidor fica com o salvo até ela decidir
    if (!(b as { eraErro?: unknown } | undefined)?.eraErro) for (const c of perfilSync.abertos ?? []) {
      if (!b?.data || b.data[c.campo] !== c.digitado) continue;
      delete b.data[c.campo];
      perfilSync.de = { ...perfilSync.de, [c.campo]: c.de };
    }
    let resposta: T;
    try { resposta = await enviar(); }
    catch (e) {
      // #630 recusado: a próxima escrita parte de onde esta partia (sem rede ela entra na fila e vale como enviada)
      // #646 o item que segue na fila (servidor fora, entrar, aceitar) também vale como enviado: voltar o `de` criaria uma pergunta falsa
      const fica = naFila && e instanceof HttpError && destinoDoEnvio("PATCH", e.status, (e.data as { code?: string } | null)?.code) !== "recusado";
      if (e instanceof HttpError && !fica && de && b.data) perfilSync.de = { ...perfilSync.de, ...Object.fromEntries(CAMPOS.filter((k) => k in b.data!).map((k) => [k, b.de![k]])) };
      throw e;
    }
    conferir();
    // #772 o aparelho mandou um valor velho que não valeu, e não há o que perguntar: a tela mostra o salvo
    if ((resposta as { reler?: boolean } | null)?.reler) void import("./releitura.ts").then((m) => m.reler(conta), () => {});
    const conflitos = (resposta as { conflitos?: Conflito[] } | null)?.conflitos;
    // o campo que foi gravado deixa de esperar; o recusado passa a esperar
    perfilSync.abertos = [...(perfilSync.abertos ?? []).filter((c) => !(c.campo in (b?.data ?? {}))), ...(conflitos ?? [])];
    if (conflitos) void import("../conflito/index.tsx").then((m) => m.perguntarConflitos(conta!, conflitos)).catch(() => {});
    return resposta;
  });
  escritaPerfil = escrita.catch(() => {});
  return escrita;
}

/** Espera as escritas anteriores do perfil da conta; quem chama decide o que mostrar se não houver resposta. */
export async function patchPerfilConfirmado(data: Record<string, unknown>): Promise<void> {
  const conta = perfilDaConta.atual();
  await escritaPerfil;
  await flush(conta);
  const resposta = await api<{ ok: boolean }>("PATCH", "/api/profile", { data }, undefined, conta);
  if (!resposta?.ok) throw new Error("Perfil sem confirmação");
}

// #630 Ao ler o servidor: o que a fila offline e o rascunho dos Primeiros passos mostram por cima do perfil, e o `de` de peso,
// altura e idade que as próximas escritas levam (o valor de onde a pessoa partiu). Escrita velha não reaparece na tela, senão a
// seguinte a levaria como edição de agora. Se este arquivo não baixa, a leitura falha e tenta de novo.
type Dados = Record<string, unknown>;
type Camada = Corpo | null;

export function montar(st: { account?: { id?: string }; profile?: Dados | null }) {
  const conta = st.account?.id, de: Dados = {}, abertos: Conflito[] = [];
  for (const k of CAMPOS) de[k] = st.profile?.[k] ?? null;
  let perfil: Dados = st.profile ?? {};
  const r = lsGet<(Corpo & { conta?: string }) | null>("ciclo:pp-rascunho", null); // a chave do rascunhoPP (store)
  const rascunho = conta && r?.conta === conta ? r : null;
  const por = (c: Camada, naFila: boolean) => {
    const data = { ...(c?.data ?? {}) };
    for (const campo of CAMPOS) {
      if (!(campo in data)) continue;
      const novo = data[campo] ?? null, antes = c!.de ? c!.de[campo] ?? null : undefined, base = de[campo];
      // no rascunho, o que já está salvo (ou na fila) sai também do aparelho: não volta num passo seguinte
      if (novo === base) { if (!naFila) delete c!.data![campo]; continue; }
      if (antes === undefined ? base === null : antes === base) { if (naFila) de[campo] = novo; continue; }
      // rascunho não enviado que a pessoa mudou: fica na tela até ela decidir, e a escrita leva o `de` antigo
      if (!naFila && antes !== novo) { de[campo] = antes ?? null; abertos.push({ campo, digitado: novo as number | null, salvo: base as number | null, de: (antes ?? null) as number | null }); }
      else { delete data[campo]; if (!naFila) delete c!.data![campo]; } // o servidor não vai gravar: não mostra nem guarda
    }
    perfil = mesclarRascunho(perfil, data);
  };
  for (const q of queue) if (conta && contaNaFila(q) === conta && escritaDePerfil(q.method, q.path)) por(q.body as Camada, true);
  // no boot a conta ainda não está em S: o rascunho é regravado direto
  if (rascunho) { por(rascunho, false); lsSet("ciclo:pp-rascunho", rascunho); }
  if (!perfilSync.pendente) perfilSync.abertos = abertos;
  // depois de o loadServer adotar a conta (no boot ela ainda não está em S)
  if (abertos.length) setTimeout(() => void import("../conflito/index.tsx").then((m) => m.perguntarConflitos(conta!, abertos, true)).catch(() => {}));
  if (!perfilSync.pendente) perfilSync.de = de; // #93 com edição no debounce a tela não troca: o `de` também não
  return montarPerfilApp(perfil);
}
