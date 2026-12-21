// #401 Gera apps/web/src/lib/onda/molas.css a partir de packages/core/src/molas.ts (as molas do kit em linear()).
// Rodar depois de mudar uma mola: `node scripts/molas.mjs`. O teste apps/web/test/onda-401.test.ts falha se o arquivo ficar velho.
import { writeFileSync } from "node:fs";
import { cssMolas } from "../packages/core/src/molas.ts";

const css = cssMolas();
writeFileSync(new URL("../apps/web/src/lib/onda/molas.css", import.meta.url), css);
console.log("molas.css", css.length, "bytes");
