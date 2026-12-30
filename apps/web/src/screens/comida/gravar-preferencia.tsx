// #545 O resultado de gravar um ajuste da folha Metas aparece numa linha de status de altura reservada, no rodapé da própria folha (`StatusGravacao`):
// nada desloca o conteúdo nem o cobre (um aviso em linha empurrava 32 px; um toast cobria a folha). Sem folha aberta (fechou durante o envio), vira toast.
import { useEffect, useRef, useState } from "preact/hooks";
import { toast } from "../../lib/aviso/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { Botao } from "../../lib/ui/botao.tsx";

type Gravacao = () => Promise<"salvo" | "pendente" | "erro">;
type Status = { k: "vazio" } | { k: "salvando" } | { k: "salvo" } | { k: "pendente" } | { k: "erro"; repetir: () => void };

let atual: Status = { k: "vazio" };
let relogio: ReturnType<typeof setTimeout> | undefined;
const ouvintes = new Set<() => void>();
function por(s: Status) {
  atual = s; clearTimeout(relogio);
  if (s.k === "salvo" || s.k === "pendente") relogio = setTimeout(() => por({ k: "vazio" }), 4000);
  ouvintes.forEach((f) => f());
}

/** `emFila`: um toque durante o envio não é descartado; `acao` muda a tela na hora e quem grava serializa (#652). */
export function useGravacaoComida(emFila = false) {
  const emCurso = useRef(0), recusadas = useRef<Gravacao[]>([]);
  const [salvando, setSalvando] = useState(false);
  async function gravar(acao: Gravacao) {
    if (emCurso.current && !emFila) return;
    emCurso.current++;
    setSalvando(true); por({ k: "salvando" });
    const ultimo = await acao();
    // depois de uma recusa, o que veio atrás é repetido junto, na ordem: "Tentar de novo" não desfaz o mais novo
    if (ultimo === "erro" || recusadas.current.length) recusadas.current.push(acao);
    if (--emCurso.current) return;
    setSalvando(false);
    const refazer = recusadas.current.splice(0), resultado = refazer.length ? "erro" : ultimo;
    const repetir = () => refazer.forEach((a) => void gravar(a));
    if (ouvintes.size) { por(resultado === "erro" ? { k: "erro", repetir } : { k: resultado }); return; }
    // a folha já fechou: o resultado não pode se perder
    if (resultado === "salvo") toast("Ajuste salvo", { tom: "ok" });
    else if (resultado === "pendente") toast("Ajuste guardado neste aparelho. O Ciclo envia quando a conexão voltar.", { tom: "info" });
    else toast("Não deu para salvar a preferência.", { tom: "erro", acao: { rotulo: "Tentar de novo", fn: repetir } });
  }
  return { gravar, salvando };
}

/** A linha de status no pé da folha: sempre ocupa a altura de um toque (44 px), com ou sem mensagem. O "Tentar de novo" é um botão da folha (entra na ordem de foco dela). */
export function StatusGravacao() {
  const [, redesenha] = useState(0);
  useEffect(() => {
    const f = () => redesenha((x) => x + 1);
    ouvintes.add(f); por({ k: "vazio" });
    return () => { ouvintes.delete(f); clearTimeout(relogio); atual = { k: "vazio" }; };
  }, []);
  const s = atual;
  return <div class="cm-status" role="status" aria-live="polite">
    {s.k === "salvando" && <Dica estado="info" texto>Salvando ajuste…</Dica>}
    {s.k === "salvo" && <Dica estado="feito" texto>Ajuste salvo</Dica>}
    {s.k === "pendente" && <Dica estado="falta" texto>Ajuste guardado neste aparelho. O Ciclo envia quando a conexão voltar.</Dica>}
    {s.k === "erro" && <><Dica estado="atencao" texto>Não deu para salvar a preferência.</Dica><Botao v="texto" onClick={s.repetir}>Tentar de novo</Botao></>}
  </div>;
}
