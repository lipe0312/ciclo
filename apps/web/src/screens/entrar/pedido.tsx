// #620 #pedido: quem apagou a conta confere o pedido pelo código, sem entrar (docs/18 §4.4). O código vai só no corpo de um POST sem
// cookie: nunca na URL, no título, no histórico nem no armazenamento (some ao sair da tela). A resposta tem só o estado e o dia; código
// que não existe e registro que já venceu dão a mesma frase.
import { useEffect, useRef, useState } from "preact/hooks";
import { SERVER } from "../../lib/api/index.ts";
import { replace } from "../../lib/roteador/index.ts";
import { SEM_REDE, erroHumano } from "../../lib/aviso/texto.ts";
import { textoDoStatus } from "../../lib/aviso/mapa.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { ErroEn, TopoEn } from "./casca.tsx";

type Resposta = { estado: string | null; dia: string | null };
const NAO_ACHADO: [string, string] = ["Não achamos este pedido", "Confira o código. Se ele estiver certo, o registro já pode ter saído: guardamos por 90 dias depois do fim."];
/** Título e frase da resposta. Estado desconhecido cai no mesmo texto do inexistente. */
export function textoDoPedido(r: Resposta): [string, string] {
  const dia = r.dia && /^\d{4}-\d{2}-\d{2}$/.test(r.dia) ? r.dia.split("-").reverse().join("/") : null;
  switch (dia && r.estado) {
    case "em_carencia": return [`Em carência desde ${dia}`, "A conta ainda não foi apagada. Dá para desfazer entrando nela com a passkey ou um código de recuperação. Se o pedido chegou pelo contato, o Google também serve, e ela só sai 48 horas ou mais depois da nossa resposta no e-mail do cadastro."];
    case "cancelado": return [`Cancelado em ${dia}`, "A conta não foi apagada por este pedido."];
    case "executando": case "executado": return [`Exclusão iniciada em ${dia}`, "Estamos apagando e conferindo. Consulte de novo mais tarde."];
    case "falhou": return [`Exclusão iniciada em ${dia}`, "Ela ainda não terminou e continuamos tentando. O contato está em Privacidade."];
    case "comprovado": return [`Concluída em ${dia}`, "A conta e os dados dela foram apagados do app."];
    default: return NAO_ACHADO;
  }
}

/** Muitas consultas: quanto esperar, pelo que o servidor disse. */
export function textoDaEspera(retry: string | null): string {
  const s = Number(retry);
  return !(s > 0) ? textoDoStatus(429) : `Muitas tentativas. Tente de novo em ${s < 90 ? `${Math.ceil(s)} s` : `${Math.ceil(s / 60)} min`}.`;
}

export function Pedido() {
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<[string, string] | null>(null);
  const campo = useRef<HTMLInputElement>(null), resposta = useRef<HTMLHeadingElement>(null);
  // alguém colou o código no endereço: ele sai na hora, também desta entrada do histórico, e não é usado
  useEffect(() => { if (location.hash !== "#pedido") replace("#pedido"); }, []);
  useEffect(() => { if (r) resposta.current?.focus(); }, [r]);
  const falhar = (msg: string) => { setErro(msg); setTimeout(() => campo.current?.focus(), 0); };
  const enviar = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    setErro(""); setR(null);
    const c = codigo.toLowerCase().replace(/[\s-]/g, "");
    if (!/^[0-9a-f]{32}$/.test(c)) return falhar("O código tem 32 caracteres: números e letras de a até f.");
    if (!SERVER) return falhar("Na demonstração não há pedidos.");
    setBusy(true);
    try {
      // sem cookie e fora do api(): a consulta não se liga à conta que estiver aberta neste navegador
      const x = await fetch("/api/titular/status", { method: "POST", credentials: "omit", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo: c }) })
        .catch(() => { throw erroHumano(new TypeError(SEM_REDE)); });
      if (!x.ok) return falhar(x.status === 429 ? textoDaEspera(x.headers.get("Retry-After")) : textoDoStatus(x.status));
      setR(textoDoPedido((await x.json()) as Resposta));
    } catch (e2) { falhar(e2 instanceof Error && e2.message ? e2.message : textoDoStatus(500)); } finally { setBusy(false); }
  };
  return <>
    <TopoEn voltar={() => { if (history.length > 1) history.back(); else location.hash = "#entrar"; }} rotulo="Pedido de exclusão" />
    <form class="cad-form" noValidate autocomplete="off" onSubmit={(e) => void enviar(e)}>
      <div class="en-intro"><h1>Consultar exclusão</h1>
        <p class="sub">Cole o código que você recebeu ao pedir para apagar a conta. Mostramos só a situação e o dia, nada da conta.</p></div>
      <div class={`en-campo${erro ? " inv" : ""}`}>
        <label class="f" for="pd-cod">Código do pedido</label>
        <input id="pd-cod" ref={campo} class="input mono" value={codigo} onInput={(e) => { setCodigo((e.currentTarget.value = e.currentTarget.value.replace(/\s/g, ""))); setErro(""); }} autocomplete="off" autocapitalize="none" spellcheck={false}
          required maxLength={64} enterkeyhint="go" aria-invalid={erro ? true : undefined} aria-describedby={erro ? "pd-er" : undefined} />
        {erro && <ErroEn id="pd-er">{erro}</ErroEn>}
      </div>
      <div aria-live="polite">{r && <section class="cartao pd-resp"><h2 ref={resposta} tabIndex={-1}>{r[0]}</h2><p>{r[1]}</p></section>}</div>
      <div class="en-pe"><Botao v="pri" grande cheio type="submit" disabled={busy || !codigo.trim()}>{busy ? "Consultando…" : "Consultar"}</Botao></div>
    </form>
  </>;
}
