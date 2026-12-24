# ADR-0021 · Licença do código: PolyForm Noncommercial 1.0.0

**Status:** aceito (issue #374, decisão N9 do `docs/15` §11.1; escolha delegada pelo dono em 2026-12-11) · **Data:** 2026-12-12 · Não é parecer de advogado: a escolha exata vai para a lista de perguntas futuras (`docs/legal/README.md`).

## Contexto
O repositório é público e estava sob **MIT**, que deixa qualquer pessoa copiar, alterar e **vender** o código, até uma cópia exata. O dono quer duas coisas ao mesmo tempo: manter o código **visível para auditoria** (o argumento "confira o código" da Política e da página Segurança) e **impedir uso comercial** sem a autorização dele. O código já tem direito autoral desde que foi escrito (Lei 9.609/1998); falta só dizer o que os outros podem fazer com ele.

## Opções comparadas
| Opção | Código visível | Uso comercial por terceiros | Vira "open source" (OSI)? | Texto padrão e pronto | Contra |
|---|---|---|---|---|---|
| **MIT** (hoje) | sim | livre, inclusive revender | sim | sim | é justamente o que o dono não quer |
| **PolyForm Noncommercial 1.0.0** | sim | **proibido** (só uso não comercial, pessoal, ensino, pesquisa e organizações sem fins lucrativos) | não | sim, curto (15 seções), com SPDX `PolyForm-Noncommercial-1.0.0` | quem quiser usar no trabalho precisa pedir licença ao dono |
| **Business Source License 1.1** | sim | proibido até a "data de mudança" (no máximo 4 anos); **depois vira outra licença aberta** (ex.: GPL) | não | é um modelo com parâmetros (uso adicional permitido, data de mudança, licença final) que o dono teria de preencher | a conversão automática dá de graça, no futuro, o que o dono quer proteger; mais parâmetros, mais chance de erro sem advogado |
| **Repositório privado** | **não** | ninguém vê | não se aplica | não se aplica | perde a auditoria pública; as versões já publicadas sob MIT **continuam MIT** para sempre; a CI e os agentes precisam de acesso |

## Decisão
**PolyForm Noncommercial 1.0.0.** É a recomendação do `docs/15` §11.1 (opção b) e esta ADR **não encontrou impedimento nas dependências listadas** (sem parecer de advogado; Lei 9.609/1998 e Lei 9.279/1996 citadas aqui **não foram conferidas** em fonte primária):

- **Dependências de runtime** (preact, leaflet, pdfjs-dist e o que o app embute) têm licença permissiva (MIT, BSD-2-Clause, Apache-2.0, ISC) e **não** exigem que o app use a mesma licença; só pedem que os avisos delas sejam mantidos (`THIRD_PARTY.md`, `apps/web/src/lib/ui/lucide/LICENSE`, `apps/web/public/fonts/OFL.txt`). Nenhuma de runtime é GPL/AGPL (a ideia vinda do MyFit foi só conceito, nenhum código copiado). Conferido em `THIRD_PARTY.md` na #374.
- **Exceção nas dependências de desenvolvimento:** o `package-lock.json` traz binários opcionais do `sharp` (`@img/sharp-libvips-*`) sob **LGPL-3.0-or-later**. Eles **não** entram no app, no Worker nem no `dist/` (ferramenta de build/imagens, opcional por plataforma). Quem **redistribuir um ambiente de desenvolvimento** com esses binários deve cumprir a LGPL deles (avisos e troca da biblioteca); isso **não muda** a licença do código do Ciclo. Sem parecer de advogado.
- **Dados e imagens de terceiros** (free-exercise-db, TACO, OpenStreetMap) seguem as licenças próprias, listadas lá; a PolyForm vale só para o **código do Ciclo**, não para o que é de outros.
- **Exceção de 2026-12-24 (#675):** o motor das animações, `scripts/animacoes/motor/`, sai sob **GPL-3.0-or-later**. Ele roda dentro do Blender e usa a API `bpy`, e a Blender Foundation pede licença compatível com a GPL para scripts publicados (regra lida em trechos de busca; a página oficial devolveu 403). O motor fica só no Mac do dono, não entra no app nem no Worker, e conversa com o resto por arquivos (JSON e PNG). O dono aprovou em 2026-12-24.
- **Texto oficial completo** no `LICENSE`, sem alteração, precedido da linha `Required Notice: Copyright (c) 2026 lipe0312` (é o formato que a própria licença prevê na seção "Notices"). O identificador `lipe0312` (nome de usuário do GitHub, já público; o dono confirma que quer usá-lo como titular)  no repositório; **nenhum e-mail ou nome civil** entra no arquivo.
- **`license`** do `package.json` da raiz e dos quatro workspaces: `PolyForm-Noncommercial-1.0.0` (identificador SPDX). Todos os pacotes seguem `private: true`; nada é publicado no npm.
- **Aviso no `README.md`:** a mudança vale **daqui para a frente**; versões já publicadas sob MIT continuam MIT para quem as obteve.

## Consequências
- **Bom:** o código continua público para auditoria; uso comercial por terceiros fica proibido sem autorização; o texto é padrão, curto e conhecido, sem parâmetros para errar.
- **Honesto:** isso **não é open source** no sentido da OSI e quem copiou uma versão antiga sob MIT pode continuar usando aquela versão. A licença não impede cópia que ninguém vê nem prova que o código foi copiado: o registro no INPI (`docs/legal/inpi.md`) ajuda a provar autoria e data.
- **Contribuições:** o projeto é do dono; hoje não aceita código de terceiros. Se isso mudar, será preciso um acordo de contribuição antes (outra ADR).
- **Uso pelos convidados do piloto:** usar o app hospedado pelo dono **não** é licenciar o código; os Termos cobrem o serviço. A licença trata só de quem copia o código.
- **Se o dono quiser outra licença no futuro:** nova ADR; a mudança também só vale daqui para a frente.
