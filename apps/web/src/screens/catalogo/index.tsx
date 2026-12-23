// #504 Catálogo vivo (?demo#catalogo, e em localhost): cada peça de lib/ui com as variantes, nos 5 temas, claro e escuro. Serve de
// referência para as telas copiarem em vez de recriar. A troca de tema aqui só pinta o <html> (não grava nada).
import { useState } from "preact/hooks";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Painel } from "../../lib/ui/painel.tsx";
import { Barra } from "../../lib/ui/barra.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { CampoNumero } from "../../lib/ui/campo-numero.tsx";
import { IconeTema } from "../../lib/aparencia/botao-tema.tsx"; // a amostra só pinta a página: nada grava na conta
import { useProgresso } from "../../lib/ui/progresso.ts";
import { toast } from "../../lib/aviso/toast.tsx";
import { CatalogoCenas } from "../../lib/cenas/catalogo.tsx"; // #654
import "./catalogo.css";

const TEMAS = ["reishi", "trufa", "lume", "enoki", "musgo"] as const;

/** #517 segurar para confirmar e botão que vira progresso (passos 2 e 6 do vídeo): a amostra só mostra, nada grava. */
function AmostraMotion() {
  const p = useProgresso();
  const simula = () => { let n = 0; const passo = () => { n++; p.de(n, 4); if (n < 4) setTimeout(passo, 350); else setTimeout(() => void p.pronto(), 300); }; p.de(0, 4); setTimeout(passo, 350); };
  return <>
    <p class="kicker">segurar · progresso (#517)</p>
    <div class="cat-fila">
      <Botao v="perigo" segurar={() => toast("Confirmado segurando")} onClick={() => toast("Toque curto: a alternativa (2 toques)")}>Segure para apagar</Botao>
      <Botao progresso={p.valor} onClick={simula}>Simular 4 páginas</Botao>
    </div>
  </>;
}

/** #652 campo − valor +: o mesmo em todo o app; a amostra não grava. */
function AmostraCampo() {
  const [min, setMin] = useState<number | null>(60), [agua, setAgua] = useState<number | null>(null);
  return <Cartao tag="section" aria-label="Campo de número">
    <p class="kicker">CampoNumero · largo</p>
    <CampoNumero tipo="duracao" rotulo="Duração" largo valor={min} onMuda={setMin} />
    <p class="kicker">sem resposta</p>
    <div class="cat-fila"><CampoNumero tipo="litros" rotulo="Água" valor={agua} onMuda={setAgua} /></div>
  </Cartao>;
}

export default function Catalogo() {
  const raiz = document.documentElement;
  const [, setT] = useState(0);
  const pinta = (k: "data-tema" | "data-modo", v: string) => { raiz.setAttribute(k, v); setT((x) => x + 1); };
  const tema = raiz.getAttribute("data-tema") ?? "reishi", modo = raiz.getAttribute("data-modo") ?? "escuro";
  return <div class="cat">
    <header><h1>Catálogo</h1><p class="sub small">Peças de lib/ui. Tela nova não cria botão, cartão, linha, painel ou barra próprios.</p></header>
    <div class="cat-temas" role="group" aria-label="Tema do catálogo">
      {TEMAS.map((t) => <Botao key={t} v={t === tema ? "pri" : "sec"} aria-pressed={t === tema} onClick={() => pinta("data-tema", t)}>{t}</Botao>)}
      <Botao v="texto" onClick={() => pinta("data-modo", modo === "claro" ? "escuro" : "claro")}>{modo === "claro" ? "Ver no escuro" : "Ver no claro"}</Botao>
    </div>
    <CatalogoCenas />
    <div class="cat-grade">
      <Cartao tag="section" aria-label="Botão">
        <p class="kicker">Botao · v</p>
        <div class="cat-fila"><Botao v="pri">Principal</Botao><Botao>Secundário</Botao><Botao v="texto">Texto</Botao><Botao v="perigo">Apagar</Botao></div>
        <p class="kicker">grande · cheio</p>
        <Botao v="pri" grande cheio>Começar treino<Icon id="arrow" /></Botao>
        <p class="kicker">estados</p>
        <div class="cat-fila"><Botao carregando>Salvando</Botao><Botao disabled>Desabilitado</Botao><Botao motivo="Preencha o nome antes">Com motivo</Botao><Botao v="perigo" cls="armado">Confirmar</Botao></div>
        <AmostraMotion />
        <p class="kicker">link</p>
        <Botao href="#catalogo" v="texto">Ver tudo<Icon id="arrow" /></Botao>
      </Cartao>
      <Cartao tag="section" aria-label="Botão de ícone">
        <p class="kicker">BotaoIcone · sempre redondo, 44 px</p>
        <div class="cat-fila"><BotaoIcone icone="x" rotulo="Fechar" /><BotaoIcone icone="more" rotulo="Mais opções" /><BotaoIcone icone="back" rotulo="Voltar" />
          <BotaoIcone rotulo="Alternar tema claro ou escuro (só no catálogo)" cls="botao-tema" onClick={() => pinta("data-modo", modo === "claro" ? "escuro" : "claro")}><IconeTema /></BotaoIcone><BotaoIcone icone="send" rotulo="Enviar" pri /><BotaoIcone icone="edit" rotulo="Ligado" aria-pressed={true} /><BotaoIcone icone="x" rotulo="Desabilitado" disabled /></div>
      </Cartao>
      <AmostraCampo />
      <Cartao tag="section" aria-label="Cartão">
        <p class="kicker">Cartao</p>
        <div class="cat-pilha">
          <Cartao><b>Sólido</b><p class="small sub">O padrão do conteúdo.</p></Cartao>
          <Cartao vidro><b>Vidro</b><p class="small sub">Só na camada de controle.</p></Cartao>
          <Cartao marcado><b>Marcado</b><p class="small sub">O item escolhido ou o de agora.</p></Cartao>
          <Cartao onClick={() => {}}><b>Com toque</b><p class="small sub">Botão inteiro, com a mola.</p></Cartao>
        </div>
      </Cartao>
      <Cartao tag="nav" cls="linhas" aria-label="Linha">
        <p class="kicker">Linha</p>
        <Linha icone="key" titulo="Conta" sub="Senha, passkey e sessões" href="#catalogo" />
        <Linha icone="gym" titulo="Academias" sub="Casa · Centro" valor="2" href="#catalogo" />
        <Linha icone="info" titulo="Só leitura" valor="12 kg" />
      </Cartao>
      <Painel kicker="Painel · últimos 7 dias" titulo="Peso e medidas" resumo={<span class="small sub">resumo</span>}
        acoes={<><Botao>Registrar</Botao><Botao v="texto">Ver tudo<Icon id="arrow" /></Botao></>}>
        <p class="small">Conteúdo do painel. O mesmo para a Hoje, a Comida e o Corpo.</p>
      </Painel>
      <Painel kicker="Nova dor" titulo="Ombro direito" fechar={["Desmarcar", () => {}]}><p class="small sub">Com o × no canto.</p></Painel>
      <Cartao tag="section" aria-label="Barra">
        <p class="kicker">Barra</p>
        <div class="cat-pilha"><Barra pct={62} rotulo="Proteína" /><Barra pct={30} rotulo="Séries feitas" fina /><Barra pct={100} rotulo="Água" /></div>
      </Cartao>
      <Cartao tag="section" aria-label="Conexão">
        <p class="kicker">Conexão (casca)</p>
        <div class="cat-fila">
          <p class="conexao fora"><i aria-hidden="true" /><span class="cx-t"><span>Sem conexão</span><span class="cx-b"><span class="cx-sep"> · </span>salvo no aparelho</span></span></p>
          <button type="button" class="conexao sync"><i aria-hidden="true" /><span class="cx-t"><span>Não sincronizou</span><span class="cx-b"><span class="cx-sep"> · </span>tentar de novo</span></span></button>
          <p class="conexao ok"><i aria-hidden="true" /><span class="cx-t">De volta online</span></p>
          <p class="conexao demo"><i aria-hidden="true" /><span class="cx-t">Demonstração</span></p>
        </div>
      </Cartao>
    </div>
  </div>;
}
