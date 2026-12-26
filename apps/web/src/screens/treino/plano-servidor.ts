// #638 Edição do plano da sessão aberta (troca, treino do dia que mudou): versão nova pela regra do core e guarda no servidor.
// Recusada (o plano mudou em outro aparelho, ou inválido) → volta ao plano do servidor com aviso (`planoQueVence`).
import { editarPlanoLocal, planoRecusado, planoSalvo } from "@ciclo/core/sessao-dia";
import type { PlanoSessao, SessaoViva, VersaoDoPlano } from "@ciclo/core/sessao-dia";
import { S, commit, restoreSession } from "../../lib/store/index.ts";
import { salvarPlano } from "../../lib/store/plano-sessao.ts";

type Sessao = SessaoViva & VersaoDoPlano & { id: string; plan: PlanoSessao };

/** Põe a sessão editada em `S.session` com versão nova e manda o plano dela ao servidor. */
export function guardarPlanoEditado(sessao: Sessao): void {
  const id = sessao.id, e = editarPlanoLocal(sessao, crypto.randomUUID()), enviado = e.sessao.plan.versao!;
  S.session = e.sessao;
  salvarPlano(id, e.sessao.plan, e.base, {
    salvou: () => { if (S.session?.id === id) S.session = planoSalvo(S.session, enviado, e.base); },
    recusou: () => {
      if (S.session?.id !== id || S.session.plan?.versao !== enviado) return;
      S.session = planoRecusado(S.session, enviado);
      void restoreSession(id).then(commit, commit);
    },
  });
}
