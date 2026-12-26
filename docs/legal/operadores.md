# Operadores e provedores

> **Documento interno, rascunho v1.** Não é parecer de advogado. Quem trata dado em nome do controlador (LGPD, art. 5º, VII) ou recebe dado por escolha da pessoa. **Sem dado de ninguém.** O que a pessoa lê está na [Política](privacidade.md) (seções 4 e 5); este arquivo guarda o que **o dono precisa ter em mãos**. Operador novo = este arquivo, o [registro](registro-das-operacoes.md) e a Política atualizados **antes** de ir ao ar (checklist item 13).

## 1. Cloudflare (operador do controlador, sempre)
- **O que faz:** Workers (o app e a API), D1 (banco), R2 (fotos e vídeos), Turnstile (verificação contra robôs no login). Passa por ela todo dado do app.
- **Dados:** todos os do registro, na conta Cloudflare do dono.
- **País:** fora do Brasil, inclusive EUA, e onde a Cloudflare mantém centros de dados (a lista muda; não se afirma "dados no Brasil"). Base da transferência: **consentimento específico e destacado** (art. 33, VIII).
- **Contrato (DPA):** aceito **online, pela conta**, não há assinatura nem papel. A premissa do projeto é que esse DPA **não traz as cláusulas-padrão da ANPD** (não conferida); por isso a base é o consentimento e não as cláusulas.
- **Anotar quando o dono conferir** (preencher aqui, fora de qualquer dado pessoal):

  | Campo | Valor |
  |---|---|
  | Versão ou data do DPA vigente | _a preencher pelo dono_ |
  | Data em que a conta o aceitou | _a preencher pelo dono_ |
  | Plano do D1 e dias do Time Travel (a Política diz 7) | _a preencher pelo dono_ |
  | Onde está o PDF | **fora do git**, na pasta de papéis do dono |

- **Aviso de incidente do lado deles:** o dono acompanha o e-mail da conta Cloudflare e a página de status; incidente do operador entra no [plano de incidente](plano-de-incidente.md).

## 2. Google (só login)
- **O que faz:** confirma quem é a pessoa que escolhe "Continuar com Google" (OIDC no servidor, sem script do Google na página: ADR-0017).
- **Dados:** recebemos e guardamos só o identificador (`sub`) e o e-mail do vínculo; nada de foto nem perfil.
- **País:** EUA e outros onde o Google opera. O aceite de transferência nomeia o Google; se a transferência é do controlador ou do Google fica como **[advogado]** (pergunta 10 do README).
- **Papel:** o Google é controlador do próprio login; para o app é um provedor de identidade. Termos e política do Google valem para essa parte.
- **Contrato:** termos de uso da API do Google na conta Cloudflare/Google Cloud do dono (cliente OAuth). Anotar a data do aceite quando conferir: _a preencher pelo dono_.

## 3. Provedores de IA
Dois casos, que **não** se misturam:

| Caso | Quem escolhe | Relação | País | Observação |
|---|---|---|---|---|
| **IA da pessoa** (conecta o assistente dela pelo MCP, ou cadastra a própria chave de API) | a pessoa | **direta entre a pessoa e o provedor**, com os termos dele; o app só repassa (se o servidor do app repassa o dado, a transferência pode ser do controlador, art. 33, VIII: **[advogado]**, pergunta 10) | Anthropic, OpenAI, Google Gemini, OpenRouter: EUA (OpenRouter repassa ao modelo escolhido); **DeepSeek: China** | aviso e aceite próprios **na hora de conectar**; a chave fica cifrada (ADR-0015) |
| **Chat do app com chave do controlador** (se for ligado) | o dono | provedor é **operador do controlador**, que responde por ele perante a pessoa | o do provedor escolhido | só entra com o provedor listado aqui e na Política; o dono confere os termos de uso de dado do provedor (treino de modelo desligado, retenção) **antes** de ligar |

**Pré-requisito do aceite:** nomear cada operador e país (Anthropic, OpenAI, Google, OpenRouter, DeepSeek/China, Open Food Facts, OpenStreetMap) no aceite de transferência (L-05).

**Trava do envio (#625):** todo envio passa por `apps/worker/src/terceiros.ts`, que confere o aceite **daquele operador**, vigente e não revogado, a cada chamada e sem seguir redirecionamento. Itens: IA do app em `transferencia_app_openai`, `transferencia_app_anthropic` e `transferencia_app_cloudflare`; ditado em `transferencia_voz_navegador` e `transferencia_voz_cloudflare`; `transferencia_off`; `transferencia_osm`. Item fora de vigor = recurso desligado. A IA da própria pessoa (chave ou assistente, `transferencia_ia`) continua funcionando **sem aceite próprio até o item valer; base em aberto [advogado]**: ao cadastrar a chave ou conectar, a tela só avisa o destino, o país e que vai dado de saúde, sem gravar aceite. A trava de publicação recusa IA ou ditado sem `saude_dados`, `transferencia_internacional` e texto publicado, e recusa item sem tela de pedido (porção pela Anthropic e pela Cloudflare; o Open Food Facts ganhou o pedido na hora no leitor de código de barras, #572). Os textos dos itens novos são rascunho: revisar antes de publicar. Antes de pôr `transferencia_osm` em vigor, devolver o host dos blocos do mapa ao `img-src` (`apps/web/public/_headers`).

Regra: só vai ao provedor o trecho necessário (a comida, o pedido), depois do filtro de identificadores; texto de saúde pode ir, e por isso o aceite específico.

## 4. Outros terceiros, só quando a pessoa usa a função
- **OpenStreetMap** (Nominatim pelo servidor; tiles pelo navegador): veem o texto da busca (servidor) e o IP e a área do mapa (navegador). Fora do Brasil. Uso conforme a política deles (`THIRD_PARTY.md`).
- **Ditado por voz** (só se a pessoa tocar no microfone): reconhecimento do próprio navegador, que pode mandar o áudio ao fabricante dele; ou Workers AI (Cloudflare), quando o binding `ai` estiver ligado (hoje desligado no `wrangler.jsonc`). O app não guarda o áudio.
- **Serviço de push do navegador** (lembretes opcionais): do fabricante do navegador da pessoa. O app guarda só o endereço de notificação.
- **Open Food Facts** (ADR-0014, `apps/worker/src/porcao-ia.ts`): se a TACO local não achar o alimento, o **servidor** consulta a API pública deles com o **texto do alimento** digitado (sem conta; o IP visto é o do Worker). **Esse caminho não passa pelo filtro de identificadores**: se a pessoa digitar um nome ou número no campo do alimento, ele pode seguir como termo de busca. O risco é baixo, **mas não é zero**; correção (filtrar o termo ou avisar na tela) fica como sugestão para a L-05/#218. A Política v2 (seção 4) cita o Open Food Facts e avisa que o texto não passa pelo filtro (#624). **#572 código de barras:** o servidor também consulta o Open Food Facts com **só o número do código** do produto (`apps/worker/src/alimento-codigo.ts`, `/api/v2/product/<código>.json`; hoje pela ferramenta MCP `ciclo_alimento_buscar` e pela rota `/api/food-codigo/:codigo`), pela mesma porta e com o mesmo item `transferencia_off`, que passou a dizer "o texto ou o código de barras do produto" (versão 2026-12-25, rascunho). A tela do leitor (leitura no aparelho, ADR-0025) pede o aceite na hora e nenhuma imagem da câmera sai do aparelho. O texto livre só vira código com contexto de produto (número sozinho ou com "código", "barras", EAN): telefone com DDI não vai. O "Para quê" do operador diz "recebe só o nome do alimento ou o código". O código de um produto industrializado não identifica a pessoa.

## 5. O que não existe (e não pode entrar sem passar por aqui)
Provedor de e-mail, analytics ou medição de terceiros, anúncio, rede social, SDK de terceiros no navegador. Se um deles for preciso: este arquivo, registro, Política (versão nova e novo aceite) e `revisor-lgpd`.

## Histórico
- 2026-12-23: aceite por operador, ditado também pela Cloudflare e trava única do envio (#625).
- 2026-12-22: ditado por voz, Open Food Facts na Política e a lacuna do aceite nos caminhos com chave do controlador (#624).
- 2026-12-25: o Open Food Facts recebe também o código de barras do produto (#572).
- 2026-12-12: primeira versão (#374).
