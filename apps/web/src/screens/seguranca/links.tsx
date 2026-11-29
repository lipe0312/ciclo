// #171 Lista de links para arquivos do repositório no GitHub (os caminhos existem: conferido em test/seguranca-171.test.ts).
import { REPO_ARQUIVO } from "./textos.ts";
import type { Link } from "./textos.ts";

export const Links = ({ itens }: { itens: Link[] }) =>
  <ul class="seg-links">{itens.map((l) => <li key={l.caminho}><a class="link44" href={REPO_ARQUIVO(l.caminho)} target="_blank" rel="noopener noreferrer">{l.nm}</a></li>)}</ul>;
