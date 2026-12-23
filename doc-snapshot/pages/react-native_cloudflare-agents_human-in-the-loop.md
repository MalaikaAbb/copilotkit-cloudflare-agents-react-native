# HITL Overview

> Let your agent and your React Native users work through tasks together.

## What is this? [#what-is-this]

Human-in-the-loop (HITL) lets an agent pause mid-run to collect input, confirmation, or a choice from the user, then resume with that answer folded back into its reasoning. It turns an autonomous workflow into a collaborative one: the agent keeps its context, and the user keeps the steering wheel.

<video
  src="https://cdn.copilotkit.ai/docs/copilotkit/images/coagents/human-in-the-loop-example.mp4"
  className="rounded-lg shadow-xl"
  loop
  playsInline
  controls
  autoPlay
  muted
/>

## When should I use this? [#when-should-i-use-this]

Use HITL when you need:

- **Quality control**: a human gate at high-stakes decision points.
- **Missing input**: the agent needs a value only the user knows, such as a meeting time.
- **Risky actions**: the agent must get a yes before it sends, pays, or deletes.
- **Expert input**: the user supplies knowledge the model lacks.

## Two patterns for HITL in CopilotKit [#two-patterns-for-hitl-in-copilotkit]

CopilotKit has two ways to pause an agent turn and ask the user something. They look alike from the outside (the chat pauses, your component appears, the user answers, the run resumes), but they're wired differently on the backend.

| Pattern | Who decides to pause? | Backend surface |
| --- | --- | --- |
| `useHumanInTheLoop` | The **LLM**, by calling a tool your app registered | A frontend-only tool (schema + `render`) |
| `useInterrupt` | Your **agent code**, at a step that must stop for a person | An interrupt your agent emits, for example LangGraph `interrupt()` or Mastra `suspend()` |

**Pick `useHumanInTheLoop`** when the model decides to ask the user, and you want the question to appear in the normal tool-call flow.

**Pick `useInterrupt`** when the pause is a checkpoint in your agent code: that code path always needs a human answer, and the server-side contract is an interrupt. On the Built-in Agent, interrupts are temporarily unavailable, so use `useHumanInTheLoop` there.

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

## Pattern 1: `useHumanInTheLoop` (tool-based) [#pattern-1-usehumanintheloop-tool-based]

Register a HITL tool with `useHumanInTheLoop`. When the model calls it, CopilotKit renders your component for the call. While the call is running, the component gets a `respond` callback. The agent receives the answer as the tool result and continues from there.

```tsx title="src/MeetingApproval.tsx"
import { Pressable, Text, View } from "react-native";
import { useHumanInTheLoop } from "@copilotkit/react-native/headless";
import { z } from "zod";

const SLOTS = [
  { iso: "2026-11-17T09:00:00Z", label: "Tue 9 AM" },
  { iso: "2026-11-18T14:00:00Z", label: "Wed 2 PM" },
];

export function useMeetingApproval() {
  useHumanInTheLoop({ // [!code highlight:7]
    name: "schedule_meeting",
    description: "Ask the user to pick a meeting time.",
    parameters: z.object({
      topic: z.string(),
      attendee: z.string(),
    }),
    render: ({ args, respond, result }) => (
      <View style={{ padding: 12, borderRadius: 12, backgroundColor: "#f4f4f8", gap: 8 }}>
        <Text style={{ fontWeight: "600" }}>
          Pick a time for {args.topic ?? "the meeting"}
        </Text>
        {result ? (
          <Text>Done: {result}</Text>
        ) : (
          <>
            {SLOTS.map((slot) => (
              <Pressable
                key={slot.iso}
                disabled={!respond}
                onPress={() => respond?.({ chosen_time: slot.iso, chosen_label: slot.label })}
              >
                <Text>{slot.label}</Text>
              </Pressable>
            ))}
            <Pressable disabled={!respond} onPress={() => respond?.({ cancelled: true })}>
              <Text>None of these work</Text>
            </Pressable>
          </>
        )}
      </View>
    ),
  });
}
```

`respond` is set only while the call is running. Before that, the arguments are still streaming in, and `args` can be partial. After the user answers, `result` holds the tool result as a string.

Call `useMeetingApproval()` in a component under `CopilotKitProvider`. The slots are data your app owns, so you can swap in real availability or a calendar API.

### Where the card renders [#where-the-card-renders]

The rendered `CopilotChat` and `CopilotModal` from `@copilotkit/react-native/components` draw the card in the conversation. The root `CopilotChat`, `CopilotPopup`, and `CopilotSidebar` don't draw messages, so in your own chat, render tool calls with `useRenderToolCall`. See [Headless UI](/react-native/cloudflare-agents/custom-look-and-feel/headless-ui).

Ask the agent to book a meeting with Alex about the launch. The card appears in the chat. Tap a slot, and the agent confirms the time you picked.

## Pattern 2: `useInterrupt` (agent-paused) [#pattern-2-useinterrupt-agent-paused]

With an interrupt, your agent code enforces the pause, for example with LangGraph's `interrupt()`:

1. A step calls `interrupt({...})`, and the run stops.
2. The app receives the payload and renders your UI.
3. The user answers, and the run resumes with the answer.

CopilotKit's `useInterrupt` hook is the render contract. The rendered `CopilotChat` from `/components` draws its element after the last message.

See the [`useInterrupt` deep dive](/react-native/cloudflare-agents/human-in-the-loop/useInterrupt) for the full walkthrough, including the backend and the render callback.

## Going headless [#going-headless]

Both patterns can drive UI outside the chat. For interrupts, set `renderInChat: false` and place the element that `useInterrupt` returns. For a tool-based pause, a frontend tool's Promise can drive your own app state. See the [headless interrupts guide](/react-native/cloudflare-agents/human-in-the-loop/headless).

<IntegrationGrid path="human-in-the-loop" />
