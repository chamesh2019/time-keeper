import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { addTask, getAgenda, listTasks, updateTask } from "./db";
import type { Env } from "./types";

const TaskStatusSchema = z.enum(["not_started", "in_progress", "blocked", "done"]);

export function createMcpServer(env: Env): McpServer {
  const server = new McpServer({
    name: "time-keeper",
    version: "0.1.0",
  });

  server.tool(
    "add_task",
    "Add a new task or assignment with a due date and smallest physical first step.",
    {
      title: z.string().min(1),
      due_at: z.string().describe("UTC ISO 8601 timestamp, e.g. 2026-12-20T18:30:00Z"),
      course: z.string().optional(),
      notes: z.string().optional(),
      first_step: z.string().optional().describe("Smallest physical first action to start"),
      start_by: z.string().optional().describe("UTC ISO 8601 timestamp"),
      est_minutes: z.number().int().positive().optional(),
    },
    async (args) => {
      const task = await addTask(env.DB, args);
      return {
        content: [{ type: "text", text: JSON.stringify(task, null, 2) }],
      };
    }
  );

  server.tool(
    "list_tasks",
    "List tasks, optionally filtered by status or course.",
    {
      status: TaskStatusSchema.optional(),
      course: z.string().optional(),
      include_done: z.boolean().optional(),
    },
    async (args) => {
      const tasks = await listTasks(env.DB, args);
      return {
        content: [{ type: "text", text: JSON.stringify(tasks, null, 2) }],
      };
    }
  );

  server.tool(
    "update_task",
    "Update a task's status, notes, first_step, time spent, or acknowledge it.",
    {
      id: z.number().int().positive(),
      title: z.string().min(1).optional(),
      course: z.string().optional(),
      notes: z.string().optional(),
      first_step: z.string().optional(),
      status: TaskStatusSchema.optional(),
      due_at: z.string().optional(),
      start_by: z.string().optional(),
      est_minutes: z.number().int().positive().optional(),
      actual_minutes: z.number().int().nonnegative().optional(),
      acknowledged: z.boolean().optional(),
    },
    async (args) => {
      const task = await updateTask(env.DB, args);
      if (!task) {
        return {
          isError: true,
          content: [{ type: "text", text: `Task ${args.id} not found` }],
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify(task, null, 2) }],
      };
    }
  );

  server.tool(
    "get_agenda",
    "Get the top upcoming active tasks with days remaining and first steps.",
    {
      limit: z.number().int().positive().max(20).optional(),
    },
    async ({ limit }) => {
      const agenda = await getAgenda(env.DB, limit ?? 5);
      return {
        content: [{ type: "text", text: JSON.stringify(agenda, null, 2) }],
      };
    }
  );

  return server;
}

export async function handleMcpRequest(request: Request, env: Env): Promise<Response> {
  const server = createMcpServer(env);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
