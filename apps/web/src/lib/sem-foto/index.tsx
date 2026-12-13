// #460 No lugar da foto do exercício (saiu da produção): ícone solto, sem fundo; o espaço do tamanho da antiga miniatura segue como área de layout.
import { Icon } from "../ui/index.tsx";

export function SemFoto({ size = 56, icon = "dumb" }: { size?: number; icon?: string }) {
  return <span class="sem-foto" aria-hidden="true" style={`width:${size}px;height:${size}px;color:var(--sub);display:grid;place-items:center;flex:none`}><Icon id={icon} /></span>;
}
