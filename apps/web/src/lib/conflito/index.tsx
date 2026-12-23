// #630 Peso, altura ou idade que o servidor não gravou porque o salvo já era outro: a pessoa escolhe. Até lá o valor digitado fica
// no rascunho deste aparelho e a escrita seguinte pergunta de novo. Baixa só quando há o que perguntar.
import * as C from "@ciclo/core";
import { corrigirFilaDePerfil, send } from "../api/index.ts";
import { S, commit, perfilSync, rascunhoPP } from "../store/index.ts";
import { SheetHead, closeSheet, openSheet } from "../folha/index.tsx";
import { Botao } from "../ui/botao.tsx";

const CAMPO = { weightKg: ["o peso salvo", "kg"], heightCm: ["a altura salva", "cm"], age: ["a idade salva", "anos"] } as const;
/** Já perguntado nesta aba: a releitura não insiste (uma escrita nova pergunta de novo). */
const vistos = new Set<string>();

const texto = (campo: C.CampoCopiado, v: number | null) => (v == null ? "vazio" : `${String(v).replace(".", ",")} ${CAMPO[campo][1]}`);
const usar = (c: C.Conflito, valor: number | null) => {
  (S.profile as unknown as Record<string, unknown>)[c.campo] = valor;
  perfilSync.de = { ...perfilSync.de, [c.campo]: valor };
};

export function perguntarConflitos(conta: string, conflitos: C.Conflito[], daLeitura = false) {
  // sem `de` a escrita era de um app antigo: ninguém mudou o campo agora, não há o que perguntar
  const itens = conflitos.filter((c) => c.de !== undefined && !(daLeitura && vistos.has(JSON.stringify(c))));
  if (!itens.length || S.account?.id !== conta) return;
  for (const c of itens) {
    vistos.add(JSON.stringify(c));
    perfilSync.de = { ...perfilSync.de, [c.campo]: c.de };
    rascunhoPP.gravar({ [c.campo]: c.digitado });
  }
  const abrir = ([c, ...resto]: C.Conflito[]) => {
    if (!c) return;
    const salvo = CAMPO[c.campo][0], nome = salvo.slice(0, salvo.lastIndexOf(" "));
    const decidir = (trocar: boolean) => {
      closeSheet();
      rascunhoPP.remover(c.campo);
      corrigirFilaDePerfil(conta, (data) => { delete data[c.campo]; });
      usar(c, trocar ? c.digitado : c.salvo);
      commit();
      if (trocar) void send("PATCH", "/api/profile", { data: { [c.campo]: c.digitado }, de: { [c.campo]: c.salvo } }, conta).catch(() => {});
      setTimeout(() => abrir(resto), 300);
    };
    openSheet(() => <div class="stack">
      <SheetHead kicker="Perfil" title="Qual vale?" />
      <p class="small">{c.digitado == null ? `Você apagou ${nome}` : `Você digitou ${texto(c.campo, c.digitado)}`}; {salvo} é {texto(c.campo, c.salvo)}. Mudou em outro lugar.</p>
      <Botao cheio onClick={() => decidir(false)}>Ficar com {texto(c.campo, c.salvo)}</Botao>
      <Botao cheio onClick={() => decidir(true)}>{c.digitado == null ? "Apagar mesmo assim" : `Trocar para ${texto(c.campo, c.digitado)}`}</Botao>
    </div>);
  };
  // a troca de tela fecha qualquer folha (app.tsx): abre depois dela
  setTimeout(() => abrir(itens), 300);
}
