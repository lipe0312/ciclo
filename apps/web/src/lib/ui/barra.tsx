// #504 Barra de progresso (0 a 100): trilho com 3:1 contra o cartão e um vão de 3 px entre o preenchimento e o trilho (o destaque nem
// sempre chega a 3:1 do trilho). `pct` já vem entre 0 e 100 (quem chama limita); o número vai escrito ao lado por quem chama; `rotulo` é o nome para o leitor de tela.
//   <Barra pct={62} rotulo="Proteína" />   <Barra pct={40} rotulo="Séries feitas" fina />
import "./ui.css";

export const Barra = ({ pct, rotulo, fina, cls }: { pct: number; rotulo: string; fina?: boolean; cls?: string }) =>
  <span class={`barra${fina ? " fina" : ""}${cls ? ` ${cls}` : ""}`} role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
    <span style={`--p:${pct}`} />
  </span>;
