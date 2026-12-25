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

function Valor({ nome, v, meta }: { nome: string; v: number | null; meta: number | null }) {
  return <span class="cm-mac-par">{nome} {v == null ? <><b aria-hidden="true">—</b><span class="sr">sem o dado</span></> : <><b>{g1(v)}</b> g</>}{meta != null && <span> de {fmt(meta)} g</span>}</span>;
}

/** A linha "Carboidrato 42 g · Gordura 3,3 g". `parcial` = algum registro sem o dado: a soma é só do que tem (o dia está incompleto). */
export function LinhaMacros({ carb, gord, parcial = false, comMeta = false, cls = "" }: { carb: number | null; gord: number | null; parcial?: boolean; comMeta?: boolean; cls?: string }) {
  const m = comMeta ? metasDaPessoa() : { carb: null, gord: null };
  return <p class={`cm-mac small num${cls ? ` ${cls}` : ""}`}>
    <Valor nome="Carboidrato" v={carb} meta={m.carb} /><span class="cm-mac-sep" aria-hidden="true"> · </span><span class="sr">, </span><Valor nome="Gordura" v={gord} meta={m.gord} />
    {parcial && <span class="cm-mac-inc"><span aria-hidden="true"> · </span>incompleto<span class="sr">: há registros sem esses valores</span></span>}
  </p>;
}
