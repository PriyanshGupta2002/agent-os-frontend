"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Bot,
  Check,
  Layers3,
  Network,
  Search,
  Sparkles,
} from "lucide-react";

import { useCurrentUser } from "@/features/auth/hooks/use-auth";

const features = [
  {
    icon: Bot,
    title: "AI Agents",
    description:
      "Bring focused agents into one place and give every task the right expertise.",
  },
  {
    icon: Network,
    title: "MCP Integrations",
    description:
      "Connect the tools you already use and let agents work with your real context.",
  },
  {
    icon: Search,
    title: "Intelligent Research",
    description:
      "Turn complex questions into clear, grounded answers and useful next steps.",
  },
  {
    icon: Layers3,
    title: "Unified Workspace",
    description:
      "Keep conversations, activity, and connected tools together as work moves forward.",
  },
];

export default function Homepage() {
  const currentUser = useCurrentUser();
  const isAuthenticated = Boolean(currentUser.data);
  const workspaceHref = "/dashboard";
  const primaryHref = isAuthenticated ? workspaceHref : "/login";
  const primaryLabel = isAuthenticated ? "Open Workspace" : "Get Started";

  return (
    <main className="min-h-screen overflow-hidden bg-background">
      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Link href="/" className="flex items-center gap-3" aria-label="AgentOS home">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="size-5" />
          </span>
          <span className="text-lg font-semibold tracking-tight">AgentOS</span>
        </Link>

        <nav className="flex items-center gap-3" aria-label="Main navigation">
          <Link
            href="#features"
            className="hidden rounded-lg px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
          >
            Features
          </Link>
          <Link
            href={primaryHref}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {isAuthenticated ? "Open Workspace" : "Sign In"}
            <ArrowRight className="size-4" />
          </Link>
        </nav>
      </header>

      <section className="relative isolate px-5 pb-20 pt-14 sm:px-8 sm:pb-24 sm:pt-20 lg:px-12 lg:pb-28 lg:pt-24">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 mx-auto h-[620px] max-w-6xl bg-[radial-gradient(ellipse_at_top,oklch(0.78_0.12_155_/_0.18),transparent_64%)]" />
        <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[0.92fr_1.08fr] lg:gap-16">
          <div className="mx-auto max-w-2xl text-center lg:mx-0 lg:text-left">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary/5 px-3.5 py-1.5 text-xs font-medium text-primary">
              <span className="size-1.5 rounded-full bg-primary" />
              A clearer way to work with AI
            </div>
            <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.045em] sm:text-5xl lg:text-6xl xl:text-[4.25rem]">
              Your AI Workforce.
              <span className="mt-1 block bg-gradient-to-r from-primary via-emerald-600 to-teal-500 bg-clip-text text-transparent">
                One Intelligent Workspace.
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8 lg:mx-0">
              AgentOS brings AI agents, tools, and integrations together in one
              workspace, so you can move from a question to meaningful work.
            </p>
            <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center lg:justify-start">
              <Link
                href={primaryHref}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/15 transition hover:-translate-y-0.5 hover:bg-primary/90"
              >
                {primaryLabel}
                <ArrowRight className="size-4" />
              </Link>
              <Link
                href="#features"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-border bg-background/70 px-6 text-sm font-semibold transition hover:border-primary/30 hover:bg-muted/60"
              >
                Explore AgentOS
                <ArrowDown className="size-4" />
              </Link>
            </div>
            <p className="mt-5 text-xs text-muted-foreground">
              A connected workspace for the way you work.
            </p>
          </div>

          <div className="relative mx-auto w-full max-w-[610px] lg:mx-0">
            <div className="absolute -inset-8 -z-10 rounded-[2.5rem] bg-gradient-to-br from-primary/10 via-transparent to-emerald-500/10 blur-2xl" />
            <div className="overflow-hidden rounded-2xl border border-border/80 bg-card/90 shadow-2xl shadow-foreground/10 backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Sparkles className="size-[18px]" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">AgentOS workspace</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Your work, in one place
                    </p>
                  </div>
                </div>
                <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Ready
                </span>
              </div>

              <div className="grid min-h-[330px] sm:grid-cols-[145px_1fr]">
                <aside className="hidden border-r border-border/70 bg-muted/20 p-3 sm:block">
                  <p className="px-2 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Workspace
                  </p>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 rounded-lg bg-primary/10 px-2.5 py-2 text-xs font-medium text-primary">
                      <Sparkles className="size-3.5" />
                      New task
                    </div>
                    <div className="flex items-center gap-2 px-2.5 py-2 text-xs text-muted-foreground">
                      <Bot className="size-3.5" />
                      Agents
                    </div>
                    <div className="flex items-center gap-2 px-2.5 py-2 text-xs text-muted-foreground">
                      <Network className="size-3.5" />
                      Integrations
                    </div>
                  </div>
                  <div className="mt-7 border-t border-border/70 pt-4">
                    <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      Connected
                    </p>
                    <div className="mt-3 flex items-center gap-2 px-2 text-xs text-muted-foreground">
                      <span className="size-2 rounded-full bg-emerald-500" />
                      MCP tools
                    </div>
                  </div>
                </aside>

                <div className="flex flex-col p-4 sm:p-5">
                  <div className="mx-auto mb-5 mt-2 max-w-xs text-center">
                    <p className="text-base font-semibold tracking-tight">
                      What are we working on?
                    </p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      Ask a question or bring a task to your agents.
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-background p-3.5 shadow-sm">
                    <p className="text-xs leading-5 text-muted-foreground">
                      Research the latest product feedback and turn it into a
                      concise launch brief.
                    </p>
                    <div className="mt-4 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <Network className="size-3" />
                        3 tools available
                      </span>
                      <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                        <ArrowRight className="size-3.5" />
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-3.5">
                    <div className="flex items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Bot className="size-4" />
                      </span>
                      <div>
                        <p className="text-xs font-medium">Research agent</p>
                        <p className="text-[10px] text-muted-foreground">
                          Gathering useful context
                        </p>
                      </div>
                      <span className="ml-auto flex size-5 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                        <Check className="size-3" />
                      </span>
                    </div>
                    <div className="mt-3 space-y-2 pl-9">
                      <div className="h-1.5 w-[92%] rounded-full bg-muted-foreground/10" />
                      <div className="h-1.5 w-[76%] rounded-full bg-muted-foreground/10" />
                      <div className="h-1.5 w-[58%] rounded-full bg-muted-foreground/10" />
                    </div>
                  </div>

                  <div className="mt-auto flex items-center justify-center gap-2 pt-5 text-[10px] text-muted-foreground">
                    <Sparkles className="size-3 text-primary" />
                    Agents and tools, working together
                  </div>
                </div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-3 hidden items-center gap-2 rounded-xl border border-border/80 bg-card/90 px-3 py-2.5 shadow-lg backdrop-blur sm:flex lg:-left-7">
              <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
                <Check className="size-4" />
              </span>
              <div>
                <p className="text-[11px] font-semibold">Tools connected</p>
                <p className="text-[10px] text-muted-foreground">
                  Ready when you are
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="scroll-mt-8 border-t border-border/60 bg-muted/25 px-5 py-20 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Everything works better together
            </p>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
              One workspace. More possibilities.
            </h2>
            <p className="mt-4 text-base leading-7 text-muted-foreground">
              The essential building blocks for bringing intelligent work into
              your everyday flow.
            </p>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, description }) => (
              <article
                key={title}
                className="group rounded-2xl border border-border/80 bg-card p-6 transition duration-200 hover:-translate-y-1 hover:border-primary/25 hover:shadow-lg hover:shadow-foreground/5"
              >
                <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-5 text-base font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-border/70 px-5 py-7 sm:px-8 lg:px-12">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="size-4" />
            </span>
            <span className="text-sm font-semibold">AgentOS</span>
          </Link>
          <p className="text-xs text-muted-foreground">
            Your AI workforce, working as one.
          </p>
          <div className="flex items-center gap-5 text-xs text-muted-foreground">
            <Link href="#features" className="transition hover:text-foreground">
              Features
            </Link>
            <Link href="/login" className="transition hover:text-foreground">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
