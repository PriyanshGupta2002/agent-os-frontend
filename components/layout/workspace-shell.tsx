import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";

import { AppSidebar } from "./app-sidebar";
import { ChatRuntimeProvider } from "@/features/chat/components/chat-runtime-provider";
import { WorkspaceTitle } from "@/features/chat/components/workspace-title";

import { type ReactNode } from "react";

interface WorkspaceShellProps {
  children: ReactNode;
}

export function WorkspaceShell({ children }: WorkspaceShellProps) {
  return (
    <ChatRuntimeProvider>
      <SidebarProvider
        className="h-svh min-h-0 overflow-hidden"
        style={
          {
            "--sidebar-width": "17rem",
            "--sidebar-width-mobile": "18rem",
          } as React.CSSProperties
        }
      >
        <AppSidebar />

        <SidebarInset className="min-h-0 min-w-0 overflow-hidden">
          <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-4">
            <SidebarTrigger />

            <Separator orientation="vertical" className="h-5" />

            <WorkspaceTitle />
          </header>

          <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </ChatRuntimeProvider>
  );
}
