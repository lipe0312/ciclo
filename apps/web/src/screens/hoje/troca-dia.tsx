// #525 Folha "Trocar o treino de hoje" (preview d01): subtítulo, 4 opções em rádio e UM .pri "Confirmar troca". Baixa no toque em "Trocar dia"
// (topo.tsx). Não cria regra: cada opção chama a que a Semana já tem (screens/semana/estado.ts): "gerar" com outra duração, "folga" (hoje sai
// do dia e a semana se reorganiza pelo orçamento de séries) e "empurrar" (hoje vira folga e cada treino anda um dia, com a prévia).
// O app não tem treino de mobilidade: "Só mobilidade" tira o treino de força de hoje (folga), e o texto da opção diz isso.
import { useEffect, useState } from "preact/hooks";
import { today } from "../../lib/store/index.ts";
import { SheetHead } from "../../lib/folha/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { acaoDia, diaDe, empurrar, planoDoDia, previaEmpurrar } from "../semana/estado.ts";
import type { Empurrao } from "../semana/estado.ts";
import { diaCurto, useGravarNaFolha } from "../semana/folhas.tsx";

type Opcao = "completo" | "curto" | "mobilidade" | "descansar";
export const MIN_CURTO = 35;

export function TrocaDia() {
  const d = diaDe(today), p = d ? planoDoDia(d) : null;
  const [op, set] = useState<Opcao>("completo");
  const [previa, setPrevia] = useState<Empurrao | null | undefined>(undefined); // undefined = ainda não pedida
  const { gravando, salvar } = useGravarNaFolha();
  useEffect(() => {
    if (op !== "descansar" || previa !== undefined) return;
    let vivo = true;
    void previaEmpurrar().then((r) => { if (vivo) setPrevia(r); });
    return () => { vivo = false; };
  }, [op, previa]);
  if (!d || !p) return null;
  const nome = p.name;
  const opcoes: [Opcao, string, string?][] = [
    ["completo", `Treino completo · ~${d.opts.minutes ?? p.estMinutes} min`],
    ["curto", `Treino curto · ${MIN_CURTO} min`],
    ["mobilidade", "Só mobilidade · 20 min", "Sem o treino de força hoje; a semana se ajusta."],
    ["descansar", "Descansar hoje", "Hoje vira folga e cada treino anda um dia."],
  ];
  const motivo = op !== "descansar" ? false : previa === undefined ? "Calculando o que muda na semana…"
    : previa === null ? "Não deu para calcular as mudanças agora. Tente de novo em instantes." : !previa.moves.length ? "Nenhum treino pode ser empurrado." : false;
  const confirmar = () => salvar(async () => {
    if (op === "curto") return acaoDia(d.date, { action: "gerar", opts: { ...d.opts, minutes: MIN_CURTO } }, `Treino de hoje com ${MIN_CURTO} min`);
    if (op === "mobilidade") return acaoDia(d.date, { action: "folga" }, "Hoje sem treino de força · semana reorganizada");
    if (op === "descansar") return empurrar();
    if (d.opts.minutes == null) { toast("Treino de hoje mantido"); return true; }
    const o = { ...d.opts }; delete o.minutes; // volta à duração do perfil
    return acaoDia(d.date, { action: "gerar", opts: o }, "Treino de hoje com a duração do perfil");
  });
  return <div class="trd">
    <SheetHead kicker="Hoje" title="Trocar o treino de hoje" />
    <p class="sub trd-sub">Escolha o que cabe no seu dia. O resto da semana se ajusta.</p>
    <fieldset class="trd-ops" disabled={gravando}><legend class="sr">Treino de hoje: {nome}</legend>
      {opcoes.map(([id, rotulo, apoio]) => <label key={id} class="trd-op">
        <input type="radio" name="trd-op" value={id} checked={op === id} onChange={() => set(id)} />
        <span><span>{rotulo}</span>{apoio && <small class="sub">{apoio}</small>}</span></label>)}
    </fieldset>
    {op === "descansar" && !!previa?.moves.length && <Dica estado="info" texto role="status">{previa.moves.map((m) => `${diaCurto(m.de)} → ${m.para ? diaCurto(m.para) : "fora da semana"}`).join(" · ")}</Dica>}
    <Botao v="pri" grande cheio motivo={motivo} carregando={gravando} onClick={() => void confirmar()}>Confirmar troca</Botao>
  </div>;
}
