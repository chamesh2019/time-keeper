import type { Task, TaskStatus } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export interface AddTaskInput {
  title: string;
  due_at: string;
  course?: string;
  notes?: string;
  first_step?: string;
  start_by?: string;
  est_minutes?: number;
}

export interface UpdateTaskInput {
  id: number;
  title?: string;
  course?: string;
  notes?: string;
  first_step?: string;
  status?: TaskStatus;
  due_at?: string;
  start_by?: string;
  est_minutes?: number;
  actual_minutes?: number;
  acknowledged?: boolean;
}

export interface AgendaItem extends Task {
  days_left: number;
}

/**
 * Computes backwards reminder timestamps (T-14d, T-7d, T-3d, T-1d, T-3h)
 * that are still in the future relative to `nowMs`.
 */
export function computeReminderTimestamps(dueAtIso: string, nowMs = Date.now()): string[] {
  const dueMs = Date.parse(dueAtIso);
  if (Number.isNaN(dueMs)) {
    throw new Error(`Invalid due_at ISO timestamp: ${dueAtIso}`);
  }

  const offsets = [14 * DAY_MS, 7 * DAY_MS, 3 * DAY_MS, 1 * DAY_MS, 3 * HOUR_MS];
  return offsets
    .map((offset) => dueMs - offset)
    .filter((ts) => ts > nowMs)
    .map((ts) => new Date(ts).toISOString());
}

/**
 * Suggests a default start_by date based on estimated effort if none was provided.
 */
export function defaultStartBy(dueAtIso: string, estMinutes?: number, nowMs = Date.now()): string {
  const dueMs = Date.parse(dueAtIso);
  const leadDays = estMinutes && estMinutes >= 180 ? 7 : 3;
  const startMs = Math.max(nowMs, dueMs - leadDays * DAY_MS);
  return new Date(startMs).toISOString();
}

export async function addTask(db: D1Database, input: AddTaskInput, nowMs = Date.now()): Promise<Task> {
  const startBy = input.start_by ?? defaultStartBy(input.due_at, input.est_minutes, nowMs);
  const result = await db
    .prepare(
      `INSERT INTO tasks (title, course, notes, first_step, due_at, start_by, est_minutes)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    )
    .bind(
      input.title,
      input.course ?? null,
      input.notes ?? null,
      input.first_step ?? null,
      input.due_at,
      startBy,
      input.est_minutes ?? null
    )
    .first<Task>();

  if (!result) {
    throw new Error("Failed to insert task");
  }

  const reminderTimes = computeReminderTimestamps(input.due_at, nowMs);
  if (reminderTimes.length > 0) {
    const stmt = db.prepare(`INSERT INTO reminders (task_id, fire_at) VALUES (?, ?)`);
    await db.batch(reminderTimes.map((fireAt) => stmt.bind(result.id, fireAt)));
  }

  return result;
}

export async function listTasks(
  db: D1Database,
  filters: { status?: TaskStatus; course?: string; include_done?: boolean } = {}
): Promise<Task[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.status) {
    clauses.push("status = ?");
    params.push(filters.status);
  } else if (!filters.include_done) {
    clauses.push("status != 'done'");
  }

  if (filters.course) {
    clauses.push("course = ?");
    params.push(filters.course);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const { results } = await db
    .prepare(`SELECT * FROM tasks ${where} ORDER BY due_at ASC`)
    .bind(...params)
    .all<Task>();

  return results;
}

export async function updateTask(db: D1Database, patch: UpdateTaskInput, nowMs = Date.now()): Promise<Task | null> {
  const fields: string[] = [];
  const params: unknown[] = [];

  const updatable: Array<[keyof UpdateTaskInput, string]> = [
    ["title", "title"],
    ["course", "course"],
    ["notes", "notes"],
    ["first_step", "first_step"],
    ["status", "status"],
    ["due_at", "due_at"],
    ["start_by", "start_by"],
    ["est_minutes", "est_minutes"],
    ["actual_minutes", "actual_minutes"],
  ];

  for (const [key, column] of updatable) {
    if (patch[key] !== undefined) {
      fields.push(`${column} = ?`);
      params.push(patch[key]);
    }
  }

  if (patch.acknowledged) {
    fields.push("acknowledged_at = ?");
    params.push(new Date(nowMs).toISOString());
  }

  if (fields.length === 0) {
    return db.prepare("SELECT * FROM tasks WHERE id = ?").bind(patch.id).first<Task>();
  }

  params.push(patch.id);
  return db
    .prepare(`UPDATE tasks SET ${fields.join(", ")} WHERE id = ? RETURNING *`)
    .bind(...params)
    .first<Task>();
}

export async function getAgenda(db: D1Database, limit = 5, nowMs = Date.now()): Promise<AgendaItem[]> {
  const { results } = await db
    .prepare(`SELECT * FROM tasks WHERE status != 'done' ORDER BY due_at ASC LIMIT ?`)
    .bind(limit)
    .all<Task>();

  return results.map((task) => ({
    ...task,
    days_left: Math.ceil((Date.parse(task.due_at) - nowMs) / DAY_MS),
  }));
}
