# Pausing the Agent for Input

> Pause an agent run, hand control to a React Native component, and resume with the user's answer.

## What is this? [#what-is-this]

Some agent steps need a person's answer before the run can continue, such as approving a payment or picking a meeting time. `useInterrupt` pauses the run, shows your React Native component, and resumes the run with the answer. How the pause works depends on your agent framework.

Your agent framework has a native pause primitive, such as LangGraph's [`interrupt()`](https://docs.langchain.com/oss/python/langgraph/interrupts). A running step suspends itself and hands control to the app. The run stays frozen on the server until the app answers with a payload. Then the step resumes as if `interrupt()` had returned that payload.

CopilotKit's `useInterrupt` is the frontend half of that contract: it receives the paused run, renders your UI, and resumes the agent with the user's answer.

## When should I use this? [#when-should-i-use-this]

Use `useInterrupt` when the pause is a **checkpoint in your agent code**, where the code path _must_ stop and wait for a human. It is not for a tool call the model decides to make. Typical cases:

- A sensitive action (payments, irreversible writes) must be approved
- A required value isn't known and only the user can give it
- The agent reaches an approval step in a longer workflow
- You want the server-side contract to be an interrupt that resumes with a payload

When the model decides on the fly to ask the user, use [`useHumanInTheLoop`](/react-native/cloudflare-agents/human-in-the-loop) instead.

## The backend: pause the run in your agent [#the-backend-pause-the-run-in-your-agent]

<Steps>
  <Step>
    ### Install the Cloudflare Agents AG-UI adapter

    ```bash
    npm install agents @ag-ui/cloudflare-agents ai
    ```

  </Step>
  <Step>
    ### Ask for the human with a frontend tool

    The simplest route is an ordinary frontend tool. Register it in the
    browser with `useHumanInTheLoop`, or with `useFrontendTool` and an `async`
    handler that resolves once the user has answered. `run.streamTextOptions()`
    hands the tool to the model on every run. When the model calls it, the run
    ends and the browser asks the user. The answer goes back with the next
    request as the call's result, and the model continues from there.

    That leaves the agent with one job: knowing the tool exists and when to
    call it. Name it in the instructions you pass to `run.streamTextOptions()`,
    or a model that is never told about it may answer in prose.

  </Step>
  <Step>
    ### Or pause a server tool with tool approval

    When the backend decides it needs the user, put the tool under the AI
    SDK's tool approval: `toolApproval: { schedule_meeting: "user-approval" }`
    on `streamText` with AI SDK v7, or `needsApproval: true` on the tool with
    AI SDK v6. The AI SDK stops before the tool runs, and the adapter ends the
    AG-UI run with an interrupt for that call, which `useInterrupt` renders.
    The interrupt's `reason` is `"tool_approval"`, its `metadata` carries
    `tool_name` and the parsed `tool_input`, and its `responseSchema` asks for
    `{ "approved": boolean }`.

    The showcase's agents list the tools that need approval in
    `approvalRequired`, and the shared run loop turns that list into
    `toolApproval`:

~~~~typescript title="agents.ts"
  onAGUIRun(run: Run) {
    const options = run.streamTextOptions({
      instructions: this.prompt,
      tools: this.tools(run),
    });
    return streamText({
      model: this.model(run),
      ...options,
      tools: this.modelTools(options.tools),
      toolApproval: Object.fromEntries(
        this.approvalRequired.map((name) => [name, "user-approval" as const]),
      ),
      providerOptions: this.providerOptions(),
      stopWhen: stepCountIs(this.maxSteps),
    });
  }
~~~~

    The next request resumes the interrupt, and its answer has to decide.
    `true` or `{ "approved": true }` runs the tool before the model is called
    again. `false` or `{ "approved": false }` tells the model the tool did not
    run, and a nonempty `reason` beside `"approved": false` becomes the reason
    the model reads. A resume entry with `status: "cancelled"` (what
    `useInterrupt`'s `cancel()` sends) also skips the tool, but the model
    reads the adapter's fixed reason, `The user cancelled this tool call. It
    did not run.`, whatever the payload says. Any other answer is refused
    with a `RUN_ERROR` (code `INVALID_RESUME`), so nothing but a yes runs the
    tool.

  </Step>
  <Step>
    ### Hand the tool more than a yes or no

    An approval can carry a value, such as the slot the user picked. Declare
    the value's schema under the tool's name in the agent's `approvalValues`,
    and the interrupt's `responseSchema` asks for it beside the approval:
    `{ "approved": true, "value": ... }`. The showcase's `Interrupt` agent
    declares the picked slot:

~~~~typescript title="agents.ts"
/**
 * gen-ui-interrupt and interrupt-headless: `schedule_meeting` pauses for the
 * user's pick (AI SDK `toolApproval`, an AG-UI interrupt). Its approval
 * carries the picked slot (`approvalValues`): the pages approve with it, or
 * deny the call from Cancel, and the tool reads it from the run (see
 * ./scheduling.ts).
 */
export class Interrupt extends ShowcaseAgentBase {
  protected readonly prompt = INTERRUPT_SYSTEM_PROMPT;
  protected readonly approvalRequired = ["schedule_meeting"];
  approvalValues = { schedule_meeting: meetingChoice };

  protected tools(run: Run): ToolSet {
    return { schedule_meeting: scheduleMeetingTool(run) };
  }
}
~~~~

    The time picker approves with the slot it shows, and its Cancel button
    denies the call. Before the tool runs, the adapter checks the slot against
    the schema; an approval without a slot (a bare `true` too), or with one
    the schema refuses, is refused with `INVALID_RESUME`, and the approval
    keeps waiting.
    `schedule_meeting` then reads the slot with `run.approvalValue(toolCallId)`
    (`execute` gets the `toolCallId` as its second argument):

~~~~typescript title="scheduling.ts"
/** The slot the time picker approves `schedule_meeting` with. */
export const meetingChoice = z.object({
  chosen_time: z.string().describe("The picked slot, as an ISO date-time."),
  chosen_label: z
    .string()
    .optional()
    .describe("The slot as the picker showed it."),
});
export type MeetingChoice = z.infer<typeof meetingChoice>;

/**
 * `schedule_meeting`, paused for the user's pick (the `Interrupt` agent
 * requires approval for it, with a `meetingChoice` value). It runs once the
 * picker approved it, and reports the slot the approval carried.
 */
export function scheduleMeetingTool(run: Pick<AGUIRun, "approvalValue">) {
  return tool({
    description:
      "Ask the user to pick a meeting time, then confirm what was scheduled.",
    inputSchema: z.object({
      topic: z.string().describe("Short description of the meeting purpose."),
      attendee: z.string().optional().describe("Who the meeting is with."),
    }),
    execute: async ({ topic }, { toolCallId }) => {
      const choice = run.approvalValue<MeetingChoice>(toolCallId);
      return `Meeting scheduled for ${choice?.chosen_label || choice?.chosen_time}: ${topic}`;
    },
  });
}
~~~~

  </Step>
</Steps>

<Callout type="info" title="The Durable Object guards the approval">
  The agent records in its Durable Object which calls it paused, so a resume
  can only approve a call the model actually made, and an approved tool runs
  at most once, even if a retry answers the same approval again. Answer every
  waiting approval: a request that leaves one unanswered is refused with a
  `RUN_ERROR` (code `INVALID_RESUME`) before the model runs. For a tool whose
  effect must never repeat, also pass the tool call id (`execute`'s second
  argument has `toolCallId`) as the idempotency key of the API it calls.
</Callout>

In the tool or step that needs the user's answer, call your framework's interrupt primitive with the data your UI needs: `interrupt()` in LangGraph, `suspend()` in Mastra, or a `@human_feedback` step in a CrewAI Flow. This agent does it in its `schedule_meeting` tool:

```typescript title="src/agent/agents.ts"
/**
 * gen-ui-interrupt and interrupt-headless: `schedule_meeting` pauses for the
 * user's pick (AI SDK `toolApproval`, an AG-UI interrupt). Its approval
 * carries the picked slot (`approvalValues`): the pages approve with it, or
 * deny the call from Cancel, and the tool reads it from the run (see
 * ./scheduling.ts).
 */
export class Interrupt extends ShowcaseAgentBase {
  protected readonly prompt = INTERRUPT_SYSTEM_PROMPT;
  protected readonly approvalRequired = ["schedule_meeting"];
  approvalValues = { schedule_meeting: meetingChoice };

  protected tools(run: Run): ToolSet {
    return { schedule_meeting: scheduleMeetingTool(run) };
  }
}
```

The run stops here until the app resolves the interrupt. The resolve payload comes back to the agent as the answer: the return value of `interrupt()` in LangGraph, `resumeData` in Mastra, or the `HumanFeedbackResult` that the next step of a CrewAI Flow receives.

Two things to note:

- The payload (`{ "topic": topic, "attendee": attendee }`) is what the app reads from the interrupt. Keep it a plain, serializable object with the context your UI needs.
- The answer's shape (`{ chosen_label, chosen_time }` or `{ cancelled: true }`) is up to you. The app can send any serializable payload, and the tool gives it meaning. Validate it in the tool before any side effect.

## The frontend: `useInterrupt` in the rendered chat [#the-frontend-useinterrupt-in-the-rendered-chat]

Register `useInterrupt` in a component under `CopilotKitProvider`. When the paused run arrives, `render` receives the `event`, the `interrupt`, and `resolve(...)`, which resumes the run. Your agent framework decides where the payload is:

- Custom-event interrupt (`on_interrupt`): in `event.value`. The LangGraph adapter sends it as a JSON string.
- Standard AG-UI interrupt: in `interrupt.metadata`, or as a JSON string in `interrupt.message`.

```tsx title="src/MeetingChat.tsx"
import { Pressable, Text, View } from "react-native";
import { useInterrupt, type Interrupt } from "@copilotkit/react-native/headless";
import { CopilotChat } from "@copilotkit/react-native/components";

type MeetingPayload = { topic?: string; attendee?: string };

// Read the payload from either interrupt shape. JSON strings are parsed.
function readPayload(eventValue: unknown, interrupt: Interrupt | null): MeetingPayload {
  const raw = interrupt ? (interrupt.metadata ?? interrupt.message) : eventValue;
  if (typeof raw !== "string") return (raw ?? {}) as MeetingPayload;
  try {
    return JSON.parse(raw) as MeetingPayload;
  } catch {
    return {};
  }
}

export function MeetingChat() {
  useInterrupt({ // [!code highlight:16]
    agentId: "gen-ui-interrupt",
    render: ({ event, interrupt, resolve }) => (
      <View style={{ padding: 12, borderRadius: 12, backgroundColor: "#f4f4f8", gap: 8 }}>
        <Text style={{ fontWeight: "600" }}>
          Pick a time for {readPayload(event.value, interrupt).topic ?? "a call"}
        </Text>
        <Pressable
          onPress={() => resolve({ chosen_label: "Tomorrow", chosen_time: "2026-11-11T09:00:00Z" })}
        >
          <Text>Tomorrow at 09:00</Text>
        </Pressable>
        <Pressable onPress={() => resolve({ cancelled: true })}>
          <Text>Cancel</Text>
        </Pressable>
      </View>
    ),
  });

  return <CopilotChat agentName="gen-ui-interrupt" />;
}
```

The rendered `CopilotChat` and `CopilotModal` from `/components` draw the element after the last message. Whatever you pass to `resolve` goes back to the agent as the answer to the matching interrupt.

<Callout type="warn" title="Match the agent on both sides">
  The rendered chat picks its agent with `agentName`, and it doesn't pass that agent to the hooks around it. Without an `agentId`, `useInterrupt` listens to the agent named `"default"`. Give `useInterrupt` the same agent as the chat, or the interrupt never appears.
</Callout>

Ask the agent to book a call. The picker appears in the chat. Tap **Tomorrow at 09:00**, and the agent confirms the time.

### Key props [#key-props]

- **`agentId`**: must match a runtime-registered agent. If you leave it out, the hook uses the agent of the surrounding chat configuration, then `"default"`. The root `CopilotChat` sets that configuration for its children. The rendered chat from `/components` doesn't. A mismatch means the interrupt never appears.
- **`render`**: receives `{ event, interrupt, interrupts, result, resolve, cancel }` and returns a React Native element.
- **`renderInChat`**: `true` by default, which hands the element to the rendered chat. Set it to `false` to get the element back from the hook and place it yourself. See [Headless Interrupts](/react-native/cloudflare-agents/human-in-the-loop/headless).
- **`handler`**: runs before `render`. It can resolve the interrupt early, or return a value that `render` receives as `result`.
- **`enabled`**: filters which interrupts this hook handles.

## Multiple interrupts? Add a type and gate with `enabled` [#multiple-interrupts-add-a-type-and-gate-with-enabled]

If your agent issues more than one kind of interrupt, tag each payload with a `type` field and install one `useInterrupt` per shape, each gated by `enabled`:

```tsx
// The LangGraph adapter sends `event.value` as a JSON string.
const readValue = (value: unknown): { type?: string; content?: string } =>
  typeof value === "string" ? JSON.parse(value) : (value ?? {});

useInterrupt({
  agentId: "gen-ui-interrupt",
  enabled: (event) => readValue(event.value).type === "ask",
  render: ({ event, resolve }) => (
    <AskCard question={readValue(event.value).content} onAnswer={resolve} />
  ),
});

useInterrupt({
  agentId: "gen-ui-interrupt",
  enabled: (event) => readValue(event.value).type === "approval",
  render: ({ event, resolve }) => (
    <ApproveCard content={readValue(event.value).content} onAnswer={resolve} />
  ),
});
```

`AskCard` and `ApproveCard` are your own components. For a standard interrupt, `event.value` is the primary `Interrupt` object, so read your tag from its `metadata` instead.

## Preprocess with `handler` [#preprocess-with-handler]

When an interrupt can sometimes be answered without the user (for example, the current user already has permission), pass a `handler`. It runs before `render`. It can call `resolve(...)` to resume the agent early, or return a value that `render` receives as `result`:

```tsx
useInterrupt({
  agentId: "gen-ui-interrupt",
  handler: async ({ event, resolve }) => {
    const value = typeof event.value === "string" ? JSON.parse(event.value) : event.value;
    const department = await lookupUserDepartment(); // your own lookup
    if (value.accessDepartment === department || department === "admin") {
      await resolve({ code: "AUTH_BY_DEPARTMENT" });
      return;
    }
    return { department };
  },
  render: ({ result, resolve }) => (
    <RequestAccessCard
      department={result?.department}
      onRequest={() => resolve({ code: "REQUEST_AUTH" })}
      onCancel={() => resolve({ code: "CANCEL" })}
    />
  ),
});
```

## AG-UI standard interrupt flow vs. custom-event flow [#ag-ui-standard-interrupt-flow-vs-custom-event-flow]

This section is a reference for developers who write `render` code for their own agent. The [`useInterrupt` reference](/reference/react-native/hooks/useInterrupt) lists every option. `useInterrupt` handles two kinds of interrupt, and your agent framework decides which kind it sends.

### Standard flow (`RUN_FINISHED` with `outcome.type === "interrupt"`) [#standard-flow-run_finished-with-outcometype--interrupt]

An agent that follows the AG-UI protocol signals an interrupt with a `RUN_FINISHED` event whose outcome carries the interrupts:

```text
outcome.type === "interrupt"
outcome.interrupts  // Interrupt[]
```

The hook shows the interrupts after the run finalizes. `render` receives:

- **`interrupt`**: the primary `Interrupt` (`interrupts[0]`), with shape `{ id, reason, message?, toolCallId?, responseSchema?, expiresAt?, metadata? }`.
- **`interrupts`**: every open interrupt.
- **`resolve(payload?, interruptId?)`**: records an answer for the targeted interrupt. The run resumes once every open interrupt has an answer.
- **`cancel(interruptId?)`**: records a cancellation for the targeted interrupt. The run also resumes once every open interrupt is addressed.

### Custom-event flow (`on_interrupt`) [#custom-event-flow-on_interrupt]

Agents can emit a custom `on_interrupt` event. The LangGraph adapter does this by default. `render` gets its payload in `event.value`, with `interrupt` set to `null` and `interrupts` to `[]`. `resolve(payload)` resumes the run right away, through `forwardedProps.command`. `cancel()` only dismisses the interrupt without resuming, because this flow has no cancel answer.

If both signals arrive on the same run, the standard flow wins.

### Approve / Cancel example [#approve--cancel-example]

```tsx
import { Button, Text, View } from "react-native";
import { useInterrupt } from "@copilotkit/react-native/headless";

function ApprovalPanel() {
  const element = useInterrupt({
    renderInChat: false,
    render: ({ interrupt, resolve, cancel }) => (
      <View style={{ padding: 12, gap: 8 }}>
        <Text>{interrupt?.message ?? "Approve this action?"}</Text>
        <Button title="Approve" onPress={() => resolve({ approved: true })} />
        <Button title="Cancel" onPress={() => cancel()} />
      </View>
    ),
  });

  return element;
}
```

Both methods return the run result once the run restarts, or nothing while other open interrupts still wait for an answer.

### More than one open interrupt [#more-than-one-open-interrupt]

Some agents issue more than one interrupt in a single run. Each has its own `id`, so answer them one by one:

```tsx
render: ({ interrupts, resolve, cancel }) => (
  <View>
    {interrupts.map((item) => (
      <View key={item.id} style={{ flexDirection: "row", gap: 8 }}>
        <Text>{item.message}</Text>
        <Button title="Approve" onPress={() => resolve({ ok: true }, item.id)} />
        <Button title="Cancel" onPress={() => cancel(item.id)} />
      </View>
    ))}
  </View>
),
```

The run resumes only after **every** open interrupt is addressed. If you leave out `interruptId`, the primary interrupt is targeted, and the hook logs a warning when several are open.

### `responseSchema` is not validated [#responseschema-is-not-validated]

An `Interrupt` can carry a `responseSchema`, a JSON Schema that describes the answer the agent expects. `useInterrupt` passes it to `render` as `interrupt.responseSchema`, but it does **not** check your `resolve` payload against it. The agent validates the answer when it resumes.

## Provider setup [#provider-setup]

The component that calls `useInterrupt` or `useHumanInTheLoop` must be under `CopilotKitProvider`:

```tsx title="App.tsx"
import { CopilotKitProvider } from "@copilotkit/react-native/headless";
import { MeetingChat } from "./src/MeetingChat";

const runtimeUrl = "http://localhost:8200/api/copilotkit";

export default function App() {
  return (
    <CopilotKitProvider runtimeUrl={runtimeUrl}>
      <MeetingChat />
    </CopilotKitProvider>
  );
}
```
