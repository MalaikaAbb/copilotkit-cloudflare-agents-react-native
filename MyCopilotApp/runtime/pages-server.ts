// ADDED: Copilot Runtime for the guide pages that show a Cloudflare agent (port 8372). No React Native
// page wires its Cloudflare agent into the runtime; the wiring is the Backend section's "Connect AG-UI
// agents" (HttpAgent pointing at the agent's URL). One runtime per page, mounted at
// /<page-id>/api/copilotkit, with the agent ids the page's own code uses. Each agent is a Durable
// Object class in backend/ (wrangler dev, 8373), served at /agents/<class in kebab case>.
// Built like the quickstart's server.ts (createCopilotNodeListener, cors: true).
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { HttpAgent } from "@ag-ui/client";
import { CopilotRuntime } from "@copilotkit/runtime/v2";
import { createCopilotNodeListener } from "@copilotkit/runtime/v2/node";

const WORKER = process.env.AGENT_WORKER_URL ?? "http://localhost:8373";
const PAGES: Record<string, { agent: string; ids?: string[] }> = {
  "frontend-tools": { agent: "assistant" }, // "In the quickstart's agent" (src/index.ts)
  "tool-based": { agent: "assistant" }, // same snippet
  "tool-rendering": { agent: "showcase" }, // src/agent/tools.ts get_weather, agents.ts run loop
  "state-rendering": { agent: "showcase", ids: ["default", "researcher"] }, // chat uses agentName="researcher"
  "shared-state": { agent: "showcase" }, // set_notes, write_document
  "state-streaming": { agent: "showcase" }, // write_document
  "agent-readonly": { agent: "showcase" }, // agents.ts run loop
  "human-in-the-loop": { agent: "assistant" }, // frontend tool (useHumanInTheLoop); not showcase: its server schedule_meeting would replace the page's frontend tool of that name
  "use-interrupt": { agent: "interrupt", ids: ["gen-ui-interrupt"] }, // the Interrupt agent
  "headless-interrupts": { agent: "interrupt", ids: ["interrupt-headless"] }, // the Interrupt agent
  subagents: { agent: "showcase" }, // research_agent / writing_agent / critique_agent
};

type Listener = (req: IncomingMessage, res: ServerResponse) => unknown;
const listeners: [string, Listener][] = Object.entries(PAGES).map(([page, { agent, ids }]) => {
  const agents = Object.fromEntries((ids ?? ["default"]).map((id) => [id, new HttpAgent({ url: `${WORKER}/agents/${agent}` })]));
  const runtime = new CopilotRuntime({ agents });
  return [`/${page}/`, createCopilotNodeListener({ runtime, basePath: `/${page}/api/copilotkit`, cors: true }) as Listener];
});

const port = Number(process.env.PORT ?? 8372);
createServer((req, res) => {
  const hit = listeners.find(([prefix]) => (req.url ?? "").startsWith(prefix));
  if (hit) return hit[1](req, res);
  res.writeHead(req.url === "/" ? 200 : 404, { "content-type": "text/plain" });
  res.end(req.url === "/" ? "page runtimes: " + Object.keys(PAGES).join(", ") : "not found");
}).listen(port, () => console.log(`page runtimes listening at http://localhost:${port}/<page>/api/copilotkit`));
