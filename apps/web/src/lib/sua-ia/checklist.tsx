import { useState } from "preact/hooks";
import { marcarPassoGuia } from "@ciclo/core";
import type { GuiaId, ProgressoGuia } from "@ciclo/core";
import { S, commit, perfilSync } from "../store/index.ts";
import { SERVER } from "../api/index.ts";
import { patchPerfilConfirmado } from "../api/perfil.ts";
import { isoDate } from "../util.ts";
import { toast } from "../ui/index.tsx";
import { DiagramaGuia } from "./diagramas.tsx";
import { Botao } from "../ui/botao.tsx";

// Também impede reabrir a folha e editar o mesmo guia enquanto o PATCH anterior estiver em voo.
const enviando = new Map<GuiaId, ProgressoGuia>();

export function Checklist({ guia, passos }: { guia: GuiaId; passos: readonly string[] }) {
  const [erro, setErro] = useState("");
  const pendente = enviando.get(guia);
  const salvo = S.profile.iaGuia?.[guia];
  const atual = pendente ?? salvo;
  async function marcar(passo: number | "todos") {
    if (enviando.has(guia)) return;
    setErro("");
    const novo = marcarPassoGuia(guia, S.profile.iaGuia?.[guia], passo, isoDate());
    enviando.set(guia, novo);
    commit();
    try {
      // Progresso do guia é salvo na hora e independe da configuração em rascunho.
      if (SERVER) await patchPerfilConfirmado({ iaGuia: { [guia]: novo } });
      (S.profile.iaGuia ??= {})[guia] = novo;
      const revisoes = perfilSync.revisoesGuia;
      perfilSync.revisoesGuia = { ...revisoes, [guia]: (revisoes[guia] ?? 0) + 1 };
    } catch {
      const mensagem = "Não salvou o progresso. Tente de novo.";
      setErro(mensagem);
      toast(mensagem);
    } finally {
      enviando.delete(guia);
      commit();
    }
  }
  return <fieldset class="sia-checklist" disabled={!!pendente}>
    <legend class="sr">Passos do guia</legend>
    <ol class="sia-passos">{passos.map((p, i) => <li key={p}><label>
      <input type="checkbox" checked={atual?.passos.includes(i) ?? false} onChange={() => void marcar(i)} />
      <span><span class="sub" aria-hidden="true">{i + 1}. </span>{p}</span>
    </label><DiagramaGuia guia={guia} passo={i} /></li>)}</ol>
    <Botao v="texto" cheio disabled={!!atual?.feitoEm} onClick={() => void marcar("todos")}>Já fiz tudo</Botao>
    {pendente && <p class="small sub" role="status">Salvando progresso…</p>}
    {erro && !pendente && <p class="small sia-erro">{erro}</p>}
  </fieldset>;
}
