// #398 Os ids dos 5 temas e o padrão, sozinhos (sem a tabela de cores de temas.ts). O pacote inicial do app lê a preferência ao abrir
// (apps/web/src/lib/aparencia/aplicar.ts) e só precisa validar o id: importar temas.ts levaria as 10 paletas e a conta de contraste
// para o JS inicial (teto de 130 KB, #64). Não entra no index: quem quer os ids pelo core usa TEMA_IDS de temas.ts; o teste
// aparencia-398 garante que as duas listas são a mesma.
import type { TemaId } from "./temas.ts";

export const TEMA_IDS: readonly TemaId[] = ["reishi", "trufa", "lume", "enoki", "musgo"];
export const TEMA_PADRAO: TemaId = "reishi";
