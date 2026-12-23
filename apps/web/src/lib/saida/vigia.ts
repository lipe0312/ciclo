// #626 Para /autorizar (a mesma linha do app está em main.tsx): aba que volta do cache do navegador, ou saída feita noutra aba
// (toda saída grava a hora em CHAVE_SAIU; o evento chega mesmo com a marca já apagada): a conta some da tela e a página recarrega.
// Importado de forma estática: vai junto da página, sem nada para baixar depois.
import { CHAVE_SAIU } from "./marca.ts";

onstorage = onpageshow = (e: any) => {
  if (e.persisted || e.key === CHAVE_SAIU) { document.body.hidden = true; location.reload(); }
};
