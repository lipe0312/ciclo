// #66 Tela de consentimento do OAuth do MCP. A identidade é o DESTINO (host da redirect_uri, conferido contra a allowlist
// OAUTH_REDIRECT_HOSTS), nunca o nome que o cliente escolheu no registro. Permitir pede o Face ID recente
// (exigirFaceId da #62), mesmo com sessão, e o aceite dos termos em dia. Depois, o navegador volta para o destino com um código de uso único.
import { useEffect, useRef, useState } from "preact/hooks";
import { DADOS_SAUDE_IA } from "@ciclo/core/dados-ia";
import { CONTA_MUDOU_MSG, ErroApi, api, confirmarFaceId, contaDaTela, entrarComPasskey, erroTexto, temPasskey } from "./passkey.ts";
import { classeBotao, classeCartao } from "../../lib/ui/classes.ts"; // página própria do build: só as classes, sem o JS do app (#504)
import { Marca } from "../../lib/marca/index.tsx"; // só SVG, sem estado: cabe na página própria
import { Dica } from "../../lib/ui/dica.tsx";

interface Info { destino: string; verificado: boolean; conta: { id?: string; nome: string | null } | null; escopos?: string[] }
type Fase = "carregando" | "pronto" | "voltando" | "vencido" | "erro";

// #81 escopos: ler sempre; escrever só quando o app pediu (o servidor manda os escopos do pedido)
const PODE_LER = ["Ler: seu perfil, treinos, comida, check-ins e o histórico do Ciclo"];
const PODE_ESCREVER = [
  "Escrever: registrar comida e séries, responder os pedidos da aba Chat",
  "Escrever: gerar e ajustar o seu treino e as preferências (o app valida tudo antes de salvar)",
];
const podeDe = (i: Info) => [...PODE_LER, ...((i.escopos ?? ["ler", "escrever"]).includes("escrever") ? PODE_ESCREVER : [])];

export function Autorizar({ req }: { req: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [fase, setFase] = useState<Fase>("carregando");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  // #744 a tela caiu ou saiu com o Face ID aberto: o permitir que viria depois não é enviado
  const vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; }, []);

  // #322 a conta mostrada é a que o Face ID e o decidir amarram (contaDaTela); recarregar troca as duas juntas
  // "vencido" só quando o servidor disser (404 code "vencido"); falha de rede ou 5xx é erro temporário, com "Tentar de novo"
  const carregar = () => api<Info>("GET", `/oauth/pedido/${encodeURIComponent(req)}`)
    .then((i) => { contaDaTela.id = i.conta?.id ?? null; setInfo(i); setFase("pronto"); return true; })
    .catch((e) => {
      const venceu = e instanceof ErroApi && e.code === "vencido";
      setFase(venceu ? "vencido" : "erro"); setErro(e instanceof ErroApi ? e.message : "Sem conexão. Tente de novo."); return false;
    });
  const tentarDeNovo = () => { setErro(""); setFase("carregando"); void carregar(); };
  useEffect(() => { if (/^[0-9a-f]{32}$/.test(req)) carregar(); else { setFase("vencido"); setErro("Link incompleto: volte ao app que pediu a conexão e tente de novo."); } }, []);

  async function decidir(permitir: boolean, jaFezFaceId = false): Promise<void> {
    if (!vivo.current) return;
    setErro(""); setBusy(true);
    try {
      const r = await api<{ redirect: string }>("POST", "/oauth/decidir", { req, permitir });
      setFase("voltando");
      location.replace(r.redirect);
    } catch (e) {
      if (e instanceof ErroApi && (e.code === "reauth" || e.code === "entrar") && permitir && !jaFezFaceId) {
        // Face ID na hora de consentir (#62): com sessão, reconfirma; sem sessão, entra com a passkey. Depois tenta de novo.
        try { await (e.code === "reauth" ? confirmarFaceId() : entrarComPasskey()); setBusy(false); return decidir(true, true); } catch (e2) { await contaMudou(e2) || setErro(erroTexto(e2)); }
      } else if (await contaMudou(e)) { /* aviso e nome novos na tela */ } else if (e instanceof ErroApi && e.code === "aceite") setErro("Antes, abra o app do Ciclo e aceite os termos e a privacidade atualizados."); else if (e instanceof ErroApi && e.code === "vencido") { setFase("vencido"); setErro(e.message); }
      else setErro(erroTexto(e));
    } finally { setBusy(false); }
  }

  /** #322 409 conta_mudou: o cookie é de outra conta (login em outra aba). Nada foi permitido; recarrega a conta da tela antes do
   *  próximo toque, para o nome mostrado ser o da conta que vai permitir. (Depois do 409 sessao_girada, o 2º toque leva a conta
   *  mostrada no X-Ciclo-Conta: se o cookie mudou de conta no meio, cai aqui.) */
  async function contaMudou(e: unknown): Promise<boolean> {
    if (!(e instanceof ErroApi) || e.status !== 409 || e.code !== "conta_mudou") return false;
    contaDaTela.id = null;
    if (await carregar()) setErro(CONTA_MUDOU_MSG);
    return true;
  }

  return <main class="aut">
    <Marca cls="aut-marca" />
    {fase === "carregando" && <p class="sub" role="status">Carregando…</p>}
    {fase === "erro" && <section class={classeCartao({ cls: "aut-card" })}>
      <h1>Não deu para carregar</h1>
      <Dica estado="atencao" texto role="alert">{erro}</Dica>
      <p class="small sub aut-p">Nada foi permitido. Tente de novo; se continuar, volte ao app que pediu a conexão.</p>
      <button type="button" class={classeBotao({ v: "pri", cheio: true, cls: "aut-btn" })} onClick={tentarDeNovo}>Tentar de novo</button>
    </section>}
    {fase === "vencido" && <section class={classeCartao({ cls: "aut-card" })}>
      <h1>Não deu para continuar</h1>
      <p class="sub aut-p" role="alert">{erro}</p>
      <p class="small sub aut-p">Volte ao app que pediu a conexão, abra Conectores e tente de novo. O pedido vale por 10 minutos.</p>
    </section>}
    {fase === "voltando" && <section class={classeCartao({ cls: "aut-card" })}><h1>Pronto</h1><p class="sub aut-p" role="status">Voltando para {info?.destino ?? "o app"}…</p></section>}
    {fase === "pronto" && info && <section class={classeCartao({ vidro: true, cls: "aut-card" })} aria-labelledby="autTitulo">
      <header class="aut-cab">
        <p class="kicker">Conectar ao Ciclo</p>
        <h1 id="autTitulo">Permitir acesso ao seu Ciclo?</h1>
      </header>
      {/* o vidro é só a moldura (camada de controle); o que a pessoa precisa conferir fica numa superfície sólida */}
      <div class={classeCartao({ cls: "aut-corpo" })}>
        <div class={`aut-destino${info.verificado ? "" : " nao"}`}>
          <span class="tiny sub">O acesso vai para</span>
          <b class="aut-host">{info.destino}</b>
          {info.verificado
            ? <Dica estado="feito" as="span">destino verificado</Dica>
            : <Dica estado="atencao" as="span" role="alert">app não verificado: só permita se foi você que abriu isto no seu computador</Dica>}
        </div>
        <ul class="aut-lista">{podeDe(info).map((t) => <li key={t}>{t}</li>)}</ul>
        {/* #625 para onde o dado vai: só aviso, nada é gravado como aceite (a tela não carrega o catálogo: texto fixo) */}
        <p class="tiny aut-p">O que essa IA ler sai do Brasil, com dados de saúde: {DADOS_SAUDE_IA}. Anthropic e OpenAI tratam nos Estados Unidos; Google, nos Estados Unidos e outros países; OpenRouter repassa a partir dos Estados Unidos; DeepSeek, na China.</p>
        {!(info.escopos ?? ["escrever"]).includes("escrever") && <p class="tiny sub aut-p">Só leitura: esta conexão não vai registrar nem mudar nada.</p>}
        <p class="tiny sub aut-p">Nada é apagado pela conexão: apagar dados é só no app. Você desliga quando quiser em Perfil → Sua IA.</p>
        {info.conta && <p class="small aut-p">Conta: <b>{info.conta.nome ?? "sua conta"}</b></p>}
        {!info.conta && <p class="tiny sub aut-p">Ainda não tem conta no Ciclo? Peça um convite a quem administra o seu app.</p>}
      </div>
      {!temPasskey() && <Dica estado="atencao" texto role="alert">Este navegador não tem passkey. Use o Safari do iPhone ou um navegador atualizado.</Dica>}
      <button type="button" class={classeBotao({ v: "pri", grande: true, cheio: true, cls: "aut-btn" })} disabled={busy} onClick={() => decidir(true)}>Permitir com Face ID</button>
      <button type="button" class={classeBotao({ cheio: true, cls: "aut-btn" })} disabled={busy} onClick={() => decidir(false)}>Agora não</button>
      {erro && <Dica estado="atencao" texto role="alert">{erro}</Dica>}
    </section>}
  </main>;
}
