// #416 Mapa de dor: nome escrito e busca por nome popular (docs/design/decisao-componentes.md §4.1 passo 5 e §4.2). TS puro.
import { PAIN_REGIONS, REGION_BY_ID } from "./catalog.ts";
import type { GrupoDor, PainRegion, VistaDor } from "./catalog.ts";
import { norm } from "./search.ts";

export const DOR_BUSCA_MAX = 6;

/** "Panturrilha · lado direito" (o lado vai depois do nome: evita "panturrilha direito"). Sem lado: o nome; id fora da lista: null. */
export function nomeDor(id: string): string | null {
  if (!Object.hasOwn(REGION_BY_ID, id)) return null;
  const r = REGION_BY_ID[id];
  return r.lado ? `${r.nome} · ${r.lado === "e" ? "lado esquerdo" : "lado direito"}` : r.nm;
}

export interface ResultadoDor {
  /** Prefixo do id ("panturrilha", "ombro"); cervical e lombar: o próprio id. */
  base: string;
  nome: string;
  tipo: PainRegion["tipo"];
  grupo: GrupoDor;
  vistas: VistaDor[];
  /** Tem lado esquerdo e direito ("Esq." e "Dir."); falso = só "Marcar". */
  lado: boolean;
  /** Ids gravados em `pain.region`: [esquerdo, direito] ou o único. */
  ids: string[];
}

// Uma entrada por nome (os dois lados juntos): é o que a busca e a Lista mostram.
const ENTRADAS: { r: PainRegion; palheiro: string; nome: string }[] = [];
const vistos = new Set<string>();
for (const r of PAIN_REGIONS) {
  const chave = `${r.tipo}:${r.nome}`;
  if (vistos.has(chave)) continue;
  vistos.add(chave);
  ENTRADAS.push({ r, nome: norm(r.nome), palheiro: norm([r.nome, ...r.sinonimos].join(" ")) });
}

/** Minúsculas, sem acento, cada palavra precisa aparecer no nome ou nos sinônimos (ordem livre). Nome que começa com o texto vem antes. Até 6. */
export function buscarDor(texto: string): ResultadoDor[] {
  const q = norm(String(texto ?? "")), palavras = q.split(/\s+/).filter(Boolean);
  if (!palavras.length) return [];
  const achou = ENTRADAS.filter((e) => palavras.every((p) => e.palheiro.includes(p)));
  const primeiro = achou.filter((e) => e.nome.startsWith(q)), resto = achou.filter((e) => !e.nome.startsWith(q));
  return [...primeiro, ...resto].slice(0, DOR_BUSCA_MAX).map(({ r }) => ({
    base: r.base, nome: r.nome, tipo: r.tipo, grupo: r.grupo, vistas: r.vistas, lado: r.lado != null,
    ids: PAIN_REGIONS.filter((x) => x.tipo === r.tipo && x.nome === r.nome).map((x) => x.id),
  }));
}
