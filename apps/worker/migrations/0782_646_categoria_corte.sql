-- #646 Quando a pessoa apagou cada categoria (a hora exata da confirmação, no relógio do servidor). Uma escrita feita antes disso, que
-- ainda esperava na fila de outro aparelho, não traz o dado de volta. Só a categoria e a hora: nada do que foi apagado.
-- Sai com a conta. O registro do pedido (pedido_titular) não serve: depois de comprovado ele guarda só o dia, e some em 90 dias.
CREATE TABLE categoria_corte (
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  categoria TEXT NOT NULL CHECK (categoria IN ('treinos', 'comida', 'dores', 'exames', 'medidas', 'diario', 'midia', 'conversas_ia', 'academias')),
  em INTEGER NOT NULL,
  PRIMARY KEY (user_id, categoria)
) WITHOUT ROWID;

-- O que já tinha sido apagado antes desta tabela: só o pedido que apagou mesmo (`contagens` é gravada no lote que apaga). O que foi desfeito,
-- expirou ou falhou sem apagar não entra; o que ainda vai apagar grava o corte no próprio lote. Do comprovado só se sabe o dia: vale o
-- começo dele, que nunca barra o que foi registrado depois.
INSERT INTO categoria_corte (user_id, categoria, em)
  SELECT p.user_id, p.categoria, MAX(p.executar_em) FROM pedido_titular p JOIN user u ON u.id = p.user_id
  WHERE p.tipo = 'eliminar_categoria' AND p.contagens IS NOT NULL AND p.executar_em IS NOT NULL
  GROUP BY p.user_id, p.categoria;
