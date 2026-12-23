// #619 O que as telas do titular compartilham: o canal de contato, a frase de cada falha (sem sucesso de mentira), o código do
// pedido com "copiar" e o campo "digite apagar". Baixa só com essas telas.
import { useEffect, useState } from "preact/hooks";
import { codigoEmBlocos } from "@ciclo/core";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { erroPasskey } from "../entrar/webauthn.ts";
import "./titular.css";

export interface Falha { texto: string; codigo?: string }

/** E-mail do canal do titular (o mesmo da Política); null = o app aponta para a Privacidade. */
export function useCanal(): string | null {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => { api<{ controlador?: { email?: string | null } }>("GET", "/auth/legal").then((l) => setEmail(l?.controlador?.email ?? null), () => {}); }, []);
  return email;
}

export const Canal = () => {
  const email = useCanal();
  return <p class="small">Canal de contato: {email
    ? <a class="link44 conta-quebra" href={`mailto:${email}?subject=${encodeURIComponent("Meus dados")}`}>{email}</a>
    : <a class="link44" href="#privacidade">o contato que está em Privacidade</a>}</p>;
};

/** Deixa registrado se o pedido que apaga chegou a sair: sem resposta (rede ou 5xx), não dá para afirmar que nada foi apagado. */
export async function enviar<T>(f: () => Promise<T>, marca: { incerto: boolean }): Promise<T> {
  marca.incerto = true;
  try { return await f(); } catch (e) {
    // 503 com um destes códigos = o servidor garante que nada mudou
    if (e instanceof HttpError && (e.status < 500 || ["exclusao_indisponivel", "tente_de_novo"].includes((e.data as { code?: string } | null)?.code ?? ""))) marca.incerto = false;
    throw e;
  }
}

/** A frase de uma falha ao pedir ou confirmar (`apagar`) e ao desfazer. `incerto`: o pedido pode ter chegado ao servidor. */
export function falhaDe(e: unknown, acao: "apagar" | "desfazer", incerto = false): Falha {
  const nada = acao === "apagar" ? "Nada foi apagado." : "O pedido não mudou.";
  const duvida = "Não dá para saber se o pedido chegou. Confira em Meus pedidos antes de tentar de novo.";
  if (!(e instanceof HttpError)) {
    const nome = (e as { name?: string } | null)?.name;
    // cerimônia da passkey (cancelou, sem passkey no aparelho); o resto é rede
    if (nome && nome !== "TypeError") return { texto: `${erroPasskey(e)} ${nada}${acao === "desfazer" ? " Sem passkey neste aparelho, entre com um código de recuperação ou fale pelo contato." : ""}` };
    return { texto: incerto ? `Sem conexão na hora da resposta. ${duvida}` : `Sem conexão. ${nada} Tente de novo quando o sinal voltar.` };
  }
  const code = (e.data as { code?: string } | null)?.code;
  const frase = e.message.replace(/\.?$/, ".");
  if (acao === "desfazer" && code === "tente_de_novo") return { codigo: code, texto: "Não deu para desfazer agora. A exclusão continua marcada e nada mudou." };
  if (code === "exclusao_indisponivel") return { codigo: code, texto: "Não dá para apagar agora: nada foi apagado. Tente mais tarde ou peça pelo contato." };
  if (code === "sem_passkey") return { codigo: code, texto: "Para apagar é preciso uma passkey (Face ID ou digital). Cadastre uma e volte aqui, ou peça pelo contato. Nada foi apagado." };
  if (code === "conta_em_carencia") return { codigo: code, texto: "Esta conta já está marcada para ser apagada. Veja em Meus pedidos." };
  if (e.status >= 500) return { codigo: code, texto: `${frase} ${incerto ? duvida : nada}` };
  return { codigo: code, texto: `${frase} ${nada}` };
}

/** A falha na tela: o que houve, o próximo passo e o canal. */
export function AvisoFalha({ f }: { f: Falha }) {
  // nas telas fora do app (revisão, re-aceite) a Segurança da conta não abre: lá fica só o canal
  const fora = typeof location !== "undefined" && location.hash.startsWith("#entrar");
  return <div class="ti-falha">
    <div class="note entrar-erro" role="alert"><Icon id="warn" />{f.texto}</div>
    {f.codigo === "sem_passkey" && !fora && <Botao cheio href="#conta/seguranca"><Icon id="key" />Cadastrar passkey</Botao>}
    <Canal />
  </div>;
}

/** O código do pedido, para guardar: é o que permite conferir o andamento depois que a conta sai da pessoa. */
export function Codigo({ codigo }: { codigo: string }) {
  const [copiou, setCopiou] = useState<boolean | null>(null);
  const copiar = () => { void Promise.resolve().then(() => navigator.clipboard.writeText(codigo)).then(() => setCopiou(true), () => setCopiou(false)); };
  return <div class="ti-codigo">
    <code class="mono">{codigoEmBlocos(codigo)}</code>
    <Botao cheio onClick={copiar}><Icon id={copiou ? "check" : "copy"} />{copiou ? "Código copiado" : "Copiar código"}</Botao>
    <p class="small sub" role="status">{copiou === false ? "Não deu para copiar: selecione o código e copie." : ""}</p>
  </div>;
}

export function Palavra({ id, valor, mudar }: { id: string; valor: string; mudar: (v: string) => void }) {
  return <div>
    <label class="f" for={id}>Para confirmar, digite apagar</label>
    <input id={id} class="input" type="text" value={valor} autocomplete="off" autocapitalize="none" spellcheck={false}
      onInput={(e) => mudar((e.currentTarget as HTMLInputElement).value)} />
  </div>;
}
