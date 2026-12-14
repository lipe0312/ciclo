// #171 Mais > Sobre: a versão no ar (commit, com link para o GitHub), o ambiente e o código público para auditoria.

import { REPO } from "../seguranca/textos.ts";
import { VersaoLinha, useSaude } from "../seguranca/versao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

export default function Sobre() {
  const { estado, recarregar } = useSaude();
  return <section class="stack" aria-labelledby="sobre-h" style="margin-top:20px">
    <h2 id="sobre-h">Sobre</h2>
    <Cartao cls="sobre-card">
      <VersaoLinha estado={estado} recarregar={recarregar} />
      {estado.tipo !== "carregando" && estado.tipo !== "erro" && <p class="small">{estado.tipo === "ok" ? `Ambiente: ${estado.ambiente}` : "Ambiente: demonstração, dados fictícios salvos só neste navegador"}</p>}
      <p class="small">Código público: <a class="link44 sobre-link" href={REPO} target="_blank" rel="noopener noreferrer">github.com/lipe0312/ciclo</a></p>
      <p class="small"><a class="link44 sobre-link" href="#seguranca">Por que é seguro: como protegemos os seus dados</a></p>
    </Cartao>
  </section>;
}
