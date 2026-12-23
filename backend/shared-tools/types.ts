// ADDED: vendored unchanged from the CopilotKit showcase (showcase/integrations/cloudflare-agents/src/agent,
// shared tools: showcase/shared/typescript/tools). The Cloudflare pages quote excerpts of this agent code
// (src/agent/tools.ts, src/agent/a2ui.ts, agents.ts) but never give the whole of it.
/**
 * Shared type definitions for showcase tools.
 *
 * These mirror the Python types in showcase/shared/python/tools/types.py
 * and the frontend types in showcase/shared/frontend/src/types.ts.
 */

export type SalesStage =
  | "prospect"
  | "qualified"
  | "proposal"
  | "negotiation"
  | "closed-won"
  | "closed-lost";

export interface SalesTodo {
  id: string;
  title: string;
  stage: SalesStage;
  value: number;
  dueDate: string;
  assignee: string;
  completed: boolean;
}

export interface Flight {
  airline: string;
  airlineLogo: string;
  flightNumber: string;
  origin: string;
  destination: string;
  date: string;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  status: string;
  statusColor: string;
  price: string;
  currency: string;
}

export interface WeatherResult {
  city: string;
  temperature: number;
  humidity: number;
  wind_speed: number;
  feels_like: number;
  conditions: string;
}
