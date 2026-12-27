// #398 "Personalize o seu tema": passo 2 de 3 do cadastro (D-01 §3.1). Logo depois dos códigos de recuperação, fácil de pular.
// Abre em Reishi escuro (decisão do dono, 12/12), toque num tema repinta o app ao vivo, "Continuar com <tema>" grava na conta
// (PUT /api/preferencias) e "Pular" mantém o padrão sem gravar. Falha ao gravar: texto humano e o mesmo botão tenta de novo.
import { useEffect, useRef, useState } from "preact/hooks";
import { TEMAS } from "@ciclo/core";
import type { CoresTema, PreferenciaAparencia } from "@ciclo/core";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Lucide } from "../../lib/ui/lucide/index.tsx";
import { useAparencia } from "../../lib/aparencia/seletor.tsx";
import { escolher, gravar, preferencia, voltarAoPadrao } from "../../lib/aparencia/index.ts";
import { lsGet, lsSet } from "../../lib/util.ts";
import { perfilDaConta } from "../../lib/api/index.ts";
import "./entrar.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Casca, ErroEn, TopoEn } from "./casca.tsx";
import { limparPasso } from "./passo.ts";

const PASSOU = (conta?: string | null) => `ciclo:tema-passo:${conta ?? ""}`; // um flag por conta: outra conta no mesmo aparelho refaz o passo
/** Já passou por este passo (Continuar ou Pular) neste aparelho: voltar a ele (botão Voltar do navegador) não o refaz. Some com a saída da conta (localStorage limpo). */
export const passouDoTema = (conta?: string | null) => !!conta && lsGet<boolean>(PASSOU(conta), false);

/** #433 `onVoltar`: no cadastro, volta aos códigos (no #personalizar do Google não há passo antes). */
export function Tema({ onFim, conta, onVoltar }: { onFim: () => void; conta?: string; onVoltar?: () => void }) {
  const p = useAparencia();
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const titulo = useRef<HTMLHeadingElement>(null);
  const inicial = useRef(preferencia()); // o que valia ao abrir o passo (o padrão numa conta nova): Pular volta para isto, sem regravar nada
  useEffect(() => { titulo.current?.focus(); }, []);

  const nome = TEMAS.find((t) => t.id === p.tema)?.nome ?? "Reishi";
  const seguir = () => { lsSet(PASSOU(conta), true); onFim(); };
  const pular = () => { escolher(inicial.current); seguir(); };
  const continuar = async () => {
    setErro(""); setBusy(true);
    try { if (await gravar(p, conta ?? null) === "fila") toast("Salvo no aparelho; envia quando voltar a conexão", { tom: "info" }); seguir(); } // sem conta conhecida não grava (nem cai na conta aberta no aparelho)
    catch { setErro("Não deu para salvar o tema agora. Ele vale neste aparelho; toque em Tentar de novo ou em Pular."); }
    finally { setBusy(false); }
  };

  return <Casca etapa={2}><div class="tm-tela">
    <TopoEn voltar={onVoltar} voltarOff={busy} n={2} frac={50} rotulo="Passo 2 de 3 · Tema" direita={<Botao v="texto" cls="en-pular" onClick={pular} disabled={busy}>Pular</Botao>} />
    <div class="en-intro">
      <h1 ref={titulo} tabIndex={-1}>Personalize o seu tema</h1>
      <p class="sub">Toque para ver ao vivo. Dá para trocar depois em Conta.</p>
    </div>
    <TemaCurto travado={busy} />
    <div class="tm-rodape en-rodape-chapado">
      {erro && <ErroEn>{erro}</ErroEn>}
      <Botao v="pri" grande cheio disabled={busy} onClick={continuar}>{busy ? "Salvando…" : erro ? "Tentar de novo" : `Continuar com ${nome}`}</Botao>
    </div>
  </div></Casca>;
}

/** #433 (D-05) o passo 2 mostra só os 5 temas e Claro/Escuro (as mesmas peças e classes do SeletorAparencia da Conta, que não muda).
 *  Automático, Vidro e Gráficos ficam em Conta → Aparência. Tocar repinta na hora (máscara a partir do toque). */
const cores = (c: CoresTema) => `--m-bg:${c.bg};--m-sup:${c.sup};--m-borda:${c.borda};--m-acc:${c.accBg};--m-sub:${c.sub};--m-c2:${c.croma[1]}`;
const origem = (e: MouseEvent) => {
  if (e.detail === 0 || (!e.clientX && !e.clientY)) { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  return { x: e.clientX, y: e.clientY };
};
function TemaCurto({ travado }: { travado: boolean }) {
  const p = useAparencia();
  const muda = (c: Partial<PreferenciaAparencia>, e: MouseEvent) => escolher(c, origem(e));
  const escuro = p.modo === "escuro" || (p.modo === "sistema" && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
  return <div class="tm-sel en-tm">
    <div class="tm-ops" role="group" aria-label="Tema">
      {TEMAS.map((t) => <button type="button" key={t.id} class="tm-op" disabled={travado} aria-pressed={p.tema === t.id} onClick={(e) => muda({ tema: t.id }, e)}>
        <span class="tm-nm"><b>{t.nome}</b>{t.id === "reishi" && <em>padrão</em>}</span>
        <span class="tm-minis" aria-hidden="true">{(["escuro", "claro"] as const).map((m) =>
          <span key={m} class="tm-mini" style={cores(t[m])}><i class="tm-c" /><i class="tm-b" /><i class="tm-l" /></span>)}</span>
        <span class="tm-ok" aria-hidden="true"><Icon id="check" /></span>
      </button>)}
    </div>
    <div class="tm-modo" role="group" aria-label="Aparência">
      {([["claro", "Claro", "sun"], ["escuro", "Escuro", "moon"]] as const).map(([v, nome, ic]) =>
        <button type="button" key={v} disabled={travado} aria-pressed={v === "escuro" ? escuro : !escuro} onClick={(e) => muda({ modo: v }, e)}><Lucide nome={ic} tam={18} />{nome}</button>)}
    </div>
  </div>;
}

/** Rota #personalizar: o mesmo passo para quem criou a conta pelo Google (o callback do servidor volta aqui); Pular e Continuar seguem para o Hoje. */
export default function Personalizar() {
  const conta = perfilDaConta.atual() ?? undefined, ja = passouDoTema(conta);
  // o passo do Google abre em Reishi escuro, sem herdar o cache do aparelho (de outra pessoa ou de antes); Pular mantém isso
  useState(() => { limparPasso(); if (!ja) voltarAoPadrao(); }); // #741 conta criada pelo Google: o rascunho do cadastro não fica
  useEffect(() => { if (ja) location.replace("#hoje"); }, [ja]); // já passou: Voltar do navegador não reabre o passo
  return ja ? null : <Tema conta={conta} onFim={() => { location.hash = "#hoje"; }} />; // a conta da sessão que o Google abriu (sem GET no clique)
}
