// #175 Desenhos próprios dos passos de instalação (nada de print nem logo do iOS/Android). Traço 1,8 px em currentColor, 24×24.
const base = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" } as const;

/** Botão Compartilhar: caixa aberta com seta para cima. */
export const IcCompartilhar = () => <svg class="ins-ico" {...base}><path d="M12 15V4" /><path d="M8.5 7.5 12 4l3.5 3.5" /><path d="M7 10.5H6a1.5 1.5 0 0 0-1.5 1.5v6.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V12A1.5 1.5 0 0 0 18 10.5h-1" /></svg>;
/** "Adicionar à Tela de Início": quadrado com um mais. */
export const IcAdicionar = () => <svg class="ins-ico" {...base}><rect x="4" y="4" width="16" height="16" rx="3.5" /><path d="M12 8.5v7M8.5 12h7" /></svg>;
/** Chave "Abrir como App Web" ligada. */
export const IcChave = () => <svg class="ins-ico" {...base}><rect x="3" y="7.5" width="18" height="9" rx="4.5" /><circle cx="16.5" cy="12" r="2.2" fill="currentColor" stroke="none" /></svg>;
/** Menu ⋮ (três pontos na vertical). */
export const IcMenuPontos = () => <svg class="ins-ico" {...base}><circle cx="12" cy="5.5" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="18.5" r="1.4" fill="currentColor" stroke="none" /></svg>;
/** Menu ≡ (Samsung Internet). */
export const IcMenuLinhas = () => <svg class="ins-ico" {...base}><path d="M4.5 7h15M4.5 12h15M4.5 17h15" /></svg>;
/** Instalar: seta para baixo numa bandeja. */
export const IcBaixar = () => <svg class="ins-ico" {...base}><path d="M12 4v10" /><path d="M8.5 10.5 12 14l3.5-3.5" /><path d="M5 17.5v1A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-1" /></svg>;
/** Ícone do app na tela de início (o desenho do ciclo, em quadrado arredondado). */
export const IcApp = () => <svg class="ins-ico" {...base}><rect x="4" y="4" width="16" height="16" rx="4.5" /><path d="M15.5 9.2A4.2 4.2 0 1 0 16 14" /><path d="M15.8 6.8v2.6h-2.6" /></svg>;
/** Barra de endereço com o ícone de instalar (computador). */
export const IcBarra = () => <svg class="ins-ico" {...base}><rect x="3" y="6" width="18" height="12" rx="3" /><path d="M16 12v-2.2M14.9 11 16 12.1 17.1 11" /><path d="M7 12h5" /></svg>;
