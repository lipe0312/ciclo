// #398 "Personalize o seu tema": passo 2 de 3 do cadastro (D-01 §3.1). Logo depois dos códigos de recuperação, fácil de pular.
// Abre em Reishi escuro (decisão do dono, 12/12), toque num tema repinta o app ao vivo, "Continuar com <tema>" grava na conta
// (PUT /api/preferencias) e "Pular" mantém o padrão sem gravar. Falha ao gravar: texto humano e o mesmo botão tenta de novo.
import { useEffect, useRef, useState } from "preact/hooks";
import { TEMAS } from "@ciclo/core";
import { Icon } from "../../lib/ui/index.tsx";
import { Esporos } from "../../lib/aparencia/esporos.tsx";
import { SeletorAparencia, useAparencia } from "../../lib/aparencia/seletor.tsx";
import { gravar, voltarAoPadrao } from "../../lib/aparencia/index.ts";
import "./entrar.css";

export function Tema({ onFim }: { onFim: () => void }) {
  const p = useAparencia();
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { voltarAoPadrao(); titulo.current?.focus(); }, []);

  const nome = TEMAS.find((t) => t.id === p.tema)?.nome ?? "Reishi";
  const pular = () => { voltarAoPadrao(); onFim(); };
  const continuar = async () => {
    setErro(""); setBusy(true);
    try { await gravar(p); onFim(); }
    catch { setErro("Não deu para salvar o tema agora. Ele vale neste aparelho; toque em Tentar de novo ou em Pular."); }
    finally { setBusy(false); }
  };

  return <div class="tm-tela">
    <header class="tm-cab">
      <div class="tm-passo">
        <p class="kicker">Passo 2 de 3</p>
        <div class="pp-bar" role="progressbar" aria-label="Cadastro: passo 2 de 3" aria-valuemin={0} aria-valuemax={100} aria-valuenow={66}><i style="width:66%" /></div>
      </div>
      <button type="button" class="btn ghost" onClick={pular} disabled={busy}>Pular</button>
    </header>
    <div class="tm-intro">
      <span class="tm-esporos" aria-hidden="true"><Esporos /></span>
      <h1 ref={titulo} tabIndex={-1}>Personalize o seu tema</h1>
      <p class="sub">Toque para ver ao vivo. Dá para trocar depois em Conta.</p>
    </div>
    <SeletorAparencia travado={busy} />
    <div class="tm-rodape vidro">
      {erro && <div class="note entrar-erro" role="alert"><Icon id="warn" />{erro}</div>}
      <button type="button" class="btn pri lg full" disabled={busy} onClick={continuar}>{busy ? "Salvando…" : erro ? "Tentar de novo" : `Continuar com ${nome}`}<Icon id="arrow" /></button>
    </div>
  </div>;
}

/** Rota #personalizar: o mesmo passo para quem criou a conta pelo Google (o callback do servidor volta aqui); Pular e Continuar seguem para o Hoje. */
export default function Personalizar() { return <Tema onFim={() => { location.hash = "#hoje"; }} />; }
