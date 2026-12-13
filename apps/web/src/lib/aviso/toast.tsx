// #452 Toast (sucesso, aviso, erro e "Desfazer"): a chamada `toast()` fica no JS inicial; o desenho baixa só no primeiro toast
// (./toast-vista.tsx). `<Toast />` é só o lugar onde ele aparece (dentro do .app, para a pílula e o modo treino o posicionarem).
export interface AcaoToast { rotulo: string; fn: () => void }
/** `ok` confirma (check que pulsa), `info` avisa, `erro` fala alto (role=alert). `acao`: "Desfazer"…; `recarregar`: o botão "Recarregar" (409/412: o dado mudou em outro lugar). */
export interface OpcoesToast { tom?: "ok" | "info" | "erro"; acao?: AcaoToast; recarregar?: boolean }

let raiz: HTMLElement | null = null;
/** Mostra o toast por 5 s no terço de baixo; o mais novo troca o anterior. Sem lugar montado (telas de teste), não faz nada. */
export function toast(texto: string, o: OpcoesToast = {}) {
  void import("./toast-vista.tsx").then((m) => raiz && m.mostrar(raiz, texto, o));
}
const lugar = (el: HTMLElement | null) => { raiz = el; };
export const Toast = () => <div class="toast-raiz" ref={lugar} />;
