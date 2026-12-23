# State Streaming

> Stream partial agent state to your React Native UI while a tool call is still running.

## What is this? [#what-is-this]

By default, agent state only updates *between* backend checkpoints, so a long tool call (writing a full document, drafting an email) reaches the UI as one burst at the end. In an agent-native app, that feels broken: users expect to watch the output appear.

**State streaming** copies one tool argument into an agent state key while the model writes the argument. Your screen, subscribed with `useAgent`, re-renders on every token.

## When should I use this? [#when-should-i-use-this]

Use state streaming when a tool's output is long-form text or a growing structured value, and you want the user to see it build up in real time. Common shapes:

- A writing agent that produces a document
- A research agent that collects a list of findings
- A planning agent that builds a step-by-step plan

<WhenFrameworkSupports feature="shared-state-streaming" not>

<Callout type="info">
  **Not available on this framework yet.** This framework's showcase doesn't support state streaming. The UI gets the agent's state between checkpoints, which the [Shared State](/react-native/cloudflare-agents/shared-state) page covers.
</Callout>

</WhenFrameworkSupports>

## The backend: one streaming state mapping [#the-backend-one-streaming-state-mapping]

The adapter streams a tool call's arguments as `TOOL_CALL_ARGS` events while
the model writes them, but it does not copy them into state. To fill the state
while the model is still writing, update it from the tool's own AI SDK input
callbacks:

- `onInputStart` runs when the call starts. Reset a buffer there.
- `onInputDelta` runs with each new chunk of the arguments' JSON. Append it to
  the buffer, parse the buffer with the AI SDK's `parsePartialJson` (the JSON
  is unfinished until the call ends), and write the field you want with
  `this.setState()`.
- `execute` runs once the arguments are complete. Write the final value if it
  differs.

Every `this.setState()` during a run streams a `STATE_SNAPSHOT` to the page at
once, so the page sees the document grow chunk by chunk, and the Durable
Object keeps the final value. The showcase's `write_document` tool does this
for its `document` argument.

The backend pattern is always the same: map one streaming tool argument to one shared-state key. Each framework does this in its own way:

- LangChain Python: `StateStreamingMiddleware` with `StateItem(...)` entries.
- LangChain TypeScript: `copilotkitCustomizeConfig` with an `emitIntermediateState` mapping.
- Direct SDK adapters: parse partial tool arguments in the streaming loop, and emit `STATE_SNAPSHOT` whenever the mapped value changes.
- LlamaIndex and Pydantic AI: there is no per-token mapping. A backend tool sends a state snapshot after each step or tool call instead (see the setup above).

When the model streams that argument, CopilotKit writes every partial value into shared state before the tool finishes.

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

</WhenFrameworkSupports>

A few things to note:

- The state key must exist in your agent state (`document` in this example).
- The tool and argument names must match the exact tool call the model makes (`write_document.document` here).
- Streamed values are previews. When the step ends, the state the agent saves replaces them, so save the final value when the tool finishes. On CrewAI, LlamaIndex, and Pydantic AI, write the final value to the agent state yourself, or it is overwritten when the step returns.

## The frontend: useAgent and OnStateChanged [#the-frontend-useagent-and-onstatechanged]

The app side is the same as any other [shared-state](/react-native/cloudflare-agents/shared-state) subscription: `useAgent` with `OnStateChanged` gives you a live `agent.state`. Add `OnRunStatusChanged` for a "writing" indicator.

```tsx title="src/DocumentView.tsx"
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useAgent, UseAgentUpdate } from "@copilotkit/react-native/headless";

export function DocumentView() {
  const { agent } = useAgent({ // [!code highlight:4]
    agentId: "default",
    updates: [UseAgentUpdate.OnStateChanged, UseAgentUpdate.OnRunStatusChanged],
  });
  const document = (agent.state as { document?: string } | undefined)?.document ?? "";

  return (
    <View style={{ padding: 16, gap: 8 }}>
      {agent.isRunning ? <ActivityIndicator /> : null}
      <ScrollView style={{ maxHeight: 320 }}>
        <Text>{document}</Text>
      </ScrollView>
    </View>
  );
}
```

`agent.state.document` is a string that grows on every token, and `agent.isRunning` tells you whether to show the indicator. The `ScrollView` with a `maxHeight` keeps a long document from pushing the rest of the screen away.

If a fast stream re-renders a heavy screen too often, pass `throttleMs` to `useAgent` to batch the updates.

## Try it [#try-it]

Ask the agent to write a short poem. The `document` text grows on your screen while the agent writes. When the run ends, `agent.isRunning` is `false`, so the indicator goes away.

<IntegrationGrid path="shared-state/streaming" exclude={["agno", "agent-spec", "spring-ai", "langroid"]} />
