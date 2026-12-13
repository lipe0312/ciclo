// #398 Conta → Aparência: o mesmo seletor do passo 2 do cadastro (tema, Automático/Claro/Escuro, Vidro, Gráficos). Cada toque repinta o app
// na hora e grava na conta (PUT /api/preferencias, só o campo que mudou). Sem sinal: fica no aparelho e vai quando voltar. Erro: texto humano + tentar de novo.
import { useEffect, useRef, useState } from "preact/hooks";
import { comFaceId, faceIdDeNovo } from "../entrar/webauthn.ts";
import { contaNaFila, flush, onQueue, perfilDaConta, queue } from "../../lib/api/index.ts";
import type { PreferenciaAparencia } from "@ciclo/core";
import { Dica } from "../../lib/ui/dica.tsx";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { SeletorAparencia } from "../../lib/aparencia/seletor.tsx";
import { aparenciaNaFila, gravar } from "../../lib/aparencia/index.ts";

type Estado = "" | "salvando" | "salvo" | "fila" | "erro";

export function Aparencia({ conta: daTela }: { conta?: string }) {
  const conta = daTela ?? perfilDaConta.atual() ?? undefined; // a administração não carrega o state: vale a conta que a tela de Conta leu em /api/account
  const [estado, setEstado] = useState<Estado>("");
  // mudanças ainda não confirmadas pelo servidor: só saem daqui quando o PUT delas confirma (uma nova escolha no meio do salvamento não se perde)
  const pendente = useRef<Partial<PreferenciaAparencia>>({});
  const emVoo = useRef(false);
  // item da fila que o servidor recusou por falta de Face ID recente (administração): fica na fila e a tela pede a confirmação
  const [, rever] = useState(0);
  useEffect(() => onQueue(() => rever((n) => n + 1)), []);
  const precisaFaceId = aparenciaNaFila(conta) && queue.some((q) => q.path === "/api/preferencias" && q.precisaFaceId);
  // esvazia a fila desta conta e só diz "Salvo" se a drenagem confirmou o PUT (o item some da fila); senão "Tentar de novo" reenvia o item
  const drenar = async () => { await flush(); setEstado(aparenciaNaFila(conta) ? "erro" : "salvo"); };
  const confirmar = async () => { try { await faceIdDeNovo(); queue.forEach((q) => { if (q.path === "/api/preferencias" && contaNaFila(q) === conta) q.precisaFaceId = false; }); await drenar(); } catch { setEstado("erro"); } };
  const tentarDeNovo = async () => { if (aparenciaNaFila(conta)) { try { await drenar(); } catch { setEstado("erro"); } } else await salvar({}); };
  const salvar = async (campos: Partial<PreferenciaAparencia>) => {
    pendente.current = { ...pendente.current, ...campos };
    if (emVoo.current) return; // o laço abaixo leva também o que chegar enquanto salva
    emVoo.current = true;
    let rodou = false, fila = false;
    try {
      while (Object.keys(pendente.current).length) {
        const lote = pendente.current; pendente.current = {}; rodou = true; setEstado("salvando");
        try { fila = (await comFaceId(() => gravar(lote, conta))) === "fila" || fila; } // administração: o servidor pede o Face ID recente e o app faz a confirmação, em vez de repetir o PUT recusado
        catch { pendente.current = { ...lote, ...pendente.current }; setEstado("erro"); return; } // o que não confirmou continua pendente para "Tentar de novo"
      }
      if (rodou) { setEstado(fila ? "fila" : "salvo"); if (fila) toast("Salvo no aparelho; envia quando voltar a conexão"); }
    } finally { emVoo.current = false; }
  };
  return <div class="tm-sel-conta">
    <p class="sub">Toque para ver ao vivo. A escolha fica na sua conta e vale em todos os seus aparelhos.</p>
    <SeletorAparencia travado={!conta} aoMudar={(c) => void salvar(c)} />
    <div class="tm-salvo" role="status" aria-live="polite">
      {estado === "salvando" && <span class="small sub">Salvando…</span>}
      {estado === "salvo" && <Dica estado="feito">Salvo na sua conta</Dica>}
      {estado === "fila" && <Dica estado="atencao">Salvo no aparelho; envia quando voltar a conexão</Dica>}
    </div>
    {precisaFaceId && <div class="note warn" role="alert"><Icon id="warn" /><span>Confirme com o Face ID para salvar a aparência na conta. A escolha vale neste aparelho.
      {" "}<button type="button" class="btn sm" onClick={() => void confirmar()}>Confirmar com Face ID</button></span></div>}
    {estado === "erro" && <div class="note entrar-erro" role="alert"><Icon id="warn" /><span>Não deu para salvar agora. A escolha vale neste aparelho.
      {" "}<button type="button" class="btn sm" onClick={() => void tentarDeNovo()}>Tentar de novo</button></span></div>}
  </div>;
}
