export interface Env {
  DB: D1Database;
  TIMEZONE: string;
  NTFY_URL: string;
  NTFY_TOPIC?: string;
  API_TOKEN?: string;
  OAUTH_KV: KVNamespace;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  ALLOWED_GOOGLE_EMAIL?: string;
  OAUTH_ADMIN_TOKEN?: string;
  OAUTH_PROVIDER: import("@cloudflare/workers-oauth-provider").OAuthHelpers;
}

export type TaskStatus = "not_started" | "in_progress" | "blocked" | "done";

export interface Task {
  id: number;
  title: string;
  course: string | null;
  notes: string | null;
  first_step: string | null;
  status: TaskStatus;
  due_at: string;
  start_by: string | null;
  est_minutes: number | null;
  actual_minutes: number;
  acknowledged_at: string | null;
  created_at: string;
}

export interface Reminder {
  id: number;
  task_id: number;
  fire_at: string;
  sent_at: string | null;
  acked_at: string | null;
}
