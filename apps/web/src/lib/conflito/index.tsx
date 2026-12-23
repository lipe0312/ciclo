// #630 Peso, altura, idade ou nascimento que o servidor não gravou porque o salvo já era outro: a pessoa escolhe. Até lá o que ela
// digitou fica neste aparelho, a tela diz o que está salvo (`Pendentes`) e o botão reabre a folha. Baixa só quando há o que mostrar.
import * as C from "@ciclo/core";
import { corrigirFilaDePerfil, send } from "../api/index.ts";
import { S, commit, perfilSync, rascunhoPP, useStore } from "../store/index.ts";
import { SheetHead, closeSheet, openSheet } from "../folha/index.tsx";
import { Botao } from "../ui/botao.tsx";

/** Uma escolha: `digitado` (null = a pessoa apagou) e `salvo` (null = vazio) já em texto. */
export interface Item { nome: "peso" | "altura" | "idade" | "data de nascimento"; digitado: string | null; salvo: string | null; ficar: () => void; trocar: () => void }
const feminino = (nome: Item["nome"]) => nome !== "peso";
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Uma folha por campo ("1 de 3"). Fechar (Esc, fundo, X) para por ali: nada se decide e o que falta continua esperando. */
export function perguntar(itens: Item[]) {
  const abrir = (n: number) => {
    const x = itens[n];
    if (!x) return;
    const a = feminino(x.nome) ? "a" : "o";
    const decidir = (escolha: () => void) => { closeSheet(); escolha(); setTimeout(() => abrir(n + 1), 300); };
    openSheet(() => <div class="stack">
      <SheetHead kicker={itens.length > 1 ? `${n + 1} de ${itens.length}` : "Perfil"} title={`Qual ${x.nome} vale?`} />
      <p class="small">{x.digitado == null ? `Neste aparelho você apagou ${a} ${x.nome}` : `Neste aparelho: ${x.digitado}, ainda sem salvar`}. {maiuscula(a)} {x.nome} salv{a} {x.salvo == null ? "está vazi" + a : "é " + x.salvo}: mudou em outro aparelho, na Conta ou pela sua IA.</p>
      <Botao cheio onClick={() => decidir(x.ficar)}>{x.salvo == null ? "Deixar vazio" : `Ficar com ${x.salvo}`}</Botao>
      <Botao cheio onClick={() => decidir(x.trocar)}>{x.digitado == null ? "Apagar mesmo assim" : `Trocar para ${x.digitado}`}</Botao>
    </div>);
  };
  // a troca de tela fecha qualquer folha (app.tsx): abre depois dela
  setTimeout(() => abrir(0), 300);
}

// ---------- perfil de treino ----------
const CAMPO = { weightKg: ["peso", "kg"], heightCm: ["altura", "cm"], age: ["idade", "anos"] } as const;
/** Já perguntado nesta aba: a releitura não insiste (uma escrita nova pergunta de novo). */
const vistos = new Set<string>();
const chave = (c: C.Conflito) => `${c.campo} ${c.digitado} ${c.salvo}`;
const texto = (campo: C.CampoCopiado, v: number | null) => (v == null ? null : `${String(v).replace(".", ",")} ${CAMPO[campo][1]}`);

export function perguntarConflitos(conta: string, conflitos: C.Conflito[], daLeitura = false) {
  const itens = conflitos.filter((c) => !(daLeitura && vistos.has(chave(c))));
  if (!itens.length || S.account?.id !== conta) return;
  for (const c of itens) {
    vistos.add(chave(c));
    // sem `de` é fila de um app antigo: -1 nunca é o salvo, então o valor não passa sem a escolha
    perfilSync.de = { ...perfilSync.de, [c.campo]: c.de === undefined ? -1 : c.de };
    rascunhoPP.remover(c.campo);
    rascunhoPP.gravar({ [c.campo]: c.digitado });
  }
  commit();
  perguntar(itens.map((c) => {
    const decidir = (trocar: boolean) => {
      perfilSync.abertos = perfilSync.abertos?.filter((x) => x.campo !== c.campo);
      rascunhoPP.remover(c.campo);
      corrigirFilaDePerfil(conta, (data) => { delete data[c.campo]; });
      const valor = trocar ? c.digitado : c.salvo;
      (S.profile as unknown as Record<string, unknown>)[c.campo] = valor;
      perfilSync.de = { ...perfilSync.de, [c.campo]: valor };
      commit();
      if (trocar) void send("PATCH", "/api/profile", { data: { [c.campo]: c.digitado }, de: { [c.campo]: c.salvo } }, conta).catch(() => {});
    };
    return { nome: CAMPO[c.campo][0], digitado: texto(c.campo, c.digitado), salvo: texto(c.campo, c.salvo), ficar: () => decidir(false), trocar: () => decidir(true) };
  }));
}

/** O que espera a escolha, na própria tela: fechar a folha não pode parecer que o valor digitado foi salvo. */
export function Pendentes() {
  useStore();
  const abertos = perfilSync.abertos;
  if (!abertos?.length || !S.account) return null;
  return <div class="stack" role="status">
    {abertos.map((c) => {
      const nome = CAMPO[c.campo][0], a = feminino(nome) ? "a" : "o";
      return <p key={c.campo} class="small" style="color:var(--warn)">{maiuscula(nome)} ainda não salv{a}: {a} salv{a} {c.salvo == null ? "está vazi" + a : "é " + texto(c.campo, c.salvo)}</p>;
    })}
    <Botao cheio onClick={() => perguntarConflitos(S.account!.id, abertos)}>Escolher</Botao>
  </div>;
}
