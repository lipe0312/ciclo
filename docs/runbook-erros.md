# Runbook: do "código ABC123" ao log

O código de 6 caracteres aparece no app quando o servidor falha (5xx). Ele acha **uma** linha no log do Worker. Nada ali identifica a pessoa (ADR-0027).

## Antes
- Anote o código, o dia e a hora aproximada, e em qual app foi: produção ou staging (faixa "AMBIENTE DE TESTES").
- O log da Cloudflare no plano grátis guarda poucos dias: procure logo.

## Log guardado (o caso normal)
1. Painel da Cloudflare → Workers & Pages → `ciclo` (produção) ou `ciclo-staging` (staging) → aba **Logs**.
2. Ajuste o período e busque `ref=ABC123`.

## Ao vivo (se a pessoa vai repetir o passo agora)
```bash
npx wrangler tail --config apps/worker/wrangler.jsonc --search ref=ABC123                  # produção
npx wrangler tail --env staging --config apps/worker/wrangler.jsonc --search ref=ABC123    # staging
```
O `tail` só mostra o que acontece enquanto está ligado.

## Ler a linha
`api /api/exames TypeError amb=producao ref=ABC123` = área, rota (o que parece id vira `:x`), classe do erro, ambiente.
- `mcp <ferramenta> /mcp <Classe>` e `oauth <rota> <Classe>`: falha no conector; o código está na mensagem que a IA ou o cliente mostrou.
- `worker /<área> <Classe>`: escapou dos módulos. `worker /<área> Http500`: um módulo devolveu o erro sem registrar.
- `cron <rotina> <Classe>` (busque `cron `): a rotina falhou; as outras rodaram. O nome está no `scheduled` de `apps/worker/src/index.ts`.
- `erro-app classe= tela= versao= plataforma=` (busque `erro-app`): defeito no aparelho, sem código. `versao` é o hash do `/assets/<nome>-<hash>.js` que o aparelho rodava.

## Tela "Não consegui montar esta tela … avise: TypeError · arquivo.js:1:2345"
É do aparelho, não do Worker. A linha diz a classe e o ponto no bundle. Gere o build do mesmo commit (`npm run build`) e abra o arquivo nessa posição (não publicamos source map).

## Depois
Reproduza com dados fictícios, escreva o teste que falha e só então corrija. Não cole no chamado nada além da linha do log.
