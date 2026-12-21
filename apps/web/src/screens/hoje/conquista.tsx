// #147/#431 Conquista nova da Evolução no slot de avisos da Hoje (baixa à parte: a conta da Evolução não entra no JS inicial).
// Cartão de destaque em vidro (D-02 §6, "Conquistas"), ícone Lucide solto, "Ver" secundário (o único .pri da Hoje é "Começar treino")
// e "Dispensar" com Desfazer por 5 s (D-03 §2.6): só marca como vista quando o toast acaba sem desfazer.
import { useEffect, useState } from "preact/hooks";
import type { Conquista } from "@ciclo/core/evolucao";
import { Icon } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { toast } from "../../lib/aviso/toast.tsx";
import { carregarEvolucao, marcarVistas, vistas } from "../evolucao/estado.ts";

const DESFAZER_MS = 5000;

export default function ConquistaHoje() {
  const [cs, setCs] = useState<Conquista[]>([]);
  useEffect(() => {
    let vivo = true;
    void carregarEvolucao("mes").then((r) => { if (vivo && r.ok) { const vs = vistas(); setCs(r.view.conquistas.filter((c) => !vs.includes(c.id))); } });
    return () => { vivo = false; };
  }, []);
  if (!cs.length) return null;
  const dispensar = () => {
    const antes = cs;
    let desfeito = false;
    setCs([]);
    toast(antes.length === 1 ? "Conquista dispensada" : "Conquistas dispensadas", { acao: { rotulo: "Desfazer", fn: () => { desfeito = true; setCs(antes); } } });
    setTimeout(() => { if (!desfeito) marcarVistas(antes.map((c) => c.id)); }, DESFAZER_MS);
  };
  return <Cartao vidro cls="hm-conq" aria-label="Conquista nova"><div class="row start"><Icon id="spark" style="color:var(--acc);margin-top:2px;flex:none" /><div style="flex:1;min-width:0">
    <p class="kicker">{cs.length === 1 ? "Conquista nova" : `${cs.length} conquistas novas`} · este mês</p>
    <ul class="hm-conq-l">{cs.slice(0, 2).map((c) => <li class="small" key={c.id}>{c.texto}</li>)}</ul>
    {cs.length > 2 && <p class="tiny sub">e mais {cs.length - 2} na Evolução</p>}
    <div class="row wrapx hm-aviso-acao" style="gap:8px"><Botao href={`#evolucao/${cs[0].aba}?p=mes`}>Ver na Evolução<Icon id="arrow" /></Botao>
      <Botao v="texto" onClick={dispensar}>Dispensar</Botao></div>
  </div></div></Cartao>;
}
