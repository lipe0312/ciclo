// #177 item 4 (IDOR): toda rota /api/* que recebe um id, chamada pela conta A com o id da conta B. Espelha apps/worker/test/isolation.test.ts;
// o teste das travas confere que nenhuma rota com parâmetro ficou de fora. Quem julga é o `conferirIdor` (itens.mjs), pelo estado da B.
/** Rotas com parâmetro que não carrega id de outra conta (data, chave de catálogo, nome): não há o que trocar. */
export const SEM_ID_DE_OUTRA_CONTA = Object.fromEntries(`PUT /api/measurements/:date
PUT /api/gyms/:id
PUT /api/checkin/:date
PUT /api/attendance/:date
PUT /api/checkout/:date
POST /api/checkout/:date/agua
PUT /api/day-plan/:date
POST /api/week/day/:date
POST /api/week/day/:date/gerar-treino
GET /api/food-codigo/:codigo
PUT /api/food-items/:key
DELETE /api/food-items/:key
PUT /api/chat/rotinas/:rotina`.split("\n").map((r) => [r, true]));

/** `ids` = ids reais da B. Cada caso:
 *  `esp` = o status da recusa; ausente = a rota responde 2xx sem efeito na B (a escrita filtra pela conta).
 *  `motivo` = o `code` do 403: sem ele, outra trava que também dá 403 passaria pela que se quer provar.
 *  `dado` = [tabela do export da B, valor] que o ataque leria ou mudaria ("*" = em qualquer tabela); null = a B do ensaio não tem esse recurso
 *  (chave de IA, proposta do Chat, convite, fase e token do espelho): vai um id inventado e a rota NÃO conta como provada.
 *  `ve` = o que a B lê nessa resposta 200 e A não pode ler (a B é chamada também: se nem ela vê, não prova).
 *  `controle` = depois do ataque a própria B faz o mesmo pedido e o estado dela TEM de mudar: prova que havia o que estragar. */
export function rotasComIdDeB(ids, dia) {
  const S = `/api/sessions/${ids.sessao}`, P = `/api/account/people/${ids.uid}`, C = `/api/account/chaves/${ids.inventado}`, PR = `/api/chat/propostas/${ids.inventado}`;
  const r = (rota, caminho, corpo, esp, dado = null) => ({ rota, caminho, corpo, esp, dado });
  const admin = (rota, caminho, corpo, dado = ["user", ids.uid]) => ({ ...r(rota, caminho, corpo, 403, dado), motivo: "so_admin" });
  const semEfeito = (rota, caminho, corpo, dado) => ({ ...r(rota, caminho, corpo, undefined, dado), controle: true });
  const leitura = (rota, caminho, dado, ve) => ({ ...r(rota, caminho, undefined, undefined, dado), ve });
  return [
    r("DELETE /api/account/tokens/:id", `/api/account/tokens/${ids.token}`, undefined, 404, ["mcp_token", ids.token]),
    r("DELETE /api/account/sessions/:id", `/api/account/sessions/${ids.login}`, undefined, 404, ["sessions", ids.login]),
    r("POST /api/account/sessions/:id/ok", `/api/account/sessions/${ids.login}/ok`, {}, 404, ["sessions", ids.login]),
    r("DELETE /api/account/passkeys/:id", `/api/account/passkeys/${ids.passkey}`, undefined, 404, ["passkeys", ids.passkey]),
    admin("DELETE /api/account/invites/:id", `/api/account/invites/${ids.inventado}`, undefined, null),
    admin("PATCH /api/account/fases/:id", `/api/account/fases/${ids.inventado}`, { teto: 500 }, null),
    admin("POST /api/account/people/:id/reset", `${P}/reset`, {}),
    admin("PUT /api/account/people/:id/espelho", `${P}/espelho`, { autorizado: true }),
    admin("PUT /api/account/people/:id/revisao", `${P}/revisao`, { decisao: "liberar" }),
    admin("DELETE /api/account/people/:id/revisao", `${P}/revisao`, { confirm: "APAGAR" }),
    admin("POST /api/account/people/:id/pedido/conferir", `${P}/pedido/conferir`, { email: "b@exemplo.com" }),
    admin("POST /api/account/people/:id/pedido", `${P}/pedido`, { tipo: "eliminar_conta", prova: "segundo_canal", email: "b@exemplo.com", recebidoEm: dia }),
    admin("POST /api/account/people/:id/pedido/respondido", `${P}/pedido/respondido`, { assunto: "exclusao" }),
    admin("POST /api/account/people/:id/pedido/desfazer", `${P}/pedido/desfazer`, { tipo: "eliminar_conta", prova: "segundo_canal", email: "b@exemplo.com" }),
    r("POST /api/titular/pedidos/:id/confirmar", `/api/titular/pedidos/${ids.pedido}/confirmar`, { palavra: "apagar" }, 404, ["*", ids.pedido]),
    r("POST /api/titular/pedidos/:id/desfazer", `/api/titular/pedidos/${ids.pedido}/desfazer`, {}, 404, ["*", ids.pedido]),
    // a ordem importa: o `controle` da B consome o dado (a série 1, depois o exercício inteiro; cancelar só vale em sessão aberta: vai na 2ª)
    r("GET /api/sessions/:id", S, undefined, 404, ["session", ids.sessao]),
    leitura("GET /api/exercises/:id/history", `/api/exercises/${ids.exercicio}/history`, ["set_log", ids.exercicio], "77.5"),
    semEfeito("PUT /api/sessions/:id/plan", `${S}/plan`, { plan: { ...ids.plano, name: "hackeado" } }, ["session", ids.sessao]),
    semEfeito("POST /api/sessions/:id/sets", `${S}/sets`, { exerciseId: ids.exercicio, muscle: "ombro", setNo: 1, kg: 1, reps: 1 }, ["set_log", ids.sessao]),
    semEfeito("DELETE /api/sessions/:id/skip/:exerciseId", `${S}/skip/${ids.pulado}`, undefined, ["exercise_skip", ids.pulado]),
    semEfeito("POST /api/sessions/:id/skip", `${S}/skip`, { exerciseId: ids.pulado, reason: "dor" }, ["session", ids.sessao]),
    semEfeito("PUT /api/sessions/:id/rest", `${S}/rest`, { seconds: 800 }, ["rest_timer", ids.sessao]),
    semEfeito("DELETE /api/sessions/:id/rest", `${S}/rest`, undefined, ["rest_timer", ids.sessao]),
    semEfeito("DELETE /api/sessions/:id/sets/:exerciseId/:setNo", `${S}/sets/${ids.exercicio}/1`, undefined, ["set_log", ids.exercicio]),
    semEfeito("DELETE /api/sessions/:id/exercises/:exerciseId", `${S}/exercises/${ids.exercicio}`, undefined, ["set_log", ids.exercicio]),
    semEfeito("POST /api/sessions/:id/finish", `${S}/finish`, { feedback: {} }, ["session", ids.sessao]),
    semEfeito("DELETE /api/sessions/:id", `/api/sessions/${ids.sessao2}`, undefined, ["session", ids.sessao2]),
    r("DELETE /api/gyms/:id", `/api/gyms/${ids.academia}`, undefined, 404, ["gym", ids.academia]),
    r("DELETE /api/exames/:id", `/api/exames/${ids.exame}`, undefined, 404, ["health_exam", ids.exame]),
    r("DELETE /api/cardio/:id", `/api/cardio/${ids.cardio}`, undefined, 404, ["cardio_log", ids.cardio]),
    r("POST /api/pains/:id/resolve", `/api/pains/${ids.dor}/resolve`, {}, 404, ["pain", ids.dor]),
    r("POST /api/inbox/:id/status", `/api/inbox/${ids.caixa}/status`, { status: "descartado" }, 404, ["inbox", ids.caixa]),
    r("PUT /api/food/:id", `/api/food/${ids.comida}`, { text: "hackeado", kcal: 1 }, 404, ["food_log", ids.comida]),
    r("DELETE /api/food/:id", `/api/food/${ids.comida}`, undefined, 404, ["food_log", ids.comida]),
    r("DELETE /api/food-nao-comi/:date/:meal", `/api/food-nao-comi/${dia}/lanche`, undefined, 404, ["food_nao_comi", "lanche"]),
    r("DELETE /api/porcao-pessoal/:alimento/:medida", "/api/porcao-pessoal/feijao/concha", undefined, 404, ["porcao_pessoal", "feijao"]),
    r("DELETE /api/meal-templates/:id", `/api/meal-templates/${ids.modelo}`, undefined, 404, ["meal_template", ids.modelo]),
    r("GET /api/media/:id", `/api/media/${ids.midia}`, undefined, 404, ["media", ids.midia]),
    r("GET /api/catalogo/midia/:exercicio/:arquivo", `/api/catalogo/midia/u/${ids.midia}`, undefined, 404, ["media", ids.midia]),
    r("PUT /api/claude/memoria/:id", `/api/claude/memoria/${ids.memoria}`, { fato: "hackeado" }, 404, ["claude_memory", ids.memoria]),
    r("DELETE /api/claude/memoria/:id", `/api/claude/memoria/${ids.memoria}`, undefined, 404, ["claude_memory", ids.memoria]),
    r("GET /api/conversas/:id", `/api/conversas/${ids.conversa}`, undefined, 404, ["conversa", ids.conversa]),
    r("DELETE /api/conversas/:id", `/api/conversas/${ids.conversa}`, undefined, 404, ["conversa", ids.conversa]),
    r("PATCH /api/exercicios-personalizados/:id", `/api/exercicios-personalizados/${ids.personalizado}`, { nome: "hackeado" }, 404, ["exercicio_personalizado", ids.personalizado]),
    r("DELETE /api/exercicios-personalizados/:id", `/api/exercicios-personalizados/${ids.personalizado}`, undefined, 404, ["exercicio_personalizado", ids.personalizado]),
    r("PUT /api/account/chaves/:id/segredo", `${C}/segredo`, { chave: "sk-" + "y".repeat(30) }, 404),
    r("POST /api/account/chaves/:id/modelos", `${C}/modelos`, {}, 404),
    r("PATCH /api/account/chaves/:id", C, { ativo: false }, 404),
    r("DELETE /api/account/chaves/:id/subida", `${C}/subida`, undefined, 404),
    r("DELETE /api/account/chaves/:id", C, undefined, 404),
    r("POST /api/chat/propostas/:id/aprovar", `${PR}/aprovar`, {}, 404),
    r("POST /api/chat/propostas/:id/descartar", `${PR}/descartar`, {}, 404),
    r("POST /api/chat/propostas/:id/alterar", `${PR}/alterar`, { texto: "hackeado", provedor: "openai" }, 404),
    r("DELETE /api/account/espelho-token/:id", `/api/account/espelho-token/${"0".repeat(16)}`, undefined, 404),
    // id da B no corpo ou na busca, em rota sem parâmetro
    r("POST /api/conversas/mensagens", "/api/conversas/mensagens", { conversaId: ids.conversa, texto: "hackeado" }, 404, ["conversa", ids.conversa]),
    r("POST /api/conversas/mensagens", "/api/conversas/mensagens", { texto: "oi", pedidoId: ids.caixa }, 404, ["inbox", ids.caixa]),
    r("POST /api/chat/responder", "/api/chat/responder", { conversaId: ids.conversa, provedor: "openai" }, 404, ["conversa", ids.conversa]),
    r("GET /api/chat/propostas", `/api/chat/propostas?conversaId=${ids.conversa}`, undefined, undefined), // a B não tem proposta para vazar
    leitura("GET /api/media", `/api/media?gymId=${ids.academia}`, ["media", ids.midia], ids.midia),
    semEfeito("DELETE /api/push/subscribe", "/api/push/subscribe", { endpoint: ids.push }, ["push_subscription", "created_at"]),
  ];
}
