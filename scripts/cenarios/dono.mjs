// #70 Cenário `dono`: a conta de administração (#234: owner, sem dado de treino) + a conta de treino da dona (o `semi`, conta comum),
// 2 convites (1 usado, 1 pendente) e 3 de 50 vagas usadas (2 contas + 1 convite pendente; a administração fica fora).
import { criarConta, emailDev, lit, sha256 } from "./lib.mjs";
import { criarSemi } from "./semi.mjs";
import { randomUUID } from "node:crypto";

export const slug = "cenario-dono";
export const descricao = "Conta de administração + a conta de treino da dona (o semi), 2 convites (1 usado, 1 pendente) e 3 de 50 vagas usadas.";
export const tem = ["conta de administração 'Dona Teste' (só pessoas e convites)", "conta de treino cenario-dona-treino com tudo do semi", "convite usado por Caio Teste", "convite pendente para convidada@exemplo.com", "3 de 50 vagas usadas"];

export async function seed(ctx) {
  // os dados de treino entram pela API (como conta comum, no usuário de dev do cenário); depois essa conta passa para o slug
  // cenario-dona-treino e o slug do cenário vira a conta de administração (owner, vazia)
  const treinoId = await criarSemi(ctx, { slug, conta: { nome: "Dona", sobrenome: "Teste" } });
  await ctx.sql(`UPDATE user SET email = ${lit(emailDev("cenario-dona-treino"))} WHERE id = ${lit(treinoId)}`);
  const donoId = await criarConta(ctx, { slug, nome: "Dona", sobrenome: "Teste", role: "owner", onboarding: "concluido", criadaHa: 21 });
  const caio = await criarConta(ctx, { slug: "cenario-caio", nome: "Caio", sobrenome: "Teste", sexo: "masculino", onboarding: "concluido", criadaHa: 5 });
  const agora = ctx.agora, dia = 86_400_000;
  const convite = (cod, email, nome, extra) => `INSERT INTO invites (code_hash, id, created_by, email, nome, created_at, expires_at, used_by, used_at)
    VALUES (${lit(sha256("inv:" + cod))}, ${lit(randomUUID())}, ${lit(donoId)}, ${lit(email)}, ${lit(nome)}, ${extra.criado}, ${extra.vence}, ${lit(extra.por ?? null)}, ${lit(extra.em ?? null)})`;
  await ctx.sql([
    convite("codigo-ficticio-usado-0001", "caio@exemplo.com", "Caio", { criado: agora - 5 * dia, vence: agora + 2 * dia, por: caio, em: agora - 5 * dia }),
    convite("codigo-ficticio-pendente-0002", "convidada@exemplo.com", "Convidada", { criado: agora - dia, vence: agora + 6 * dia }),
  ].join(";\n"));
}
