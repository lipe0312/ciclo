// #626 Aba que volta (cache do navegador, suspensa, segundo plano) com saída pendente, ou já concluída noutra aba depois de ela
// abrir: some da tela e recarrega. Decide pela HORA da última saída (a marca pode já ter sido apagada). Baixa à parte, ao abrir.
import { lsGet } from "../util.ts";
import { CHAVE_SAIU, saidaPendente } from "./marca.ts";

const saiu = () => lsGet<unknown>(CHAVE_SAIU, 0), antes = saiu();
onstorage = onpageshow = document.onvisibilitychange = () => {
  if (saidaPendente() || saiu() !== antes) { document.body.hidden = true; location.reload(); }
};
