// #171 Mais > Sobre: a versão no ar (commit, com link para o GitHub), o ambiente e o código público para auditoria.
import { Card } from "../../lib/ui/index.tsx";
import { REPO } from "../seguranca/textos.ts";
import { VersaoLinha, useSaude } from "../seguranca/versao.tsx";

export default function Sobre() {
  const { estado, recarregar } = useSaude();
  return <section class="stack" aria-labelledby="sobre-h" style="margin-top:20px">
    <h2 id="sobre-h">Sobre</h2>
    <Card cls="sobre-card">
      <VersaoLinha estado={estado} recarregar={recarregar} />
      {estado.tipo !== "carregando" && <p class="small">{estado.tipo === "ok" ? `Ambiente: ${estado.ambiente}` : estado.tipo === "demo" ? "Ambiente: demonstração, dados fictícios salvos só neste navegador" : "Não deu para ler o ambiente agora. Os dados do aparelho continuam valendo."}</p>}
      <p class="small">O código é público para auditoria: <a class="link44" href={REPO} target="_blank" rel="noopener noreferrer">github.com/lipe0312/ciclo</a></p>
      <p class="small"><a class="link44" href="#seguranca">Por que é seguro: como protegemos os seus dados</a></p>
    </Card>
  </section>;
}
