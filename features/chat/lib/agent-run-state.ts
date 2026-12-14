import type { RecentRun } from "../../runs/types/runs.types";
import type { AgentRunState } from "../types/agent-protocol.types";

export type AgentRunStates = Record<string, AgentRunState>;

export function getConversationRunState(
  states: AgentRunStates,
  conversationId: string,
): AgentRunState | undefined {
  return states[conversationId];
}

export function updateConversationRunState(
  states: AgentRunStates,
  conversationId: string,
  initialState: AgentRunState,
  update: (state: AgentRunState) => AgentRunState,
): AgentRunStates {
  return {
    ...states,
    [conversationId]: update(
      getConversationRunState(states, conversationId) ?? initialState,
    ),
  };
}

export function getLatestConversationRun(
  runs: RecentRun[],
  conversationId: string,
): RecentRun | undefined {
  return runs
    .filter((run) => run.conversation_id === conversationId)
    .sort(
      (left, right) =>
        Date.parse(right.created_at) - Date.parse(left.created_at),
    )[0];
}
