// #398/#400 Seletor de aparência: 5 temas com prévia ao vivo (escuro e claro), Automático/Claro/Escuro, Vidro e Gráficos lado a lado
// e a razão do automático escrita. Vale no passo 2 do cadastro e na Conta. Tocar repinta o app na hora (máscara em círculo, ./index.ts).
// Todo texto vem de constantes do core ou deste arquivo; nada de dado da pessoa entra aqui.
import { useEffect, useState } from "preact/hooks";
import { TEMAS } from "@ciclo/core";
import type { CoresTema, Graficos, ModoAparencia, PreferenciaAparencia, Vidro } from "@ciclo/core";
import { Dica } from "../ui/dica.tsx";
import { Lucide } from "../ui/lucide/index.tsx";
import { Icon } from "../ui/index.tsx";
import { assinar, escolher, preferencia, razaoGraficos } from "./index.ts";
import { Cartao } from "../ui/cartao.tsx";

export function useAparencia(): PreferenciaAparencia {
  const [, set] = useState(0);
  useEffect(() => assinar(() => set((n) => n + 1)), []);
  return preferencia();
}

const MODOS: [ModoAparencia, string, "sun-moon" | "sun" | "moon"][] = [["sistema", "Automático", "sun-moon"], ["claro", "Claro", "sun"], ["escuro", "Escuro", "moon"]];
const VIDROS_OP: [Vidro, string][] = [["padrao", "Padrão"], ["solido", "Sólido"]];
/** "Eco" cabe nos 3 botões de 390 px; o nome inteiro vai no aria-label e na razão escrita embaixo. */
const GRAF_OP: [Graficos, string, string][] = [["auto", "Auto", "Automático"], ["alto", "Alto", "Alto"], ["eco", "Eco", "Econômico"]];

/** Cores daquele tema na mini tela (o CSS lê --m-*): a prévia mostra o tema da linha, não o ativo. */
const cores = (c: CoresTema) => `--m-bg:${c.bg};--m-sup:${c.sup};--m-borda:${c.borda};--m-acc:${c.accBg};--m-sub:${c.sub};--m-c2:${c.croma[1]}`;
/** Origem da máscara: o ponto do toque; teclado (sem coordenada) sai do centro do botão. */
const origem = (e: MouseEvent) => {
  if (e.detail === 0 || (!e.clientX && !e.clientY)) { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  return { x: e.clientX, y: e.clientY };
};

/** `soTemas` (#558): a Conta → Aparência (D-06) mostra aqui só os 5 temas; o modo (Seg) e Vidro/Gráficos (Linha + Menu) ficam na tela. */
export function SeletorAparencia({ aoMudar, travado = false, soTemas = false }: { aoMudar?: (c: Partial<PreferenciaAparencia>) => void; travado?: boolean; soTemas?: boolean }) {
  const p = useAparencia();
  const muda = (c: Partial<PreferenciaAparencia>, e?: MouseEvent) => { escolher(c, e ? origem(e) : undefined); aoMudar?.(c); };
  return <div class="tm-sel">
    <div class="tm-ops" role="group" aria-label="Tema">
      {TEMAS.map((t) => <button type="button" key={t.id} class="tm-op" disabled={travado} aria-pressed={p.tema === t.id} onClick={(e) => muda({ tema: t.id }, e)}>
        <span class="tm-nm"><b>{t.nome}</b>{t.id === "reishi" && <em>padrão</em>}</span>
        <span class="tm-minis" aria-hidden="true">{(["escuro", "claro"] as const).map((m) =>
          <span key={m} class="tm-mini" style={cores(t[m])}><i class="tm-c" /><i class="tm-b" /><i class="tm-l" /></span>)}</span>
        <span class="tm-ok" aria-hidden="true"><Icon id="check" /></span>
      </button>)}
    </div>
    {!soTemas && <div class="tm-resto">
    <div class="tm-modo" role="group" aria-label="Aparência">
      {MODOS.map(([v, nome, ic]) => <button type="button" key={v} disabled={travado} aria-pressed={p.modo === v} onClick={(e) => muda({ modo: v }, e)}><Lucide nome={ic} tam={18} />{nome}</button>)}
    </div>
    <div class="tm-cfg">
      <div class="tm-cfg-l"><span class="kicker">Vidro</span>
        <div class="tm-seg" role="group" aria-label="Vidro">{VIDROS_OP.map(([v, nome]) => <button type="button" key={v} disabled={travado} aria-pressed={p.vidro === v} onClick={() => muda({ vidro: v })}>{nome}</button>)}</div></div>
      <div class="tm-cfg-l"><span class="kicker">Gráficos</span>
        <div class="tm-seg" role="group" aria-label="Gráficos">{GRAF_OP.map(([v, nome, cheio]) => <button type="button" key={v} disabled={travado} aria-pressed={p.graf === v} aria-label={cheio} onClick={() => muda({ graf: v })}>{nome}</button>)}</div></div>
      <p class="sub small tm-auto" role="status">{razaoGraficos()}</p>
    </div>
    <Cartao tag="article" cls="tm-prev" data-destaque aria-label="Prévia do tema">
      <div class="lin"><div><p class="kicker">Prévia</p><h2>Treino A · Peito e costas</h2></div></div>
      <div class="pp-bar" role="progressbar" aria-label="Prévia: 62% do dia feito" aria-valuemin={0} aria-valuemax={100} aria-valuenow={62}><i style="width:62%" /></div>
      <Dica estado="feito">3 de 5 exercícios feitos</Dica>
    </Cartao>
    </div>}
  </div>;
}
