// ADDED: vendored unchanged from the CopilotKit showcase (showcase/integrations/cloudflare-agents/src/agent,
// shared tools: showcase/shared/typescript/tools). The Cloudflare pages quote excerpts of this agent code
// (src/agent/tools.ts, src/agent/a2ui.ts, agents.ts) but never give the whole of it.
/**
 * Schedule meeting tool implementation — HITL gated.
 *
 * TypeScript equivalent of showcase/shared/python/tools/schedule_meeting.py.
 */

export interface ScheduleMeetingResult {
  status: "pending_approval";
  reason: string;
  duration_minutes: number;
  message: string;
}

export function scheduleMeetingImpl(
  reason: string,
  durationMinutes: number = 30,
): ScheduleMeetingResult {
  return {
    status: "pending_approval",
    reason,
    duration_minutes: durationMinutes,
    message: `Meeting request: ${reason} (${durationMinutes} min). Awaiting user time selection.`,
  };
}
