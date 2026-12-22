# Esquema do export (`ciclo-export-1`)

O arquivo de **Exportar meus dados** (`GET /api/account/export`, só a própria conta). É um JSON aberto, para a pessoa ler ou levar a outro serviço (LGPD art. 18, II e V; `docs/18-direitos-do-titular.md` §3.2 e §3.5). Exemplos com dados fictícios.

## Convenções

- Cada chave é o nome da tabela do banco e traz uma **lista de linhas**, com um campo por coluna. `user` e `profile` são um objeto só (ou `null`).
- Datas: `AAAA-MM-DD`. Instantes: milissegundos desde 1970 (UTC), menos `exportadoEm` e `aceito_em_utc` (ISO 8601). Sim/não: `0` ou `1`.
- Campo que é JSON no banco sai como texto JSON (`profile.data`, `items`, `plan`, `payload` etc.).
- Mídia sai só como **metadados**; os arquivos não vão no JSON.
- **Segredo nunca sai:** chaves de API, hashes de token, de sessão e de código, chaves de passkey, endereço e chaves do aviso no aparelho, desafios de entrada, o HMAC do IP e o pseudônimo da medição.
- Campo novo pode aparecer sem mudar o `formato`; o nome `ciclo-export-1` muda só se um campo mudar de sentido ou sair.

```json
{ "formato": "ciclo-export-1", "exportadoEm": "2026-12-22T12:00:00.000Z",
  "user": { "name": "Ana", "peso_kg": 70 },
  "consent": [{ "item": "termos", "acao": "aceito", "versao": "2026-11-14", "hash": "…", "controle": "cadastro", "aceito_em_utc": "2026-12-01T10:00:00Z" }],
  "medicao_detalhada": [{ "dia": "2026-12-20", "tela": "hoje", "contagem": 3, "segundos": 40 }] }
```

## Chaves

| Chave | O que é |
|---|---|
| `formato`, `exportadoEm` | Versão do esquema e quando o arquivo foi gerado |
| `user` | Cadastro: e-mail, nome, sexo, nascimento, altura, peso, papel, datas |
| `consent` | Cada aceite e revogação: `item` (documento), `acao`, `versao`, `hash` do texto, `controle`, data |
| `profile` | Perfil de treino atual (`data`) |
| `profile_history` | Versões anteriores do perfil de treino (um valor corrigido como erro não fica aqui) |
| `medicao_detalhada` | Medição de uso detalhada da conta (só se aceita): dia, tela, vezes e segundos; guardada até 90 dias |
| `gym`, `gym_weekday` | Academias e o lugar de cada dia |
| `week_plan`, `day_plan`, `day_override` | Semanas, dias planejados e ajustes |
| `session`, `set_log`, `exercise_skip`, `rest_timer`, `cardio_log` | Treinos, séries, trocas puladas, descanso e cardio |
| `exercicio_personalizado` | Exercícios criados pela pessoa |
| `attendance`, `checkin`, `checkout`, `pain`, `measurement` | Presença, diário do dia, dores e medidas |
| `food_log`, `food_item`, `meal_template`, `food_nao_comi`, `diet_target_history` | Comida, alimentos, modelos, "não comi" e metas |
| `porcao_pessoal`, `porcao_cache`, `porcao_sombra` | Porções aprendidas e a comparação delas |
| `health_exam` | Exames: resumo e, enquanto não apagado, o texto |
| `media` | Fotos e vídeos (só metadados) |
| `plan_edit`, `inbox` | Edições do treino e pedidos à IA |
| `conversa`, `conversa_msg`, `chat_proposta`, `rotina_chat` | Conversas do Chat, propostas e rotinas |
| `claude_memory`, `claude_heartbeat`, `busca` | Memória da IA, último contato e a cópia de texto usada na busca |
| `chave_ia`, `chave_ia_uso`, `chave_ia_evento`, `chave_ia_chamada` | Chave própria de IA: metadados, gasto e trilha (nunca a chave) |
| `mcp_token`, `mcp_previa` | Conexões de IA (sem o token) e prévias |
| `sessions`, `passkeys`, `recovery_codes`, `user_google` | Aparelhos conectados, passkeys e códigos (só datas e apelidos) e o Google |
| `push_subscription` | Quando o aviso no aparelho foi ligado |
| `reminder_state`, `ui_pref`, `rate_limit`, `conta_versao` | Lembretes, preferências de tela, contadores de uso e versão da conta |
| `invites`, `admin_log` | Só na conta de administração: convites e registro |
| `espelho_token`, `espelho_uso`, `espelho_conta` | Só no ambiente de testes com espelho autorizado |

Fora do arquivo, por serem segredo de entrada: as tabelas `auth_challenge`, `oauth_code` e `oauth_code_usado`. A decisão de cada tabela fica em `EXPORT_TABELAS` (`apps/worker/src/db.ts`).
