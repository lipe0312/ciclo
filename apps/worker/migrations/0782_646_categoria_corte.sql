-- #646 Quando a pessoa apagou cada categoria (a hora exata da confirmação, no relógio do servidor). Uma escrita feita antes disso, que
-- ainda esperava na fila de outro aparelho, não traz o dado de volta. Só a categoria e a hora: nada do que foi apagado.
-- Sai com a conta. O registro do pedido (pedido_titular) não serve: depois de comprovado ele guarda só o dia, e some em 90 dias.
CREATE TABLE categoria_corte (
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  categoria TEXT NOT NULL CHECK (categoria IN ('treinos', 'comida', 'dores', 'exames', 'medidas', 'diario', 'midia', 'conversas_ia', 'academias')),
  em INTEGER NOT NULL,
  PRIMARY KEY (user_id, categoria)
) WITHOUT ROWID;
