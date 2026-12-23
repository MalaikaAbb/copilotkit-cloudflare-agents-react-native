# State Rendering

> Render your agent's state with your own React Native components in real time.

## What is this? [#what-is-this]

State rendering lets you build UI that reflects your agent's state in real time. As your agent works and writes to its state, your app renders those changes: progress, drafts, or intermediate results.

## When should I use this? [#when-should-i-use-this]

Use state rendering when you want to:

- Show real-time progress (for example, "Researching... 2/5 complete")
- Display drafts that update as the agent works
- Build dashboards that reflect agent state
- Render structured output outside the chat

## How it works in code [#how-it-works-in-code]

<Steps>
  <Step>
    ### The agent's state is the thread's state

    Each thread is one Durable Object, and the agent's `state` is that
    thread's AG-UI shared state. Edits the page makes with `agent.setState`
    arrive with the next run and are saved into the Durable Object, so a page
    that comes back to the thread gets the state back. Declare its starting
    value as the agent's `initialState`.

  </Step>
  <Step>
    ### The model reads it from its instructions

    `run.streamTextOptions()` adds the shared state to the instructions as
    JSON on every run, under
    `Shared state (the application shows it to the user and can change it):`,
    so the model always sees the current value, including the user's latest
    edits. Say in your instructions what each key means. Pass `state: false`
    to `run.streamTextOptions()` to leave the state out.

  </Step>
  <Step>
    ### Write state from a server tool

    A server tool writes the state with the agent's `this.setState()`. Every
    call during a run streams a `STATE_SNAPSHOT` to the page at once, so any
    component subscribed with `useAgent` re-renders while the agent is still
    running, and the Durable Object keeps the new value. The showcase hands its
    tools a small accessor over `this.state` and `this.setState()` and merges
    each write into the current state:

~~~~typescript title="tools.ts"
/** The shared state the shared agent's tools read and write. */
export type ShowcaseState = Record<string, unknown>;

/** How a tool reaches the thread's state (the agent's `state` / `setState`). */
export interface StateAccess {
  get(): ShowcaseState;
  set(state: ShowcaseState): void;
}

/** Writes `patch` over the current state. */
function update(state: StateAccess, patch: ShowcaseState): void {
  state.set({ ...state.get(), ...patch });
}
~~~~

~~~~typescript title="tools.ts"
    set_notes: tool({
      description:
        "Replace the notes array in shared state with the full updated list. Use whenever the user asks you to remember something. ALWAYS pass the FULL notes list (existing + new), not a diff. Keep each note short (< 120 chars).",
      inputSchema: z.object({
        notes: z
          .array(z.string())
          .describe("The complete updated list of short note strings."),
      }),
      execute: async ({ notes }) => {
        update(state, { notes });
        return `Notes updated. Tracking ${notes.length} note(s).`;
      },
    }),
~~~~

  </Step>
</Steps>

<Callout type="info" title="An empty state from the page means none">
  A page that sends `{}` has no state of its own yet: it is what every new
  client sends, so the thread's state comes back instead of being wiped. To
  clear the state from the page, send its empty shape, such as
  `{ notes: [] }`. The agent can always replace it with `this.setState()`.
</Callout>

1. On the backend, write the value to a key in the [agent state](/react-native/cloudflare-agents/shared-state). To stream a tool argument into a state key token by token, see [State Streaming](/react-native/cloudflare-agents/shared-state/streaming).
2. On the frontend, subscribe to the agent's state with `useAgent`. Each time the state changes, your component renders again with the latest value.
3. Read the keys from `agent.state` and render them.

```tsx title="src/ResearchProgress.tsx"
import { Text, View } from "react-native";
import { useAgent, UseAgentUpdate } from "@copilotkit/react-native/headless";

type ResearchState = {
  status?: string;
  draft?: string;
  completed?: number;
  total?: number;
};

export function ResearchProgress() {
  const { agent } = useAgent({ // [!code highlight:4]
    agentId: "researcher",
    updates: [UseAgentUpdate.OnStateChanged, UseAgentUpdate.OnRunStatusChanged],
  });
  const state = (agent.state ?? {}) as ResearchState;

  return (
    <View style={{ padding: 16, gap: 8 }} accessibilityLiveRegion="polite">
      <Text style={{ fontWeight: "600" }}>
        {state.status ?? (agent.isRunning ? "Working..." : "Idle")}
      </Text>
      <Text>
        {state.completed ?? 0} of {state.total ?? "?"} complete
      </Text>
      {state.draft ? <Text>{state.draft}</Text> : null}
    </View>
  );
}
```

`updates` picks which changes re-render the component. `OnStateChanged` fires on state changes, and `OnRunStatusChanged` fires when a run starts or ends, so `agent.isRunning` stays current. Leave `updates` out to re-render on messages too.

Render it next to your chat, under the same provider. The chat and `ResearchProgress` share one agent:

```tsx title="App.tsx"
import { View } from "react-native";
import { CopilotKitProvider } from "@copilotkit/react-native/headless";
import { CopilotChat } from "@copilotkit/react-native/components";
import { ResearchProgress } from "./src/ResearchProgress";

const runtimeUrl = "http://localhost:8200/api/copilotkit";

export default function App() {
  return (
    <CopilotKitProvider runtimeUrl={runtimeUrl}>
      <View style={{ flex: 1 }}>
        <ResearchProgress />
        <CopilotChat agentName="researcher" />
      </View>
    </CopilotKitProvider>
  );
}
```

To check it, ask the researcher agent to write a report. The status line and the counter change while the agent runs, and the draft grows as the agent updates `draft` in its state.

## Inside the chat [#inside-the-chat]

The rendered `CopilotChat` has no slot for extra content between messages. To show state inside the conversation, build your own chat and add a row for it to your `FlatList` data. See [Headless UI](/react-native/cloudflare-agents/custom-look-and-feel/headless-ui).

## Treat state as untrusted [#treat-state-as-untrusted]

Treat agent state as external data. Validate it before you use it for a privileged action, and don't put secrets in state that is streamed to the device.

<IntegrationGrid
  path="generative-ui/state-rendering"
  exclude={["agno", "agent-spec"]}
/>
