// #177 Ataque controlado: os 9 itens do roteiro de docs/auditoria-piloto.md contra UM alvo, com duas contas fictícias criadas por convite e
// passkey de verdade (autenticador virtual do Chrome). Demora cerca de 10 minutos: respeita os limites de /auth e espera um Face ID vencer.
//
//   Ensaio local:  node scripts/auditoria-177.mjs --ensaio            sobe o app com login, gera os dois convites e apaga o banco no fim
//   Staging:       node --env-file=<arquivo> scripts/auditoria-177.mjs <url do staging> --staging --eu-confirmo [--janela] [--json <arquivo>]
//
// Segredos SÓ por variável de ambiente (nunca argumento; o script não abre o arquivo do --env-file, quem lê é o Node):
//   CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET   service token do Access: vai só para a origem do alvo, no Node e no Chrome
//   AUD177_CONVITE_1, AUD177_CONVITE_2             os dois convites (link ou código), usados uma vez
//   AUD177_EMAIL_1, AUD177_EMAIL_2                 o e-mail de cada convite (o servidor só aceita o convite com ele)
//   AUD177_TOKEN_PRODUCAO, AUD177_URL_PREVIEW      opcionais: item 3 (chave da produção, para revogar depois; só vale se estiver ativa lá) e item 7
// --janela abre o Chrome visível: se a verificação contra robôs do cadastro pedir um toque, quem responde é a pessoa. O script não a contorna.
//
// TRAVAS (auditoria-177/travas.mjs; testes em apps/worker/test/auditoria-177-script.test.ts): só localhost ou o endereço exato do staging com as
// duas opções; produção nunca; /api/health tem de dizer o ambiente esperado; volume baixo e fixo; saída sem cookie, token, convite nem e-mail.
// Saída: 0 = nada falhou nem faltou (ressalvas saem no texto); 1 = alguma falha; 2 = recusado antes de começar; 3 = item incompleto;
//        4 = tudo feito, mas sobrou conta ou conexão; 130 = interrompido. Ctrl+C limpa antes de sair; o segundo Ctrl+C sai na hora.
import { writeFileSync } from "node:fs";
import { routeSignatures } from "../apps/worker/src/api.ts";
import { abrirChrome } from "./cenarios/cdp.mjs";
import { cadastrarPeloConvite, ligarAutenticador } from "./cenarios/passkey.mjs";
import { Conta, criarCliente } from "./auditoria-177/cliente.mjs";
import { apagarBanco, gerarConvites, subirComoStaging, subirServidor } from "./auditoria-177/ensaio.mjs";
import { MARCA_A, MARCA_B, item1, item1Vencido, item2, item3, item4, item5, item6, item7, item8, item9, semear, tokenSoLeitura } from "./auditoria-177/itens.mjs";
import { foraDaTrava, limparContas, novaTrava } from "./auditoria-177/contas.mjs";
import { Relator, Ritmo, conferirAmbiente, conferirConvites, exigidas, lerArgs, lerSegredos, novoCofre } from "./auditoria-177/travas.mjs";

const TITULOS = ["Sessão e passkey", "OAuth", "Token do MCP", "IDOR", "Espelho", "Upload malicioso", "CSP e artefato", "Força bruta", "Prompt injection pelo conector"];
const cofre = novoCofre();
const dizer = (t) => console.log(cofre.redigir(t)), errar = (t) => console.error(cofre.redigir(t));
const aviso = (t) => dizer(`… ${t}`);

/** Cadastra pela tela. `r` é o registro da conta: vira "pode existir" ANTES do toque que envia o cadastro. */
async function criarConta(r, { convite, url, janela }) {
  const { conta } = r, { c } = conta;
  await ligarAutenticador(c);
  await conta.ritmo.reservar({ tentativas: 3, pedidos: 3 }); // prévia do convite, opções e registro
  await c.abrir(convite.link);
  if (!(await c.esperar("document.querySelector('.en-casca .cad-form')", 20_000))) throw new Error(`conta ${r.nome}: o convite não abriu (${(await c.texto()).replace(/\s+/g, " ").slice(0, 160)})`);
  await cadastrarPeloConvite(c, { nome: r.nome, sobrenome: "Fictícia", email: convite.email, esperaRobo: janela ? 180_000 : 45_000, antesDeEnviar: () => { r.estado = "pode existir"; r.enviadoEm = Date.now(); } })
    .catch((e) => { throw new Error(`conta ${r.nome}: ${e.message}`); });
  conta.trocarSessao((await conta.cookieDoChrome())?.value);
  if (!conta.cookie) throw new Error(`conta ${r.nome}: a conta foi criada, mas o navegador ficou sem o cookie da sessão`);
  r.estado = "criada"; cofre.guardar(conta.cookie);
  const eu = await conta.api("GET", "/api/account");
  conta.id = eu.data?.account?.id;
  if (!conta.id) throw new Error(`conta ${r.nome}: a sessão nova não abre a conta (${eu.status})`);
}

async function main() {
  let alvo, seg;
  try { alvo = lerArgs(process.argv.slice(2)); if (!alvo.ensaio) seg = lerSegredos(process.env, alvo); }
  catch (e) { errar(`✖ ${e.message}`); return 2; }
  const { url, staging } = alvo, comChaveDaProducao = !!seg?.tokenProducao, access = seg?.access ?? {};
  const rel = new Relator(cofre.redigir), listas = exigidas({ ensaio: alvo.ensaio, staging, previa: !!seg?.preview }), its = TITULOS.map((t, i) => rel.item(i + 1, t, listas[i]));
  const ritmo = new Ritmo({ aviso: (s) => aviso(`esperando ${s} s para não gastar o limite de /auth antes da hora`) });
  const trava = novaTrava(), reqCru = criarCliente(url, access, cofre), req = trava.fn(reqCru);
  const registros = []; let servidor, bancoDoEnsaio = false, comecou = false, comoStaging = false, clienteOAuth = false, fim;

  /** Limpa, relata e devolve o código de saída. Uma vez só, venha do fim normal, de um erro ou de um sinal. */
  const encerrar = (sinal) => (fim ??= (async () => {
    for (const r of registros) if (r.estado !== "não criada") r.conta = foraDaTrava(r, { c: r.cru, req: reqCru });
    const ligarExecutor = async () => { if (alvo.ensaio && !comoStaging && servidor) { await servidor.parar(); servidor = await subirComoStaging({ porta: alvo.porta }); } }; // sem ele o ensaio não apagaria nada (503)
    const f = await limparContas(registros, { antesDeApagar: () => ligarExecutor().catch((e) => errar(`✖ ${e.message}`)) });
    for (const r of registros) await r.cru.fechar().catch(() => {});
    if (servidor) await servidor.parar();
    if (bancoDoEnsaio) { apagarBanco(); f.linhas.push(`ensaio: ${servidor ? "servidor parado e " : ""}banco local apagado, com tudo o que havia nele`); }
    if (clienteOAuth && staging) f.linhas.push(`o cliente OAuth "aud177", ${f.semConexaoViva ? "sem conexão viva (lista conferida)" : "e NÃO deu para confirmar que ficou sem conexão viva"}; pelo código, o app o apaga sozinho depois de 30 dias parado`);
    if (comChaveDaProducao) f.linhas.push("FALTA VOCÊ: revogue agora a chave da PRODUÇÃO usada no item 3 (na produção, em Conta). O script não chama a produção");
    if (!registros.length) f.linhas.push("nenhuma conta chegou a ser criada");
    dizer(rel.texto());
    dizer(`\nTabela para docs/auditoria-piloto.md:\n\n${rel.tabela()}`);
    dizer(`\nO que ficou:\n${f.linhas.map((s) => `- ${s}`).join("\n")}`);
    const codigo = sinal ? 130 : rel.codigo({ sobrou: f.sobrou });
    if (alvo.json) { writeFileSync(alvo.json, cofre.redigir(JSON.stringify({ alvo: url, codigo, interrompido: sinal ?? null, itens: rel.itens.map((i) => ({ ...i, resultado: rel.statusDoItem(i.n), faltam: rel.faltam(i.n) })), sobrou: f.sobrou, oQueFicou: f.linhas }, null, 2)) + "\n"); dizer(`\nJSON em ${alvo.json}`); }
    const ressalva = rel.itens.some((i) => /ressalva/i.test(rel.statusDoItem(i.n))) ? "; há ressalvas acima, que não são prova" : "";
    dizer(`\nSaída ${codigo}: ${{ 0: `nada falhou nem faltou do que dá para fazer aqui${ressalva}`, 1: "há falha", 3: "há item incompleto", 4: "tudo feito, mas sobrou algo criado (acima)", 130: `interrompido por ${sinal}` }[codigo]}`);
    return codigo;
  })());

  let sinais = 0;
  const aoSinal = async (sinal) => {
    if (++sinais > 1) { errar(`✖ ${sinal} de novo: saindo sem terminar a limpeza. Podem ter ficado: ${registros.filter((r) => r.estado !== "não criada").map((r) => `${r.nome} (${r.estado})`).join(", ") || "nenhuma conta"}${comChaveDaProducao ? "; revogue a chave da produção" : ""}`); process.exit(130); }
    if (fim) return aviso(`${sinal}: a limpeza já está em curso; de novo para sair na hora`);
    aviso(`${sinal}: parei o ataque; apagando as contas criadas (pode levar 1 ou 2 minutos; de novo para sair na hora)`);
    trava.fechar();
    for (const it of its) it.naoExec(`interrompido por ${sinal}`);
    await trava.quieta();
    process.exit(await encerrar(sinal).catch((e) => { errar(`✖ a limpeza falhou: ${e.message}`); return 130; }));
  };
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => void aoSinal(s));
  for (const s of ["uncaughtException", "unhandledRejection"]) process.on(s, (e) => { errar(`✖ ${e?.stack ?? e}`); if (!fim) void aoSinal(s); });
  for (const saida of [process.stdout, process.stderr]) saida.on("error", () => {}); // terminal fechado (SIGHUP): a limpeza segue

  try {
    if (alvo.ensaio) { aviso("subindo o app local com login"); bancoDoEnsaio = true; servidor = await subirServidor({ porta: alvo.porta, cofre }).catch((e) => { bancoDoEnsaio = !/já está em uso/.test(e.message); throw e; }); }
    else cofre.guardar(...Object.values(access), seg.tokenProducao, ...seg.contas.flatMap((c) => [c.codigo, c.codigo.replace(/-/g, ""), c.email]));
    const problema = conferirAmbiente((await req("GET", "/api/health").catch(() => null))?.data, alvo.ambienteEsperado);
    const recusar = async (motivo) => { errar(`✖ ${motivo}`); if (servidor) { await servidor.parar(); apagarBanco(); } return 2; };
    if (problema) return await recusar(problema);
    dizer(`Ataque controlado da #177 contra ${url} (${alvo.ambienteEsperado ?? "local"})`);
    if (comChaveDaProducao) aviso("você passou uma chave da PRODUÇÃO: ela só serve de prova se estiver ativa lá; no fim, revogue");
    comecou = true;
    if (alvo.ensaio) { aviso("dono fictício, 2ª passkey e os dois convites"); seg = { contas: await gerarConvites({ ...servidor, req, ritmo }) }; cofre.guardar(...seg.contas.map((c) => c.codigo)); }

    await ritmo.reservar({ tentativas: 2, pedidos: 2 }); // os DOIS convites, antes da primeira conta
    const conviteErrado = await conferirConvites(req, seg.contas);
    if (conviteErrado) return await recusar(conviteErrado);

    for (const [i, nome] of ["Ana", "Bia"].entries()) {
      aviso(`conta ${nome} pelo convite, com passkey`);
      const cru = await abrirChrome({ janela: alvo.janela, ...(Object.keys(access).length ? { soNaOrigem: { origem: url, cabecalhos: access } } : {}) });
      const r = { nome, estado: "não criada", enviadoEm: 0, cru, conta: new Conta({ nome, c: trava.objeto(cru), req, ritmo, url }) };
      registros.push(r);
      await criarConta(r, { convite: seg.contas[i], url, janela: alvo.janela });
    }
    const [A, B] = registros.map((r) => r.conta), a = await semear(A, MARCA_A, false), b = await semear(B, MARCA_B, true);
    const ctx = { A, B, a, b, req, ritmo, cofre, aviso, url, staging, rotas: routeSignatures(), tokenProducao: seg.tokenProducao, preview: seg.preview, esperaRobo: alvo.janela ? 180_000 : 45_000 };
    aviso("itens 1 a 7 e 9");
    await item1(its[0], ctx);
    const cid = await item2(its[1], ctx);
    if (cid) { clienteOAuth = true; ctx.soLeitura = await tokenSoLeitura(ctx, cid).catch(() => undefined); }
    await item3(its[2], ctx); await item4(its[3], ctx); await item5(its[4], ctx); await item6(its[5], ctx); await item7(its[6], ctx); await item9(its[8], ctx);
    await item1Vencido(its[0], ctx);
    aviso("item 8 (por último: gasta o limite de tentativas)");
    await item8(its[7], ctx);
    if (alvo.ensaio) { // a rota do espelho só existe com ENVIRONMENT=staging; o executor de exclusão sobe ligado, para a limpeza ir até o fim
      aviso("o mesmo banco com ENVIRONMENT=staging, para o espelho");
      await servidor.parar(); servidor = null; servidor = await subirComoStaging({ porta: alvo.porta }); comoStaging = true;
      await item5(its[4], { ...ctx, staging: true, onde: "servidor local com ENVIRONMENT=staging" });
    }
  } catch (e) {
    errar(`✖ parou no meio: ${e.message}`);
    for (const [i, it] of its.entries()) if (rel.faltam(i + 1).length) it.naoExec(`${comecou ? "parou no meio" : "não começou"}: ${e.message}`);
  }
  return encerrar();
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(await main());
