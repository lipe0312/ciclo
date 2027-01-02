# Esquema do export (`ciclo-export-1`)

O arquivo de **Exportar meus dados** (`GET /api/account/export`, só a própria conta). É um JSON aberto, para a pessoa ler ou levar a outro serviço (LGPD art. 18, II e V; `docs/18-direitos-do-titular.md` §3.2 e §3.5). Exemplos com dados fictícios.

## O que não vai no arquivo

- **Arquivos de mídia** (fotos, vídeos): o JSON traz só os metadados. Os arquivos são pedidos pelo canal do titular e saem em até 15 dias.
- **Segredos de entrada** e identificadores internos: listados em "Fora do arquivo", abaixo.

## Convenções

- As chaves são, em geral, o nome da tabela do banco, com uma **lista de linhas** e um campo por coluna. `user` e `profile` são um objeto só (ou `null`).
- Datas: `AAAA-MM-DD`. Instantes: milissegundos desde 1970 (UTC), menos `exportadoEm` e `aceito_em_utc` (ISO 8601). Sim/não: `0` ou `1`.
- Campo que é JSON no banco sai como texto JSON (`profile.data`, `items`, `plan`, `payload` etc.).
- A coluna `user_id` não se repete nas linhas: é a própria conta.

```json
{ "formato": "ciclo-export-1", "exportadoEm": "2026-12-22T12:00:00.000Z",
  "user": { "name": "Ana", "peso_kg": 70 },
  "consent": [{ "item": "termos", "acao": "aceito", "versao": "2026-11-14", "hash": "…", "controle": "cadastro", "aceito_em_utc": "2026-12-01T10:00:00Z" }],
  "medicao_detalhada": [{ "dia": "2026-12-20", "tela": "hoje", "contagem": 3, "segundos": 40 }],
  "medicao_do_dia": [{ "dia": "2026-12-22", "evento": "tela_vista", "chave": "hoje", "eventos": 2 }] }
```

## Chaves

| Chave | O que é |
|---|---|
| `formato`, `exportadoEm` | Versão do esquema e quando o arquivo foi gerado |
| `user` | Cadastro: e-mail, nome, sexo, nascimento, altura, peso, papel, fase do piloto, autorização do espelho de testes, marca de revisão por idade (`em_revisao`), bloqueio a pedido (`bloqueado_ate`, `bloqueio_renovado`, `bloqueio_aviso`), a data de uma exclusão desfeita (`exclusao_nao_antes`, até ela passar) e datas |
| `consent` | Cada aceite e revogação: `item` (documento), `acao`, `versao`, `hash` do texto, `controle`, data |
| `profile` | Perfil de treino atual (`data`) |
| `profile_history` | Versões do perfil de treino |
| `medicao_detalhada` | Medição de uso detalhada da conta (só se aceita): dia, tela, vezes e segundos; a rotina apaga o que passa de 90 dias |
| `medicao_do_dia` | Contagem de uso dos dias ainda não somados: dia, evento, chave e vezes; a rotina soma sem pessoa e apaga |
| `pedido_titular` | Seus pedidos de exclusão (conta ou categoria): estado, datas, o que foi contado e conferido, e se veio do app ou do contato (`origem`, `prova`, `recebido_em`, `respondido_em`). Sem o código de consulta |
| `revisao_decisoes` | Conta em revisão por idade (#565): cada abertura e decisão sobre você (ação e data), sem quem decidiu |
| `pedidos_pelo_contato` | O que o contato pediu em seu nome (#621): apagar, bloquear, renovar, desfazer ou responder a você (`acao`, `pedido`), com a data e o tipo da prova de identidade, sem quem abriu |
| `gym`, `gym_weekday` | Academias e o lugar de cada dia |
| `week_plan`, `day_plan`, `day_override` | Semanas, dias planejados e ajustes |
| `session`, `set_log`, `exercise_skip`, `rest_timer`, `cardio_log` | Treinos, séries, exercícios pulados, descanso e cardio |
| `exercicio_personalizado` | Exercícios criados pela pessoa |
| `attendance`, `checkin`, `checkout`, `pain`, `measurement` | Presença, diário do dia, dores e medidas |
| `food_log`, `food_item`, `meal_template`, `food_nao_comi`, `diet_target_history` | Comida, alimentos, modelos, "não comi" e metas |
| `porcao_pessoal`, `porcao_cache`, `porcao_sombra` | Porções aprendidas e a comparação delas |
| `health_exam` | Exames: resumo e, enquanto não apagado, o texto |
| `media` | Fotos e vídeos (só metadados) |
| `plan_edit`, `inbox` | Edições do treino e pedidos à IA |
| `conversa`, `conversa_msg`, `chat_proposta`, `rotina_chat` | Conversas do Chat, propostas e rotinas |
| `claude_memory`, `claude_heartbeat`, `busca` | Memória da IA, último contato e a cópia de texto usada na busca |
| `chave_ia`, `chave_ia_uso`, `chave_ia_evento`, `chave_ia_chamada` | Chave própria de IA: metadados, gasto e trilha |
| `mcp_token`, `mcp_previa` | Conexões de IA e prévias (com o resultado confirmado) |
| `sessions`, `passkeys`, `recovery_codes`, `user_google` | Aparelhos conectados, passkeys, códigos de recuperação (só datas) e o Google |
| `push_subscription` | Quando o aviso no aparelho foi ligado |
| `reminder_state`, `ui_pref`, `rate_limit`, `conta_versao` | Lembretes, preferências de tela, contadores de uso e versão da conta |
| `envio_unico` | Hora de cada envio dos últimos 30 dias em 9 tipos de registro (comida, água, cardio, dor, pedido, refeição salva, edição do treino, memória e mídia) e o id do que foi criado, quando há. Evita gravar em dobro; a linha fica até vencer mesmo se o registro for apagado antes |
| `categoria_corte` | Quando você apagou cada categoria de dados (só a categoria e a hora), para um aparelho sem internet não a trazer de volta. Sai com a conta |
| `conta_evento` | Registro de segurança dos últimos 180 dias: entradas (certas e sem sucesso), passkeys, Google, códigos novos, saídas, exportações, conectores de IA, reset de acesso, pedidos de exclusão ou bloqueio e troca de e-mail. Com `dia`, a linha é uma soma daquele dia (`vezes`): tentativas sem sucesso ou eventos iguais além de 50 em 24 h. `por` = `administracao` quando foi ela |
| `invites`, `admin_log` | Só na conta de administração: convites e registro. E-mail e nome só aparecem no convite para ela mesma |
| `espelho_token`, `espelho_uso`, `espelho_conta` | Espelho de testes, se autorizado |

## Fora do arquivo

A decisão de cada tabela e coluna fica em `EXPORT_TABELAS` (`apps/worker/src/db.ts`); tabela ou coluna nova sem decisão quebra o teste.

| Fica de fora | Motivo |
|---|---|
| tabelas `auth_challenge`, `oauth_code`, `oauth_code_usado` | Segredos de entrada de vida curta (desafio de passkey, código de autorização) |
| `chave_ia.ciphertext`, `chave_ia.iv`, `chave_ia.dek_cifrada` | A chave de API e a cifra dela |
| `mcp_token.hash`, `mcp_token.refresh_hash`, `mcp_previa.token_hash`, `espelho_token.hash`, `sessions.id_hash`, `recovery_codes.code_hash`, `invites.code_hash` | Hash de um segredo que autentica |
| `passkeys.public_key` | Material de autenticação |
| `push_subscription.endpoint`, `push_subscription.p256dh`, `push_subscription.auth` | Quem os tem pode mandar notificação para o aparelho |
| `pedido_titular.codigo` | Código de consulta do pedido: quem o tem consulta o estado sem entrar |
| `pedido_titular.tentativas`, `pedido_titular.reservado_ate`, `pedido_titular.desfazendo` | Controle interno da rotina que apaga |
| tabela `entrada_falha_dia` | Não tem ligação com conta: só o total por dia das entradas sem sucesso em que não se sabe a conta |
| tabelas `espelho_token_apagado`, `pedido_titular_total` | Não têm ligação com a conta: o hash de um token aleatório de conta já apagada (30 dias) e o número de exclusões por mês |
| `consent.ip_hash` | HMAC do IP, pseudônimo usado só como prova do aceite |
| `invites.created_by`, `invites.used_by` | Identificador de conta |
| `media.r2_key` | Caminho interno do arquivo |
| `profile_history.id`, `set_log.id`, `consent.id`, `porcao_sombra.id`, `chave_ia_evento.id`, `chave_ia_chamada.id`, `admin_log.id`, `conta_evento.id`, `espelho_uso.id` | Número interno da linha |
| `envio_unico.chave`, `envio_unico.impressao` | Códigos calculados (hash) da chave do envio e do registro ou arquivo, sem o conteúdo: só servem para reconhecer o reenvio |
| `profile_history.rascunho` | Marca interna: versão gravada durante os Primeiros passos |
| `profile.corrigido` | Marca interna: quando peso, altura e idade foram corrigidos, para uma escrita antiga não trazer o erro de volta |

A medição de uso não tem a coluna da conta: o app acha as linhas por um código calculado (HMAC), que não sai no arquivo. A contagem agregada, sem pessoa, não entra.

## Correção de erro

Peso, altura e nascimento corrigidos como erro ("era um erro") também mudam no perfil de treino e no histórico. **Limite:** troca só o trecho contíguo mais recente do histórico com o valor errado; o mesmo valor num trecho anterior fica, porque pode ter sido real. Outro aparelho aberto e desatualizado pode gravar o valor antigo de novo.
