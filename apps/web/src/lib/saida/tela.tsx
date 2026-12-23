// #626 App aberto com a saída por terminar: nada da conta aparece até o logout chegar ao servidor. Só o aviso e "Tentar de novo".
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Botao } from "../ui/botao.tsx";
import { limparNavegador } from "../../screens/conta/comum.tsx";
import { concluirSaida, pendente } from "./concluir.ts";
import { saidaPendente } from "./marca.ts";

/** true = terminou de sair agora e o app abre como sempre; false = a tela do aviso ficou no lugar do app. */
export async function abrirComSaidaPendente(): Promise<boolean> {
  let pediu = false;
  // limpa o que outra aba tenha regravado depois do Sair (e a fila já lida na memória), só se o pedido for desta aba
  if (!await concluirSaida(() => { pediu = true; limparNavegador(); })) { mostrarAviso(); return false; }
  if (!pediu) location.reload(); // outra aba saiu ou entrou de novo: a memória desta é de antes
  return pediu;
}
/** O aviso no lugar do app, sem recarregar. Também é o fim do Sair que não chegou ao servidor. */
export const mostrarAviso = () => {
  onstorage = onpageshow = null; // o vigia do app (main.tsx) sai: o aviso tem os dele
  render(<Saindo />, document.getElementById("app")!);
};

const RETENTAR_MS = 15_000;
function Saindo() {
  const [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false);
  const tentar = async () => {
    setOnline(navigator.onLine);
    setBusy(true);
    // sem marca (outra aba saiu ou alguém entrou): só recarrega, sem tocar no que está no aparelho
    if (await concluirSaida((saiu) => { if (saiu) { limparNavegador(); location.hash = "#entrar"; } })) location.reload(); else setBusy(false);
  };
  useEffect(() => {
    const voltou = () => void tentar(), caiu = () => setOnline(false);
    const outraAba = () => { if (!pendente()) location.reload(); }; // saiu ou entrou de novo noutra aba
    addEventListener("online", voltou); addEventListener("offline", caiu); addEventListener("storage", outraAba);
    document.addEventListener("visibilitychange", voltou);
    const t = setInterval(() => { if (navigator.onLine && !document.hidden) voltou(); }, RETENTAR_MS);
    return () => {
      removeEventListener("online", voltou); removeEventListener("offline", caiu); removeEventListener("storage", outraAba);
      document.removeEventListener("visibilitychange", voltou); clearInterval(t);
    };
  }, []);
  const soNestaAba = !saidaPendente() && pendente(); // o aparelho não deixou gravar, nem em cookie
  return <div class="app focus entrar-app"><main class="main"><div class="wrap entrar">
    <h1>Falta terminar a saída</h1>
    <div class="note warn" role="status"><span>{soNestaAba
      ? "A saída não terminou e este aparelho não deixou anotar o pedido: não feche o app nem empreste o aparelho até terminar."
      : online
      ? "Não conseguimos terminar de sair. Tentamos de novo em instantes. Não empreste o aparelho até lá."
      : "Sem internet: terminamos de sair quando a conexão voltar. Não empreste o aparelho até lá."}</span></div>
    <Botao v="pri" grande cheio disabled={busy} onClick={() => void tentar()}>Tentar de novo</Botao>
  </div></main></div>;
}
