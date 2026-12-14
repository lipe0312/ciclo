// #398 "Personalize o seu tema": passo 2 de 3 do cadastro (D-01 §3.1). Logo depois dos códigos de recuperação, fácil de pular.
// Abre em Reishi escuro (decisão do dono, 12/12), toque num tema repinta o app ao vivo, "Continuar com <tema>" grava na conta
// (PUT /api/preferencias) e "Pular" mantém o padrão sem gravar. Falha ao gravar: texto humano e o mesmo botão tenta de novo.
import { useEffect, useRef, useState } from "preact/hooks";
import { TEMAS } from "@ciclo/core";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Esporos } from "../../lib/aparencia/esporos.tsx";
import { SeletorAparencia, useAparencia } from "../../lib/aparencia/seletor.tsx";
import { escolher, gravar, preferencia, voltarAoPadrao } from "../../lib/aparencia/index.ts";
import { lsGet, lsSet } from "../../lib/util.ts";
import { perfilDaConta } from "../../lib/api/index.ts";
import "./entrar.css";
import { Botao } from "../../lib/ui/botao.tsx";

const PASSOU = (conta?: string | null) => `ciclo:tema-passo:${conta ?? ""}`; // um flag por conta: outra conta no mesmo aparelho refaz o passo
/** Já passou por este passo (Continuar ou Pular) neste aparelho: voltar a ele (botão Voltar do navegador) não o refaz. Some com a saída da conta (localStorage limpo). */
export const passouDoTema = (conta?: string | null) => !!conta && lsGet<boolean>(PASSOU(conta), false);

export function Tema({ onFim, conta }: { onFim: () => void; conta?: string }) {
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

  return <div class="tm-tela">
    <header class="tm-cab">
      <div class="tm-passo">
        <p class="kicker">Passo 2 de 3</p>
        <div class="pp-bar" role="progressbar" aria-label="Cadastro: passo 2 de 3" aria-valuemin={0} aria-valuemax={100} aria-valuenow={66}><i style="width:66%" /></div>
      </div>
      <Botao v="texto" onClick={pular} disabled={busy}>Pular</Botao>
    </header>
    <div class="tm-intro">
      <span class="tm-esporos" aria-hidden="true"><Esporos /></span>
      <h1 ref={titulo} tabIndex={-1}>Personalize o seu tema</h1>
      <p class="sub">Toque para ver ao vivo. Dá para trocar depois em Conta.</p>
    </div>
    <SeletorAparencia travado={busy} />
    <div class="tm-rodape vidro">
      {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
      <Botao v="pri" grande cheio disabled={busy} onClick={continuar}>{busy ? "Salvando…" : erro ? "Tentar de novo" : `Continuar com ${nome}`}<Icon id="arrow" /></Botao>
    </div>
  </div>;
}

/** Rota #personalizar: o mesmo passo para quem criou a conta pelo Google (o callback do servidor volta aqui); Pular e Continuar seguem para o Hoje. */
export default function Personalizar() {
  const conta = perfilDaConta.atual() ?? undefined, ja = passouDoTema(conta);
  // o passo do Google abre em Reishi escuro, sem herdar o cache do aparelho (de outra pessoa ou de antes); Pular mantém isso
  useState(() => { if (!ja) voltarAoPadrao(); });
  useEffect(() => { if (ja) location.replace("#hoje"); }, [ja]); // já passou: Voltar do navegador não reabre o passo
  return ja ? null : <Tema conta={conta} onFim={() => { location.hash = "#hoje"; }} />; // a conta da sessão que o Google abriu (sem GET no clique)
}
