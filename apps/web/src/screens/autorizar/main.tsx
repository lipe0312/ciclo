// #66 Entrada da página /autorizar (autorizar.html): só a tela de consentimento, sem a casca do app.
import { render } from "preact";
import "../../app.css";
import "./autorizar.css";
import { Autorizar } from "./index.tsx";
import { aplicarDoAparelho } from "../../lib/aparencia/aplicar.ts";
import { saidaPendente } from "../../lib/saida/marca.ts";
import "../../lib/saida/vigia.ts"; // #626 saiu noutra aba, ou a página voltou do cache: a conta sai da tela
import { classeBotao, classeCartao } from "../../lib/ui/classes.ts";
import { LimiteTela } from "../../lib/erro-app/limite.tsx";
import { iniciarCaptura, marcarTela } from "../../lib/erro-app/captura.ts";

iniciarCaptura(); marcarTela("autorizar"); // #744 a página própria também captura e relata

aplicarDoAparelho(); // tema, modo, vidro (inclui "Sólido") e nível gráfico da última escolha deste aparelho, como no app
const raiz = document.getElementById("app")!;
const abrir = () => {
  // #744 tela que quebra não permite nada: o index.tsx não manda o permitir depois de sair do ar
  render(<LimiteTela moldura="aut" frase="Não consegui montar esta tela. Se você não tocou em Permitir, nada foi permitido." tentar={() => location.reload()}>
    <Autorizar req={new URLSearchParams(location.search).get("req") ?? ""} />
  </LimiteTela>, raiz);
};
// #626 link direto com a saída por terminar: a conta não aparece (nem dá para conectar) antes do logout
if (!saidaPendente()) abrir();
else {
  addEventListener("online", () => { if (saidaPendente()) location.reload(); }); // a rede voltou: tenta de novo sozinho
  // sem o módulo (chunk fora do cache) o aviso aparece do mesmo jeito, nunca a tela vazia
  void import("../../lib/saida/concluir.ts").then((m) => m.concluirSaida()).catch(() => false).then((ok) => ok ? abrir() : render(<main class="aut">
  <section class={classeCartao({ cls: "aut-card" })}>
    <h1>Falta terminar a saída</h1>
    <p class="sub aut-p" role="status">Não conseguimos terminar de sair neste aparelho. Não empreste o aparelho até lá.</p>
    <button type="button" class={classeBotao({ v: "pri", cheio: true, cls: "aut-btn" })} onClick={() => location.reload()}>Tentar de novo</button>
  </section>
</main>, raiz));
}
// #744 o módulo rodou até aqui: o aviso por atraso do autorizar.html sai de cena
const aviso = document.getElementById("falha-abrir");
if (aviso) aviso.hidden = true;
