# Findings: CopilotKit docs, Cloudflare Agents + React Native

Open doc defects for https://docs.copilotkit.ai/react-native/cloudflare-agents, found by following each page verbatim in this harness and probing every page on an Android emulator in CI (`mode=probe`, 2 runs for every failing page).

Stack: `@copilotkit/react-native` 1.90.2, `@copilotkit/runtime` 1.90.2, `@ag-ui/client` 1.0.5, React Native 0.88.1 (React Native CLI), React 19.3.0, Expo 58.0.26 (Expo modules) · Worker: `agents` 0.38.1, `@ag-ui/cloudflare-agents` 0.2.2, `ai` 7.1.18, `@ai-sdk/openai` 4.0.143, `wrangler` 4.177.0 (local workerd) · Node 24 · Android emulator API 36 (x86_64), Ubuntu (CI) · docs snapshot 2026-12-23.

## Dev blockers

### [Quickstart](https://docs.copilotkit.ai/react-native/cloudflare-agents)

**#1** The React Native quickstart never connects a Cloudflare agent: `server.ts` registers CopilotKit's built-in agent (`BuiltInAgent`, `openai:gpt-6-luna`) and the page has no Worker, `wrangler` or `@ag-ui/cloudflare-agents` step. The guide pages then build on it as if it did: "In the quickstart's agent:" (`src/index.ts`, `onAGUIRun`) and the showcase files (`src/agent/tools.ts`, `agents.ts`, `scheduling.ts`), which no React Native page creates, and no page shows how to register a Worker agent in the runtime.
- **Result:** following the page gives a chat with the built-in agent, never a Cloudflare agent; every guide page that shows agent code needs a Worker the reader has to assemble alone.
- **Confirmed by harness:** `backend/` (`ADDED:`) is the Cloudflare quickstart's `src/index.ts` plus the CopilotKit showcase agents, registered with `HttpAgent` in `MyCopilotApp/runtime/pages-server.ts` (`ADDED:`); the guide pages run on it.

### [State Rendering](https://docs.copilotkit.ai/react-native/cloudflare-agents/generative-ui/state-rendering)

**#2** The frontend renders a `researcher` agent's `status`, `draft`, `completed` and `total`, but the page never gives that agent: its backend code is the shared agent's `set_notes` tool, which writes only `notes`.
- **Doc:** "To check it, ask the researcher agent to write a report. The status line and the counter change while the agent runs, and the draft grows as the agent updates `draft` in its state."
- **Result:** the agent writes the report (`write_document`), but `ResearchProgress` stays at "Idle" / "0 of ? complete" (2/2 CI probes, runs 51339905772, 51345536987). The harness registers the page's agent as `researcher` (`CHANGED:` wiring in `pages-server.ts`).

### [Pausing the Agent for Input](https://docs.copilotkit.ai/react-native/cloudflare-agents/human-in-the-loop/useInterrupt)

**#3** `MeetingChat`'s picker resolves the interrupt with a payload the Cloudflare adapter refuses. The page's own HITL setup says a tool-approval interrupt needs `{ "approved": true, "value": ... }` ("Any other answer is refused with a `RUN_ERROR` (code `INVALID_RESUME`)"), yet the snippet sends the slot bare.
- **Doc:** `onPress={() => resolve({ chosen_label: "Tomorrow", chosen_time: "2026-11-11T09:00:00Z" })}`
- **Error:** `[CopilotKit] Error (agent_run_error_event): Resume for interrupt "call_…" needs a payload of { approved: boolean }. code: 'INVALID_RESUME'`. The picker stays and the agent never confirms (2/2 CI probes). The page's prose also describes LangGraph `interrupt()`, Mastra `suspend()` and CrewAI, and the snippet comment says "The LangGraph adapter sends `event.value` as a JSON string".

### [Headless Interrupts](https://docs.copilotkit.ai/react-native/cloudflare-agents/human-in-the-loop/headless)

**#4** Same payload problem as #3: `HeadlessInterruptPanel` resolves with `{ chosen_time, chosen_label }`, which the adapter refuses.
- **Doc:** `onPress={() => resolve({ chosen_time: slot.iso, chosen_label: slot.label })}`
- **Error:** `Resume for interrupt "call_…" needs a payload of { approved: boolean }. code: 'INVALID_RESUME'`; the slot buttons stay and **Book call** never comes back (2/2 CI probes).

### [Sub-Agents](https://docs.copilotkit.ai/react-native/cloudflare-agents/multi-agent/subagents)

**#5** The page has no React Native frontend and no supervisor. The prose ends with "On the frontend, the delegation log is a reactive render of the `delegations` slot" and gives no code; "The supervisor's instructions decide the order", but the supervisor agent and its instructions are never shown (only `SUBAGENT_SYSTEM_PROMPTS` and the delegation tools). Step 2 also says "In the Built-in Agent example, the tool code below does not write this entry", the wrong framework.
- **Confirmed by harness:** `MyCopilotApp/pages/subagents/src/DelegationLog.tsx` (`ADDED:`) renders `delegations` with the Shared State page's `useAgent` pattern, on the shared showcase agent. Asked to "write a paragraph" it never delegates (run 51339905772); asked to use its sub-agents it delegates and the log fills (run 51345536987).

## Minor notes

- **#6** [Governed Action Approval UI](https://docs.copilotkit.ai/react-native/cloudflare-agents/human-in-the-loop/governed-actions): the inline `useInterrupt` section's backend is a LangChain Python `agent.py` (`interrupt()`), not Cloudflare code; the `useHumanInTheLoop` tool-call pattern works (card, Reject, agent reply).
- **#7** [Frontend Tools](https://docs.copilotkit.ai/react-native/cloudflare-agents/frontend-tools), [Components as Tools](https://docs.copilotkit.ai/react-native/cloudflare-agents/generative-ui/tool-based): "Tell the model when to call it" shows instructions naming a `change_background` tool, not the page's `filter_tasks` / chart tool; the model called the page's tools anyway.

## Build-only
