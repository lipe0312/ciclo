// #378 Não deu para ler os aceites: sem conexão (diz o próximo passo) ou erro do servidor.
import { Estado } from "../../lib/aviso/index.tsx";
import type { Consentimentos } from "./consentimentos-dados.ts";

export function FalhaCarga({ c, erro }: { c: Consentimentos; erro: string }) {
  if (!c.erroCarga) return null;
  const acao = { label: "Tentar de novo", onClick: () => void c.carregar() };
  return c.erroCarga === "offline"
    ? <Estado tipo="offline" acao={acao}>Quando o sinal voltar, toque em Tentar de novo. Os seus aceites continuam guardados no servidor.</Estado>
    : <Estado tipo="erro" acao={acao}>{erro}</Estado>;
}
