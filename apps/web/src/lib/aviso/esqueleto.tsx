// #452 Carregando: esqueleto com a forma da tela que vem (no JS inicial; o Estado fica à parte e baixa só quando precisa).
import "./aviso.css";

/** Esqueleto no lugar de spinner: blocos com a forma da tela que vem, com um brilho curto que passa (estático com movimento reduzido). */
export const Esqueleto = ({ linhas = 3 }: { linhas?: number }) =>
  <div class="esq" role="status" aria-busy="true" aria-label="Carregando">
    <i class="esq-t" />{Array.from({ length: linhas }, (_, i) => <i key={i} class="esq-c" />)}
  </div>;
