import type { Env } from "./types";

interface PendingReminderRow {
  reminder_id: number;
  task_id: number;
  title: string;
  first_step: string | null;
  due_at: string;
}

export async function processDueReminders(env: Env, nowMs = Date.now()): Promise<number> {
  if (!env.NTFY_TOPIC) {
    return 0;
  }

  const nowIso = new Date(nowMs).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT r.id AS reminder_id, t.id AS task_id, t.title, t.first_step, t.due_at
     FROM reminders r
     JOIN tasks t ON t.id = r.task_id
     WHERE r.sent_at IS NULL
       AND r.fire_at <= ?
       AND t.status != 'done'
     ORDER BY r.fire_at ASC
     LIMIT 20`
  )
    .bind(nowIso)
    .all<PendingReminderRow>();

  let sentCount = 0;
  const baseUrl = env.NTFY_URL.replace(/\/$/, "");

  for (const row of results) {
    const body = row.first_step
      ? `First step: ${row.first_step}\nDue: ${row.due_at}`
      : `Due: ${row.due_at}`;

    const res = await fetch(`${baseUrl}/${encodeURIComponent(env.NTFY_TOPIC)}`, {
      method: "POST",
      headers: {
        Title: `Task: ${row.title}`,
        Tags: "alarm_clock",
      },
      body,
    });

    if (res.ok) {
      await env.DB.prepare(`UPDATE reminders SET sent_at = ? WHERE id = ?`)
        .bind(nowIso, row.reminder_id)
        .run();
      sentCount++;
    }
  }

  return sentCount;
}
