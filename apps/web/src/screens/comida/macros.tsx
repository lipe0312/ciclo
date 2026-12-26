// #573 Carboidrato e gordura: uma linha discreta abaixo da proteína, no cartão da refeição e no resumo do dia. Só leitura a mais:
// o kcal não muda e não sai deles. Sem o valor = "—" (registro antigo, item sem o dado), nunca zero falso. A meta é opcional e
// personalizada (Metas); a preferência "Mostrar no resumo do dia → Carboidrato e gordura" esconde a linha nos dois lugares.
import { macrosVisiveis, metasMacros } from "@ciclo/core";
import { S } from "../../lib/store/index.ts";
import { fmt } from "../../lib/util.ts";
import { preferenciasResumo } from "./medias.ts";

const g1 = (n: number) => fmt(n, Math.round(n * 10) % 10 ? 1 : 0);
/** A linha aparece? (padrão sim; a pessoa pode esconder) */
export const mostrarMacros = () => macrosVisiveis(preferenciasResumo());
/** As metas personalizadas em vigor (null = desligada: só o valor). */
export const metasDaPessoa = () => metasMacros(S.profile?.diet as { carbMeta?: unknown; gordMeta?: unknown } | undefined);

// Quebra só nos espaços entre os blocos: "Carboidrato", "85,7 g", "de 200 g", "· Gordura", "· incompleto" (cada bloco não quebra no meio).
// O cartão do resumo é estreito (176 px a 390): a linha nunca pode impor largura mínima maior que a de um bloco.
function Valor({ nome, v, meta, sep = false }: { nome: string; v: number | null; meta: number | null; sep?: boolean }) {
  return <>
    <span class="cm-mac-b">{sep && <span aria-hidden="true">· </span>}{nome}</span>{" "}
    {v == null ? <><b class="cm-mac-b" aria-hidden="true">—</b><span class="sr">sem o dado</span></> : <span class="cm-mac-b"><b>{g1(v)}</b> g</span>}
    {meta != null && <>{" "}<span class="cm-mac-b">de {fmt(meta)} g</span></>}
  </>;
}

/** A linha "Carboidrato 42 g · Gordura 3,3 g". `parcial` = algum registro sem o dado: a soma é só do que tem (o dia está incompleto). */
export function LinhaMacros({ carb, gord, parcial = false, comMeta = false, cls = "" }: { carb: number | null; gord: number | null; parcial?: boolean; comMeta?: boolean; cls?: string }) {
  const m = comMeta ? metasDaPessoa() : { carb: null, gord: null };
  return <p class={`cm-mac small num${cls ? ` ${cls}` : ""}`}>
    <Valor nome="Carboidrato" v={carb} meta={m.carb} /><span class="sr">,</span>{" "}<Valor nome="Gordura" v={gord} meta={m.gord} sep />
    {parcial && <>{" "}<span class="cm-mac-b cm-mac-inc"><span aria-hidden="true">· </span>incompleto</span><span class="sr">: há registros sem esses valores</span></>}
  </p>;
}
