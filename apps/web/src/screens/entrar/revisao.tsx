// #565 Conta em revisão (423 `conta_revisao` → #entrar?modo=revisao): o motivo, o prazo, o contato, conferir de novo, exportar,
// apagar, ver e retirar consentimentos e sair. O resto do app fica barrado no servidor. Tudo age só na conta exibida: se o cookie
// virar o de outra (outra aba), a tela avisa e para. Sem rede, só o aviso e o sair. Nada aqui mostra nem guarda idade.
// Baixa só quando a conta está marcada.
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { HttpError, api, souContaEmRevisao } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { sair } from "../conta/comum.tsx";
import { SeusDados } from "../conta/dados.tsx";
import { Consentimentos } from "./revisao-consent.tsx";

interface Conta { account?: { id?: string; name?: string | null; email?: string | null }; emRevisao?: boolean; revisaoAte?: number | null; carenciaAte?: number; carenciaEstado?: C.EstadoPedido; carenciaSemData?: boolean }
interface Legal { controlador?: { email?: string | null } }
interface Estado { conta: string | null; quem: string | null; marcada: boolean; ate: number | null; email: string | null; /** #646 a conta também está marcada para sair */ saida: string | null }

export function Revisao({ volta }: { volta: string }) {
  const [st, setSt] = useState<Estado | null>(null);
  const [falha, setFalha] = useState<"" | "erro" | "sem_servidor" | "outra_conta">("");
  const exibida = useRef<string | null>(null); // a conta da 1ª leitura: "Conferir de novo" nunca troca para outra
  const titulo = useRef<HTMLHeadingElement>(null);
  const carregar = async () => {
    setFalha("");
    try {
      const [c, l] = await Promise.all([api<Conta>("GET", "/api/account"), api<Legal>("GET", "/auth/legal").catch(() => null)]);
      const id = c?.account?.id ?? null;
      if (exibida.current && id !== exibida.current) return setFalha("outra_conta");
      exibida.current = id;
      setSt({ conta: id, quem: c?.account?.email ?? c?.account?.name ?? null, marcada: !!c?.emRevisao, ate: c?.revisaoAte ?? null, email: l?.controlador?.email ?? null,
        saida: c?.carenciaAte == null ? null : c.carenciaSemData ? "Pediram para apagar a sua conta. Ainda não há data." : C.textoDaFaixa(c.carenciaAte, c.carenciaEstado ?? "em_carencia", Date.now()) });
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) { location.hash = "#entrar"; location.reload(); return; }
      setFalha(souContaEmRevisao() ? "sem_servidor" : "erro"); // a marca do aparelho: o aviso aparece também sem rede
    }
  };
  useEffect(() => { void carregar(); }, []);
  useEffect(() => { if (st || falha) titulo.current?.focus(); }, [st, falha]);

  if (falha === "erro") return <div class="rea cad-form">
    <div class="note entrar-erro" role="alert"><Icon id="warn" />Não deu para abrir a sua conta. Confira a internet e tente de novo.</div>
    <Botao cheio onClick={() => void carregar()}>Tentar de novo</Botao>
  </div>;
  if (falha === "outra_conta") return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>A conta mudou</h1>
    <div class="note warn" role="alert"><Icon id="warn" />Outra aba entrou em outra conta. Nada foi exportado nem apagado por esta tela. Recarregue para ver a conta que está aberta agora.</div>
    <Botao v="pri" grande cheio onClick={() => location.reload()}>Recarregar</Botao>
  </div>;
  const offline = falha === "sem_servidor";
  if (!st && !offline) return <div class="rea" aria-busy="true"><p class="sub">Abrindo…</p></div>;
  if (!offline && !st!.marcada) return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>Tudo certo</h1>
    <p class="sub">A sua conta não está em revisão.</p>
    <Botao v="pri" grande cheio onClick={() => { location.hash = volta; location.reload(); }}>Continuar<Icon id="arrow" /></Botao>
  </div>;

  return <div class="rea cad-form">
    <h1 ref={titulo} tabIndex={-1}>Sua conta está em revisão</h1>
    <p class="sub">Uma idade abaixo de {C.IDADE_MINIMA} anos foi informada nesta conta. O app é só para maiores de {C.IDADE_MINIMA}, por isso o uso está pausado até a revisão. Não gravamos no seu perfil a idade que você acabou de informar.</p>
    {st?.saida && <div class="note warn" role="note"><Icon id="warn" /><div>
      <p><strong>{st.saida}</strong> É outro pedido, à parte da revisão.</p>
      <Botao v="pri" cheio href={`#entrar?modo=carencia&volta=${encodeURIComponent(volta)}`}>Ver o pedido e desfazer</Botao></div></div>}
    <p>A administração decide em até {C.PRAZO_REVISAO_DIAS} dias{st?.ate ? ` (até ${C.dataCurtaRevisao(st.ate)})` : ""}. Nada é apagado sozinho.</p>
    <p>Depois desse prazo, a administração pode apagar a conta: exporte os seus dados antes ou peça uma cópia.</p>
    <p>Foi erro de digitação? {st?.email
      ? <>Escreva para <a class="link44 conta-quebra" href={`mailto:${st.email}?subject=${encodeURIComponent("Conta em revisão")}`}>{st.email}</a> e peça a revisão.</>
      : "Fale com quem te convidou e peça a revisão."}</p>
    {offline && <div class="note warn" role="status"><Icon id="warn" /><span>Sem conexão com o servidor. Exportar e apagar os seus dados precisam de internet.</span></div>}
    <Botao grande cheio onClick={() => void carregar()}>Já foi revisada? Conferir de novo</Botao>
    {!offline && <>
      <h2 class="cad-sub">Os seus dados</h2>
      <p class="small sub">Você pode baixar tudo o que o app guarda ou apagar a conta agora.{st!.quem && <> Conta: <span class="conta-quebra">{st!.quem}</span>.</>}</p>
      <SeusDados donaComOutras={false} conta={st!.conta} />
      <Consentimentos conta={st!.conta} onOutraConta={() => setFalha("outra_conta")} />
    </>}
    <Botao v="texto" cheio onClick={() => void sair()}>Sair desta conta</Botao>
  </div>;
}
