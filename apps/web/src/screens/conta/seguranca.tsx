// #54/#62 Conta → Segurança: aviso de login em aparelho novo ("Fui eu" / "Não fui eu"), aparelhos com último acesso
// (encerrar cada um), passkeys, Google (#170: conectar e desconectar), códigos de recuperação e "Sair de todos". "Fui eu", adicionar/apagar passkey, ver códigos e sair de todos pedem Face ID.
import type { ComponentType } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import * as C from "@ciclo/core/google";
import { destinoSemTexto } from "@ciclo/core/entrar-retomar";
import { HttpError, api } from "../../lib/api/index.ts";
import { replace } from "../../lib/roteador/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Codigos } from "../entrar/codigos.tsx";
import { comFaceId, erroPasskey, temPasskey } from "../entrar/webauthn.ts";
import { dia, limparNavegador } from "./comum.tsx";
import { TrocaEmail } from "./troca-email.tsx";
import type { InfoAdmin } from "./troca-email.tsx";
import { BotaoPerigo } from "./dois-toques.tsx";
import { Botao, BotaoIcone } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Menu } from "../../lib/ui/menu.tsx";
import { Grupo } from "./grupo.tsx";
import { SheetHead, openSheet } from "../../lib/folha/index.tsx";
import { baixarNoToque } from "../../lib/tela-lenta/no-toque.ts";
import { FolhaGoogle, FolhaPasskeys, adicionarPasskey } from "./seguranca-folhas.tsx";
import type { EstadoSeguranca, Google, Passkey } from "./seguranca-folhas.tsx";

interface Sessao { id: string; aparelho: string; createdAt: number; lastSeenAt: number | null; via: string; atual: boolean; aviso: boolean }
interface Devices { sessions: Sessao[]; passkeys: Passkey[]; codigosRestantes: number; google?: Google; admin?: InfoAdmin /* #288 só a administração */ }
const VIA: Record<string, string> = { recuperacao: " (código)", google: " (Google)" };

const eventos = baixarNoToque(() => import("./eventos.tsx")); // #779
const paraLogin = () => { limparNavegador(); location.hash = "#entrar"; location.reload(); };

export function Seguranca() {
  const [dev, setDev] = useState<Devices | null>(null);
  const [codigos, setCodigos] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState("");
  const [Outro, setOutro] = useState<ComponentType<{ naFolha?: boolean }> | null>(null); // #83: texto de ajuda em chunk à parte (orçamento de JS inicial)
  useEffect(() => { import("./outro-aparelho.tsx").then((m) => setOutro(() => m.OutroAparelho)).catch(() => {}); }, []);
  // #288 administração que entrou com código de recuperação: só recadastra a passkey; o Face ID por ela libera o resto
  const [soPasskey, setSoPasskey] = useState(false);
  const load = async () => {
    try { setDev(await api<Devices>("GET", "/api/account/devices")); setSoPasskey(false); } catch (e) {
      if (e instanceof HttpError && (e.data as { code?: string } | null)?.code === "admin_passkey") { setSoPasskey(true); return; }
      throw e;
    }
  };
  useEffect(() => { load().catch(() => setErro("Não deu para carregar os aparelhos.")); }, []);
  // #741 entrou por código de recuperação: a passkey nova se cria aqui, e daqui dá para voltar à tela em que a pessoa estava
  const [volta] = useState(() => destinoSemTexto(new URLSearchParams(location.hash.split("?")[1] ?? "").get("volta")));
  // #170 volta do Google (?google=<código>): só códigos conhecidos viram texto; a URL fica limpa
  useEffect(() => {
    const c = C.codigoGoogle(new URLSearchParams(location.hash.split("?")[1] ?? "").get("google"));
    if (!c) return;
    if (c === "conectado") toast(C.GOOGLE_ERRO_MSG.conectado); else setErro(C.GOOGLE_ERRO_MSG[c]);
    replace("#conta/seguranca");
  }, []);
  const act = async (id: string, f: () => Promise<void>) => {
    setErro(""); setBusy(id);
    try { await f(); } catch (e) { setErro(erroPasskey(e)); } finally { setBusy(""); }
  };
  const sairDeTodos = () => act("todos", async () => { await comFaceId(() => api("POST", "/api/account/logout-all", {})); paraLogin(); });
  const avisos = dev?.sessions.filter((s) => s.aviso) ?? [];
  // #558 as folhas leem o estado de agora (ref atualizada a cada desenho), não o de quando abriram
  const agora = useRef<EstadoSeguranca>({ soPasskey: false, passkeys: 0 });
  agora.current = { soPasskey, minimo: dev?.admin?.passkeysMin, google: dev?.google, passkeys: dev?.passkeys.length ?? 0 };
  const estadoAgora = () => agora.current;
  const recarregar = () => load().catch(() => {});
  const abrirPasskeys = () => openSheet(() => <FolhaPasskeys estado={estadoAgora} onMudou={recarregar} />);

  // #558 (D-06) grupos Aparelhos, Entrar e Se perder o aparelho (Linhas num Cartao de vidro); cada ação pede o mesmo de antes
  return <div class="aj">
    {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
    {codigos.length > 0 && <Codigos codigos={codigos} onOk={() => setCodigos([])} />}
    {volta !== "#hoje" && <Botao cheio href={volta}>Voltar aonde eu estava</Botao>}
    {soPasskey && <div class="note" role="alert"><Icon id="info" /><span>Você entrou com um código de recuperação. A administração entra só com passkey: crie a passkey deste aparelho abaixo e confirme com o Face ID. Por 24 h depois disso, trocar o e-mail, apagar passkey e gerar códigos ficam travados.</span></div>}

    {avisos.map((s) => <Cartao tag="section" cls="conta-sec conta-aviso" key={s.id} role="alert" aria-labelledby={`av-${s.id}`}>
      <h2 id={`av-${s.id}`}><Icon id="warn" />Login em aparelho novo</h2>
      <p class="small">{s.aparelho} entrou em {dia(s.createdAt)}{s.via === "recuperacao" ? " com um código de recuperação" : ""}.</p>
      <div class="conta-duas">
        <Botao disabled={!!busy} onClick={() => act("ok" + s.id, async () => { await comFaceId(() => api("POST", `/api/account/sessions/${encodeURIComponent(s.id)}/ok`, {})); await load(); })}>Fui eu</Botao>
        <BotaoPerigo rotulo="Não fui eu" aviso="Encerra todas as sessões, inclusive esta; você entra de novo com o Face ID. Toque de novo em 3 s." armado="Toque de novo: encerra tudo" disabled={!!busy} onConfirmar={sairDeTodos} />
      </div>
    </Cartao>)}

    {/* #558 (D-06) Aparelhos: uma Linha por sessão; as ações do aparelho num Menu ⋯ (Encerrar / Sair deste aparelho, como antes) */}
    <Grupo titulo="Aparelhos" nota="Cada aparelho fica conectado enquanto você usa o app: 30 dias sem abrir encerram a sessão, e a cada 180 dias o Face ID é pedido de novo.">
      {!dev && <Linha icone="clock" titulo={erro || soPasskey ? "Lista indisponível agora." : "Carregando…"} />}
      {dev && !dev.sessions.length && <Linha icone="clock" titulo="Nenhum outro aparelho" />}
      {dev?.sessions.map((s) => <Linha key={s.id} icone="clock" titulo={s.aparelho} sub={<>{s.atual ? "este aparelho · " : ""}entrou em {dia(s.createdAt)}{VIA[s.via] ?? ""} · último acesso {dia(s.lastSeenAt)}</>}
        valor={<Menu rotulo={`Opções de ${s.aparelho}`} itens={[{ id: "encerrar", rotulo: s.atual ? "Sair deste aparelho" : "Encerrar", onEscolher: () => void act("s" + s.id, async () => {
          try { await api("DELETE", `/api/account/sessions/${encodeURIComponent(s.id)}`); } catch (e) {
            // #237 o Face ID de lá gira o id da sessão: 404 = lista velha; recarrega em vez de só mostrar o erro
            if (!(e instanceof HttpError && e.status === 404)) throw e;
            toast("A lista de aparelhos mudou. Confira e tente de novo."); await load(); return;
          }
          if (s.atual) paraLogin(); else { toast("Aparelho desconectado"); await load(); }
        }) }]}
          gatilho={(g) => <BotaoIcone {...g} rotulo={`Opções de ${s.aparelho}`} icone="ellip" disabled={!!busy} />} />} />)}
    </Grupo>
    {!!dev?.sessions.length && <BotaoPerigo cls="full" rotulo={busy === "todos" ? "Aguardando o Face ID…" : "Sair de todos"} armado="Toque de novo: sai de todos, inclusive deste"
      aviso="Quem estiver com uma sessão sua perde o acesso na hora. Você entra de novo com o Face ID." disabled={!!busy} onConfirmar={sairDeTodos} />}

    {/* #558 Entrar: cada Linha abre o detalhe numa folha (./seguranca-folhas.tsx); as ações e o que elas pedem são os de antes */}
    <Grupo titulo="Entrar">
      <Linha icone="key" titulo="Face ID e passkeys" valor={dev ? <span class="num">{dev.passkeys.length}</span> : undefined}
        onClick={abrirPasskeys} />
      {dev?.google?.disponivel && <Linha icone="user" titulo="Entrar com o Google" sub={dev.google.conectado ? dev.google.email ?? undefined : "Em aparelhos sem Face ID"} valor={dev.google.conectado ? "conectado" : "desligado"}
        onClick={() => openSheet(() => <FolhaGoogle estado={estadoAgora} onMudou={recarregar} />)} />}
      {Outro && <Linha icone="info" titulo="Entrar em outro aparelho" sub="Android, Windows, QR code e chave física"
        onClick={() => openSheet(() => <div class="aj seg-folha"><SheetHead kicker="Segurança" title="Entrar em outro aparelho" /><Outro naFolha /></div>)} />}
    </Grupo>
    {dev?.admin && dev.passkeys.length < dev.admin.passkeysMin && <div class="note" role="note"><Icon id="info" /><span>A administração convida só com {dev.admin.passkeysMin} passkeys: adicione a do aparelho reserva em Face ID e passkeys. Perder um aparelho não tranca a conta.</span></div>}
    {soPasskey && <Botao v="pri" cheio disabled={!!busy || !temPasskey()} onClick={() => act("nova", async () => { await adicionarPasskey(true); await load(); })}>
      <Icon id="plus" />{busy === "nova" ? "Aguardando o Face ID…" : "Adicionar passkey neste aparelho"}</Botao>}

    {dev?.admin && <TrocaEmail info={dev.admin} />}


    {!soPasskey && <Grupo titulo="Atividade">
      <Linha icone="clock" titulo="Atividade da conta" sub={dev?.admin ? "Entradas, passkeys e exportação" : "Entradas, passkeys, exportação e conectores de IA"} onClick={() => { eventos((m) => m.abrirEventos({ passkeys: abrirPasskeys, admin: !!dev?.admin, google: !!dev?.google?.disponivel })); }} />
    </Grupo>}

    <Grupo titulo="Se perder o aparelho" nota="Ver códigos novos pede o Face ID e invalida os antigos.">
      <Linha icone="key" titulo="Códigos de recuperação" valor={dev ? <span class="num">{dev.codigosRestantes} de 8</span> : undefined} />
    </Grupo>
    <BotaoPerigo cls="full" direto={!dev?.codigosRestantes} aviso="Gera 8 códigos novos e os antigos deixam de valer. Toque de novo em 3 s." rotulo={busy === "rc" ? "Aguardando o Face ID…" : "Ver códigos novos"} armado="Toque de novo: os antigos deixam de valer" disabled={!!busy} onConfirmar={() =>
      act("rc", async () => { setCodigos((await comFaceId(() => api<{ codigos: string[] }>("POST", "/api/account/recovery-codes", {}))).codigos); await load(); })} />
  </div>;
}
