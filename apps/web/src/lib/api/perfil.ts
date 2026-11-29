import { api, flush } from "./index.ts";

let escritaPerfil: Promise<unknown> = Promise.resolve();

// O Worker grava o perfil inteiro: uma escrita deste aparelho deve ler o resultado da anterior.
export function serializarPerfil<T>(enviar: () => Promise<T>): Promise<T> {
  const escrita = escritaPerfil.then(enviar);
  escritaPerfil = escrita.catch(() => {});
  return escrita;
}

/** Espera as escritas e a fila antigas; quem chama decide o que mostrar se não houver resposta. */
export async function patchPerfilConfirmado(data: Record<string, unknown>): Promise<void> {
  await escritaPerfil;
  await flush();
  const resposta = await api<{ ok: boolean }>("PATCH", "/api/profile", { data });
  if (!resposta?.ok) throw new Error("Perfil sem confirmação");
}
