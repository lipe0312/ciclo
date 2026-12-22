// #378 Conta → Medição e cookies: em linguagem simples, o que se mede (só o que o app registra hoje), o cookie, o que fica no aparelho,
// o que nunca se mede e (só com o item em vigor) o interruptor da medição detalhada. O texto segue docs/legal/medicao.md: mudou lá,
// muda aqui. Com os textos em rascunho, diz que a medição ainda não está ligada. Sem cookie wall: nada depende de aceitar.
import { medicaoPublicada } from "@ciclo/core/medicao-publicada";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import { Grupo } from "./grupo.tsx";
import { FalhaCarga } from "./falha-carga.tsx";
import { MedicaoDetalhada } from "./medicao-detalhada.tsx";
import { useConsentimentos } from "./consentimentos-dados.ts";
import "./privacidade.css";

export function Medicao({ dona = false }: { dona?: boolean }) {
  const c = useConsentimentos();
  const publicada = medicaoPublicada();
  const detalhada = publicada && !dona ? c.itens?.find((i) => i.item === "medicao_detalhada") : undefined;
  return <div class="aj priv-med">
    {!publicada && <div class="note" role="note"><Icon id="info" /><span>A medição de uso ainda não está ligada: o texto ainda é rascunho e o app não conta nada. Abaixo está o que será contado quando ligar.</span></div>}
    {dona && <div class="note" role="note"><Icon id="info" /><span>A conta de administração não entra na medição.</span></div>}

    <Cartao tag="section" cls="conta-sec" aria-labelledby="md-cookie">
      <h2 id="md-cookie">Cookies: só os necessários</h2>
      <ul class="small">
        <li><b>Sessão:</b> guarda que você está logado. Dura até 30 dias de uso seguido e, no máximo, 180 dias.</li>
        <li><b>Login com Google:</b> só se você entrar com o Google, um temporário de 10 minutos.</li>
        <li>Não há cookie de anúncio nem de terceiros.</li>
      </ul>
      <p class="small">No seu aparelho também ficam, para o app funcionar:</p>
      <ul class="small">
        <li>uma cópia do que a Hoje e a Semana mostram (inclusive sono, proteína, água e kcal do dia);</li>
        <li>o treino em andamento e os rascunhos do treino e do perfil;</li>
        <li>a fila do que você fez sem sinal, até enviar;</li>
        <li>qual foi a última conta usada;</li>
        <li>a aparência, o caminho do botão Voltar, os avisos que você dispensou e uma cópia do próprio app.</li>
      </ul>
      <p class="small">Sair da conta limpa o aparelho (a cópia do app fica). Nada disso vai para a medição.</p>
    </Cartao>

    <Cartao tag="section" cls="conta-sec" aria-labelledby="md-mede">
      <h2 id="md-mede">O que medimos</h2>
      <p class="small">Por dia, quantas pessoas e quantas vezes usaram cada item de uma lista fechada:</p>
      <ul class="small">
        <li>a tela aberta, só o nome (como "Treino", sem número de treino nem data);</li>
        <li>alguns botões: iniciar e concluir o treino, registrar série, trocar e pular exercício, trocar o dia, marcar presença, gerar a semana, abrir e enviar no Chat, instalar o app e exportar os dados;</li>
        <li>se há IA conectada (sim ou não);</li>
        <li>quantas pessoas abriram o app.</li>
      </ul>
      <p class="small">Durante o dia cada conta tem um código, que não traz o seu nome. Quando o dia fecha (em até cerca de 25 horas), ficam só os números e os códigos são apagados. Item usado por menos de 5 pessoas num dia não entra no total do dia com o nome dele.</p>
      <p class="small">As cópias de segurança do banco guardam os últimos 7 dias: o que foi apagado ainda existe nelas até vencer.</p>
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

    <FalhaCarga c={c} erro="Não deu para ver as suas escolhas." />
    {c.aviso && <div class="note entrar-erro" role="alert"><Icon id="warn" />{c.aviso}</div>}
    {detalhada && <Grupo titulo="Medição detalhada (opcional)" nota="Recusar não tira nenhuma função do app.">
      <MedicaoDetalhada i={detalhada} c={c} />
    </Grupo>}
  </div>;
}
