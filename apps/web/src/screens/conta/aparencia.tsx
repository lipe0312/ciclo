// #398 Conta → Aparência: o mesmo seletor do passo 2 do cadastro (tema, Automático/Claro/Escuro, Vidro, Gráficos). Cada toque repinta o app
// na hora e grava na conta (PUT /api/preferencias, só o campo que mudou). Sem sinal: fica no aparelho e vai quando voltar. Erro: texto humano + tentar de novo.
import { useRef, useState } from "preact/hooks";
import type { PreferenciaAparencia } from "@ciclo/core";
import { Dica } from "../../lib/ui/dica.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { SeletorAparencia } from "../../lib/aparencia/seletor.tsx";
import { gravar } from "../../lib/aparencia/index.ts";

type Estado = "" | "salvando" | "salvo" | "fila" | "erro";

export function Aparencia() {
  const [estado, setEstado] = useState<Estado>("");
  const pendente = useRef<Partial<PreferenciaAparencia>>({});
  const salvar = async (campos: Partial<PreferenciaAparencia>) => {
    pendente.current = { ...pendente.current, ...campos };
    const lote = pendente.current;
    setEstado("salvando");
    try { setEstado((await gravar(lote)) === "fila" ? "fila" : "salvo"); pendente.current = {}; }
    catch { setEstado("erro"); }
  };
  return <div class="tm-sel-conta">
    <p class="sub">Toque para ver ao vivo. A escolha fica na sua conta e vale em todos os seus aparelhos.</p>
    <SeletorAparencia aoMudar={(c) => void salvar(c)} />
    <div class="tm-salvo" role="status" aria-live="polite">
      {estado === "salvando" && <span class="small sub">Salvando…</span>}
      {estado === "salvo" && <Dica estado="feito">Salvo na sua conta</Dica>}
      {estado === "fila" && <Dica estado="atencao">Salvo no aparelho; envia quando voltar o sinal</Dica>}
    </div>
    {estado === "erro" && <div class="note entrar-erro" role="alert"><Icon id="warn" /><span>Não deu para salvar agora. A escolha vale neste aparelho.
      {" "}<button type="button" class="btn sm" onClick={() => void salvar({})}>Tentar de novo</button></span></div>}
  </div>;
}
