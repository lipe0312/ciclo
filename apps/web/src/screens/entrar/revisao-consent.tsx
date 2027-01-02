// #565 Os consentimentos na conta em revisão: ver o que foi aceito e retirar o que dá para retirar (aceitar continua barrado).
// A consequência vem do servidor e aparece antes; só o segundo toque grava. O pedido leva a conta exibida (X-Ciclo-Conta).
import { useEffect, useState } from "preact/hooks";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { comFaceId } from "./webauthn.ts";
import { faltaPasskey } from "./aceite-google.tsx";

interface Item { item: string; rotulo: string; estado?: string; revogavel?: boolean; consequencia?: { texto?: string } }
/** #642 retirar o Google pede a passkey, e em revisão a conta não cria uma nova. */
const SEM_PASSKEY = "Para desconectar o Google é preciso confirmar com uma passkey da conta, e a conta em revisão não cria uma nova. Sem ela, use o contato desta tela para pedir a retirada.";
const codigo = (e: unknown) => (e instanceof HttpError ? (e.data as { code?: string } | null)?.code : undefined);

export function Consentimentos({ conta, onOutraConta }: { conta: string | null; onOutraConta: () => void }) {
  const [itens, setItens] = useState<Item[] | null>(null);
  const [perguntando, setPerguntando] = useState("");
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const pedir = async (f: () => Promise<{ itens?: Item[] }>, falhou: string) => {
    setErro(""); setBusy(true);
    try { const r = await f(); setItens((Array.isArray(r?.itens) ? r.itens : []).filter((i) => i.estado === "aceito" || i.estado === "revogado")); setPerguntando(""); }
    catch (e) { if (codigo(e) === "conta_mudou") onOutraConta(); else setErro(faltaPasskey(e) ? SEM_PASSKEY : falhou); }
    setBusy(false);
  };
  const ler = () => pedir(() => api("GET", "/api/account/consents", undefined, undefined, conta), "Não deu para abrir os consentimentos. Confira a internet e tente de novo.");
  useEffect(() => { void ler(); }, []);
  const revogar = (item: string) => api("POST", "/api/account/consent/revogar", { itens: { [item]: true }, confirmar: true, controle: "privacidade" }, undefined, conta);
  const retirar = (item: string) => pedir(() => (item === "transferencia_google" ? comFaceId(() => revogar(item)) : revogar(item)), // #642 desconecta: pede o Face ID
    "Não deu para retirar agora. Tente de novo.");

  return <div class="aj dd"><Cartao tag="section" cls="conta-sec" aria-labelledby="rv-cons">
    <h2 id="rv-cons">Os seus consentimentos</h2>
    <p class="small sub">Você pode retirar um consentimento mesmo com a conta em revisão. Os textos estão em <a class="link44 tx" href="#privacidade">Privacidade</a>.</p>
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    {itens?.length === 0 && <p class="small" role="status">Nenhum consentimento registrado nesta conta.</p>}
    {!itens ? <Botao cheio disabled={busy} onClick={() => void ler()}>{busy ? "Abrindo…" : "Tentar de novo"}</Botao>
      : <ul class="conta-list">{itens.map((i) => <li key={i.item} class="rv-item">
        <div><strong>{i.rotulo}</strong><p class="tiny sub">{i.estado === "aceito" ? "Aceito" : "Retirado"}</p></div>
        {i.estado === "aceito" && i.revogavel && perguntando !== i.item && <Botao disabled={busy} aria-label={`Retirar: ${i.rotulo}`} onClick={() => setPerguntando(i.item)}>Retirar</Botao>}
        {perguntando === i.item && <div class="rv-pergunta">
          <p class="small" role="alert">{i.consequencia?.texto}</p>
          <div class="row wrapx" style="gap:8px">
            <Botao disabled={busy} onClick={() => setPerguntando("")}>Cancelar</Botao>
            <Botao v="perigo" disabled={busy} onClick={() => void retirar(i.item)}>{busy ? "Retirando…" : "Confirmar retirada"}</Botao>
          </div></div>}
      </li>)}</ul>}
  </Cartao></div>;
}
