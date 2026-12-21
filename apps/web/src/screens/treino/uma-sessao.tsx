// #522 Só uma sessão em segundo plano: com uma aberta (por exemplo, a de ontem que passou da meia-noite), o "Começar" pergunta se é para
// retomar a aberta ou encerrá-la com o que foi registrado e começar a de hoje. Folha com rádios e um único botão principal (P1, P7).
import { useState } from "preact/hooks";
import { C, S } from "../../lib/store/index.ts";
import { SheetHead, closeSheet, openSheet } from "../../lib/folha/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { progress } from "./sessao.ts";

export const perguntarUmaSessao = (retomar: () => void, comecar: () => void) => openSheet(() => <UmaSessao retomar={retomar} comecar={comecar} />);

function UmaSessao({ retomar, comecar }: { retomar: () => void; comecar: () => void }) {
  const [escolha, setEscolha] = useState<"retomar" | "encerrar">("retomar");
  const s = S.session; if (!s) return null;
  const p = progress(), tempo = C.fmtClock(C.tempoDeTreino(s.startedAt, Date.now()));
  const seguir = async () => {
    closeSheet();
    if (escolha === "retomar") return retomar();
    const f = await import("./folhas.tsx");
    await f.fecharSessao({});
    S.session = null;
    comecar();
  };
  return <><SheetHead kicker="Treino aberto" title="Já tem um treino rodando" />
    <p class="small sub" style="margin:6px 0 12px"><b>{s.plan.name}</b> · <span class="num">{p.setsDone} de {p.setsTotal} séries · {tempo}</span>. Só um treino fica aberto por vez.</p>
    <fieldset class="us-opcoes"><legend class="sr">O que fazer com o treino aberto</legend>
      <label class="us-radio"><input type="radio" name="uma-sessao" checked={escolha === "retomar"} onChange={() => setEscolha("retomar")} /><span><b>Retomar o treino aberto</b><span class="tiny sub">Volta ao mesmo exercício, com o tempo e o descanso de onde parou.</span></span></label>
      <label class="us-radio"><input type="radio" name="uma-sessao" checked={escolha === "encerrar"} onChange={() => setEscolha("encerrar")} /><span><b>Encerrar e começar o de hoje</b><span class="tiny sub">O aberto fecha com as {p.setsDone} séries registradas; nada é apagado.</span></span></label>
    </fieldset>
    <Botao v="pri" grande cheio style="margin-top:14px" onClick={() => { void seguir(); }}>{escolha === "retomar" ? "Retomar" : "Encerrar e começar"}</Botao></>;
}
