import { RunsActivityOverview } from "@/features/runs/components/runs-activity-overview";

export default function RunsPage() {
  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Runs &amp; Activity</h1>
        <p className="text-muted-foreground">
          Review recent agent runs and subagent activity.
        </p>
      </div>
      <RunsActivityOverview limit={50} />
    </div>
  );
}
