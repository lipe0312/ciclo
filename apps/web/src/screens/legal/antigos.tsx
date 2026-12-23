// #62/#633 Os Termos e a Privacidade de 2026-11-14, escritos à mão: valem até o texto de docs/legal ser publicado e continuam
// legíveis depois (é a versão que as pessoas aceitaram). CONGELADOS: não mude uma letra (o teste legal-633 confere o texto).
import type { Controlador } from "./textos.ts";

export const SemAconselhamento = () => <><b>Não é aconselhamento médico.</b> O app sugere treino e registra hábitos, mas não diagnostica nem trata. Dor forte, que não passa, ou qualquer condição de saúde: procure um profissional.</>;

export function TermosAntigos() {
  return <div class="legal-txt">
    <p class="tiny sub">Versão de 14 de novembro de 2026</p>
    <ul>
      <li><b>Uso pessoal.</b> O Ciclo é um app de treino para uso pessoal, só para quem foi convidado.</li>
      <li id="lg-saude"><SemAconselhamento /></li>
      <li><b>O acesso por convite pode ser revogado</b> por quem administra o app.</li>
      <li><b>Não há garantia de disponibilidade.</b> O app pode ficar fora do ar ou mudar. Exporte seus dados quando quiser, em Conta → Privacidade e dados.</li>
    </ul>
  </div>;
}

export function PrivacidadeAntiga({ controlador }: { controlador?: Controlador | null }) {
  const nome = controlador?.nome ?? "quem administra este app";
  return <div class="legal-txt">
    <p class="tiny sub">Versão de 14 de novembro de 2026</p>
    <h2>Controlador</h2>
    <p>{nome}{controlador?.email ? <> · contato: <a class="link44 tx" href={`mailto:${controlador.email}`}>{controlador.email}</a></> : <> · contato: fale com quem te convidou.</>}</p>
    <h2 id="lg-dados">Dados coletados</h2>
    <ul>
      <li><b>Cadastro:</b> nome, sobrenome, e-mail, sexo e nascimento.</li>
      <li><b>Saúde (dado sensível):</b> peso, medidas, dores, exames, alimentação e treinos.</li>
      <li><b>Técnicos:</b> aparelho, IP só em hash (nunca o IP) e sessões.</li>
    </ul>
    <h2>Finalidade</h2>
    <p>Montar e acompanhar o seu treino. Sem venda, sem anúncio, sem compartilhamento.</p>
    <h2>Base legal</h2>
    <p>Consentimento específico e destacado para o dado de saúde (LGPD, art. 11, I), dado no cadastro.</p>
    <h2 id="lg-operadores">Operadores</h2>
    <p>Cloudflare (hospedagem) e, se você conectar o Chat, a Anthropic (pela sua própria conta).</p>
    <h2>Retenção</h2>
    <p>Enquanto a conta existir. Apagar a conta remove tudo em até 30 dias, inclusive backups.</p>
    <h2>Seus direitos (art. 18)</h2>
    <p>Acesso, correção, portabilidade e exclusão, com botões na própria tela (Conta → Perfil e Conta → Privacidade e dados), e revogação do consentimento, que leva a exportar e apagar a conta.</p>
    <h2>Segurança</h2>
    <p>Entrada por passkey (Face ID), sem senha. Os dados ficam separados por conta: ninguém vê os dados de outra pessoa.</p>
  </div>;
}
