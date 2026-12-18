// #525 Folha "Trocar o treino de hoje" (preview d01): subtítulo, 4 opções em rádio e UM .pri. Baixa no toque em "Trocar dia" (topo.tsx).
// Não cria regra: cada opção chama a que a Semana já tem (screens/semana/estado.ts): "gerar" com outra duração, "folga" (hoje sai do dia e a
// semana se reorganiza pelo orçamento de séries) e "empurrar" (hoje vira folga e cada treino anda um dia). O app não tem treino de mobilidade:
// a opção diz só o que faz ("Sem treino de força hoje") e o botão vira "Confirmar folga" (perigo), com o aviso da Semana.
// "Descansar hoje" só aplica o que a prévia mostrou: o servidor recebe a versão e a assinatura dela (`esperado`) e, se a semana mudou, recusa (409);
// aí a folha mostra a prévia nova e pede a confirmação de novo.
import { useEffect, useState } from "preact/hooks";
import { calc, today } from "../../lib/store/index.ts";
import { SERVER, api, HttpError } from "../../lib/api/index.ts";
import { SheetHead } from "../../lib/folha/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { avisarErro } from "../../lib/aviso/index.tsx";
import { textoDoErro } from "../../lib/aviso/texto.ts";
import { acaoDia, diaDe, empurrar, garantirSemana, planoDoDia, previaEmpurrar } from "../semana/estado.ts";
import type { Empurrao } from "../semana/estado.ts";
import { diaCurto, useGravarNaFolha } from "../semana/folhas.tsx";

type Opcao = "completo" | "curto" | "semforca" | "descansar";
type Previa = Empurrao & { versao?: number; assinatura?: string }; // o servidor manda a versão e a assinatura junto com os movimentos
export const MIN_CURTO = 35;

export function TrocaDia() {
  const d = diaDe(today), p = d ? planoDoDia(d) : null;
  const [op, set] = useState<Opcao>("completo");
  const [previa, setPrevia] = useState<Previa | null | undefined>(undefined); // undefined = a pedir; null = falhou
  const { gravando, salvar } = useGravarNaFolha();
  useEffect(() => {
    if (op !== "descansar" || previa !== undefined) return;
    let vivo = true;
    void previaEmpurrar().then((r) => { if (vivo) setPrevia(r); });
    return () => { vivo = false; };
  }, [op, previa]);
  // a prévia que falhou na rede tenta de novo ao voltar a conexão
  useEffect(() => {
    const volta = () => setPrevia((v) => (v === null ? undefined : v));
    addEventListener("online", volta);
    return () => removeEventListener("online", volta);
  }, []);
  if (!d || !p) return null;
  const escolher = (id: Opcao) => { set(id); if (previa === null) setPrevia(undefined); }; // trocar de opção também tenta de novo
  const opcoes: [Opcao, string, string?][] = [
    ["completo", `Treino completo · ~${calc().minutes} min`, d.opts.minutes != null ? "Gera de novo com a duração do seu perfil." : "Mantém o treino de hoje."],
    ["curto", `Treino curto · ${MIN_CURTO} min`],
    ["semforca", "Sem treino de força hoje", "A semana se ajusta pelo orçamento de séries."],
    ["descansar", "Descansar hoje", "Hoje vira folga e cada treino anda um dia."],
  ];
  const folga = op === "semforca";
  const motivo = op !== "descansar" ? false : previa === undefined ? "Calculando o que muda na semana…"
    : previa === null ? "Não deu para calcular as mudanças agora. Tente de novo em instantes." : !previa.moves.length ? "Nenhum treino pode ser empurrado." : false;
  /** Aplica exatamente a prévia mostrada; se a semana mudou, troca a prévia e não grava. */
  const descansar = async () => {
    if (!SERVER || !previa) return empurrar(); // demonstração: só o navegador mexe na semana
    try {
      await api("POST", "/api/week/empurrar", { today, apply: true, esperado: { versao: previa.versao, assinatura: previa.assinatura } });
      await garantirSemana(true);
      toast("Treinos empurrados · hoje é folga");
      return true;
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) {
        const nova = await previaEmpurrar() as Previa | null;
        if (nova && nova.assinatura !== previa.assinatura) { setPrevia(nova); toast("A semana mudou desde a prévia. Confira a nova e confirme de novo."); return false; }
      }
      avisarErro(textoDoErro(e, "Não deu para salvar a mudança na semana. Tente de novo."));
      return false;
    }
  };
  const confirmar = () => salvar(async () => {
    if (op === "curto") return acaoDia(d.date, { action: "gerar", opts: { ...d.opts, minutes: MIN_CURTO } }, `Treino de hoje com ${MIN_CURTO} min`);
    if (op === "semforca") return acaoDia(d.date, { action: "folga" }, "Hoje sem treino de força · semana reorganizada");
    if (op === "descansar") return descansar();
    if (d.opts.minutes == null) { toast("Treino de hoje mantido"); return true; }
    const o = { ...d.opts }; delete o.minutes; // volta à duração do perfil
    return acaoDia(d.date, { action: "gerar", opts: o }, "Treino de hoje com a duração do perfil");
  });
  return <div class="trd">
    <SheetHead kicker="Hoje" title="Trocar o treino de hoje" />
    <p class="sub trd-sub">Escolha o que cabe no seu dia. O resto da semana se ajusta.</p>
    <fieldset class="trd-ops" disabled={gravando}><legend class="sr">Treino de hoje: {p.name}</legend>
      {opcoes.map(([id, rotulo, apoio]) => <label key={id} class="trd-op">
        <input type="radio" name="trd-op" value={id} checked={op === id} onChange={() => escolher(id)} />
        <span><span>{rotulo}</span>{apoio && <small class="sub">{apoio}</small>}</span></label>)}
    </fieldset>
    {op === "descansar" && !!previa?.moves.length && <Dica estado="info" texto role="status">{previa.moves.map((m) => `${diaCurto(m.de)} → ${m.para ? diaCurto(m.para) : "fora da semana"}`).join(" · ")}</Dica>}
    {folga && <Dica estado="atencao" texto role="status">O treino deste dia será retirado.</Dica>}
    <Botao v={folga ? "perigo" : "pri"} grande cheio motivo={motivo} carregando={gravando} onClick={() => void confirmar()}>{folga ? "Confirmar folga" : "Confirmar troca"}</Botao>
  </div>;
}
