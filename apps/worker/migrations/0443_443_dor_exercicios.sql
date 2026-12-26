-- #443 Exercícios que a pessoa apontou na dor: ids do catálogo (JSON), à parte do texto livre de `context` (que passa pelo filtro
-- de dado pessoal). Só acrescenta a coluna; NULL = nenhum. A linha é da conta (user_id) e sai junto com ela e no export.
ALTER TABLE pain ADD COLUMN exercicios TEXT CHECK (exercicios IS NULL OR json_valid(exercicios));
