# Registro do programa de computador no INPI (pacote pronto, envio opcional)

> **Opcional, fica com o dono.** Nada aqui é obrigatório: o código já tem direito autoral desde que foi escrito (Lei 9.609/1998, sem registro). O registro **prova autoria e data** e reforça a licença [PolyForm Noncommercial](../adr/0021-licenca-do-codigo.md). Não protege a **ideia** (Lei 9.279/1996, art. 10) nem o **nome** (isso é registro de marca, outra etapa, depois do nome final e da D-01, fora desta issue). **Atenção:** o INPI exige, no pedido, a **Declaração de Veracidade**, que precisa ser **assinada com certificado digital ICP-Brasil** (conferir o guia básico do INPI, serviço "Programas de computador"). O pacote abaixo **não dispensa essa assinatura**: sem ela o pedido não é protocolado. Por isso o envio é opcional e só vale a pena se o dono já tiver, ou quiser obter, o certificado. Não é parecer de advogado; as leis citadas **não foram conferidas** em fonte primária. **Valor da taxa, formulário e exigências atuais: conferir no site do INPI na hora** (não fixados aqui). O pedido é online, em nome de pessoa física, sem advogado e sem cartório.

## 1. O que o INPI pede e o que preparar

| Campo do pedido | O que vai | Fonte |
|---|---|---|
| Título do programa | **Myko Health** (nome de trabalho; o nome final pode mudar, e o registro vale para a versão enviada) | README |
| Titular e autor | "[titular]": o dono preenche com os dados dele **no formulário do INPI** (nome civil e CPF **não** entram no git) | dono |
| Linguagens | TypeScript, JavaScript, SQL, HTML e CSS (Preact no front; Cloudflare Workers no servidor) | `package.json` |
| Tipo de programa | aplicativo web (PWA) e servidor | |
| Campo de aplicação | saúde e bem-estar (acompanhamento de treino e alimentação) | |
| Data de criação | data do primeiro commit do repositório; **conferir** com `git log --reverse --format=%cs \| head -1` | git |
| Versão registrada | o commit, a tag e o hash descritos abaixo | git |
| Resumo digital (hash) | o hash do código da versão (seção 2) | gerado |
| Código-fonte | o INPI aceita enviar **só o hash**, sem revelar o código (o repositório já é público, então isso é folga) | INPI (conferir) |

## 2. Como gerar o hash da versão (reproduzível)
Rode na raiz, com a árvore limpa, **no commit que vai ser registrado** (o primeiro commit com a licença nova):

```
git rev-parse HEAD                                   # id do commit
git archive --format=tar HEAD | shasum -a 512         # SHA-512 do conteúdo versionado
```

Anote os dois valores, o nome da tag (se criar uma, por exemplo `v0.1.0-polyform`) e a data. O INPI informa qual algoritmo de resumo digital aceita; se pedir outro (por exemplo SHA-256), troque `-a 512` por `-a 256`. O resultado é **determinístico**: quem repetir o comando no mesmo commit obtém o mesmo valor. **Não** guarde o valor neste arquivo antes de decidir o commit: o arquivo faz parte do conteúdo e mudaria o hash.

## 3. Passo a passo para o dono (se quiser)
1. Escolher o commit (o da `main` logo depois do merge desta issue) e rodar a seção 2.
2. Ter o **certificado digital ICP-Brasil** para assinar a Declaração de Veracidade (única assinatura de toda a papelada; **opcional**, só se o dono decidir registrar). Entrar no sistema de registro de programa de computador do INPI com o cadastro do dono, preencher a tabela da seção 1 e anexar o resumo digital.
3. Pagar a taxa (com desconto de pessoa física, se houver; conferir) e **guardar o comprovante e o certificado fora do git**.
4. Cada versão grande futura pode ganhar registro novo; não é preciso a cada commit.

## 4. O que fica fora
Registro de **marca** (classes de software e de serviços de treino e saúde): só depois do nome final. Patente: não serve para software como tal. Versões publicadas antes da troca de licença seguem **MIT**: o registro não muda isso.

## Histórico
- 2026-12-12: primeira versão (#374).
