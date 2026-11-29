import { api, flush, HttpError, perfilDaConta } from "./index.ts";

let escritaPerfil: Promise<unknown> = Promise.resolve();

// O Worker grava o perfil inteiro: uma escrita deste aparelho deve ler o resultado da anterior.
export function serializarPerfil<T>(conta: string | null, enviar: () => Promise<T>): Promise<T> {
  const escrita = escritaPerfil.then(async () => {
    const conferir = () => {
      if (!conta || conta !== perfilDaConta.atual()) throw new HttpError("A conta mudou. Reabra o perfil.", 409, { code: "conta_mudou" });
    };
    conferir();
    const resposta = await enviar();
    conferir();
    return resposta;
  });
  escritaPerfil = escrita.catch(() => {});
  return escrita;
}

/** Espera as escritas anteriores do perfil da conta; quem chama decide o que mostrar se não houver resposta. */
export async function patchPerfilConfirmado(data: Record<string, unknown>): Promise<void> {
  const conta = perfilDaConta.atual();
  await escritaPerfil;
  await flush(conta);
  const resposta = await api<{ ok: boolean }>("PATCH", "/api/profile", { data }, undefined, conta);
  if (!resposta?.ok) throw new Error("Perfil sem confirmação");
}
