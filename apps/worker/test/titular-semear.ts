// #618 Dados fictícios de uma conta em quase todas as tabelas (e no R2), para os testes do executor.
export function semear(env: any, uid: string, tag: string) {
  const db = env.DB.raw, run = (sql: string, ...a: unknown[]) => db.prepare(sql).run(...a);
  const perfil = JSON.stringify({ level: 1, sex: "feminino", weightKg: 71, heightCm: 170, diet: { x: tag }, saude: { x: tag }, mobility: tag, prefs: { x: tag }, avoid: [tag], barreira: "tempo", acompanhar: ["sono"], equipamentos: [tag] });
  run("INSERT INTO profile (user_id, data, updated_at) VALUES (?, ?, 1) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data", uid, perfil);
  run("INSERT INTO profile_history (user_id, data, created_at) VALUES (?, ?, 1)", uid, perfil);
  run("UPDATE user SET peso_kg = 71, altura_cm = 170 WHERE id = ?", uid);
  run("INSERT INTO gym (user_id, id, name, created_at) VALUES (?, 'g1', ?, 1)", uid, tag);
  run("INSERT INTO gym_weekday (user_id, gym_id, weekday) VALUES (?, 'g1', 'seg')", uid);
  run("INSERT INTO session (user_id, id, date, plan, started_at) VALUES (?, ?, '2026-12-01', ?, 1)", uid, `sessao-${tag}`, JSON.stringify({ name: tag }));
  run("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, created_at) VALUES (?, ?, 'x', 'ombro', 1, 10, 1)", uid, `sessao-${tag}`);
  run("INSERT INTO exercise_skip (user_id, session_id, exercise_id, reason, created_at) VALUES (?, ?, 'x', 'dor', 1)", uid, `sessao-${tag}`);
  run("INSERT INTO day_plan (user_id, date, input, plan, source, created_at) VALUES (?, '2026-12-01', '{}', '{}', 'core', 1)", uid);
  run("INSERT INTO food_log (user_id, date, raw_text, carb, fat, created_at) VALUES (?, '2026-12-01', ?, 40, 12, 1)", uid, tag);
  run("INSERT INTO diet_target_history (user_id, id, date, kcal_before, kcal_after, adjust, tdee, trend_kg_week, code, reason, created_at) VALUES (?, 'd1', '2026-12-01', 2000, 2100, 100, 2400, 0.5, 'ok', ?, 1)", uid, tag);
  run("INSERT INTO pain (user_id, region, intensity, context, exercicios, created_at) VALUES (?, 'cervical', 1, ?, ?, 1)", uid, tag, JSON.stringify([tag]));
  run("INSERT INTO health_exam (user_id, id, label, created_at, expires_at) VALUES (?, ?, ?, 1, 2)", uid, `exame-${tag}`, tag);
  run("INSERT INTO measurement (user_id, date, arm_cm, updated_at) VALUES (?, '2026-12-01', 30, 1)", uid);
  run("INSERT INTO checkin (user_id, date, sleep_h, energy, soreness, stress, food, weight_kg, note, updated_at) VALUES (?, '2026-12-01', 7, 2, 1, 2, 0, 71, ?, 1)", uid, tag);
  run("INSERT INTO media (user_id, id, kind, r2_key, mime, bytes, created_at) VALUES (?, ?, 'foto', ?, 'image/png', 3, 1)", uid, `midia-${tag}`, `u/${uid}/m1`);
  env.MEDIA.m.set(`u/${uid}/m1`, new Uint8Array([1, 2, 3]));
  run("INSERT INTO conversa (user_id, id, titulo, created_at, updated_at) VALUES (?, 'conversa-1', ?, 1, 1)", uid, tag);
  for (const [id, action] of [["p-treino", "registrar_treino"], ["p-comida", "registrar_comida"], ["p-dor", "dor"], ["p-exame", "analisar_exame"], ["p-livre", "livre"]]) {
    run("INSERT INTO inbox (user_id, id, created_at, text, action, tier) VALUES (?, ?, 1, ?, ?, 'haiku')", uid, `${tag}-${id}`, tag, action);
    run("INSERT INTO conversa_msg (user_id, conversa_id, id, papel, texto, pedido_id, created_at) VALUES (?, 'conversa-1', ?, 'usuario', ?, ?, 1)", uid, `mensagem-${id}`, tag, `${tag}-${id}`);
  }
  run("INSERT INTO envio_unico (user_id, chave, impressao, ref, criado_em) VALUES (?, ?, ?, ?, 1)", uid, tag.padEnd(64, "0"), "f".repeat(64), `ref-${tag}`);
  run("INSERT INTO claude_memory (user_id, id, fact, source, created_at, updated_at) VALUES (?, ?, ?, 'app', 1, 1)", uid, `memoria-${tag}`, tag);
}
