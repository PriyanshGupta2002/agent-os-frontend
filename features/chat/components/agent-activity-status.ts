import type {
  AgentActivity,
  AgentRunStatus,
} from "../types/agent-protocol.types";

const githubToolLabels: Record<string, string> = {
  get_file_contents: "Reading file contents",
  get_me: "Checking GitHub account",
  get_repository: "Fetching repository details",
  list_issues: "Checking open issues",
  search_issues: "Searching GitHub issues",
  search_repositories: "Searching repositories",
};

function isRunningActivity(activity: AgentActivity) {
  return activity.status === "running" || activity.status === "started";
}

function toolTitle(name: string) {
  return name
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function providerTitle(provider: string) {
  return provider.toLowerCase() === "github" ? "GitHub" : "Custom MCP";
}

export function formatActivityHistoryLabel(activity: AgentActivity) {
  if (activity.type === "tool") {
    const provider = activity.provider
      ? `${providerTitle(activity.provider)} · `
      : "";
    return `${provider}${activity.name}`;
  }
  if (activity.type === "thinking") return "Understanding your request";
  if (activity.type === "response") return "Preparing response";
  return activity.name;
}

function currentActivityLabel(activity: AgentActivity) {
  if (activity.type === "thinking") return "Thinking...";
  if (activity.type === "response") return "Preparing response...";
  if (activity.type === "tool") {
    const toolName = activity.name.toLowerCase().replace(/-/g, "_");
    const provider = activity.provider?.toLowerCase();
    const githubLabel = provider === "github" && githubToolLabels[toolName];

    if (githubLabel) return `${githubLabel}...`;
    const toolProvider = provider === "github" ? "GitHub" : "MCP";
    return `Running ${toolProvider} ${toolTitle(activity.name)}...`;
  }
  return `Working with ${toolTitle(activity.name)}...`;
}

export function getCurrentActivityStatus(
  activities: AgentActivity[],
  status: AgentRunStatus,
  cancelRequested: boolean,
) {
  const toolCount = activities.filter(
    (activity) => activity.type === "tool",
  ).length;

  if (status === "waiting_approval") {
    return "Waiting for your approval...";
  }
  if (status === "completed") {
    return `Completed · ${toolCount} ${toolCount === 1 ? "tool" : "tools"}`;
  }
  if (status === "failed") return "Failed";
  if (status === "interrupted") return "Stopped";
  if (cancelRequested) return "Stopping...";

  const activeActivity = [...activities]
    .reverse()
    .find(isRunningActivity);
  if (activeActivity) return currentActivityLabel(activeActivity);

  return "Thinking...";
}
