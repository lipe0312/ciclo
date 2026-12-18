// #545 O resultado de gravar um ajuste da folha Metas aparece como toast: o aviso em linha empurrava o conteúdo da folha (32 px) a cada toque.
import { useRef, useState } from "preact/hooks";
import { toast } from "../../lib/aviso/index.tsx";

type Gravacao = () => Promise<"salvo" | "pendente" | "erro">;

export function useGravacaoComida() {
  const ocupada = useRef(false);
  const [salvando, setSalvando] = useState(false);
  async function gravar(acao: Gravacao) {
    if (ocupada.current) return;
    ocupada.current = true;
    setSalvando(true);
    const resultado = await acao();
    ocupada.current = false;
    setSalvando(false);
    if (resultado === "salvo") toast("Ajuste salvo", { tom: "ok" });
    else if (resultado === "pendente") toast("Ajuste guardado neste aparelho. O Ciclo envia quando a conexão voltar.", { tom: "info" });
    else toast("Não deu para salvar a preferência.", { tom: "erro", acao: { rotulo: "Tentar de novo", fn: () => void gravar(acao) } });
  }
  return { gravar, salvando };
}
