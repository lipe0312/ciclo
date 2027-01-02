// #177 Passkey de verdade no Chrome do CDP: autenticador virtual, assinatura avulsa e o cadastro pelo convite na tela do app.
// Usado pelos roteiros e2e do convite (e2e-cenario.mjs) e pelo ataque controlado (auditoria-177.mjs).

/** Liga um autenticador virtual (Face ID sempre aceito) nesta página. Devolve o id, para `desligarAutenticador`. */
export async function ligarAutenticador(c) {
  await c.send("WebAuthn.enable", {});
  const r = await c.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  return r.result?.authenticatorId;
}
export const desligarAutenticador = (c, authenticatorId) => c.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });

/** Preenche um campo controlado pelo Preact. false = o campo não existe. */
export const escrever = (c, seletor, valor) => c.ev(`(() => { const el = document.querySelector(${JSON.stringify(seletor)}); if (!el) return false;
    const set = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set; set.call(el, ${JSON.stringify(valor)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);

const visivel = async (c) => (await c.texto()).replace(/\s+/g, " ").slice(0, 200);
const pronto = (rotulo) => `[...document.querySelectorAll('#app button')].some((b) => !b.disabled && b.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(rotulo)}))`;

/** Marca o que cada passo do aceite pedir, até "Como você quer entrar?" (o e2e confere os passos um a um com o `passarAceite` dele). */
export async function aceitarTudo(c) {
  for (let i = 0; i < 8; i++) {
    if (await c.esperar("document.body.innerText.includes('Como você quer entrar?')", 400)) return;
    const h1 = await c.ev("document.querySelector('#app h1')?.textContent ?? ''");
    await c.ev("[...document.querySelectorAll('#app input[type=checkbox]')].forEach((i) => { if (!i.checked) i.click(); })");
    if (await c.ev("!!document.querySelector('.cad-seg')")) await c.clicar("Agora não", ".cad-seg");
    await c.clicar("Continuar");
    if (!(await c.esperar(`document.querySelector('#app h1')?.textContent !== ${JSON.stringify(h1)}`, 6000))) throw new Error(`o aceite parou em "${h1}"`);
  }
  if (!(await c.esperar("document.body.innerText.includes('Como você quer entrar?')", 2000))) throw new Error("não chegou ao passo de entrar");
}

/** Com o convite aberto na tela: aceita, preenche, passa o aceite e cria a passkey, até os códigos de recuperação (que nunca vão no erro).
 *  `antesDeEnviar` roda logo antes do toque que cria a conta: dali em diante ela PODE existir, mesmo que a tela seguinte não apareça.
 *  `esperaRobo`: com a verificação contra robôs ligada, o botão só libera depois dela. Nada aqui a contorna: se ela não passar, é erro. */
export async function cadastrarPeloConvite(c, { nome, sobrenome, email, aceitar = aceitarTudo, esperaRobo = 10_000, antesDeEnviar = () => {} }) {
  await c.clicar("Aceitar o convite");
  if (nome && !(await escrever(c, "#cad-nome", nome))) throw new Error("sem o campo Nome");
  if (!(await escrever(c, "#cad-sobre", sobrenome)) || !(await escrever(c, "#cad-email", email))) throw new Error("não deu para preencher o cadastro");
  await c.clicar("Continuar");
  await aceitar(c);
  if (!(await c.esperar(pronto("Criar conta com Face ID"), esperaRobo))) throw new Error(`"Criar conta com Face ID" não liberou em ${esperaRobo / 1000} s (verificação contra robôs?)`);
  antesDeEnviar();
  await c.clicar("Criar conta com Face ID");
  if (!(await c.esperar("document.querySelector('.codigos')", 15_000))) throw new Error(`os códigos de recuperação não apareceram em 15 s: a conta pode ou não ter sido criada (${await visivel(c)})`);
}

/** Entra pela tela com a passkey do aparelho. Se o servidor pedir a verificação contra robôs, espera ela liberar o botão e toca de novo. */
export async function entrarPelaTela(c, url, { esperaRobo = 10_000 } = {}) {
  await c.abrir("about:blank"); await c.abrir(`${url}/#entrar`);
  const fora = "!location.hash.startsWith('#entrar')";
  for (let vez = 0; vez < 2; vez++) {
    if (!(await c.esperar(pronto("Entrar com Face ID"), Math.max(15_000, esperaRobo)))) throw new Error(`"Entrar com Face ID" não liberou (${await visivel(c)})`);
    await c.clicar("Entrar com Face ID");
    if (await c.esperar(fora, 8000)) return;
  }
  throw new Error(`não entrou (${await visivel(c)})`);
}

/** Só a assinatura da passkey ("create" ou "get") para as `options` do servidor, sem mandar nada: quem chama escolhe onde e quantas vezes usar.
 *  A página precisa ser do app (a API responde com CSP sandbox, e ali não há passkey). */
export async function assinar(c, tipo, options) {
  const r = await c.ev(`(async (tipo, op) => {
    const d = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0));
    const e = (b) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '') : null);
    const ids = (l) => (l ?? []).map((x) => ({ ...x, id: d(x.id) }));
    const publicKey = { ...op, challenge: d(op.challenge), ...(tipo === 'create' ? { user: { ...op.user, id: d(op.user.id) }, excludeCredentials: ids(op.excludeCredentials) } : { allowCredentials: ids(op.allowCredentials) }) };
    try {
      const k = await navigator.credentials[tipo]({ publicKey }), r = k.response;
      return { id: k.id, type: k.type, response: tipo === 'create' ? { clientDataJSON: e(r.clientDataJSON), attestationObject: e(r.attestationObject), transports: r.getTransports?.() ?? [] }
        : { clientDataJSON: e(r.clientDataJSON), authenticatorData: e(r.authenticatorData), signature: e(r.signature), userHandle: e(r.userHandle) } };
    } catch (x) { return { erro: x.name }; }
  })(${JSON.stringify(tipo)}, ${JSON.stringify(options)})`);
  if (!r || r.erro) throw new Error(`a passkey não assinou (${r?.erro ?? "sem resposta"})`);
  return r;
}
