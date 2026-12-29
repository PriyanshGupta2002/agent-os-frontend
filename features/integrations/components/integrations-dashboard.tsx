"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Check,
  CircleAlert,
  Clock3,
  Globe2,
  LoaderCircle,
  Plus,
  RefreshCw,
  Server,
  Trash2,
} from "lucide-react";
import { RiGithubLine } from "@remixicon/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createIntegration,
  deleteIntegration,
  getOAuthAttempt,
  startGithubConnection,
} from "../api/integrations.api";
import {
  integrationKeys,
  useIntegrationDetails,
  useIntegrations,
} from "../hooks/use-integrations";
import type {
  CreateIntegrationRequest,
  Integration,
  OAuthAttempt,
} from "../types/integrations.types";

interface OAuthSession {
  integrationId: string;
  attemptId: string;
}

interface IntegrationFormState {
  name: string;
  provider: string;
  serverUrl: string;
  authType: "none" | "bearer";
  accessToken: string;
}

const emptyForm: IntegrationFormState = {
  name: "",
  provider: "",
  serverUrl: "",
  authType: "none",
  accessToken: "",
};

function formatDate(value: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function statusLabel(status: string) {
  switch (status.toLowerCase()) {
    case "connected":
      return "Connected";
    case "pending":
      return "Pending";
    case "failed":
    case "error":
      return "Connection failed";
    case "expired":
      return "Expired";
    case "disconnected":
      return "Disconnected";
    default:
      return status;
  }
}

function isTerminalOAuthStatus(status: OAuthAttempt["status"] | undefined) {
  return status === "connected" || status === "failed" || status === "expired";
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function parseGithubAuthorizationUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return null;
    if (
      parsed.hostname !== "github.com" &&
      !parsed.hostname.endsWith(".github.com")
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const isPositive = normalized === "connected";
  const isPending = normalized === "pending";
  const isNegative = ["failed", "error", "expired"].includes(normalized);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        isPositive
          ? "bg-primary/10 text-primary"
          : isPending
            ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
            : isNegative
              ? "bg-destructive/10 text-destructive"
              : "bg-muted text-muted-foreground"
      }`}
    >
      {isPositive ? (
        <Check className="size-3.5" />
      ) : isPending ? (
        <Clock3 className="size-3.5" />
      ) : isNegative ? (
        <CircleAlert className="size-3.5" />
      ) : null}
      {statusLabel(status)}
    </span>
  );
}

function IntegrationCard({
  integration,
  onManage,
  onDelete,
}: {
  integration: Integration;
  onManage: () => void;
  onDelete: () => void;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader className="flex grid-cols-[auto_1fr_auto] items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          {integration.provider.toLowerCase().includes("github") ? (
            <RiGithubLine className="size-5" />
          ) : (
            <Server className="size-5" />
          )}
        </div>
        <div className="min-w-0">
          <CardTitle className="truncate">{integration.name}</CardTitle>
          <CardDescription className="mt-1 truncate">
            {integration.provider.toLowerCase().includes("github")
              ? "GitHub repository and developer tools"
              : `${integration.provider} MCP server`}
          </CardDescription>
        </div>
        <StatusBadge status={integration.status} />
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="truncate text-sm text-muted-foreground" title={integration.server_url ?? undefined}>
          {integration.server_url || "No server URL"}
        </p>
        <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
          <p>
            <span className="font-medium text-foreground">Last connected</span>
            <br />
            {formatDate(integration.last_connected_at)}
          </p>
          <p>
            <span className="font-medium text-foreground">Created</span>
            <br />
            {formatDate(integration.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 border-t pt-3">
          <Button variant="outline" size="sm" onClick={onManage}>
            Manage
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
            onClick={onDelete}
            aria-label={`Delete ${integration.name}`}
          >
            <Trash2 />
            Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function IntegrationsDashboard() {
  const queryClient = useQueryClient();
  const integrationsQuery = useIntegrations();
  const integrations = integrationsQuery.data ?? [];
  const [oauthSession, setOauthSession] = useState<OAuthSession | null>(null);
  const [oauthStarting, setOauthStarting] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [oauthDialogOpen, setOauthDialogOpen] = useState(false);
  const [selectedIntegrationId, setSelectedIntegrationId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Integration | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<IntegrationFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [createPending, setCreatePending] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const navigatedAttemptRef = useRef<string | null>(null);
  const handledAttemptRef = useRef<string | null>(null);
  const { integrationQuery: detailsQuery, toolsQuery } =
    useIntegrationDetails(selectedIntegrationId);

  const oauthQuery = useQuery({
    queryKey: ["integrations", "oauth-attempt", oauthSession?.attemptId],
    queryFn: ({ signal }) =>
      getOAuthAttempt(oauthSession!.attemptId, signal),
    enabled: oauthSession !== null,
    refetchInterval: (query) =>
      isTerminalOAuthStatus(query.state.data?.status) ? false : 1_500,
    refetchIntervalInBackground: true,
    retry: 1,
  });
  const oauthInProgress =
    oauthSession !== null &&
    !isTerminalOAuthStatus(oauthQuery.data?.status) &&
    oauthError === null;
  const terminalOAuthError =
    oauthQuery.data?.status === "failed" || oauthQuery.data?.status === "expired"
      ? oauthQuery.data.error ||
        (oauthQuery.data.status === "expired"
          ? "The GitHub authorization expired. Please try again."
          : "GitHub authorization failed. Please try again.")
      : null;
  const authorizationUrl =
    oauthQuery.data?.status === "pending"
      ? (parseGithubAuthorizationUrl(oauthQuery.data.authorization_url)?.toString() ??
        null)
      : null;

  useEffect(() => {
    const attempt = oauthQuery.data;
    if (
      !attempt?.authorization_url ||
      attempt.status !== "pending" ||
      !oauthSession ||
      navigatedAttemptRef.current === oauthSession.attemptId
    ) {
      return;
    }

    const parsedUrl = parseGithubAuthorizationUrl(attempt.authorization_url);
    navigatedAttemptRef.current = oauthSession.attemptId;
    if (!parsedUrl) {
      const message = "GitHub returned an invalid authorization URL.";
      popupRef.current?.close();
      popupRef.current = null;
      window.setTimeout(() => {
        setOauthError(message);
        toast.error(message);
      }, 0);
      return;
    }
    if (popupRef.current && !popupRef.current.closed) {
      popupRef.current.location.href = parsedUrl.toString();
      popupRef.current.focus?.();
    }
  }, [oauthQuery.data, oauthSession]);

  useEffect(() => {
    const attempt = oauthQuery.data;
    if (
      !attempt ||
      !isTerminalOAuthStatus(attempt.status) ||
      handledAttemptRef.current === attempt.attempt_id
    ) {
      return;
    }

    handledAttemptRef.current = attempt.attempt_id;
    popupRef.current?.close();
    popupRef.current = null;
    navigatedAttemptRef.current = null;
    setOauthDialogOpen(false);

    if (attempt.status === "connected") {
      toast.success("GitHub connected successfully.");
      void queryClient.invalidateQueries({ queryKey: integrationKeys.all });
      return;
    }

    toast.error(terminalOAuthError ?? "GitHub authorization failed.");
  }, [oauthQuery.data, queryClient, terminalOAuthError]);

  useEffect(
    () => () => {
      popupRef.current?.close();
      popupRef.current = null;
    },
    [],
  );

  function openGithubAuthorizationPopup() {
    const resolvedUrl = authorizationUrl;
    if (!resolvedUrl) {
      setOauthError("GitHub authorization is not ready yet. Please wait a moment.");
      return;
    }
    const popup = window.open(
      resolvedUrl,
      "agentos-github-oauth",
      "popup=yes,width=540,height=740,resizable=yes,scrollbars=yes",
    );
    if (!popup) {
      toast.error(
        "The authorization popup was blocked. Use the fallback link below.",
      );
      return;
    }
    popupRef.current = popup;
    popup.focus?.();
  }

  async function handleGithubConnect() {
    if (oauthStarting || oauthInProgress) return;

    setOauthError(null);
    setOauthDialogOpen(true);
    setOauthStarting(true);
    popupRef.current?.close();
    const popup = window.open(
      "about:blank",
      "agentos-github-oauth",
      "popup=yes,width=540,height=740,resizable=yes,scrollbars=yes",
    );
    popupRef.current = popup ?? null;
    if (popup) {
      try {
        popup.document.title = "Connecting to GitHub";
        popup.document.body.textContent = "Preparing GitHub authorization...";
        popup.document.body.style.fontFamily = "system-ui, sans-serif";
        popup.document.body.style.padding = "24px";
      } catch {
        // Cross-origin or restricted popup documents are left untouched.
      }
    }
    try {
      const connection = await startGithubConnection();
      setOauthSession({
        integrationId: connection.integration_id,
        attemptId: connection.attempt_id,
      });
    } catch (error) {
      popupRef.current?.close();
      popupRef.current = null;
      const message = errorMessage(error, "Could not start GitHub authorization.");
      setOauthError(message);
      toast.error(message);
    } finally {
      setOauthStarting(false);
    }
  }

  async function handleCreateIntegration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const name = form.name.trim();
    const provider = form.provider.trim();
    const serverUrl = form.serverUrl.trim();
    if (!name || !provider || !serverUrl) {
      setFormError("Complete all required fields before adding the server.");
      return;
    }

    try {
      const parsedUrl = new URL(serverUrl);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        setFormError("Use an HTTP or HTTPS MCP server URL.");
        return;
      }
    } catch {
      setFormError("Enter a valid MCP server URL.");
      return;
    }

    if (form.authType === "bearer" && !form.accessToken.trim()) {
      setFormError("Enter an access token for Bearer authentication.");
      return;
    }

    const payload: CreateIntegrationRequest = {
      name,
      provider,
      server_url: serverUrl,
      auth_type: form.authType,
      ...(form.authType === "bearer"
        ? { access_token: form.accessToken }
        : {}),
    };

    setCreatePending(true);
    try {
      await createIntegration(payload);
      await queryClient.invalidateQueries({ queryKey: integrationKeys.all });
      setForm(emptyForm);
      setCreateOpen(false);
      toast.success("MCP server added.");
    } catch (error) {
      setFormError(errorMessage(error, "Could not add the MCP server."));
    } finally {
      setCreatePending(false);
    }
  }

  async function handleDeleteIntegration() {
    if (!deleteTarget) return;

    setDeletePending(true);
    try {
      await deleteIntegration(deleteTarget.id);
      await queryClient.invalidateQueries({ queryKey: integrationKeys.all });
      if (selectedIntegrationId === deleteTarget.id) {
        setSelectedIntegrationId(null);
      }
      setDeleteTarget(null);
      toast.success(`${deleteTarget.name} was deleted.`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not delete the integration."));
    } finally {
      setDeletePending(false);
    }
  }

  const githubIntegration = integrations.find((integration) =>
    integration.provider.toLowerCase().includes("github"),
  );

  return (
    <>
      <div className="min-h-0 flex-1 space-y-8 overflow-y-auto p-4 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-sm font-medium text-primary">
              Workspace connections
            </p>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Integrations
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
              Connect the services and MCP servers your agents need, and manage
              their available tools in one place.
            </p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus />
            Add MCP server
          </Button>
        </div>

        {oauthInProgress && (
          <div
            className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between"
            role="status"
          >
            <div className="flex min-w-0 items-start gap-3">
              <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
              <div className="min-w-0">
                <p className="font-medium">Waiting for GitHub authorization</p>
                <p className="text-sm text-muted-foreground">
                  Complete the flow in the pop-up. This page will update
                  automatically.
                  {oauthQuery.isError
                    ? " We’re retrying the status check."
                    : ""}
                </p>
                {oauthQuery.isError && (
                  <p className="mt-1 text-sm text-destructive">
                    {errorMessage(
                      oauthQuery.error,
                      "Could not check the authorization status.",
                    )}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {oauthQuery.isError && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void oauthQuery.refetch()}
                >
                  <RefreshCw />
                  Check again
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setOauthDialogOpen(true)}
              >
                Show authorization
              </Button>
            </div>
          </div>
        )}

        {(oauthError || terminalOAuthError) && !oauthInProgress && (
          <div
            className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between"
            role="alert"
          >
            <p className="text-sm text-destructive">
              {oauthError ?? terminalOAuthError}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleGithubConnect()}
              disabled={oauthStarting}
            >
              Retry GitHub connection
            </Button>
          </div>
        )}

        <section aria-labelledby="connected-integrations-heading" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2
                id="connected-integrations-heading"
                className="text-lg font-semibold tracking-tight"
              >
                Connected integrations
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                View connection status and discover each integration’s tools.
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Refresh integrations"
              onClick={() => void integrationsQuery.refetch()}
              disabled={integrationsQuery.isFetching}
            >
              <RefreshCw
                className={integrationsQuery.isFetching ? "animate-spin" : ""}
              />
            </Button>
          </div>

          {integrationsQuery.isPending ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((item) => (
                <Card key={item} className="gap-4 p-4">
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-10 rounded-xl" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/3" />
                    </div>
                  </div>
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-8 w-24" />
                </Card>
              ))}
            </div>
          ) : integrationsQuery.isError ? (
            <div
              className="flex flex-col items-start justify-between gap-4 rounded-xl border border-destructive/30 bg-destructive/5 p-5 sm:flex-row sm:items-center"
              role="alert"
            >
              <div>
                <p className="font-medium">Could not load integrations</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {errorMessage(
                    integrationsQuery.error,
                    "The integrations service is unavailable.",
                  )}
                </p>
              </div>
              <Button
                variant="outline"
                onClick={() => void integrationsQuery.refetch()}
                disabled={integrationsQuery.isFetching}
              >
                <RefreshCw />
                Retry
              </Button>
            </div>
          ) : integrations.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {integrations.map((integration) => (
                <IntegrationCard
                  key={integration.id}
                  integration={integration}
                  onManage={() => setSelectedIntegrationId(integration.id)}
                  onDelete={() => setDeleteTarget(integration)}
                />
              ))}
            </div>
          ) : (
            <Card className="items-center border-dashed px-6 py-10 text-center">
              <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-muted">
                <Globe2 className="size-5 text-muted-foreground" />
              </div>
              <CardTitle>No integrations connected yet</CardTitle>
              <CardDescription className="mt-1 max-w-md">
                Connect GitHub or add an MCP server to give your agents access
                to external tools.
              </CardDescription>
            </Card>
          )}
        </section>

        <section aria-labelledby="available-integrations-heading" className="space-y-4">
          <div>
            <h2
              id="available-integrations-heading"
              className="text-lg font-semibold tracking-tight"
            >
              Available integrations
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Add a built-in provider or connect your own MCP-compatible server.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="justify-between">
              <CardHeader className="flex grid-cols-[auto_1fr_auto] items-start gap-3">
                <div className="flex size-11 items-center justify-center rounded-xl bg-foreground text-background">
                  <RiGithubLine className="size-5" />
                </div>
                <div>
                  <CardTitle>GitHub</CardTitle>
                  <CardDescription className="mt-1">
                    Connect repositories and GitHub tools to your workspace.
                  </CardDescription>
                </div>
                <StatusBadge
                  status={githubIntegration?.status ?? "Available"}
                />
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Secure OAuth authorization
                </p>
                {githubIntegration?.status.toLowerCase() === "connected" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSelectedIntegrationId(githubIntegration.id)
                    }
                  >
                    Manage
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => void handleGithubConnect()}
                    disabled={oauthStarting || oauthInProgress}
                  >
                    {oauthStarting ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <RiGithubLine />
                    )}
                    {oauthStarting ? "Starting..." : "Connect GitHub"}
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card className="justify-between">
              <CardHeader className="flex grid-cols-[auto_1fr_auto] items-start gap-3">
                <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Server className="size-5" />
                </div>
                <div>
                  <CardTitle>Custom MCP Server</CardTitle>
                  <CardDescription className="mt-1">
                    Connect any MCP server with optional Bearer authentication.
                  </CardDescription>
                </div>
                <StatusBadge status="Available" />
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Bring your own endpoint
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCreateOpen(true)}
                >
                  <Plus />
                  Configure
                </Button>
              </CardContent>
            </Card>
          </div>
        </section>
      </div>

      <Dialog
        open={selectedIntegrationId !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedIntegrationId(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {detailsQuery.data?.name ?? "Integration details"}
            </DialogTitle>
            <DialogDescription>
              Review this connection and the MCP tools it makes available.
            </DialogDescription>
          </DialogHeader>
          {detailsQuery.isPending ? (
            <div className="space-y-3">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : detailsQuery.isError ? (
            <div className="space-y-3" role="alert">
              <p className="text-sm text-destructive">
                {errorMessage(detailsQuery.error, "Could not load integration details.")}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void detailsQuery.refetch()}
              >
                <RefreshCw />
                Retry
              </Button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={detailsQuery.data.status} />
                <span className="text-sm text-muted-foreground">
                  {detailsQuery.data.server_url || detailsQuery.data.provider}
                </span>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold">Available tools</h3>
                {toolsQuery.isPending ? (
                  <Skeleton className="h-24 w-full" />
                ) : toolsQuery.isError ? (
                  <div className="rounded-lg border border-destructive/30 p-3" role="alert">
                    <p className="text-sm text-destructive">
                      {errorMessage(toolsQuery.error, "Could not load MCP tools.")}
                    </p>
                    <Button
                      className="mt-2"
                      variant="outline"
                      size="sm"
                      onClick={() => void toolsQuery.refetch()}
                    >
                      Retry
                    </Button>
                  </div>
                ) : toolsQuery.data.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                    No tools were returned for this integration.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {toolsQuery.data.map((tool) => (
                      <li
                        key={tool.name}
                        className="rounded-lg border bg-muted/20 p-3"
                      >
                        <p className="font-medium">{tool.name}</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                          {tool.description || "No description provided."}
                        </p>
                        <details className="mt-3">
                          <summary className="cursor-pointer text-xs font-medium text-primary">
                            Input schema
                          </summary>
                          <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-muted p-3 text-xs">
                            {JSON.stringify(tool.input_schema, null, 2)}
                          </pre>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <DialogClose
              render={
                <Button variant="outline" type="button">
                  Close
                </Button>
              }
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) {
            setForm(emptyForm);
            setFormError(null);
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add custom MCP server</DialogTitle>
            <DialogDescription>
              Enter the server connection details. Access tokens are sent to the
              AgentOS API and are not saved in browser storage.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void handleCreateIntegration(event)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="integration-name">Integration name</Label>
              <Input
                id="integration-name"
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="e.g. Internal docs"
                maxLength={100}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="integration-provider">Provider identifier</Label>
              <Input
                id="integration-provider"
                value={form.provider}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    provider: event.target.value,
                  }))
                }
                placeholder="e.g. custom"
                maxLength={100}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="integration-server-url">MCP server URL</Label>
              <Input
                id="integration-server-url"
                type="url"
                value={form.serverUrl}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    serverUrl: event.target.value,
                  }))
                }
                placeholder="https://mcp.example.com"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="integration-auth-type">Authentication type</Label>
              <Select
                value={form.authType}
                onValueChange={(value) => {
                  if (value === "none" || value === "bearer") {
                    setForm((current) => ({
                      ...current,
                      authType: value,
                      accessToken: value === "none" ? "" : current.accessToken,
                    }));
                  }
                }}
              >
                <SelectTrigger id="integration-auth-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  <SelectItem value="bearer">Bearer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.authType === "bearer" && (
              <div className="space-y-2">
                <Label htmlFor="integration-access-token">Access token</Label>
                <Input
                  id="integration-access-token"
                  type="password"
                  autoComplete="new-password"
                  value={form.accessToken}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      accessToken: event.target.value,
                    }))
                  }
                  required
                />
                <p className="text-xs text-muted-foreground">
                  This token is only held while this form is open.
                </p>
              </div>
            )}
            {formError && (
              <p className="text-sm text-destructive" role="alert">
                {formError}
              </p>
            )}
            <DialogFooter>
              <DialogClose
                render={
                  <Button variant="outline" type="button">
                    Cancel
                  </Button>
                }
              />
              <Button type="submit" disabled={createPending}>
                {createPending ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Plus />
                )}
                {createPending ? "Adding server..." : "Add server"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={oauthDialogOpen} onOpenChange={setOauthDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RiGithubLine className="size-5" />
              Connect GitHub
            </DialogTitle>
            <DialogDescription>
              Authorize AgentOS to access your GitHub repositories. The
              authorization window opens as a popup so you can stay in the
              workspace while it completes. If your browser blocked it, use
              the button below.
            </DialogDescription>
          </DialogHeader>

          {oauthError ? (
            <div className="space-y-4">
              <p className="text-sm text-destructive" role="alert">
                {oauthError}
              </p>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setOauthDialogOpen(false)}
                >
                  Close
                </Button>
                <Button
                  onClick={() => void handleGithubConnect()}
                  disabled={oauthStarting}
                >
                  {oauthStarting ? (
                    <LoaderCircle className="animate-spin" />
                  ) : (
                    <RefreshCw />
                  )}
                  Try again
                </Button>
              </DialogFooter>
            </div>
          ) : terminalOAuthError || oauthQuery.data?.status === "failed" || oauthQuery.data?.status === "expired" ? (
            <div className="space-y-4">
              <p className="text-sm text-destructive" role="alert">
                {terminalOAuthError ?? "GitHub authorization failed. Please try again."}
              </p>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setOauthDialogOpen(false)}
                >
                  Close
                </Button>
                <Button
                  onClick={() => void handleGithubConnect()}
                  disabled={oauthStarting}
                >
                  <RefreshCw />
                  Try again
                </Button>
              </DialogFooter>
            </div>
          ) : oauthStarting || !authorizationUrl ? (
            <div
              className="flex items-center gap-3 rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground"
              role="status"
            >
              <LoaderCircle className="size-4 shrink-0 animate-spin text-primary" />
              Preparing GitHub authorization...
            </div>
          ) : (
            <div className="space-y-4">
              <div
                className="flex items-center gap-3 rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm"
                role="status"
              >
                <LoaderCircle className="size-4 shrink-0 animate-spin text-primary" />
                <span>
                  Authorization window opened. If it did not appear, click
                  Open GitHub popup below; this dialog updates automatically.
                </span>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button
                  variant="outline"
                  onClick={() => setOauthDialogOpen(false)}
                >
                  Close
                </Button>
                <Button onClick={openGithubAuthorizationPopup}>
                  <RiGithubLine />
                  Open GitHub popup
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Popup blocked or on mobile?{" "}
                <a
                  href={authorizationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary underline underline-offset-2"
                >
                  Open GitHub authorization
                </a>
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deletePending) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete integration?</DialogTitle>
            <DialogDescription>
              This will remove “{deleteTarget?.name}” from your workspace. This
              action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose
              render={
                <Button variant="outline" type="button" disabled={deletePending}>
                  Cancel
                </Button>
              }
            />
            <Button
              variant="destructive"
              onClick={() => void handleDeleteIntegration()}
              disabled={deletePending}
            >
              {deletePending && <LoaderCircle className="animate-spin" />}
              {deletePending ? "Deleting..." : "Delete integration"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
