// #378 O que as telas Privacidade e Medição leem e mandam: GET /api/account/consents, aceitar a medição detalhada e retirar um item.
// A regra é do core (o servidor decide); aqui só o pedido e o estado da tela.
import { useEffect, useState } from "preact/hooks";
import type { Consequencia, ItemConsent } from "@ciclo/core/consentimento";
import { pedeControlador } from "@ciclo/core/textos-vigentes";
import { buscarControlador, completo } from "../legal/controlador-do-aceite.tsx";
import { HttpError, api } from "../../lib/api/index.ts";
import { antesDeLigar, definirDetalhado } from "../../lib/uso.ts";
import { comFaceId, erroPasskey } from "../entrar/webauthn.ts";
import { faltaPasskey } from "../entrar/aceite-google.tsx";
import { dia, versaoBR } from "./comum.tsx";

export interface ItemTela {
  item: ItemConsent; rotulo: string; doc: string | null; vigente: boolean; revogavel: boolean; consequencia?: Consequencia; aoLigar?: string;
  caixa?: string; versaoVigente: string;
  /** #633 só para aceite: a frase marcada (null = não dá para provar qual foi) e a versão do texto que ele mostrava. */
  fraseAceita?: string | null; versaoDoTexto?: string | null; versaoAceita: string | null; estado: "nunca" | "aceito" | "revogado"; aceitoEm: string | null; revogadoEm: string | null;
}

/** Aceito na versão que está valendo agora. */
export const aceitoAgora = (i: ItemTela) => i.estado === "aceito" && i.versaoAceita === i.versaoVigente;
const data = (iso: string | null) => (iso ? dia(Date.parse(iso)) : "");
/** "Aceito em 12 de dez. de 2026 · versão 12/12/2026" (ou retirado, ou ainda não). */
export function situacao(i: ItemTela): string {
  if (i.estado === "aceito") return `Aceito em ${data(i.aceitoEm)} · versão ${versaoBR(i.versaoAceita ?? "")}`;
  if (i.estado === "revogado") return `Retirado em ${data(i.revogadoEm)} · você tinha aceitado a versão ${versaoBR(i.versaoAceita ?? "")}`;
  return `Ainda não aceito · versão atual ${versaoBR(i.versaoVigente)}`;
}
const soVigentes = (v: unknown): ItemTela[] => (Array.isArray(v) ? (v as ItemTela[]).filter((i) => i?.vigente === true) : []);
const codigo = (e: unknown) => (e instanceof HttpError ? (e.data as { code?: string } | null)?.code : undefined);
const falha = (e: unknown) => (e instanceof HttpError ? e.message : "Sem conexão: nada mudou. Tente de novo.");

export function useConsentimentos() {
  const [itens, setItens] = useState<ItemTela[] | null>(null); // só o que está em vigor
  const [erroCarga, setErroCarga] = useState<"offline" | "erro" | null>(null); // sem conexão não é erro do servidor
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [semPasskey, setSemPasskey] = useState<"unico" | "perdida" | null>(null); // #642 retirar o Google sem a passkey à mão

  const carregar = async () => {
    setErroCarga(null);
    try { setItens(soVigentes((await api<{ itens?: unknown }>("GET", "/api/account/consents")).itens)); }
    catch (e) { setErroCarga(e instanceof HttpError ? "erro" : "offline"); }
  };
  useEffect(() => { void carregar(); }, []);

  /** Liga a medição detalhada: a versão mostrada vai junto (mudou no meio = 409, nada gravado). */
  const ligarDetalhada = async (i: ItemTela) => {
    if (ocupado) return;
    setOcupado(true); setAviso("");
    try {
      // #633 aceite de texto publicado: sem quem responde pelos dados, nada é ligado
      if (pedeControlador("medicao") && !completo(await buscarControlador())) { setAviso("Não deu para carregar quem responde pelos seus dados: nada foi ligado. Ligue de novo para tentar."); return; }
      antesDeLigar();
      await api("POST", "/api/account/consent", { itens: { medicao_detalhada: true }, controle: "privacidade", versoes: { medicao_detalhada: i.versaoVigente } });
      definirDetalhado(true);
      await carregar();
    } catch (e) {
      if (codigo(e) === "versao_mudou") { await carregar(); setAviso("O texto mudou enquanto você lia. Leia de novo antes de ligar."); }
      else setAviso(falha(e));
    } finally { setOcupado(false); }
  };

  /** Retira o aceite. `confirmar` só depois de a pessoa ver a consequência (o servidor exige para o que bloqueia a conta). */
  const retirar = async (i: ItemTela, confirmar = false): Promise<boolean> => {
    if (ocupado) return false;
    setOcupado(true); setAviso(""); setSemPasskey(null);
    const google = i.item === "transferencia_google"; // #642 desconecta um jeito de entrar: pede o Face ID
    const pedir = () => api<{ itens?: unknown }>("POST", "/api/account/consent/revogar", { itens: { [i.item]: true }, controle: "privacidade", ...(confirmar ? { confirmar: true } : {}) });
    try {
      const r = await (google ? comFaceId(pedir) : pedir());
      if (i.item === "medicao_detalhada") definirDetalhado(false);
      setItens(soVigentes(r.itens));
      return true;
    } catch (e) { if (google) setSemPasskey(faltaPasskey(e)); setAviso(google ? erroPasskey(e) : falha(e)); return false; }
    finally { setOcupado(false); }
  };

  return { itens, erroCarga, aviso, ocupado, semPasskey, passkeyCriada: () => { setSemPasskey(null); setAviso(""); }, carregar, ligarDetalhada, retirar };
}
export type Consentimentos = ReturnType<typeof useConsentimentos>;
