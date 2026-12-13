// #460 Marcador no lugar da foto do exercício (as fotos de terceiros saíram da produção): ícone num quadrado do tamanho da antiga miniatura.
import { Icon } from "../ui/index.tsx";

export function SemFoto({ size = 56, icon = "dumb" }: { size?: number; icon?: string }) {
  return <span class="sem-foto" aria-hidden="true" style={`width:${size}px;height:${size}px;border-radius:var(--r-btn);background:var(--sup-3);color:var(--sub);display:grid;place-items:center;flex:none`}><Icon id={icon} /></span>;
}
