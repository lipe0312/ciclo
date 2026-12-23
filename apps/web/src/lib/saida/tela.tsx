// #626 App aberto com a saída por terminar: nada da conta aparece até o logout chegar ao servidor. Só o aviso e "Tentar de novo".
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Botao } from "../ui/botao.tsx";
import { limparNavegador } from "../../screens/conta/comum.tsx";
import { concluirSaida } from "./concluir.ts";
import { saidaPendente } from "./marca.ts";

/** true = terminou de sair agora e o app abre como sempre; false = a tela do aviso ficou no lugar do app. */
export async function abrirComSaidaPendente(): Promise<boolean> {
  limparNavegador(); // o que outra aba tenha regravado depois do Sair
  if (await concluirSaida()) return true;
  render(<Saindo />, document.getElementById("app")!);
  return false;
}

const RETENTAR_MS = 15_000;
function Saindo() {
  const [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false);
  const tentar = async () => {
    setOnline(navigator.onLine);
    setBusy(true);
    if (await concluirSaida()) { location.hash = "#entrar"; location.reload(); } else setBusy(false);
  };
  useEffect(() => {
    const voltou = () => void tentar(), caiu = () => setOnline(false);
    const outraAba = () => { if (saidaPendente() === null) location.reload(); }; // saiu ou entrou de novo noutra aba
    addEventListener("online", voltou); addEventListener("offline", caiu); addEventListener("storage", outraAba);
    document.addEventListener("visibilitychange", voltou);
    const t = setInterval(() => { if (navigator.onLine && !document.hidden) voltou(); }, RETENTAR_MS);
    return () => {
      removeEventListener("online", voltou); removeEventListener("offline", caiu); removeEventListener("storage", outraAba);
      document.removeEventListener("visibilitychange", voltou); clearInterval(t);
    };
  }, []);
  return <div class="app focus entrar-app"><main class="main"><div class="wrap entrar">
    <h1>Falta terminar a saída</h1>
    <div class="note warn" role="status"><span>{online
      ? "Não conseguimos terminar de sair. Tentamos de novo em instantes. Não empreste o aparelho até lá."
      : "Sem internet: terminamos de sair quando a conexão voltar. Não empreste o aparelho até lá."}</span></div>
    <Botao v="pri" grande cheio disabled={busy} onClick={() => void tentar()}>Tentar de novo</Botao>
  </div></main></div>;
}
