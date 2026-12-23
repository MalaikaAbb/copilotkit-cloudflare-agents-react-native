// ADDED: vendored unchanged from the CopilotKit showcase (showcase/integrations/cloudflare-agents/src/agent,
// shared tools: showcase/shared/typescript/tools). The Cloudflare pages quote excerpts of this agent code
// (src/agent/tools.ts, src/agent/a2ui.ts, agents.ts) but never give the whole of it.
/** Canonical Beautiful Chat board state; mirrors Python tools/todos.py. */
export interface BoardTodo extends Record<string, unknown> {
  id: string;
  title: string;
  description: string;
  emoji: string;
  status: "pending" | "completed";
}

/** Preserve metadata and convert legacy sales fields without storing two statuses. */
export function manageTodosImpl(todos: Record<string, unknown>[]): BoardTodo[] {
  return todos.map((todo) => {
    const status = todo.status ?? (todo.completed ? "completed" : "pending");
    if (status !== "pending" && status !== "completed") {
      throw new Error(`Unsupported todo status: ${String(status)}`);
    }
    const { completed: _completed, ...item } = todo;
    return {
      ...item,
      id: String(todo.id || crypto.randomUUID()),
      title: String(todo.title ?? todo.name ?? ""),
      description: String(todo.description ?? todo.notes ?? ""),
      emoji: String(todo.emoji ?? "🎯"),
      status,
    };
  });
}
