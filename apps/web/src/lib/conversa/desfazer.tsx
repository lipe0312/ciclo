// #406 "Desfazer" por 5 s (decisao-comida §2.6 A, componentes §13 dica 9): a ação já aconteceu na tela (otimista) e esta
// linha diz o que houve, com ícone + palavra, e o botão de 44 px para voltar atrás. Quem usa guarda o prazo (`PRAZO_DESFAZER`).
import { Dica } from "../ui/dica.tsx";
import "./conversa.css";

export const PRAZO_DESFAZER = 5000;

export function Desfazer({ texto, onDesfazer }: { texto: string; onDesfazer: () => void }) {
  return <div class="cv-desfazer" role="status" aria-live="polite">
    <Dica estado="feito" as="span">{texto}</Dica>
    <button type="button" class="btn ghost cv-desfazer-btn" onClick={onDesfazer}>Desfazer</button>
  </div>;
}
