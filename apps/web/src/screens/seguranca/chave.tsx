// #171 "Por que é seguro" da chave de API (docs/15 5.6): 7 pontos, o que isso não cobre e "Prefere não trazer chave?".
// Cada frase confere com ADR-0015 e docs/03-seguranca.md. Os nomes de provedor vêm do core (nunca escritos aqui).
import * as C from "@ciclo/core";

import { LINKS_CHAVE } from "./textos.ts";
import { Links } from "./links.tsx";
import { VersaoLinha, useSaude } from "./versao.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";

const PROVEDORES = Object.values(C.NOME_PROVEDOR).join(", ");

export default function PorQueESeguro() {
  const { estado, recarregar } = useSaude();
  return <>
    <p class="kicker">Chave de API</p>
    <h1>Sua chave fica trancada. Veja como.</h1>
    <ol class="seg-pontos">
      <li><div><b>Ela nunca volta para a tela.</b><p>Depois de salva, ninguém consegue vê-la de novo pelo app: só aparece o final (••••a1b2). Não existe botão de revelar nem rota que a devolva. Perdeu a chave? Gere outra no provedor e apague a antiga.</p></div></li>
      <li><div><b>Ela é trancada assim que chega.</b><p>Usamos criptografia AES-256. A chave que destranca fica fora do banco de dados, no cofre de segredos do servidor. Quem levasse só o banco encontraria texto embaralhado.</p></div></li>
      <li><div><b>O administrador não tem acesso.</b><p>O app não tem tela, rota, relatório nem ferramenta de IA que leia chaves, nem para o dono do app: não há caminho que a devolva. A chave só é destrancada por um instante, dentro do servidor, para chamar o provedor que você escolheu.</p></div></li>
      <li><div><b>Ela só vai para o provedor certo.</b><p>O servidor só fala com os endereços oficiais de uma lista fixa ({PROVEDORES}), só por https e sem seguir redirecionamento. Para qualquer outro endereço, ela não vai.</p></div></li>
      <li><div><b>Você controla o gasto.</b><p>Cada chave tem teto por dia e por mês, e a conta tem um teto geral. Subir um teto só vale 24 horas depois e pede Face ID. Gasto fora do normal pausa a chave sozinho, e só o Face ID reativa.</p></div></li>
      <li><div><b>O código é público e a versão no ar aparece.</b><p>Qualquer pessoa pode conferir tudo isso no GitHub, e o app mostra qual versão do código está no ar (também em Mais &gt; Sobre).</p><VersaoLinha estado={estado} recarregar={recarregar} /></div></li>
      <li><div><b>Nossa recomendação.</b><p>Crie uma chave só para o Ciclo, com limite de gasto no painel do provedor. Esse limite vale mesmo se o Ciclo falhar. Se quiser, revogue a chave lá a qualquer momento: o Ciclo passa a recusá-la.</p></div></li>
    </ol>

    <section class="seg-sec" aria-labelledby="seg-limite">
      <h2 id="seg-limite">O que isso não cobre</h2>
      <p class="seg-nota small">Quem controla o servidor e o cofre de segredos poderia, em tese, publicar um código diferente do público e, com ele, decifrar uma chave. Por isso a versão no ar é rastreável até o commit no GitHub. E quem administra o app pode redefinir o acesso a uma conta: quem usar esse convite assume a conta no app, mas continua sem poder ver a chave.</p>
    </section>

    <section class="seg-sec" aria-labelledby="seg-sem">
      <h2 id="seg-sem">Prefere não trazer chave?</h2>
      <p>Dá para usar o Ciclo sem nenhuma chave. Os três caminhos:</p>
      <div class="seg-caminhos">
        <Cartao><h3>Sua chave de API</h3><p class="small">Você paga ao provedor pelo que usar. O Ciclo guarda a chave trancada e respeita os tetos que você definir.</p></Cartao>
        <Cartao><h3>Sua assinatura de IA</h3><p class="small">Nesse caminho o Ciclo não guarda chave de API sua: a conexão usa um token de acesso do próprio Ciclo, que fica no banco só como hash. Você revoga quando quiser, em Perfil &gt; Sua IA.</p></Cartao>
        <Cartao><h3>O algoritmo do app</h3><p class="small">O treino é montado pelas regras do próprio Ciclo, sem custo e sem chave.</p></Cartao>
      </div>
      <p class="seg-acoes"><Botao v="texto" href="#perfil/ia">Abrir Perfil &gt; Sua IA</Botao></p>
    </section>

    <details class="cad-doc seg-tec"><summary>Para quem é técnico</summary>
      <div><ul>
        <li>Envelope: AES-256-GCM com uma chave de dados aleatória por chave de API, embrulhada por uma chave mestra que fica num segredo do servidor, fora do banco. O blob é amarrado à conta, ao provedor e à linha.</li>
        <li>Só a resposta mascarada (••••últimos 4) chega ao navegador. Um teste percorre as respostas da API e o export procurando a chave e falha se achar.</li>
        <li>Não há ferramenta de IA que leia ou mude chave: só as rotas da conta, com Face ID recente.</li>
      </ul><Links itens={LINKS_CHAVE} /></div></details>
  </>;
}
