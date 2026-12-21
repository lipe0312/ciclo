// #147 Destaque da Home quando há conquista nova no mês (na direção do objetivo; nunca bronca). Baixa à parte do JS inicial
// (que está no teto). "Nova" = ainda não vista neste aparelho: abrir a Evolução no Mês ou tocar em "Dispensar" tira daqui.
import { useEffect, useState } from "preact/hooks";
import type { Conquista } from "@ciclo/core/evolucao";
import { Icon } from "../../lib/ui/index.tsx";
import { carregarEvolucao, marcarVistas, vistas } from "./estado.ts";
import "./evolucao.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

export default function Destaque() {
  const [cs, setCs] = useState<Conquista[]>([]);
  useEffect(() => {
    let vivo = true;
    void carregarEvolucao("mes").then((r) => { if (vivo && r.ok) { const vs = vistas(); setCs(r.view.conquistas.filter((c) => !vs.includes(c.id))); } });
    return () => { vivo = false; };
  }, []);
  if (!cs.length) return null;
  const dispensar = () => { marcarVistas(cs.map((c) => c.id)); setCs([]); };
  return <Cartao marcado cls="evo-dest" aria-label="Conquista nova"><div class="row start"><Icon id="spark" cls="evo-dest-ic" /><div class="evo-dest-txt">
    <p class="kicker">{cs.length === 1 ? "Conquista nova" : `${cs.length} conquistas novas`} · este mês</p>
    <ul>{cs.slice(0, 2).map((c) => <li class="small" key={c.id}>{c.texto}</li>)}</ul>
    {cs.length > 2 && <p class="tiny sub evo-dest-mais">e mais {cs.length - 2} na Evolução</p>}
    <div class="row wrapx evo-dest-acoes"><Botao v="pri" href={`#evolucao/${cs[0].aba}?p=mes`}>Ver na Evolução<Icon id="arrow" /></Botao>
      <Botao v="texto" onClick={dispensar}>Dispensar</Botao></div>
  </div></div></Cartao>;
}
