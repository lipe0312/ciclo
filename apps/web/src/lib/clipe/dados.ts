// #679 Lista dos clipes do catálogo (ADR-0023): pedida uma vez por sessão e reaproveitada. No demo, sem rede ou com erro não há
// clipe, e a tela fica como sem ele. Uma falha não fica guardada: a próxima abertura tenta de novo.
import { useEffect, useState } from "preact/hooks";
import { SERVER, apiQuieto } from "../api/index.ts";
import { saidaPendente } from "../saida/marca.ts";

export type Tema = "escuro" | "claro";
export type Arquivos = { webm?: string; mp4?: string; webp?: string };
type Midia = Record<string, Partial<Record<Tema, Arquivos>>>;
let lista: Midia | null = null, pedido: Promise<void> | null = null;

export function carregarClipes(): Promise<void> {
  if (!SERVER || saidaPendente()) return Promise.resolve();
  // quieto: um 401 aqui não leva ninguém para #entrar; a figura só não aparece
  return (pedido ??= apiQuieto<{ midia?: Midia } | null>("GET", "/api/catalogo/midia")
    .then((r) => { lista = r?.midia ?? {}; }, () => { pedido = null; }));
}

/** Só endereço da própria rota vai para a tela. */
const nosso = (u: unknown) => (typeof u === "string" && u.startsWith("/api/catalogo/midia/") ? u : undefined);

/** Os arquivos do exercício no tema, ou null. Quem não tem espaço fixo (`tardio` falso) só mostra o que já se sabia ao montar: a lista
 *  que chega depois não empurra o que a pessoa lê, e o clipe entra na próxima abertura. */
export function useArquivos(id: string, tema: Tema, tardio: boolean): Arquivos | null {
  const [aoMontar] = useState(() => lista);
  const [, forca] = useState(0);
  useEffect(() => {
    if (lista) return;
    let vivo = true;
    void carregarClipes().then(() => { if (vivo && tardio) forca((n) => n + 1); });
    return () => { vivo = false; };
  }, []);
  const a = (tardio ? lista : aoMontar)?.[id]?.[tema];
  return a ? { webm: nosso(a.webm), mp4: nosso(a.mp4), webp: nosso(a.webp) } : null;
}
