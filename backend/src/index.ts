// ADDED: the React Native quickstart builds a Node Copilot Runtime with a built-in agent and never a
// Cloudflare Worker, yet the guide pages quote "the quickstart's agent" (src/index.ts, onAGUIRun) and
// the showcase agents (src/agent/*.ts). This Worker is the Cloudflare quickstart's src/index.ts
// (docs.copilotkit.ai/cloudflare-agents/quickstart) with the Frontend Tools / Components as Tools
// snippet as Assistant's onAGUIRun, plus the showcase agents the other guide pages quote.
// routeAgentRequest serves each Durable Object class at /agents/<class in kebab case>.
import { Agent, routeAgentRequest } from "agents";
import {
  toThreadRequest,
  withAGUI,
  type AGUIRun,
} from "@ag-ui/cloudflare-agents";
import { createOpenAI } from "@ai-sdk/openai";
import { streamText } from "ai";

type State = Record<string, unknown>;

export class Assistant extends withAGUI(Agent<Env, State>) {
  // Frontend Tools / Components as Tools: "In the quickstart's agent:" (verbatim)
  onAGUIRun(run: AGUIRun<State>) {
    const openai = createOpenAI({ apiKey: this.env.OPENAI_API_KEY });
    return streamText({
      model: openai("gpt-6-luna"),
      ...run.streamTextOptions({
        instructions:
          "When the user asks for a new look, call the frontend " +
          "`change_background` tool with a CSS background value.",
      }),
    });
  }
}

// ADDED: the showcase agents the guide pages quote (agents.ts, src/agent/tools.ts, scheduling.ts).
//   Showcase  -> tool-rendering, state-rendering, shared-state, state-streaming, agent-readonly,
//                subagents (Assistant also serves human-in-the-loop: its useHumanInTheLoop tool is
//                named schedule_meeting, the same as a Showcase server tool, which would replace it)
//   Interrupt -> human-in-the-loop/useInterrupt (gen-ui-interrupt), human-in-the-loop/headless (interrupt-headless)
export { Showcase, Interrupt } from "./agent/agents";

export default {
  async fetch(request, env): Promise<Response> {
    return (
      (await routeAgentRequest(await toThreadRequest(request), env)) ??
      new Response("Not found", { status: 404 })
    );
  },
} satisfies ExportedHandler<Env>;
