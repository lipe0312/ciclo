// #565 Conta em revisão (423 `conta_revisao` → #entrar?modo=revisao): o motivo, o contato, conferir de novo, exportar, apagar e
// sair. O resto do app fica barrado no servidor. Nada aqui mostra nem guarda idade. Baixa só quando a conta está marcada.
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { sair } from "../conta/comum.tsx";
import { SeusDados } from "../conta/dados.tsx";

interface Conta { account?: { id?: string; role?: string }; emRevisao?: boolean }
interface Legal { controlador?: { email?: string | null } }

export function Revisao({ volta }: { volta: string }) {
  const [st, setSt] = useState<{ conta: string | null; marcada: boolean; email: string | null } | null>(null);
  const [erro, setErro] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const carregar = async () => {
    setErro(false); setSt(null);
    try {
      const [c, l] = await Promise.all([api<Conta>("GET", "/api/account"), api<Legal>("GET", "/auth/legal").catch(() => null)]);
      setSt({ conta: c?.account?.id ?? null, marcada: !!c?.emRevisao, email: l?.controlador?.email ?? null });
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) { location.hash = "#entrar"; location.reload(); return; }
      setErro(true);
    }
  };
  useEffect(() => { void carregar(); }, []);
  useEffect(() => { if (st) titulo.current?.focus(); }, [st]);

  if (erro) return <div class="rea cad-form">
    <div class="note entrar-erro" role="alert"><Icon id="warn" />Não deu para abrir a sua conta. Confira a internet e tente de novo.</div>
    <Botao cheio onClick={() => void carregar()}>Tentar de novo</Botao>
  </div>;
  if (!st) return <div class="rea" aria-busy="true"><p class="sub">Abrindo…</p></div>;
  if (!st.marcada) return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>Tudo certo</h1>
    <p class="sub">A sua conta não está em revisão.</p>
    <Botao v="pri" grande cheio onClick={() => { location.hash = volta; location.reload(); }}>Continuar<Icon id="arrow" /></Botao>
  </div>;

  return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>Sua conta está em revisão</h1>
    <p class="sub">Uma idade abaixo de {C.IDADE_MINIMA} anos foi informada nesta conta. O app é só para maiores de {C.IDADE_MINIMA}, por isso o uso está pausado até a revisão. A idade informada não foi salva.</p>
    <p>Foi erro de digitação? {st.email
      ? <>Escreva para <a class="link44 conta-quebra" href={`mailto:${st.email}?subject=${encodeURIComponent("Conta em revisão")}`}>{st.email}</a> e peça a revisão.</>
      : "Fale com quem te convidou e peça a revisão."}</p>
    <Botao grande cheio onClick={() => void carregar()}>Já foi revisada? Conferir de novo</Botao>
    <h2 class="cad-sub">Os seus dados</h2>
    <p class="small sub">Você pode baixar tudo o que o app guarda ou apagar a conta agora.</p>
    <SeusDados donaComOutras={false} conta={st.conta} />
    <Botao v="texto" cheio onClick={() => void sair()}>Sair desta conta</Botao>
  </div>;
}
