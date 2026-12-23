// #630 O que o aparelho montou antes da última correção de erro (fila offline e rascunho dos Primeiros passos) não traz o peso, a
// altura nem a idade de volta: os campos saem de vez (o servidor os ignoraria). A regra é do core (semValorAntigo); baixa só em
// conta que já corrigiu.
import { CAMPO_DO_PERFIL, semValorAntigo } from "@ciclo/core";
import { corrigirFilaDePerfil } from "../api/index.ts";
import { lsGet, lsSet } from "../util.ts";

function limpa(data: Record<string, unknown>, correcoes: number, visto = null as number | null) {
  const novo = semValorAntigo(data, null, correcoes, visto) as Record<string, unknown>;
  for (const k of Object.values(CAMPO_DO_PERFIL)) if (!(k in novo)) delete data[k];
}

export function limpar(rascunho: string, { account, correcoes }: { account?: { id?: string }; correcoes: number }) {
  if (!account?.id) return;
  corrigirFilaDePerfil(account.id, (data, corpo) => limpa(data, correcoes, corpo.correcoes));
  const r = lsGet<{ conta?: string; data?: Record<string, unknown>; correcoes?: number } | null>(rascunho, null);
  if (!r?.data || r.conta !== account.id) return;
  limpa(r.data, correcoes, r.correcoes);
  lsSet(rascunho, { ...r, correcoes });
}
