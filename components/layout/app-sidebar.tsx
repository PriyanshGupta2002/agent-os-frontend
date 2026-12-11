"use client";

import { Suspense, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Bot,
  LayoutDashboard,
  MessageSquare,
  Activity,
  Plug,
  Settings,
  Plus,
  Sparkles,
  MoreHorizontal,
  Pencil,
  Trash2,
  LogOut,
  ChevronsUpDown,
  Monitor,
  Moon,
  Sun,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { toast } from "sonner";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  useConversations,
  useDeleteConversation,
  useUpdateConversation,
} from "@/features/conversations/hooks/use-conversations";
import type { Conversation } from "@/features/conversations/types/conversations.types";
import { useChatRuntime } from "@/features/chat/contexts/chat-runtime-context";
import { useCurrentUser, useLogout } from "@/features/auth/hooks/use-auth";

const navigation = [
  {
    title: "Dashboard",
    url: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "Agents",
    url: "/agents",
    icon: Bot,
  },
  {
    title: "Runs & Activity",
    url: "/runs",
    icon: Activity,
  },
  {
    title: "Integrations",
    url: "/integrations",
    icon: Plug,
  },
  {
    title: "Settings",
    url: "/settings",
    icon: Settings,
  },
];

const subscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function AppSidebar() {
  const isMounted = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot,
  );

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="h-14 shrink-0 justify-center px-4 py-0">
        <Link href="/dashboard" className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Sparkles className="size-5" />
          </div>
          <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
            <span className="font-semibold">AgentOS</span>
            <span className="text-xs text-muted-foreground">AI Workspace</span>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarSeparator />

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<Link href="/chat" />}
                tooltip="New Chat"
              >
                <Plus />
                <span>New Chat</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          {isMounted ? (
            <Suspense fallback={<NavigationMenu pathname={null} />}>
              <ActiveNavigation />
            </Suspense>
          ) : (
            <NavigationMenu pathname={null} />
          )}
        </SidebarGroup>

        <SidebarGroup className="group-data-[collapsible=icon]:hidden">
          <SidebarGroupLabel>Recent conversations</SidebarGroupLabel>
          {isMounted ? (
            <Suspense fallback={<ConversationListFallback />}>
              <RecentConversations />
            </Suspense>
          ) : (
            <ConversationListFallback />
          )}
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-3 group-data-[collapsible=icon]:p-1">
        <SidebarAccount enabled={isMounted} />
      </SidebarFooter>
    </Sidebar>
  );
}

function SidebarAccount({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setTheme, theme } = useTheme();
  const currentUser = useCurrentUser(enabled);
  const logout = useLogout();
  const email = currentUser.data?.email;
  const selectedTheme = enabled ? theme ?? "system" : "system";

  async function handleLogout() {
    try {
      await logout.mutateAsync();
      queryClient.clear();
      router.replace("/login");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not log out.");
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            className="h-auto w-full min-w-0 justify-start gap-2 rounded-lg bg-sidebar-accent p-2 text-left group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0"
            aria-label={email ? `Account menu for ${email}` : "Account menu"}
            title={email ?? "Account"}
          />
        }
      >
        <Avatar className="size-8 shrink-0">
          <AvatarFallback className="bg-primary text-primary-foreground">
            {currentUser.isPending
              ? "..."
              : email?.charAt(0).toUpperCase() ?? "?"}
          </AvatarFallback>
        </Avatar>

        <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate font-medium">
            {email ??
              (currentUser.isError ? "Account unavailable" : "Loading account...")}
          </span>
          <span
            className={`truncate text-xs ${
              currentUser.isError ? "text-destructive" : "text-muted-foreground"
            }`}
            role={currentUser.isError ? "alert" : undefined}
          >
            {currentUser.isPending
              ? "Loading..."
              : currentUser.isError
                ? "Could not load signed-in user"
                : "Signed in"}
          </span>
        </div>

        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="start"
        side="top"
        className="w-56"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">
            {email ?? "Account"}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuRadioGroup
          value={selectedTheme}
          onValueChange={setTheme}
        >
          <DropdownMenuRadioItem value="system">
            <Monitor />
            System
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="light">
            <Sun />
            Light
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon />
            Dark
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => void handleLogout()}
          disabled={logout.isPending}
        >
          <LogOut />
          {logout.isPending ? "Signing out..." : "Log out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RecentConversations() {
  const pathname = usePathname();
  const router = useRouter();
  const runtime = useChatRuntime();
  const conversationsQuery = useConversations();
  const updateConversation = useUpdateConversation();
  const deleteConversation = useDeleteConversation();
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!renameTarget) return;

    const trimmedTitle = renameTitle.trim();
    if (!trimmedTitle || trimmedTitle.length > 200) {
      toast.error("Conversation titles must be between 1 and 200 characters.");
      return;
    }

    try {
      const updated = await updateConversation.mutateAsync({
        id: renameTarget.id,
        data: { title: trimmedTitle },
      });
      if (runtime.run.selectedConversationId === updated.id) {
        runtime.setConversationTitle(updated.title);
      }
      setRenameTarget(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not rename conversation.",
      );
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;

    if (runtime.run.selectedConversationId === deleteTarget.id) {
      try {
        await runtime.run.cancelActiveRun();
      } catch (error) {
        toast.error(
          error instanceof Error
            ? `Could not interrupt the active run: ${error.message}`
            : "Could not interrupt the active run.",
        );
      }

      runtime.run.selectConversation(undefined);
      runtime.setConversationTitle(null);
      router.replace("/chat");
    }

    try {
      await deleteConversation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not delete conversation.",
      );
    }
  }

  return (
    <>
      <SidebarMenu>
        {conversationsQuery.isPending && (
          <SidebarMenuItem>
            <SidebarMenuButton disabled>
              <MessageSquare />
              <span>Loading conversations...</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        )}
        {conversationsQuery.isError && !conversationsQuery.data && (
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={() => void conversationsQuery.refetch()}
            >
              <MessageSquare />
              <span>Could not load conversations</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        )}
        {conversationsQuery.data?.map((conversation) => (
          <SidebarMenuItem key={conversation.id}>
            <div className="flex min-w-0 items-center gap-1">
              <SidebarMenuButton
                className="min-w-0 flex-1"
                render={<Link href={`/chat/${conversation.id}`} />}
                tooltip={conversation.title}
                isActive={pathname === `/chat/${conversation.id}`}
              >
                <MessageSquare />
                <span className="truncate">{conversation.title}</span>
              </SidebarMenuButton>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 shrink-0"
                      aria-label={`Options for ${conversation.title}`}
                    />
                  }
                >
                  <MoreHorizontal className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="right">
                  <DropdownMenuItem
                    onClick={() => {
                      setRenameTitle(conversation.title);
                      setRenameTarget(conversation);
                    }}
                  >
                    <Pencil />
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setDeleteTarget(conversation)}
                  >
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </SidebarMenuItem>
        ))}
        {!conversationsQuery.isPending &&
          !conversationsQuery.isError &&
          conversationsQuery.data?.length === 0 && (
            <SidebarMenuItem>
              <SidebarMenuButton disabled>
                <MessageSquare />
                <span>No conversations yet</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
      </SidebarMenu>

      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename conversation</DialogTitle>
            <DialogDescription>
              Choose a new title for this conversation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void handleRename(event)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="conversation-title">Title</Label>
              <Input
                id="conversation-title"
                value={renameTitle}
                onChange={(event) => setRenameTitle(event.target.value)}
                maxLength={200}
                autoFocus
              />
            </div>
            <DialogFooter>
              <DialogClose
                render={
                  <Button variant="outline" type="button">
                    Cancel
                  </Button>
                }
              />
              <Button type="submit" disabled={updateConversation.isPending}>
                {updateConversation.isPending ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete conversation?</DialogTitle>
            <DialogDescription>
              This will permanently delete “{deleteTarget?.title}”. This action
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose
              render={
                <Button variant="outline" type="button">
                  Cancel
                </Button>
              }
            />
            <Button
              variant="destructive"
              onClick={() => void handleDelete()}
              disabled={deleteConversation.isPending}
            >
              {deleteConversation.isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ConversationListFallback() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton disabled>
          <MessageSquare />
          <span>Loading conversations...</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function ActiveNavigation() {
  const pathname = usePathname();
  const runtime = useChatRuntime();
  const selectConversation = runtime.run.selectConversation;
  const setConversationTitle = runtime.setConversationTitle;

  useEffect(() => {
    const match = pathname.match(/^\/chat\/([^/]+)$/);
    selectConversation(match ? decodeURIComponent(match[1]) : undefined);
    if (!match) {
      setConversationTitle(null);
    }
  }, [pathname, selectConversation, setConversationTitle]);

  return <NavigationMenu pathname={pathname} />;
}

function NavigationMenu({ pathname }: { pathname: string | null }) {
  return (
    <SidebarMenu>
      {navigation.map((item) => (
        <SidebarMenuItem key={item.title}>
          <SidebarMenuButton
            render={<Link href={item.url} />}
            tooltip={item.title}
            isActive={
              pathname !== null &&
              (pathname === item.url || pathname.startsWith(`${item.url}/`))
            }
          >
            <item.icon />
            <span>{item.title}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}
