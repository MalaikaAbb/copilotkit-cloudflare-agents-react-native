# Shared State

> Create a two-way connection between your React Native UI and agent state.

## What is shared state? [#what-is-shared-state]

Shared state connects your app's UI with the agent's run. With shared state you can:

- Display the agent's current progress and intermediate results
- Update the agent's state through UI interactions
- React to state changes in real time across your app

<ImageZoom
  src="https://cdn.copilotkit.ai/docs/copilotkit/images/coagents/SharedStateCoAgents.gif"
  alt="Shared State Demo"
  width={1000}
  height={1000}
  className="rounded-lg shadow-lg border mt-0"
/>

## When should I use this? [#when-should-i-use-this]

Use shared state when you want the agent and the user to work on the same app state. The UI shows what the agent writes. The agent reads what the user changes in the UI.

<OpsPlatformCTA
  variant="inline"
  title="Building stateful agents?"
  body="Persistent threads ship with CopilotKit Intelligence on the free Developer tier."
  surface="docs_shared_state"
/>

## Reading agent state [#reading-agent-state]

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

Subscribe a component to the agent's state with `useAgent`. Each time the agent changes its state, for example from a tool call, the hook re-renders your component with the new values.

```tsx title="src/NotesCard.tsx"
import { Text, View } from "react-native";
import { useAgent, UseAgentUpdate } from "@copilotkit/react-native/headless";

type NotesState = {
  notes?: string[];
  preferences?: { tone?: string };
};

export function NotesCard() {
  const { agent } = useAgent({ // [!code highlight:4]
    agentId: "default",
    updates: [UseAgentUpdate.OnStateChanged],
  });
  const state = (agent.state ?? {}) as NotesState;

  return (
    <View style={{ padding: 16, gap: 4 }}>
      {(state.notes ?? []).map((note) => (
        <Text key={note}>• {note}</Text>
      ))}
    </View>
  );
}
```

`agent.state` is a plain object. Read it like any other React data and render the parts you care about: notes the agent wrote, structured output, progress, or anything else the agent put there.

## Writing agent state [#writing-agent-state]

The same `agent` has a `setState` method. Call it from a UI event, and the agent reads the new value on its next turn. The UI's writes steer the model.

```tsx
import { Button } from "react-native";

// In NotesCard, below the list:
<Button
  title="Prefer short answers"
  onPress={() =>
    agent.setState({
      ...state,
      preferences: { ...state.preferences, tone: "concise" },
    })
  }
/>
```

This makes shared state two-way. The UI can send the agent new inputs, such as preferences, selections, or partial work, without the chat.

The agent reads the new state on its next run. To run it right away, call `copilotkit.runAgent({ agent })` (from `useCopilotKit`) after `setState`. Running through `copilotkit` also sends your frontend tools and context with the run. To tell the model what changed, add a message first:

```tsx
const { copilotkit } = useCopilotKit();

agent.setState({ ...state, language: newLanguage });
agent.addMessage({
  id: `user-${Date.now()}`,
  role: "user",
  content: `The language has been updated to ${newLanguage}.`,
});
await copilotkit.runAgent({ agent });
```

See [Programmatic Control](/react-native/cloudflare-agents/programmatic-control) for more ways to run the agent from code.

## Rendering shared state in the UI [#rendering-shared-state-in-the-ui]

Because `agent.state` is plain React data, the UI layer is whatever you'd normally build. Nothing about it is chat-specific: `useAgent` works in any component under `CopilotKitProvider`, so you can render the state on your main screen, not just next to the chat. See **[Render agent state in your app](/react-native/cloudflare-agents/shared-state/rendering-in-app)** for the full pattern.

## Streaming partial state updates [#streaming-partial-state-updates]

By default, agent state only updates *between* backend checkpoints, so a long tool call shows up as one burst at the end. State streaming copies one tool argument into a state key while the model writes it, so the UI shows the answer token by token.

<WhenFrameworkSupports feature="shared-state-streaming">

```typescript title="src/agent/tools.ts"
  // write_document streams the document into state while the model is still
  // writing the call's arguments (shared-state-streaming).
  let documentArgs = "";

    write_document: tool({
      description:
        "Write a document for the user. Call this whenever the user asks you to write, draft, or revise any piece of text (a poem, email, essay, summary, etc.). Pass the FULL content as a single string in the `document` argument — the document lives in shared state and the UI renders it live; never paste it into a chat message.",
      inputSchema: z.object({
        document: z
          .string()
          .describe("The full document content as a single string."),
      }),
      onInputStart: () => {
        documentArgs = "";
      },
      // The document reaches the page as the model writes it, not only once
      // the call is complete.
      onInputDelta: async ({ inputTextDelta }) => {
        documentArgs += inputTextDelta;
        const { value } = await parsePartialJson(documentArgs);
        const document = (value as { document?: unknown } | undefined)
          ?.document;
        if (typeof document === "string" && document !== state.get().document) {
          update(state, { document });
        }
      },
      execute: async ({ document }) => {
        // Usually streamed in full already; write only what is still missing.
        if (state.get().document !== document) update(state, { document });
        return "Document written to shared state.";
      },
    }),
```

See **[State Streaming](/react-native/cloudflare-agents/shared-state/streaming)** for the full walkthrough, including the `useAgent` subscription on the frontend.

</WhenFrameworkSupports>

<WhenFrameworkSupports feature="shared-state-streaming" not>

State streaming isn't available on this framework yet. The UI gets the agent's state between checkpoints.

</WhenFrameworkSupports>

## Read-only context [#read-only-context]

When a value is **UI-owned**, and the agent should read it but never write it back, use `useAgentContext` instead of shared state. Examples are the current user, the selected record, or the open screen. It sends values one way, from the UI to the agent, and removes them when the component unmounts.

See **[Agent Read-Only Context](/react-native/cloudflare-agents/shared-state/agent-readonly)** for the full pattern.

<IntegrationGrid path="shared-state" exclude={["agno", "agent-spec", "spring-ai", "langroid"]} />
