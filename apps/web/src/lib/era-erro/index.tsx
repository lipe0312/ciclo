// #622 "Era um erro?" (LGPD art. 18, III e IV): a pergunta antes de mexer nos registros antigos, em Conta → Perfil e nos Dados
// básicos, e o que muda neste aparelho depois (o valor errado não pode voltar num salvamento daqui).
import { useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, SERVER, api, corrigirFilaDePerfil, flush } from "../api/index.ts";
import { S, commit, loadServer, perfilSync, rascunhoPP } from "../store/index.ts";
import { enviarPerfilPendente } from "../store/regras.ts";
import { SheetHead, closeSheet, openSheet } from "../folha/index.tsx";
import { Seg, toast } from "../ui/index.tsx";
import { Botao } from "../ui/botao.tsx";

/** `voltou` (#630): o valor de agora é o de antes; o erro é o que chegou a ser salvo no meio. */
export type Pergunta = { campo: C.CampoErro; tipo: "erro" | "apagar"; nome?: string; voltou?: boolean };
export type Resposta = { eraErro: C.CampoErro[]; apagarCopias: C.CampoErro[] };
/** O perfil de treino como ficou no servidor depois da correção. */
export type Treino = Record<C.CampoCopiado, number | null>;

const OPCOES = { erro: ["Mudou de verdade", "Era um erro"], apagar: ["Apagar só do cadastro", "Apagar também as cópias"] } as const;
const nomeDe = (i: Pergunta) => i.nome ?? C.NOME_DO_CAMPO[i.campo];
const lista = (itens: Pergunta[]) => new Intl.ListFormat("pt-BR").format(itens.map(nomeDe));
const titulo = (i: Pergunta) => { const s = nomeDe(i).replace(/^[oa] /, ""); return s.charAt(0).toUpperCase() + s.slice(1); };

/** `salvo`: o valor novo já está gravado (Dados básicos). Os dois caminhos têm o mesmo peso: nenhum vem marcado. */
function Perguntas({ itens, salvo, erro, responder }: { itens: Pergunta[]; salvo?: boolean; erro?: string; responder: (r: Resposta) => void }) {
  const [sim, setSim] = useState<Partial<Record<C.CampoErro, boolean>>>({});
  const fim = (r: typeof sim) => {
    const de = (tipo: Pergunta["tipo"]) => itens.filter((i) => i.tipo === tipo && r[i.campo]).map((i) => i.campo);
    closeSheet(); responder({ eraErro: de("erro"), apagarCopias: de("apagar") });
  };
  const mudou = itens.filter((i) => i.tipo === "erro"), apagou = itens.filter((i) => i.tipo === "apagar"), um = itens.length === 1 ? itens[0]! : null;
  return <div class="stack">
    <SheetHead kicker="Perfil" title={mudou.length ? "Era um erro?" : "Apagar as cópias?"} />
    {!!mudou.length && <p class="small">{mudou.every((i) => i.voltou)
      ? <>Antes de voltar ao que era, {lista(mudou)} chegou a ser salvo com outro valor. Se foi engano, esse valor sai dos registros antigos. Se era de verdade, ele fica.</>
      : <>Você mudou {lista(mudou)}{salvo ? ", e o valor novo já está salvo" : ""}. Se o valor de antes estava errado, ele também muda no perfil de treino e nos registros antigos, desde que foi digitado{salvo ? " (e no cadastro, se for o mesmo)" : ""}. Se mudou de verdade, eles ficam como estão.</>}</p>}
    {!!apagou.length && <p class="small">Você está apagando {lista(apagou)}. Há cópias no perfil de treino e nos registros antigos.</p>}
    <p class="small sub">Isso não pode ser desfeito. {salvo ? "Fechar deixa os registros antigos como estão." : "Fechar não salva nada."}</p>
    {erro && <p class="small" role="alert" style="color:var(--warn)">{erro}</p>}
    {um ? OPCOES[um.tipo].map((rotulo, n) => <Botao key={rotulo} cheio onClick={() => fim({ [um.campo]: n === 1 })}>{rotulo}</Botao>) : <>
      {itens.map((i) => <div key={i.campo}><span class="f">{titulo(i)}</span>
        <Seg cls="iguais" label={titulo(i)} opts={[[false, OPCOES[i.tipo][0]], [true, OPCOES[i.tipo][1]]]} value={sim[i.campo] ?? null} onPick={(v) => setSim({ ...sim, [i.campo]: v })} /></div>)}
      <Botao cheio motivo={itens.some((i) => sim[i.campo] === undefined) && "Responda cada um antes de salvar"} onClick={() => fim(sim)}>Salvar</Botao>
    </>}
  </div>;
}

export const perguntarAntesDeSalvar = (itens: Pergunta[], responder: (r: Resposta) => void) =>
  openSheet(() => <Perguntas itens={itens} responder={responder} />);

/** Antes de pedir a correção: o que está no debounce ou na fila deste aparelho sai primeiro. */
export async function esvaziarPerfil() {
  await enviarPerfilPendente();
  await flush().catch(() => {});
}

/** Depois do 200: o valor certo vale neste aparelho (memória, fila e rascunho) e a tela relê o servidor. `false`: a releitura falhou. */
export async function valerNoAparelho(conta: string, campos: C.CampoErro[], treino: Treino): Promise<boolean> {
  const chaves = campos.map((c) => C.CAMPO_DO_PERFIL[c]);
  const perfil = S.profile as unknown as Record<string, unknown>;
  for (const k of chaves) { perfil[k] = treino[k]; rascunhoPP.remover(k); }
  perfilSync.de = { ...perfilSync.de, ...Object.fromEntries(chaves.map((k) => [k, treino[k]])) }; // #630
  corrigirFilaDePerfil(conta, (data) => {
    for (const k of chaves) if (k in data) { if (treino[k] == null) delete data[k]; else data[k] = treino[k]; }
  });
  commit();
  try { await loadServer(); return true; } catch { return false; }
}

/** Dados básicos: `passos` = os valores por onde cada campo passou (o 1º é o de antes). Uma pergunta só, ao sair do bloco. */
export function perguntarAoSair(passos: Partial<Record<C.CampoCopiado, number[]>>) {
  const conta = S.account?.id, perfil = S.profile as unknown as Record<string, number | null>;
  const itens = C.CAMPOS_ERRO.flatMap((campo) => {
    const k = C.CAMPO_DO_PERFIL[campo], p = passos[k] ?? [], para = perfil[k];
    const de = p.findIndex((v) => v !== para);
    if (para == null || de < 0) return []; // nada além do valor de agora foi salvo
    let fim = p.length;
    while (p[fim - 1] === para) fim--; // a chegada não é passagem
    // #630 o 1º é o errado (mesmo que a pessoa tenha voltado ao valor de partida); passar pelo certo no meio também conta, senão o
    // trecho pararia nele
    return [{ campo, tipo: "erro" as const, nome: campo === "nascimento" ? "a idade" : C.NOME_DO_CAMPO[campo], voltou: p[0] === para, para, errado: [...new Set(p.slice(de, fim))].slice(0, 500) }];
  });
  if (!SERVER || !conta || !itens.length) return;
  const abrir = (erro?: string) => openSheet(() => <Perguntas itens={itens} salvo erro={erro} responder={(r) => void responder(r)} />);
  const responder = async (r: Resposta) => {
    const sim = itens.filter((i) => r.eraErro.includes(i.campo));
    focarTitulo();
    if (!sim.length) return;
    try {
      await esvaziarPerfil();
      const data = Object.fromEntries(sim.map((i) => [C.CAMPO_DO_PERFIL[i.campo], i.para]));
      const x = await api<{ copiasCorrigidas: number; perfilTreino: Treino; conflitos?: C.Conflito[] }>("PATCH", "/api/profile", {
        data, eraErro: r.eraErro, valorErrado: Object.fromEntries(sim.map((i) => [i.campo, i.errado])),
        de: data, // #630 o de quando a folha abriu: se já mudou em outro lugar, o servidor recusa
      });
      // #630 o que o servidor não gravou não foi corrigido: a folha do conflito pergunta, e nada aqui diz "corrigidos"
      const atualizou = await valerNoAparelho(conta, r.eraErro.filter((c) => !x.conflitos?.some((k) => k.campo === C.CAMPO_DO_PERFIL[c])), x.perfilTreino);
      if (!x.conflitos) toast(!atualizou ? "Salvo. A tela não atualizou: recarregue o app" : x.copiasCorrigidas ? "Registros antigos corrigidos" : "Não havia registro antigo para mudar");
    } catch (e) {
      abrir(e instanceof HttpError ? e.message : "Sem conexão: os registros antigos não mudaram.");
    }
  };
  // a troca de tela fecha qualquer folha (app.tsx): a pergunta abre depois dela
  setTimeout(() => abrir(), 200);
}

/** Depois de escolher, o foco vai para um elemento visível: o título da tela onde a pessoa está. */
function focarTitulo() {
  setTimeout(() => {
    const h = document.querySelector<HTMLElement>("main h1");
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }, 400);
}
