// #171 "Versão no ar": o commit que o servidor diz estar rodando (/api/health), com link para o GitHub. Usado na página
// pública #seguranca e em Mais > Sobre. O /api/health é público e não traz nada de conta (só versão e ambiente).
import { useEffect, useState } from "preact/hooks";
import { SERVER } from "../../lib/api/index.ts";
import { REPO } from "./textos.ts";

export interface Versao { sha: string | null; curto: string; url: string | null }
const SHA = /^[0-9a-f]{7,40}$/i;
/** O servidor devolve o commit (o deploy pelo CI injeta). Fora isso ("dev", "test") não há commit nem link. */
export function versaoNoAr(v: unknown): Versao {
  const t = typeof v === "string" ? v.trim() : "";
  if (SHA.test(t)) { const sha = t.toLowerCase(); return { sha, curto: sha.slice(0, 7), url: `${REPO}/commit/${sha}` }; }
  return { sha: null, curto: t.slice(0, 20) || "desconhecida", url: null };
}
/** Texto do ambiente a partir do /api/health. */
export function ambienteTxt(ambiente: unknown, v: Versao): string {
  if (ambiente === "staging") return "Testes (staging): dados de teste, não são os de verdade";
  if (ambiente === "tunel") return "Túnel de testes: dados locais fictícios";
  return v.sha ? "Produção" : "Local (desenvolvimento)";
}

export type EstadoSaude = { tipo: "carregando" } | { tipo: "demo" } | { tipo: "erro" } | { tipo: "ok"; versao: Versao; ambiente: string };

export function useSaude(): { estado: EstadoSaude; recarregar: () => void } {
  const [estado, setEstado] = useState<EstadoSaude>(SERVER ? { tipo: "carregando" } : { tipo: "demo" });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!SERVER) return;
    let vivo = true;
    fetch("/api/health", { credentials: "same-origin" }).then((r) => r.json()).then((h: { version?: unknown; ambiente?: unknown }) => {
      const versao = versaoNoAr(h.version);
      if (vivo) setEstado({ tipo: "ok", versao, ambiente: ambienteTxt(h.ambiente, versao) });
    }).catch(() => { if (vivo) setEstado({ tipo: "erro" }); });
    return () => { vivo = false; };
  }, [n]);
  return { estado, recarregar: () => { setEstado({ tipo: "carregando" }); setN((x) => x + 1); } };
}

/** "Versão no ar: a1b2c3d" (link) ou o motivo de não haver. */
export function VersaoLinha({ estado, recarregar }: { estado: EstadoSaude; recarregar: () => void }) {
  if (estado.tipo === "carregando") return <p class="small sub" aria-busy="true">Lendo a versão no ar…</p>;
  if (estado.tipo === "demo") return <p class="small">Versão no ar: demonstração, sem servidor neste modo.</p>;
  if (estado.tipo === "erro") return <p class="small">Não deu para ler a versão no ar agora. Os dados do aparelho continuam valendo. <button type="button" class="link44" onClick={recarregar}>Tentar de novo</button></p>;
  const { versao } = estado;
  return <p class="small">Versão no ar: {versao.url
    ? <a class="link44 mono" href={versao.url} target="_blank" rel="noopener noreferrer" aria-label={`Versão no ar ${versao.curto}, abrir o commit no GitHub`}>{versao.curto}</a>
    : <span class="mono">{versao.curto}</span>}{!versao.url && <span class="sub"> (sem commit: versão de desenvolvimento)</span>}</p>;
}
