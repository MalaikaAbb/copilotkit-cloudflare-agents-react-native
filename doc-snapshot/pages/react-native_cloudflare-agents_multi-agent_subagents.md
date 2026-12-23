# Sub-Agents

> Decompose work across multiple specialized agents with a visible delegation log.

<!-- interactive demo: subagents -->

## What is this? [#what-is-this]

Sub-agents are the canonical multi-agent pattern: a top-level
**supervisor** LLM orchestrates one or more specialized **sub-agents**
by exposing each of them as a tool. The supervisor decides what to
delegate, the sub-agents do their narrow job, and their results flow
back up to the supervisor's next step.

This is fundamentally the same shape as tool-calling, but each "tool"
is itself a full-blown agent with its own system prompt and (often) its
own tools, memory, and model.

## When should I use this? [#when-should-i-use-this]

Reach for sub-agents when a task has distinct specialized sub-tasks
that each benefit from their own focus:

- **Research → Write → Critique** pipelines, where each stage needs a
  different system prompt and temperature.
- **Router + specialists**, where one agent classifies the request and
  dispatches to the right expert.
- **Divide-and-conquer**, for any problem that fits cleanly into parallel
  or sequential sub-problems.

The example below uses the Research → Write → Critique shape as the
canonical example.

## Setting up sub-agents [#setting-up-sub-agents]

<Steps>
  <Step>
    ### Install the Cloudflare Agents AG-UI adapter

    ```bash
    npm install agents @ag-ui/cloudflare-agents ai
    ```

  </Step>
  <Step>
    ### Give the supervisor one tool per sub-agent

    In the showcase, each sub-agent is one AI SDK `generateText` call with its
    own system prompt, run from inside a server tool of the supervisor. The
    supervisor's instructions decide the order. Every delegation is an
    ordinary tool call, so the adapter streams the `TOOL_CALL_*` events the UI
    renders its per-delegation cards from, and the sub-agent's text comes back
    as the tool's result.

    Each delegation also appends an entry to the `delegations` slot of shared
    state with `this.setState()`, which streams a `STATE_SNAPSHOT` as the tool
    finishes, so the UI's delegation log fills in while the supervisor is
    still running. The Durable Object keeps the log, so it is still there when
    the user comes back to the thread.

  </Step>
</Steps>

<Callout type="info" title="Pass the run's abort signal on">
  The tool's `execute` receives the run's `abortSignal`. Hand it to the
  sub-agent's `generateText`, so stopping the run in the UI stops the
  sub-agent's model call too.
</Callout>

Define one agent per role, each with its own system prompt:

```typescript title="src/agent/prompts.ts"
export const SUBAGENT_SYSTEM_PROMPTS = {
  research_agent:
    "You are a research sub-agent. Given a topic, produce a concise bulleted list of 3-5 key facts. No preamble, no closing.",
  writing_agent:
    "You are a writing sub-agent. Given a brief and optional source facts, produce a polished 1-paragraph draft. Be clear and concrete. No preamble.",
  critique_agent:
    "You are an editorial critique sub-agent. Given a draft, give 2-3 crisp, actionable critiques. No preamble.",
} as const;
```

Each sub-agent is an isolated agent call with its own model, system
prompt, and optional tools. They don't share memory or tools with the
supervisor; the supervisor only ever sees what the sub-agent returns.

Keep sub-agent system prompts narrow and focused. The point of this pattern
is that each one does one thing well. If a sub-agent needs to know
the whole user context to do its job, that's a signal the boundary is
wrong.

## Exposing sub-agents as tools [#exposing-sub-agents-as-tools]

The supervisor delegates by calling tools. Each delegation tool is a thin
wrapper around a specialized agent call that:

1. Runs the sub-agent on the supplied `task` string.
2. Records the delegation into a `delegations` slot in [shared agent
   state](/react-native/cloudflare-agents/shared-state) (so the UI can render a live log). In the Built-in Agent
   example, the tool code below does not write this entry. The agent
   loop writes it: after each delegation tool result, the loop emits a
   `STATE_DELTA` event that sets `/delegations`.
3. Returns the sub-agent's final message as the tool result, which the
   supervisor sees on its next turn.

```typescript title="src/agent/tools.ts"
/** Result text of a sub-agent call whose model request failed. */
export const SUBAGENT_FAILURE_PREFIX = "Sub-agent call failed";

type SubagentName = keyof typeof SUBAGENT_SYSTEM_PROMPTS;

interface Delegation {
  id: string;
  sub_agent: SubagentName;
  task: string;
  status: "completed" | "failed";
  result: string;
}

/**
 * One sub-agent: a single model call with its own system prompt. The
 * delegation lands in `state.delegations`, which the sub-agents page renders
 * as a live log.
 */
function subagentTool(
  name: SubagentName,
  description: string,
  model: () => LanguageModel,
  providerOptions: Parameters<typeof generateText>[0]["providerOptions"],
  state: StateAccess,
) {
  return tool({
    description,
    inputSchema: z.object({
      task: z.string().describe("The brief to hand off."),
    }),
    execute: async ({ task }, { abortSignal }) => {
      let delegation: Delegation;
      try {
        const { text } = await generateText({
          model: model(),
          system: SUBAGENT_SYSTEM_PROMPTS[name],
          prompt: task,
          providerOptions,
          abortSignal,
        });
        delegation = {
          id: crypto.randomUUID(),
          sub_agent: name,
          task,
          status: "completed",
          result: text.trim() || "(sub-agent returned no content)",
        };
      } catch (error) {
        const kind = error instanceof Error ? error.name : "Error";
        delegation = {
          id: crypto.randomUUID(),
          sub_agent: name,
          task,
          status: "failed",
          result: `${SUBAGENT_FAILURE_PREFIX} (${kind}).`,
        };
      }
      const previous = state.get().delegations;
      update(state, {
        delegations: [...(Array.isArray(previous) ? previous : []), delegation],
      });
      return delegation.result;
    },
  });
}

    research_agent: subagentTool(
      "research_agent",
      "Delegate a research task to the research sub-agent. Use for gathering facts, background, definitions, statistics. Returns a bulleted list of key facts.",
      model,
      providerOptions,
      state,
    ),
    writing_agent: subagentTool(
      "writing_agent",
      "Delegate a drafting task to the writing sub-agent. Use for producing a polished paragraph, draft, or summary. Pass relevant facts inside `task`.",
      model,
      providerOptions,
      state,
    ),
    critique_agent: subagentTool(
      "critique_agent",
      "Delegate a critique task to the critique sub-agent. Use for reviewing a draft and suggesting concrete improvements.",
      model,
      providerOptions,
      state,
    ),
```

If the excerpt uses a header-forwarding helper, such as `forwardingFetch` or `HeaderForwardingMiddleware`, leave it out of your app. The showcase uses it only to send request headers to its test server.

This is where CopilotKit's shared-state channel earns its keep: the
supervisor's tool calls mutate `delegations` as they happen, and the
frontend renders every new entry live.

<Callout type="warn">
  Give every delegation a stable `id` and merge new entries by that `id`. The
  client sends its copy of shared state back as run input on every run. A slot
  that appends everything it receives, such as a LangGraph
  `Annotated[list, operator.add]` reducer, adds those entries again. Then the
  log doubles when a thread continues. The LangGraph excerpt above uses
  `operator.add`, so in your app, write a reducer that merges by `id`.
</Callout>

## Rendering a live delegation log [#rendering-a-live-delegation-log]

On the frontend, the delegation log is a reactive render of the
`delegations` slot.

To stream each sub-agent's output token by token inside its log entry, see
[State streaming](/react-native/cloudflare-agents/shared-state/streaming).

The log grows in real time as the supervisor delegates. The user sees each
step while it happens, not a long spinner.
