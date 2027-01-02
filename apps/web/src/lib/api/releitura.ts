// #772/#646 O servidor não gravou tudo o que o aparelho mandou: a tela não pode seguir mostrando o que não ficou salvo. Baixa só quando
// acontece.
import { CATEGORIAS, textoApagadas } from "@ciclo/core";
import { S, commit, loadServer } from "../store/index.ts";
import { avisar, perfilDaConta } from "./index.ts";

let espera: ReturnType<typeof setTimeout> | undefined;
/** Relê o servidor, uma vez por rajada. Sem rede fica como está: a próxima leitura corrige. */
export function reler(conta: string | null | undefined) {
  clearTimeout(espera);
  espera = setTimeout(() => { if (conta && S.account?.id === conta && perfilDaConta.atual() === conta) void loadServer().then(commit).catch(() => {}); }, 50);
}
/** Parte da escrita era de uma categoria apagada depois dela. `parte`: as categorias, quando o resto foi salvo (";tela" = a mudança é de
 *  agora, mas a tela era de antes do apagar); a recusa inteira já vem com o aviso dela. */
export function perdeu(parte: string | null | false, conta: string | null | undefined) {
  if (parte) { const [xs, tela] = parte.split(";"), cats = xs!.split(","); avisar(textoApagadas(CATEGORIAS.filter((c) => cats.includes(c)), !!tela)); }
  reler(conta);
}
