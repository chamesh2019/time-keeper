-- Initial schema for Task Memory + Focus System
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  course TEXT,
  notes TEXT,
  first_step TEXT,
  status TEXT NOT NULL DEFAULT 'not_started',   -- not_started | in_progress | blocked | done
  due_at TEXT NOT NULL,                         -- UTC ISO string
  start_by TEXT,                                -- UTC ISO string
  est_minutes INTEGER,
  actual_minutes INTEGER NOT NULL DEFAULT 0,
  acknowledged_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  fire_at TEXT NOT NULL,                        -- UTC ISO string
  sent_at TEXT,
  acked_at TEXT
);

CREATE TABLE IF NOT EXISTS gate_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host TEXT NOT NULL,
  reason TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(status, due_at);
CREATE INDEX IF NOT EXISTS idx_reminders_pending ON reminders(fire_at, sent_at);
