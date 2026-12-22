// #378 Conta → Medição e cookies: em linguagem simples, o que se mede, o cookie, o que nunca se mede e (só com o item em vigor) o
// interruptor da medição detalhada. O texto segue docs/legal/medicao.md: mudou lá, muda aqui. Sem cookie wall: nada depende de aceitar.
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { Estado } from "../../lib/aviso/index.tsx";
import { Grupo } from "./grupo.tsx";
import { MedicaoDetalhada } from "./medicao-detalhada.tsx";
import { useConsentimentos } from "./consentimentos-dados.ts";
import "./privacidade.css";

export function Medicao({ dona = false }: { dona?: boolean }) {
  const c = useConsentimentos();
  const detalhada = c.itens?.find((i) => i.item === "medicao_detalhada");
  return <div class="aj priv-med">
    {dona && <div class="note" role="note"><Icon id="info" /><span>A conta de administração não entra na medição.</span></div>}

    <Cartao tag="section" cls="conta-sec" aria-labelledby="md-cookie">
      <h2 id="md-cookie">Cookies: só os necessários</h2>
      <ul class="small">
        <li><b>Sessão:</b> guarda que você está logado. Dura até 30 dias de uso seguido e, no máximo, 180 dias.</li>
        <li><b>Login com Google:</b> só se você entrar com o Google, um temporário de 10 minutos.</li>
        <li>Não há cookie de anúncio nem de terceiros.</li>
      </ul>
      <p class="small">No seu aparelho também ficam a aparência que você escolheu, o caminho do botão Voltar, os rascunhos de treino e uma cópia do app para abrir mais rápido. Nada disso vai para a medição.</p>
    </Cartao>

    <Cartao tag="section" cls="conta-sec" aria-labelledby="md-mede">
      <h2 id="md-mede">O que medimos</h2>
      <p class="small">Por dia, quantas pessoas e quantas vezes usaram cada item de uma lista fechada:</p>
      <ul class="small">
        <li>a tela aberta, só o nome (como "Treino", sem número de treino nem data);</li>
        <li>alguns botões, como iniciar ou concluir o treino e instalar o app;</li>
        <li>o passo do perfil de treino e de onde veio a semana gerada;</li>
        <li>se há IA conectada (sim ou não);</li>
        <li>quantas pessoas abriram o app.</li>
      </ul>
      <p class="small">Durante o dia cada conta tem um código, que não traz o seu nome. Quando o dia fecha (em até cerca de 25 horas), sobram só os números e os códigos são apagados. Item usado por menos de 5 pessoas nunca é guardado com o nome dele.</p>
      <p class="small">Serve para saber se o app funciona (legítimo interesse, LGPD art. 7º, IX). É feita pelo próprio Myko Health, sem serviço de terceiros.</p>
    </Cartao>

    <Cartao tag="section" cls="conta-sec" aria-labelledby="md-nunca">
      <h2 id="md-nunca">O que nunca medimos</h2>
      <ul class="small">
        <li>Peso, dor, comida, exame, foto, vídeo ou texto que você digitou.</li>
        <li>As telas de saúde: Comida, Corpo, Diário, dores e como você se vê.</li>
      </ul>
      <p class="small">A Cloudflare hospeda o app e vê o endereço IP de cada acesso para operar a rede. Isso não entra na nossa contagem.</p>
    </Cartao>

    {c.erroCarga && <Estado tipo="erro" acao={{ label: "Tentar de novo", onClick: () => void c.carregar() }}>Não deu para ver as suas escolhas.</Estado>}
    {c.aviso && <div class="note entrar-erro" role="alert"><Icon id="warn" />{c.aviso}</div>}
    {detalhada && <Cartao tag="section" cls="conta-sec" aria-labelledby="md-det">
      <h2 id="md-det">Medição detalhada (opcional)</h2>
      <p class="small">Se você ligar, o app também registra, por dia e ligado a um código da sua conta, quais telas você abriu, quantas vezes e quantos segundos ficou. As telas de saúde continuam de fora.</p>
      <p class="small">O código identifica a sua conta, então continua sendo dado pessoal. Os detalhes duram 90 dias; desligar ou apagar a conta apaga.</p>
    </Cartao>}
    {detalhada && !dona && <Grupo rotulo="Sua escolha"><MedicaoDetalhada i={detalhada} c={c} /></Grupo>}
  </div>;
}
