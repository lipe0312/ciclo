import { useRef, useState } from "preact/hooks";
import { Estado } from "../../lib/aviso/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";

type Gravacao = () => Promise<"salvo" | "pendente" | "erro">;

export function useGravacaoComida() {
  const ocupada = useRef(false);
  const [estado, setEstado] = useState<"salvando" | Awaited<ReturnType<Gravacao>> | null>(null);
  const [repetir, setRepetir] = useState<Gravacao | null>(null);
  async function gravar(acao: Gravacao) {
    if (ocupada.current) return;
    ocupada.current = true;
    setEstado("salvando");
    const resultado = await acao();
    ocupada.current = false;
    setRepetir(resultado === "erro" ? () => acao : null);
    setEstado(resultado);
  }
  const aviso = estado === "erro"
    ? <Estado tipo="erro" titulo="Não deu para salvar a preferência" acao={repetir ? { label: "Tentar de novo", onClick: () => void gravar(repetir) } : undefined} />
    : estado === "pendente" ? <Estado tipo="offline" titulo="Ajuste guardado neste aparelho">O Ciclo envia quando a conexão voltar.</Estado>
    : estado === "salvando" ? <Dica estado="info" role="status">Salvando ajuste…</Dica>
    : estado === "salvo" ? <Dica estado="feito" role="status">Ajuste salvo</Dica> : null;
  return { gravar, aviso, salvando: estado === "salvando" };
}
